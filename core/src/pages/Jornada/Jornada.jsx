import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Check, Copy, ExternalLink, Search } from 'lucide-react'
import AppShell from '@/components/AppShell/AppShell'
import LinhaDaJornada from '@/components/LinhaDaJornada/LinhaDaJornada'
import Modal from '@/components/Modal/Modal'
import { useDados } from '@/context/DadosContext'
import { simples } from '@/domain/demandas'
import { SITUACOES_DA_JORNADA, rotuloDaEtapa } from '@/domain/jornada'
import { ENDERECO_DO_RASTREIO, carregarJornada, carregarJornadas, linkDoRastreio } from '@/services/jornadaService'
import '../Demandas/Demandas.css'
import './Jornada.css'

const FILTROS = [
  { id: 'em_andamento', rotulo: 'Ativas' },
  { id: 'concluida', rotulo: 'Concluídas' },
  { id: 'descontinuada', rotulo: 'Descontinuadas' },
]

/** Copia um texto e diz "copiado" por um instante. */
function useCopiar() {
  const [copiado, setCopiado] = useState('')
  useEffect(() => {
    if (!copiado) return undefined
    const t = setTimeout(() => setCopiado(''), 1800)
    return () => clearTimeout(t)
  }, [copiado])
  const copiar = useCallback((texto) => navigator.clipboard?.writeText(texto).then(() => setCopiado(texto), () => {}), [])
  return [copiado, copiar]
}

/**
 * EXCELENCIA > JORNADA DO CLIENTE (/app/excelencia/jornada-do-cliente,
 * atualizacao 92).
 *
 * Um cartao por obra (as ativas; o filtro mostra as concluidas e as
 * descontinuadas), com o numero do processo, o % e a etapa em que esta.
 * Clicado, abre a jornada como num rastreio — a mesma que o cliente ve em
 * /core/rastreio com o numero do processo.
 */
export default function Jornada() {
  const { clientePorId } = useDados()
  const [parametros, setParametros] = useSearchParams()
  const filtro = FILTROS.some((f) => f.id === parametros.get('ver')) ? parametros.get('ver') : 'em_andamento'
  const [obras, setObras] = useState(null)
  const [erro, setErro] = useState('')
  const [busca, setBusca] = useState('')
  const [aberta, setAberta] = useState(null)
  const [copiado, copiar] = useCopiar()

  useEffect(() => {
    carregarJornadas()
      .then((lista) => {
        setObras(lista)
        setErro('')
      })
      .catch((falha) => setErro(falha.message))
  }, [])

  const contagem = useMemo(() => {
    const n = { em_andamento: 0, concluida: 0, descontinuada: 0 }
    for (const o of obras ?? []) n[o.situacao] += 1
    return n
  }, [obras])

  const visiveis = useMemo(() => {
    const termos = simples(busca).split(/\s+/).filter(Boolean)
    return (obras ?? []).filter((o) => {
      if (o.situacao !== filtro) return false
      const texto = simples(`${o.cliente} ${o.proposta} ${o.processo ?? ''} ${rotuloDaEtapa(o.etapaAtual)}`)
      return termos.every((t) => texto.includes(t))
    })
  }, [obras, filtro, busca])

  return (
    <AppShell>
      <section className="demandas jornada">
        <header className="demandas__topo">
          <div>
            <h1 className="tela__titulo">Jornada do Cliente</h1>
            <p className="tela__lead">Experiência do Cliente</p>
          </div>
          <div className="jtopo__acoes">
            <button
              type="button"
              className="acao acao--fraca"
              title={ENDERECO_DO_RASTREIO}
              onClick={() => copiar(ENDERECO_DO_RASTREIO)}
            >
              {copiado === ENDERECO_DO_RASTREIO ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
              <span>{copiado === ENDERECO_DO_RASTREIO ? 'Link copiado' : 'Copiar o link do rastreio'}</span>
            </button>
            <a className="acao acao--fraca" href={ENDERECO_DO_RASTREIO} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={16} aria-hidden="true" />
              <span>Abrir o rastreio</span>
            </a>
          </div>
        </header>

        <div className="jfiltros">
          <div className="dtrocar" role="tablist" aria-label="Situação das obras">
            {FILTROS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filtro === f.id}
                onClick={() => setParametros(f.id === 'em_andamento' ? {} : { ver: f.id }, { replace: true })}
              >
                {f.rotulo} <span className="jfiltros__n">{contagem[f.id]}</span>
              </button>
            ))}
          </div>
          <label className="dbusca">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              placeholder="Cliente, proposta ou nº do processo..."
              aria-label="Pesquisar obra"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </label>
        </div>

        {erro && !obras ? (
          <p className="demandas__erro" role="alert">
            {erro}
          </p>
        ) : !obras ? (
          <p className="dvazio">Carregando...</p>
        ) : visiveis.length === 0 ? (
          <p className="dvazio">
            {busca.trim()
              ? 'Nenhuma obra com essa pesquisa.'
              : filtro === 'em_andamento'
                ? 'Nenhuma obra ativa.'
                : filtro === 'concluida'
                  ? 'Nenhuma obra concluída.'
                  : 'Nenhuma obra descontinuada.'}
          </p>
        ) : (
          <ul className="jcartoes">
            {visiveis.map((o) => {
              const cliente = clientePorId(o.clienteId)
              const situacao = SITUACOES_DA_JORNADA[o.situacao]
              return (
                <li key={o.id}>
                  <button type="button" className="jcartao" data-situacao={o.situacao} onClick={() => setAberta(o)}>
                    <span className="jcartao__topo">
                      {cliente?.logo ? (
                        <img className="jcartao__logo" src={cliente.logo} alt="" />
                      ) : (
                        <span className="jcartao__logo jcartao__logo--letra" aria-hidden="true">
                          {o.cliente.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      <span className="jcartao__nome">
                        <strong>{o.cliente}</strong>
                        <small>{o.proposta ? `Proposta ${o.proposta}` : 'Sem proposta'}</small>
                      </span>
                    </span>
                    <span className="jcartao__etapa">
                      {o.situacao === 'em_andamento'
                        ? o.etapaAtual
                          ? rotuloDaEtapa(o.etapaAtual)
                          : 'Sem etapa pendente'
                        : situacao.rotulo}
                    </span>
                    <span className="jcartao__avanco">
                      <span className="jcartao__barra">
                        <span style={{ width: `${o.pct}%` }} />
                      </span>
                      <strong>{o.pct}%</strong>
                    </span>
                    <span className="jcartao__pe">
                      <span>{o.etapas.filter((e) => e.estado === 'concluida').length} de {o.etapas.length} etapas</span>
                      {o.processo && (
                        <span className="jcartao__processo" title="Número do processo">
                          {o.processo}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {aberta && <ModalJornada resumo={aberta} copiado={copiado} copiar={copiar} aoFechar={() => setAberta(null)} />}
    </AppShell>
  )
}

/** A jornada inteira de uma obra, como o cliente ve no rastreio. */
function ModalJornada({ resumo, copiado, copiar, aoFechar }) {
  const link = resumo.processo ? linkDoRastreio(resumo.processo) : ''
  const [obra, setObra] = useState(null)
  const [erro, setErro] = useState('')
  useEffect(() => {
    carregarJornada(resumo.id)
      .then(setObra)
      .catch((falha) => setErro(falha.message))
  }, [resumo.id])

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo={resumo.cliente}
      subtitulo={resumo.proposta ? `Proposta ${resumo.proposta}` : undefined}
      largura={1120}
    >
      <div className="jmodal">
        {resumo.processo && (
          <div className="jmodal__processo">
            <span>Nº do processo</span>
            <strong>{resumo.processo}</strong>
            <button type="button" className="dlink" onClick={() => copiar(resumo.processo)}>
              {copiado === resumo.processo ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              {copiado === resumo.processo ? 'Copiado' : 'Copiar o número'}
            </button>
            <button type="button" className="dlink" onClick={() => copiar(link)}>
              {copiado === link ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              {copiado === link ? 'Link copiado' : 'Copiar o link para o cliente'}
            </button>
            <a className="dlink" href={link} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={14} aria-hidden="true" /> Abrir o rastreio
            </a>
            <small>
              O cliente acompanha esta jornada em <span className="jmodal__link">{link.replace(/^https?:\/\//, '')}</span>
            </small>
          </div>
        )}
        {erro ? (
          <p className="demandas__erro" role="alert">
            {erro}
          </p>
        ) : !obra ? (
          <p className="dvazio">Carregando...</p>
        ) : (
          <LinhaDaJornada j={obra} />
        )}
      </div>
    </Modal>
  )
}
