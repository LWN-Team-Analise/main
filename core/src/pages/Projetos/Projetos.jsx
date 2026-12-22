import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Download,
  Hourglass,
  Pencil,
  PlayCircle,
  Plus,
  Search,
  Settings2,
  SlidersHorizontal,
  Upload,
} from 'lucide-react'
import AppShell from '@/components/AppShell/AppShell'
import { useAcoesDoMais } from '@/components/AppShell/acoesDoMais'
import Avatar from '@/components/Avatar/Avatar'
import { CampoSelecao } from '@/components/Campo/Campo'
import { CampoData } from '@/components/CampoData/CampoData'
import { useDados } from '@/context/DadosContext'
import { simples } from '@/domain/demandas'
import { PRIORIDADES_PROJETO, SITUACOES_PROJETO, prazoDoProjeto } from '@/domain/projetos'
import { carregarProjetos, criarProjeto, importarProjetos, mudarAvanco } from '@/services/projetosService'
import { dataHora } from '@/utils/formato'
import { ModalAvanco, ModalExportar, ModalImportar, ModalProjeto, ModalTipos } from './ModaisProjeto'
import { BarraAvanco, SeloAtrasado, SeloPrioridade, SeloSituacao, SeloTipo, periodoDe } from './pecas'
import '../Demandas/Demandas.css'
import './Projetos.css'

/* os cartoes do alto: cada um conta e, clicado, filtra a lista pela situacao */
const CARTOES = [
  { id: 'nao_iniciado', rotulo: 'Não iniciados', tom: 'cinza', Icone: Circle },
  { id: 'em_andamento', rotulo: 'Em andamento', tom: 'azul', Icone: PlayCircle },
  { id: 'aguardando_validacao', rotulo: 'Aguardando validação', tom: 'laranja', Icone: Hourglass },
  { id: 'atrasado', rotulo: 'Atrasados', tom: 'vermelho', Icone: AlertTriangle },
  { id: 'concluido', rotulo: 'Concluídos', tom: 'verde', Icone: CheckCircle2 },
]
const serveA = (situacao) => (p) => (situacao === 'atrasado' ? p.atrasado : p.situacao === situacao)
const SEM_TIPO = 'sem-tipo'
const SEM_RESPONSAVEL = 'sem-responsavel'

/* os filtros que moram no endereco: { campo do filtro: parametro } */
const PARAMETROS = {
  tipo: 'tipo',
  prioridade: 'prio',
  situacao: 'situacao',
  responsavel: 'resp',
  inicioDe: 'ini_de',
  inicioAte: 'ini_ate',
  prazoDe: 'prazo_de',
  prazoAte: 'prazo_ate',
  busca: 'q',
}
const DATAS = ['inicioDe', 'inicioAte', 'prazoDe', 'prazoAte']

/** O dia 'AAAA-MM-DD' esta entre `de` e `ate` (os dois opcionais)? Sem dia, so passa sem filtro. */
const noPeriodo = (dia, de, ate) => (!de && !ate) || (Boolean(dia) && (!de || dia >= de) && (!ate || dia <= ate))

/**
 * OS PROJETOS (/app/excelencia/projetos), na Gestao da Excelencia
 * (atualizacoes 88 e 91).
 *
 * Quem ve a aba acompanha os projetos e o % de cada um. Quem tem
 * `projetos_editar` cria e edita os projetos, muda o % (o botao do % no
 * cartao), cuida dos tipos (o botao "Tipos de projeto", ou o "Gerenciar
 * tipos" dentro do projeto) e importa a planilha "Controle de Entregas". A
 * exportacao e de quem ve. Os filtros ficam no endereco: voltar do projeto
 * traz a lista como estava.
 */
export default function Projetos() {
  const { pode } = useDados()
  const navigate = useNavigate()
  const [parametros, setParametros] = useSearchParams()
  const [dados, setDados] = useState(null)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [modal, setModal] = useState(null) // { tipo: 'novo' | 'tipos' | 'exportar' | 'importar' } | { tipo: 'avanco', p }
  const podeEditar = dados ? dados.pode.editar : pode('projetos_editar')

  const ler = useCallback(() => {
    carregarProjetos()
      .then((d) => {
        setDados(d)
        setErro('')
      })
      .catch((falha) => setErro(falha.message))
  }, [])
  /* ao abrir e ao voltar para a janela: outra pessoa pode ter mudado o % */
  useEffect(() => {
    ler()
    window.addEventListener('focus', ler)
    return () => window.removeEventListener('focus', ler)
  }, [ler])

  /* os filtros moram no endereco. `mudancas`: { campo do filtro: valor } */
  const aoFiltrar = useCallback(
    (mudancas) =>
      setParametros(
        (atual) => {
          const novo = new URLSearchParams(atual)
          novo.delete('aba')
          for (const [campo, valor] of Object.entries(mudancas)) {
            const nome = PARAMETROS[campo] ?? campo
            if (valor) novo.set(nome, valor)
            else novo.delete(nome)
          }
          return novo
        },
        { replace: true },
      ),
    [setParametros],
  )
  const filtros = useMemo(
    () => Object.fromEntries(Object.entries(PARAMETROS).map(([campo, nome]) => [campo, parametros.get(nome) ?? ''])),
    [parametros],
  )

  const mudarTipos = (tipos) => setDados((d) => ({ ...d, tipos }))
  const novoProjeto = () => setModal({ tipo: 'novo' })
  useAcoesDoMais([
    podeEditar && { id: 'projeto', rotulo: 'Novo projeto', aoClicar: novoProjeto },
    podeEditar && { id: 'tipos', rotulo: 'Tipos de projeto', aoClicar: () => setModal({ tipo: 'tipos' }) },
  ])

  return (
    <AppShell>
      <section className="demandas projetos">
        <header className="demandas__topo">
          <div>
            <h1 className="tela__titulo">Projetos</h1>
            <p className="tela__lead">Gestão da Excelência</p>
          </div>
          <div className="ptopo__acoes">
            {podeEditar && (
              <button type="button" className="acao acao--fraca" onClick={() => setModal({ tipo: 'tipos' })}>
                <Settings2 size={16} aria-hidden="true" />
                <span>Tipos de projeto</span>
              </button>
            )}
            {podeEditar && (
              <button type="button" className="acao acao--fraca" onClick={() => setModal({ tipo: 'importar' })} disabled={!dados}>
                <Upload size={16} aria-hidden="true" />
                <span>Importar</span>
              </button>
            )}
            <button type="button" className="acao acao--fraca" onClick={() => setModal({ tipo: 'exportar' })} disabled={!dados?.projetos.length}>
              <Download size={16} aria-hidden="true" />
              <span>Exportar</span>
            </button>
            {podeEditar && (
              <button type="button" className="acao acao--padrao" onClick={novoProjeto}>
                <Plus size={16} aria-hidden="true" />
                <span>Novo projeto</span>
              </button>
            )}
          </div>
        </header>

        {aviso && (
          <p className="pok" role="status">
            {aviso}
            <button type="button" className="dlink" onClick={() => setAviso('')}>
              Fechar
            </button>
          </p>
        )}

        {erro && !dados ? (
          <p className="demandas__erro" role="alert">
            {erro}
          </p>
        ) : !dados ? (
          <p className="dvazio">Carregando...</p>
        ) : (
          <Lista
            dados={dados}
            podeEditar={podeEditar}
            filtros={filtros}
            aoFiltrar={aoFiltrar}
            aoMudarAvanco={(p) => setModal({ tipo: 'avanco', p })}
            aoCriar={novoProjeto}
          />
        )}
      </section>

      {modal?.tipo === 'novo' && (
        <ModalProjeto
          tipos={dados?.tipos ?? []}
          aoMudarTipos={mudarTipos}
          aoFechar={() => setModal(null)}
          aoEnviar={async (campos) => {
            const criado = await criarProjeto(campos)
            navigate(`/app/excelencia/projetos/${criado.projeto.id}`)
          }}
        />
      )}
      {modal?.tipo === 'tipos' && (
        <ModalTipos
          tipos={dados?.tipos ?? []}
          aoMudar={(tipos) => {
            mudarTipos(tipos)
            /* o nome novo aparece nos cartoes da lista */
            ler()
          }}
          aoFechar={() => setModal(null)}
        />
      )}
      {modal?.tipo === 'exportar' && <ModalExportar projetos={dados?.projetos ?? []} aoFechar={() => setModal(null)} />}
      {modal?.tipo === 'importar' && (
        <ModalImportar
          projetos={dados?.projetos ?? []}
          aoImportar={importarProjetos}
          aoFechar={(r) => {
            setModal(null)
            if (!r) return
            setDados((d) => ({ ...d, projetos: r.projetos, tipos: r.tipos }))
            const partes = [
              r.criados && `${r.criados} ${r.criados === 1 ? 'projeto novo' : 'projetos novos'}`,
              r.atualizados && `${r.atualizados} ${r.atualizados === 1 ? 'atualizado' : 'atualizados'}`,
              r.iguais && `${r.iguais} sem mudança`,
              r.tiposNovos?.length && `tipos novos: ${r.tiposNovos.join(', ')}`,
            ].filter(Boolean)
            setAviso(`Planilha importada: ${partes.join(', ')}.`)
          }}
        />
      )}
      {modal?.tipo === 'avanco' && (
        <ModalAvanco
          p={modal.p}
          aoFechar={() => setModal(null)}
          aoEnviar={async (campos) => {
            const { projeto } = await mudarAvanco(modal.p.id, campos)
            setDados((d) => ({ ...d, projetos: d.projetos.map((x) => (x.id === projeto.id ? projeto : x)) }))
          }}
        />
      )}
    </AppShell>
  )
}

/** Os cartoes, a procura, os filtros e os projetos. */
function Lista({ dados, podeEditar, filtros, aoFiltrar, aoMudarAvanco, aoCriar }) {
  const { equipe } = useDados()
  const fotoDe = useMemo(() => new Map(equipe.map((p) => [String(p.id), p.foto])), [equipe])
  const [busca, setBusca] = useState(filtros.busca)
  const usaDatas = DATAS.some((d) => filtros[d])
  const [verDatas, setVerDatas] = useState(usaDatas)
  const lista = dados.projetos

  /* a procura vai para o endereco sem pesar a cada letra */
  const ultima = useRef(filtros.busca)
  useEffect(() => {
    if (busca === ultima.current) return undefined
    const espera = setTimeout(() => {
      ultima.current = busca
      aoFiltrar({ busca: busca.trim() })
    }, 300)
    return () => clearTimeout(espera)
  }, [busca, aoFiltrar])

  /* tudo menos a situacao: os cartoes contam o que os outros filtros deixam */
  const filtrados = useMemo(
    () =>
      lista.filter((p) => {
        if (filtros.tipo && (filtros.tipo === SEM_TIPO ? p.tipoId : p.tipoId !== filtros.tipo)) return false
        if (filtros.prioridade && p.prioridade !== filtros.prioridade) return false
        if (filtros.responsavel && (filtros.responsavel === SEM_RESPONSAVEL ? p.responsavelId : p.responsavelId !== filtros.responsavel)) return false
        if (!noPeriodo(p.inicio, filtros.inicioDe, filtros.inicioAte)) return false
        if (!noPeriodo(prazoDoProjeto(p), filtros.prazoDe, filtros.prazoAte)) return false
        return true
      }),
    [lista, filtros],
  )
  const visiveis = useMemo(() => {
    const termos = simples(busca).split(/\s+/).filter(Boolean)
    return filtrados.filter((p) => {
      if (filtros.situacao && !serveA(filtros.situacao)(p)) return false
      const texto = simples(`${p.nome} ${p.descricao} ${p.tipo} ${p.responsavel} ${p.resultado}`)
      return termos.every((t) => texto.includes(t))
    })
  }, [filtrados, filtros.situacao, busca])

  const usados = Object.keys(PARAMETROS).filter((c) => (c === 'busca' ? busca.trim() : filtros[c])).length
  const opcoesTipo = [
    { valor: '', rotulo: 'Todos os tipos' },
    ...dados.tipos.map((t) => ({ valor: t.id, rotulo: t.excluido ? `${t.nome} (excluído)` : t.ativo ? t.nome : `${t.nome} (inativo)` })),
    ...(lista.some((p) => !p.tipoId) ? [{ valor: SEM_TIPO, rotulo: 'Sem tipo' }] : []),
  ]
  const opcoesPrioridade = [{ valor: '', rotulo: 'Todas as prioridades' }, ...PRIORIDADES_PROJETO.map((p) => ({ valor: p.id, rotulo: p.rotulo }))]
  const opcoesSituacao = [
    { valor: '', rotulo: 'Todas as situações' },
    ...SITUACOES_PROJETO.map((s) => ({ valor: s.id, rotulo: s.rotulo })),
    { valor: 'atrasado', rotulo: 'Atrasados' },
  ]
  const responsaveis = useMemo(() => {
    const nomes = new Map()
    for (const p of lista) if (p.responsavelId) nomes.set(p.responsavelId, p.responsavel)
    return [...nomes.entries()].map(([valor, rotulo]) => ({ valor, rotulo })).sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'))
  }, [lista])
  const opcoesResponsavel = [
    { valor: '', rotulo: 'Todos os responsáveis' },
    ...responsaveis,
    ...(lista.some((p) => !p.responsavelId) ? [{ valor: SEM_RESPONSAVEL, rotulo: 'Sem responsável' }] : []),
  ]

  return (
    <>
      {/* os numeros contam os outros filtros: com "Indicadores" filtrado, quantos projetos dele em cada situacao */}
      <div className="dcards pcards">
        {CARTOES.map(({ id, rotulo, tom, Icone }) => (
          <button
            key={id}
            type="button"
            className={`dcard ${filtros.situacao === id ? 'is-atual' : ''}`.trim()}
            data-tom={tom}
            aria-pressed={filtros.situacao === id}
            onClick={() => aoFiltrar({ situacao: filtros.situacao === id ? '' : id })}
          >
            <span className="dcard__rotulo">{rotulo}</span>
            <strong className="dcard__numero">{filtrados.filter(serveA(id)).length}</strong>
            <Icone size={24} strokeWidth={1.7} aria-hidden="true" />
          </button>
        ))}
      </div>

      <div className="pfiltros">
        <label className="dbusca">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            placeholder="Pesquisar projeto..."
            aria-label="Pesquisar projeto"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </label>
        <CampoSelecao aria-label="Filtrar por tipo" opcoes={opcoesTipo} vazio="Todos os tipos" value={filtros.tipo} onChange={(e) => aoFiltrar({ tipo: e.target.value })} />
        <CampoSelecao
          aria-label="Filtrar por prioridade"
          opcoes={opcoesPrioridade}
          vazio="Todas as prioridades"
          value={filtros.prioridade}
          onChange={(e) => aoFiltrar({ prioridade: e.target.value })}
        />
        <CampoSelecao
          aria-label="Filtrar por situação"
          opcoes={opcoesSituacao}
          vazio="Todas as situações"
          value={filtros.situacao}
          onChange={(e) => aoFiltrar({ situacao: e.target.value })}
        />
        <CampoSelecao
          aria-label="Filtrar por responsável"
          opcoes={opcoesResponsavel}
          vazio="Todos os responsáveis"
          busca={responsaveis.length > 8 ? 'Procurar pessoa' : undefined}
          value={filtros.responsavel}
          onChange={(e) => aoFiltrar({ responsavel: e.target.value })}
        />
        <button
          type="button"
          className={`acao acao--fraca pfiltros__datas ${verDatas || usaDatas ? 'is-aberto' : ''}`.trim()}
          aria-expanded={verDatas || usaDatas}
          onClick={() => setVerDatas((v) => !v)}
        >
          <SlidersHorizontal size={15} aria-hidden="true" />
          <span>Datas{usaDatas ? ` (${DATAS.filter((d) => filtros[d]).length})` : ''}</span>
        </button>
      </div>
      {(verDatas || usaDatas) && (
        <div className="pdatas">
          <fieldset className="pdatas__grupo">
            <legend>Data de início</legend>
            <CampoData rotulo="De" vazio="Qualquer dia" valor={filtros.inicioDe} max={filtros.inicioAte || undefined} aoMudar={(v) => aoFiltrar({ inicioDe: v })} />
            <CampoData rotulo="Até" vazio="Qualquer dia" valor={filtros.inicioAte} min={filtros.inicioDe || undefined} aoMudar={(v) => aoFiltrar({ inicioAte: v })} />
          </fieldset>
          <fieldset className="pdatas__grupo">
            <legend>Data de entrega (prazo)</legend>
            <CampoData rotulo="De" vazio="Qualquer dia" valor={filtros.prazoDe} max={filtros.prazoAte || undefined} aoMudar={(v) => aoFiltrar({ prazoDe: v })} />
            <CampoData rotulo="Até" vazio="Qualquer dia" valor={filtros.prazoAte} min={filtros.prazoDe || undefined} aoMudar={(v) => aoFiltrar({ prazoAte: v })} />
          </fieldset>
        </div>
      )}
      {usados > 0 && (
        <p className="pcontagem">
          {visiveis.length} de {lista.length} {lista.length === 1 ? 'projeto' : 'projetos'}
          <button
            type="button"
            className="dlink"
            onClick={() => {
              setBusca('')
              ultima.current = ''
              aoFiltrar(Object.fromEntries(Object.keys(PARAMETROS).map((c) => [c, ''])))
            }}
          >
            Limpar filtros
          </button>
        </p>
      )}

      {visiveis.length === 0 ? (
        <div className="dvazio pvazio">
          {lista.length === 0 ? (
            <>
              <p>Nenhum projeto ainda.</p>
              {podeEditar && (
                <button type="button" className="dlink" onClick={aoCriar}>
                  <Plus size={15} aria-hidden="true" /> Criar o primeiro projeto
                </button>
              )}
            </>
          ) : (
            <p>Nenhum projeto com esses filtros.</p>
          )}
        </div>
      ) : (
        <ul className="plista">
          {visiveis.map((p) => (
            <li key={p.id} className="pcartao" data-situacao={p.situacao}>
              <span className="pcartao__topo">
                <span className="pcartao__selos">
                  <SeloTipo p={p} />
                  <SeloPrioridade p={p} />
                </span>
                <span className="pcartao__selos">
                  <SeloAtrasado p={p} />
                  <SeloSituacao p={p} />
                </span>
              </span>
              <Link to={`/app/excelencia/projetos/${p.id}`} className="pcartao__nome">
                {p.nome}
              </Link>
              <span className="pcartao__meta">
                {p.responsavel ? (
                  <span className="pcartao__quem">
                    <Avatar nome={p.responsavel} foto={fotoDe.get(p.responsavelId)} tamanho={22} />
                    {p.responsavel}
                  </span>
                ) : (
                  <span>Sem responsável</span>
                )}
                {periodoDe(p) && <span>{periodoDe(p)}</span>}
              </span>
              <span className="pcartao__avanco">
                <BarraAvanco p={p} />
                {podeEditar ? (
                  <button
                    type="button"
                    className="pcartao__pct"
                    title="Mudar o avanço"
                    aria-label={`Mudar o avanço de ${p.nome}, hoje em ${p.avanco}%`}
                    onClick={() => aoMudarAvanco(p)}
                  >
                    {p.avanco}%
                    <Pencil size={12} aria-hidden="true" />
                  </button>
                ) : (
                  <strong className="pcartao__pct">{p.avanco}%</strong>
                )}
              </span>
              <small className="pcartao__quando">
                {p.avancoEm ? `Avanço mudado em ${dataHora(p.avancoEm)}${p.avancoPor ? ` por ${p.avancoPor}` : ''}` : 'Avanço ainda não mudado'}
              </small>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
