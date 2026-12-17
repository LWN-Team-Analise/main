import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Clock, PlayCircle, Search, SlidersHorizontal } from 'lucide-react'
import AppShell from '@/components/AppShell/AppShell'
import { CampoSelecao } from '@/components/Campo/Campo'
import { useDados } from '@/context/DadosContext'
import { EM_ATENDIMENTO, ENCERRADAS, PRIORIDADES, STATUS, duracao, simples } from '@/domain/demandas'
import { carregarDemandas } from '@/services/demandasService'
import Configuracoes from './Configuracoes'
import Indicadores from './Indicadores'
import { SeloPrazo, SeloPrioridade, SeloStatus, categoriaDe } from './pecas'
import './Demandas.css'

/* os cartoes do painel: o que cada um conta e, clicado, mostra na lista */
const CARTOES = [
  { id: 'aprovacao', rotulo: 'Aguardando aprovação', tom: 'laranja', Icone: Clock, serve: (d) => !d.aprovada && !ENCERRADAS.includes(d.status) },
  { id: 'andamento', rotulo: 'Em andamento', tom: 'azul', Icone: PlayCircle, serve: (d) => d.aprovada && EM_ATENDIMENTO.includes(d.status) },
  { id: 'vencido', rotulo: 'Prazo vencido', tom: 'vermelho', Icone: AlertTriangle, serve: (d) => d.situacaoPrazo === 'vencido' },
  { id: 'concluidas', rotulo: 'Concluídas', tom: 'verde', Icone: CheckCircle2, serve: (d) => d.status === 'concluida' },
]

const SEM_FILTRO = { status: '', prioridade: '', categoriaId: '', departamento: '', responsavelId: '', prazo: '' }

const naOrdem = (a, b) => String(a.rotulo).localeCompare(String(b.rotulo), 'pt-BR')
/** As opcoes de um filtro: so o que aparece na propria lista. */
const opcoesDe = (lista, valor, rotulo) =>
  [...new Map(lista.filter((d) => d[valor]).map((d) => [d[valor], { valor: d[valor], rotulo: d[rotulo] }])).values()].sort(naOrdem)

/* no painel, o que pede acao primeiro: vencido, perto, e a prioridade */
const PESO_PRAZO = { vencido: 0, proximo: 1 }
const urgencia = (d) => [PESO_PRAZO[d.situacaoPrazo] ?? 2, d.prioridade ?? 'P2z', d.prazoDia ?? '9']
function maisUrgente(a, b) {
  const [x, y] = [urgencia(a), urgencia(b)]
  for (let i = 0; i < x.length; i += 1) {
    if (x[i] < y[i]) return -1
    if (x[i] > y[i]) return 1
  }
  return Number(a.id) - Number(b.id)
}

/**
 * A CENTRAL DE DEMANDAS (/app/excelencia/demandas), na Gestao da Excelencia.
 *
 * As abas sao cada uma de uma permissao: Painel e Minhas, de quem abre a
 * Central; Todas, `demandas_todas`; Indicadores e Configurações, as suas.
 * Sem `demandas_todas`, o painel conta so as da propria pessoa — quem corta
 * e a API.
 */
export default function Central() {
  const { pode } = useDados()
  const [parametros, setParametros] = useSearchParams()
  const [dados, setDados] = useState(null)
  const [erro, setErro] = useState('')

  const abas = useMemo(
    () =>
      [
        { id: 'painel', rotulo: 'Painel' },
        (pode('demandas_todas') || pode('demandas_gerenciar')) && { id: 'todas', rotulo: 'Todas as demandas' },
        { id: 'minhas', rotulo: 'Minhas demandas' },
        pode('demandas_indicadores') && { id: 'indicadores', rotulo: 'Indicadores' },
        pode('demandas_configurar') && { id: 'configuracoes', rotulo: 'Configurações' },
      ].filter(Boolean),
    [pode],
  )
  const aba = abas.find((a) => a.id === parametros.get('aba'))?.id ?? 'painel'

  const ler = useCallback(() => {
    carregarDemandas()
      .then((d) => {
        setDados(d)
        setErro('')
      })
      .catch((falha) => setErro(falha.message))
  }, [])
  /* ao abrir e ao voltar para a janela: outra pessoa pode ter decidido */
  useEffect(() => {
    ler()
    window.addEventListener('focus', ler)
    return () => window.removeEventListener('focus', ler)
  }, [ler])

  /* no celular as abas rolam de lado: a aberta fica a vista */
  const barra = useRef(null)
  useEffect(() => {
    const atual = barra.current?.querySelector('.is-atual')
    if (atual) barra.current.scrollLeft = atual.offsetLeft - barra.current.offsetLeft - 24
  }, [aba])

  const lista = dados?.demandas ?? []
  return (
    <AppShell>
      <section className="demandas">
        <header>
          <h1 className="tela__titulo">Central de Demandas</h1>
          <p className="tela__lead">Gestão da Excelência</p>
        </header>
        <nav ref={barra} className="dabas" aria-label="Central de Demandas">
          {abas.map((a) => (
            <button
              key={a.id}
              type="button"
              className={`dabas__aba ${aba === a.id ? 'is-atual' : ''}`.trim()}
              aria-current={aba === a.id ? 'page' : undefined}
              onClick={() => setParametros(a.id === 'painel' ? {} : { aba: a.id }, { replace: true })}
            >
              {a.rotulo}
            </button>
          ))}
        </nav>

        {aba === 'indicadores' ? (
          <Indicadores />
        ) : aba === 'configuracoes' ? (
          <Configuracoes />
        ) : erro ? (
          <p className="demandas__erro" role="alert">
            {erro}
          </p>
        ) : !dados ? (
          <p className="dvazio">Carregando...</p>
        ) : (
          <Lista key={aba} aba={aba} lista={aba === 'minhas' ? lista.filter((d) => d.minha) : lista} />
        )}
      </section>
    </AppShell>
  )
}

/** Os cartoes (no painel), a procura, os filtros e as demandas. */
function Lista({ aba, lista }) {
  const [cartao, setCartao] = useState('')
  const [busca, setBusca] = useState('')
  const [filtros, setFiltros] = useState(SEM_FILTRO)
  const [mostrarFiltros, setMostrarFiltros] = useState(false)
  const painel = aba === 'painel'
  const usados = Object.values(filtros).filter(Boolean).length

  const visiveis = useMemo(() => {
    const termos = simples(busca).split(/\s+/).filter(Boolean)
    const doCartao = CARTOES.find((c) => c.id === cartao)
    const serve = (d) => {
      if (doCartao ? !doCartao.serve(d) : painel && !filtros.status && !termos.length && ENCERRADAS.includes(d.status)) return false
      if (filtros.prazo && d.situacaoPrazo !== filtros.prazo) return false
      if (filtros.prioridade && (d.prioridade ?? 'nenhuma') !== filtros.prioridade) return false
      for (const campo of ['status', 'categoriaId', 'departamento', 'responsavelId']) {
        if (filtros[campo] && d[campo] !== filtros[campo]) return false
      }
      const texto = simples(`${d.numero} ${d.assunto} ${d.descricao} ${d.solicitante} ${d.departamento} ${categoriaDe(d)} ${d.responsavel}`)
      return termos.every((t) => texto.includes(t))
    }
    const achadas = lista.filter(serve)
    return painel ? achadas.sort(maisUrgente) : achadas
  }, [lista, painel, cartao, busca, filtros])

  const filtro = (campo, rotulo, opcoes) => (
    <CampoSelecao
      rotulo={rotulo}
      opcoes={[{ valor: '', rotulo: 'Todos' }, ...opcoes]}
      value={filtros[campo]}
      onChange={(e) => setFiltros((f) => ({ ...f, [campo]: e.target.value }))}
    />
  )

  return (
    <>
      {painel && (
        <div className="dcards">
          {CARTOES.map(({ id, rotulo, tom, Icone, serve }) => (
            <button
              key={id}
              type="button"
              className={`dcard ${cartao === id ? 'is-atual' : ''}`.trim()}
              data-tom={tom}
              aria-pressed={cartao === id}
              onClick={() => setCartao((c) => (c === id ? '' : id))}
            >
              <span className="dcard__rotulo">{rotulo}</span>
              <strong className="dcard__numero">{lista.filter(serve).length}</strong>
              <Icone size={24} strokeWidth={1.7} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      <div className="dbarra">
        <label className="dbusca">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            placeholder="Pesquisar demanda..."
            aria-label="Pesquisar demanda"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </label>
        <button
          type="button"
          className={`acao acao--fraca ${mostrarFiltros || usados ? 'is-ligado' : ''}`.trim()}
          aria-expanded={mostrarFiltros}
          onClick={() => setMostrarFiltros((v) => !v)}
        >
          <SlidersHorizontal size={15} aria-hidden="true" />
          Filtros{usados > 0 && ` (${usados})`}
        </button>
      </div>

      {mostrarFiltros && (
        <div className="dcaixa dfiltros">
          {filtro('status', 'Status', STATUS.map((s) => ({ valor: s.id, rotulo: s.rotulo })))}
          {filtro('prioridade', 'Prioridade', [
            ...PRIORIDADES.map((p) => ({ valor: p.id, rotulo: `${p.id} ${p.rotulo}` })),
            { valor: 'nenhuma', rotulo: 'Sem classificação' },
          ])}
          {filtro('prazo', 'Prazo', [
            { valor: 'vencido', rotulo: 'Vencido' },
            { valor: 'proximo', rotulo: 'Perto de vencer' },
            { valor: 'ok', rotulo: 'No prazo' },
          ])}
          {filtro('categoriaId', 'Categoria', opcoesDe(lista, 'categoriaId', 'categoria'))}
          {filtro('departamento', 'Departamento', opcoesDe(lista, 'departamento', 'departamento'))}
          {aba !== 'minhas' && filtro('responsavelId', 'Responsável', opcoesDe(lista, 'responsavelId', 'responsavel'))}
          {usados > 0 && (
            <button type="button" className="dlink" onClick={() => setFiltros(SEM_FILTRO)}>
              Limpar filtros
            </button>
          )}
        </div>
      )}

      {visiveis.length === 0 ? (
        <p className="dvazio">
          {lista.length === 0
            ? aba === 'minhas'
              ? 'Nenhuma demanda com você.'
              : 'Nenhuma demanda ainda.'
            : painel && !cartao && !busca && !usados
              ? 'Nenhuma demanda aberta.'
              : 'Nenhuma demanda com esses filtros.'}
        </p>
      ) : (
        <ul className="dlista">
          {visiveis.map((d) => (
            <li key={d.id}>
              <Link to={`/app/excelencia/demandas/${d.id}`} className="dcartao">
                <span className="dcartao__topo">
                  <span className="dcartao__numero">{d.numero}</span>
                  <SeloPrioridade prioridade={d.prioridade} />
                </span>
                <strong className="dcartao__assunto">{d.assunto}</strong>
                <span className="dcartao__meta">
                  <span>{d.departamento || 'Sem departamento'}</span>
                  <span>{d.solicitante}</span>
                  <span>{categoriaDe(d)}</span>
                </span>
                <span className="dcartao__meta">
                  <SeloStatus status={d.status} />
                  <SeloPrazo d={d} />
                  {d.aguardando && <span>Aguardando {d.aguardando.length > 80 ? `${d.aguardando.slice(0, 80).trimEnd()}...` : d.aguardando}</span>}
                  {d.responsavel && <span>Com {d.responsavel}</span>}
                  {d.minutos > 0 && <span>{duracao(d.minutos)}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
