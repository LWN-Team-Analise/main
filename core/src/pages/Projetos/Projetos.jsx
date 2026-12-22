import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Circle, Pencil, PlayCircle, Plus, Search, Trash2 } from 'lucide-react'
import AppShell from '@/components/AppShell/AppShell'
import { useAcoesDoMais } from '@/components/AppShell/acoesDoMais'
import Avatar from '@/components/Avatar/Avatar'
import { CampoSelecao } from '@/components/Campo/Campo'
import Confirma from '@/components/Confirma/Confirma'
import { useDados } from '@/context/DadosContext'
import { simples } from '@/domain/demandas'
import { SITUACOES_PROJETO } from '@/domain/projetos'
import { apagarTipo, carregarProjetos, criarProjeto, criarTipo, mudarAvanco, renomearTipo } from '@/services/projetosService'
import { dataHora } from '@/utils/formato'
import { ModalAvanco, ModalProjeto, ModalTipo } from './ModaisProjeto'
import { BarraAvanco, SeloAtrasado, SeloSituacao, SeloTipo, periodoDe } from './pecas'
import '../Demandas/Demandas.css'
import './Projetos.css'

/* os cartoes do alto: cada um conta e, clicado, filtra a lista pela situacao */
const CARTOES = [
  { id: 'nao_iniciado', rotulo: 'Não iniciados', tom: 'cinza', Icone: Circle },
  { id: 'em_andamento', rotulo: 'Em andamento', tom: 'azul', Icone: PlayCircle },
  { id: 'atrasado', rotulo: 'Atrasados', tom: 'vermelho', Icone: AlertTriangle },
  { id: 'concluido', rotulo: 'Concluídos', tom: 'verde', Icone: CheckCircle2 },
]
const serveA = (situacao) => (p) => (situacao === 'atrasado' ? p.atrasado : p.situacao === situacao)
const SEM_TIPO = 'sem-tipo'

/**
 * OS PROJETOS (/app/excelencia/projetos), na Gestao da Excelencia
 * (atualizacao 88).
 *
 * Quem ve a aba acompanha os projetos e o % de cada um. Quem tem
 * `projetos_editar` cria e edita os projetos, muda o % (o botao do % no
 * cartao) e cuida dos tipos, na aba deles. O filtro por tipo e por situacao
 * fica no endereco: voltar do projeto traz a lista como estava.
 */
export default function Projetos() {
  const { pode } = useDados()
  const navigate = useNavigate()
  const [parametros, setParametros] = useSearchParams()
  const [dados, setDados] = useState(null)
  const [erro, setErro] = useState('')
  const [modal, setModal] = useState(null) // { tipo: 'novo' } | { tipo: 'avanco', p }
  const podeEditar = dados ? dados.pode.editar : pode('projetos_editar')

  const abas = [{ id: 'projetos', rotulo: 'Projetos' }, podeEditar && { id: 'tipos', rotulo: 'Tipos de projeto' }].filter(Boolean)
  const aba = abas.find((a) => a.id === parametros.get('aba'))?.id ?? 'projetos'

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

  /* o filtro mora no endereco; trocar de aba o mantem. `mudancas`: { campo: valor } */
  const mudarParametros = useCallback(
    (mudancas) =>
      setParametros(
        (atual) => {
          const novo = new URLSearchParams(atual)
          for (const [campo, valor] of Object.entries(mudancas)) {
            if (valor) novo.set(campo, valor)
            else novo.delete(campo)
          }
          return novo
        },
        { replace: true },
      ),
    [setParametros],
  )

  const novoProjeto = () => setModal({ tipo: 'novo' })
  useAcoesDoMais([podeEditar && aba === 'projetos' && { id: 'projeto', rotulo: 'Novo projeto', aoClicar: novoProjeto }])

  return (
    <AppShell>
      <section className="demandas projetos">
        <header className="demandas__topo">
          <div>
            <h1 className="tela__titulo">Projetos</h1>
            <p className="tela__lead">Gestão da Excelência</p>
          </div>
          {podeEditar && aba === 'projetos' && (
            <button type="button" className="acao acao--padrao" onClick={novoProjeto}>
              <Plus size={16} aria-hidden="true" />
              <span>Novo projeto</span>
            </button>
          )}
        </header>
        {abas.length > 1 && (
          <nav className="dabas" aria-label="Projetos">
            {abas.map((a) => (
              <button
                key={a.id}
                type="button"
                className={`dabas__aba ${aba === a.id ? 'is-atual' : ''}`.trim()}
                aria-current={aba === a.id ? 'page' : undefined}
                onClick={() => mudarParametros({ aba: a.id === 'projetos' ? '' : a.id })}
              >
                {a.rotulo}
              </button>
            ))}
          </nav>
        )}

        {erro && !dados ? (
          <p className="demandas__erro" role="alert">
            {erro}
          </p>
        ) : !dados ? (
          <p className="dvazio">Carregando...</p>
        ) : aba === 'tipos' ? (
          <Tipos tipos={dados.tipos} aoMudar={(tipos) => setDados((d) => ({ ...d, tipos }))} aoReler={ler} />
        ) : (
          <Lista
            dados={dados}
            podeEditar={podeEditar}
            filtros={{ tipo: parametros.get('tipo') ?? '', situacao: parametros.get('situacao') ?? '', busca: parametros.get('q') ?? '' }}
            aoFiltrar={mudarParametros}
            aoMudarAvanco={(p) => setModal({ tipo: 'avanco', p })}
            aoCriar={novoProjeto}
          />
        )}
      </section>

      {modal?.tipo === 'novo' && (
        <ModalProjeto
          tipos={dados?.tipos ?? []}
          aoFechar={() => setModal(null)}
          aoEnviar={async (campos) => {
            const criado = await criarProjeto(campos)
            navigate(`/app/excelencia/projetos/${criado.projeto.id}`)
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
  const lista = dados.projetos

  /* a procura vai para o endereco sem pesar a cada letra */
  const ultima = useRef(filtros.busca)
  useEffect(() => {
    if (busca === ultima.current) return undefined
    const espera = setTimeout(() => {
      ultima.current = busca
      aoFiltrar({ q: busca.trim() })
    }, 300)
    return () => clearTimeout(espera)
  }, [busca, aoFiltrar])

  const doTipo = useMemo(
    () => lista.filter((p) => !filtros.tipo || (filtros.tipo === SEM_TIPO ? !p.tipoId : p.tipoId === filtros.tipo)),
    [lista, filtros.tipo],
  )
  const visiveis = useMemo(() => {
    const termos = simples(busca).split(/\s+/).filter(Boolean)
    return doTipo.filter((p) => {
      if (filtros.situacao && !serveA(filtros.situacao)(p)) return false
      const texto = simples(`${p.nome} ${p.descricao} ${p.tipo} ${p.responsavel}`)
      return termos.every((t) => texto.includes(t))
    })
  }, [doTipo, filtros.situacao, busca])

  const usados = [filtros.tipo, filtros.situacao, busca.trim()].filter(Boolean).length
  const opcoesTipo = [
    { valor: '', rotulo: 'Todos os tipos' },
    ...dados.tipos.map((t) => ({ valor: t.id, rotulo: t.nome })),
    ...(lista.some((p) => !p.tipoId) ? [{ valor: SEM_TIPO, rotulo: 'Sem tipo' }] : []),
  ]
  const opcoesSituacao = [
    { valor: '', rotulo: 'Todas as situações' },
    ...SITUACOES_PROJETO.map((s) => ({ valor: s.id, rotulo: s.rotulo })),
    { valor: 'atrasado', rotulo: 'Atrasados' },
  ]

  return (
    <>
      {/* os numeros contam o tipo escolhido: com "Obras" filtrado, quantos projetos de obra em cada situacao */}
      <div className="dcards">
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
            <strong className="dcard__numero">{doTipo.filter(serveA(id)).length}</strong>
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
        <CampoSelecao
          aria-label="Filtrar por tipo"
          opcoes={opcoesTipo}
          vazio="Todos os tipos"
          value={filtros.tipo}
          onChange={(e) => aoFiltrar({ tipo: e.target.value })}
        />
        <CampoSelecao
          aria-label="Filtrar por situação"
          opcoes={opcoesSituacao}
          vazio="Todas as situações"
          value={filtros.situacao}
          onChange={(e) => aoFiltrar({ situacao: e.target.value })}
        />
      </div>
      {usados > 0 && (
        <p className="pcontagem">
          {visiveis.length} de {lista.length} {lista.length === 1 ? 'projeto' : 'projetos'}
          <button
            type="button"
            className="dlink"
            onClick={() => {
              setBusca('')
              ultima.current = ''
              aoFiltrar({ q: '', tipo: '', situacao: '' })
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
                <SeloTipo p={p} />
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

/** Os tipos de projeto (`projetos_editar`): cadastrar, renomear e excluir. */
function Tipos({ tipos, aoMudar, aoReler }) {
  const [editando, setEditando] = useState(null) // { titulo, nome, fazer }
  const [apagando, setApagando] = useState(null)
  const [erro, setErro] = useState('')

  const novoTipo = () => setEditando({ titulo: 'Novo tipo de projeto', nome: '', fazer: (nome) => criarTipo(nome) })
  useAcoesDoMais([{ id: 'tipo', rotulo: 'Novo tipo de projeto', aoClicar: novoTipo }])

  return (
    <section className="dcaixa">
      <header className="dcaixa__topo">
        <h2>Tipos de projeto</h2>
        <button type="button" className="dlink" onClick={novoTipo}>
          <Plus size={15} aria-hidden="true" /> Novo tipo
        </button>
      </header>
      <p className="ddetalhe__meta">Cada projeto tem um tipo, que serve para filtrar a lista. Excluído, os projetos dele ficam sem tipo.</p>
      {erro && (
        <p className="demandas__erro" role="alert">
          {erro}
        </p>
      )}
      {tipos.length === 0 ? (
        <p className="dvazio">Nenhum tipo ainda.</p>
      ) : (
        <ul className="dlinhas">
          {tipos.map((t) => (
            <li key={t.id} className="dlinha">
              <span className="dlinha__nome">
                <span>{t.nome}</span>
                <small>{t.projetos === 0 ? 'nenhum projeto' : `${t.projetos} ${t.projetos === 1 ? 'projeto' : 'projetos'}`}</small>
              </span>
              <span className="dlinha__acoes">
                <button
                  type="button"
                  className="dicone"
                  title="Renomear"
                  aria-label={`Renomear ${t.nome}`}
                  onClick={() => setEditando({ titulo: 'Renomear o tipo', nome: t.nome, fazer: (nome) => renomearTipo(t.id, nome) })}
                >
                  <Pencil size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="dicone dicone--perigo"
                  title="Excluir"
                  aria-label={`Excluir ${t.nome}`}
                  onClick={() => setApagando(t)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {editando && (
        <ModalTipo
          titulo={editando.titulo}
          nome={editando.nome}
          aoFechar={() => setEditando(null)}
          aoEnviar={async (nome) => {
            aoMudar((await editando.fazer(nome)).tipos)
            setErro('')
            /* o nome novo aparece nos cartoes da lista */
            aoReler()
          }}
        />
      )}
      <Confirma
        aberto={Boolean(apagando)}
        titulo={apagando ? `Excluir o tipo "${apagando.nome}"?` : ''}
        mensagem={
          apagando?.projetos
            ? `${apagando.projetos === 1 ? 'O projeto dele fica' : `Os ${apagando.projetos} projetos dele ficam`} sem tipo. Nenhum projeto é apagado.`
            : 'Nenhum projeto usa este tipo.'
        }
        rotuloConfirmar="Excluir"
        aoConfirmar={() => {
          const alvo = apagando
          setApagando(null)
          apagarTipo(alvo.id)
            .then(({ tipos: novos }) => {
              aoMudar(novos)
              setErro('')
              aoReler()
            })
            .catch((falha) => setErro(falha.message))
        }}
        aoFechar={() => setApagando(null)}
      />
    </section>
  )
}
