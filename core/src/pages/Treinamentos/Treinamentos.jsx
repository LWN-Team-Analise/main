import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, useSearchParams } from 'react-router-dom'
import AppShell from '@/components/AppShell/AppShell'
import { useAcoesDoMais } from '@/components/AppShell/acoesDoMais'
import Modal from '@/components/Modal/Modal'
import Button from '@/components/Button/Button'
import Avatar from '@/components/Avatar/Avatar'
import Confirma from '@/components/Confirma/Confirma'
import { CampoArea, CampoPastilhas, CampoTexto } from '@/components/Campo/Campo'
import { CampoData } from '@/components/CampoData/CampoData'
import { useDados } from '@/context/DadosContext'
import {
  ROTULO_DA_SITUACAO,
  miniaturaDoVideo,
  percentual,
  situacaoDoTreinamento,
  tempo,
  tipoDoVideo,
} from '@/domain/treinamentos'
import {
  alterarTreinamento,
  carregarMeusTreinamentos,
  carregarTreinamentos,
  criarTreinamento,
  excluirTreinamento,
  guardarProgresso,
} from '@/services/treinamentosService'
import { dataBR, dataHora, hojeISO } from '@/utils/formato'
import { prepararCapa } from '@/utils/imagem'
import { pedirNovidades } from '@/components/AppShell/novidades'
import { erroParaPublicar, limparPerguntas, notaBR } from '@/domain/desempenho'
import { EditorDePerguntas, paraEditar } from '@/pages/Desempenho/Perguntas'
import Player from './Player'
import Questionario from './Questionario'
import { AcompanhamentoTrilhas, CardTrilha } from './Trilhas'
import './Treinamentos.css'

/* ============================================================
   TREINAMENTOS (atualizacao 67)

   /app/treinamentos (Seu espaco): os videos de cada um — nao iniciou,
   assistindo (com quanto ja foi) e concluido. O site acompanha ate
   onde a pessoa assistiu no YouTube, no Vimeo e no arquivo de video;
   o link de fora (SharePoint, Drive) abre numa aba e a pessoa marca
   "Concluí".

   /app/treinamentos/acompanhamento (`gerenciar_treinamentos`, a
   Excelencia): cadastrar o video (com a thumbnail, atualizacao 72) e
   quem deve assistir; o "Ver estatisticas" de cada um mostra, com nome e
   foto, quem concluiu, quem esta assistindo e quem nao iniciou.

   As TRILHAS (atualizacao 94, Trilhas.jsx) juntam varios na ordem. O
   treinamento que esta numa trilha da pessoa aparece dentro dela, e nao
   de novo na lista. O questionario (Questionario.jsx) vem depois do video.
   ============================================================ */

const Mais = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M12 5v14M5 12h14" />
  </svg>
)

function Situacao({ progresso }) {
  const situacao = situacaoDoTreinamento(progresso)
  const pct = percentual(progresso)
  return (
    <span className="tr__situacao" data-situacao={situacao}>
      {situacao === 'assistindo' && progresso.assistidoEm ? 'Falta o questionário' : ROTULO_DA_SITUACAO[situacao]}
      {situacao === 'assistindo' && !progresso.assistidoEm && pct > 0 ? ` · ${pct}%` : ''}
    </span>
  )
}

function Barra({ progresso }) {
  return (
    <span className="tr__barra" aria-hidden="true">
      <span style={{ width: `${percentual(progresso)}%` }} data-situacao={situacaoDoTreinamento(progresso)} />
    </span>
  )
}

const atrasado = (t, progresso) => Boolean(t.prazo) && !progresso?.concluidoEm && t.prazo < hojeISO()

export default function Treinamentos({ acompanhamento = false }) {
  const { pode } = useDados()
  const podeGerenciar = pode('gerenciar_treinamentos')

  return (
    <AppShell>
      <section className={acompanhamento ? 'tr tr--lista' : 'tr'}>
        <header className="tr__topo">
          <div>
            <h1 className="tela__titulo">Treinamentos</h1>
          </div>
          {podeGerenciar && (
            <nav className="tr__abas" aria-label="Treinamentos">
              <NavLink end to="/app/treinamentos" className={({ isActive }) => `chip ${isActive ? 'is-atual' : ''}`.trim()}>
                Meus treinamentos
              </NavLink>
              <NavLink
                to="/app/treinamentos/acompanhamento"
                className={({ isActive }) => `chip ${isActive ? 'is-atual' : ''}`.trim()}
              >
                Acompanhamento
              </NavLink>
            </nav>
          )}
        </header>
        {acompanhamento ? <Acompanhamento /> : <MeusTreinamentos />}
      </section>
    </AppShell>
  )
}

/* ------------------------------------------------------------
   Os meus
   ------------------------------------------------------------ */

function MeusTreinamentos() {
  const [lista, setLista] = useState(null)
  const [trilhas, setTrilhas] = useState([])
  const [erro, setErro] = useState('')
  const [assistindo, setAssistindo] = useState(null)
  /* os ja concluidos: concluir um novo apaga o numero vermelho da aba na hora */
  const concluidos = useRef(new Set())

  const ler = useCallback(async () => {
    try {
      const meus = await carregarMeusTreinamentos()
      concluidos.current = new Set(meus.treinamentos.filter((t) => t.progresso?.concluidoEm).map((t) => t.id))
      setLista(meus.treinamentos)
      setTrilhas(meus.trilhas)
      setErro('')
    } catch (e) {
      setErro(e.message)
      setLista((atual) => atual ?? [])
    }
  }, [])

  useEffect(() => {
    ler()
  }, [ler])

  const mudarProgresso = useCallback(
    (id, progresso) => {
      if (!progresso) return
      setLista((atual) => (atual ?? []).map((t) => (t.id === id ? { ...t, progresso } : t)))
      if (progresso.concluidoEm && !concluidos.current.has(id)) {
        concluidos.current.add(id)
        pedirNovidades()
        /* o proximo da trilha pode ter aberto: quem sabe e o servidor */
        ler()
      }
    },
    [ler],
  )

  const porId = useMemo(() => new Map((lista ?? []).map((t) => [t.id, t])), [lista])
  /* o que esta numa trilha aparece dentro dela */
  const soltos = (lista ?? []).filter((t) => !t.trilhas?.length)
  const pendentes = soltos.filter((t) => !t.progresso?.concluidoEm)
  const feitos = soltos.filter((t) => t.progresso?.concluidoEm)
  const aberto = assistindo ? (porId.get(assistindo) ?? null) : null
  const ordenadas = trilhas.toSorted((a, b) => a.concluida - b.concluida)

  /* o que vem depois do que acabou, na mesma trilha */
  const proximo = useMemo(() => {
    if (!aberto?.progresso?.concluidoEm) return null
    const trilha = trilhas.find((r) => !r.concluida && r.itens.some((i) => i.treinamentoId === aberto.id))
    const item = trilha?.itens.find((i) => i.treinamentoId !== aberto.id && ['pendente', 'disponivel'].includes(i.situacao))
    return item ? (porId.get(item.treinamentoId) ?? null) : null
  }, [aberto, trilhas, porId])

  if (lista === null) return <p className="tr__vazio">Carregando...</p>

  return (
    <>
      {erro && <p className="tr__erro">{erro}</p>}
      {lista.length === 0 && !erro && <p className="tr__vazio">Nenhum treinamento para você agora.</p>}

      {ordenadas.length > 0 && (
        <>
          <h2 className="tr__secao">Trilhas ({ordenadas.length})</h2>
          <ul className="tr__trilhas">
            {ordenadas.map((r) => (
              <CardTrilha key={r.id} trilha={r} titulos={porId} aoAbrir={setAssistindo} />
            ))}
          </ul>
        </>
      )}

      {pendentes.length > 0 && (
        <>
          <h2 className="tr__secao">Pendentes ({pendentes.length})</h2>
          <ul className="tr__grade">
            {pendentes.map((t) => (
              <CardMeu key={t.id} treinamento={t} aoAbrir={() => setAssistindo(t.id)} />
            ))}
          </ul>
        </>
      )}
      {feitos.length > 0 && (
        <>
          <h2 className="tr__secao">Concluídos ({feitos.length})</h2>
          <ul className="tr__grade">
            {feitos.map((t) => (
              <CardMeu key={t.id} treinamento={t} aoAbrir={() => setAssistindo(t.id)} />
            ))}
          </ul>
        </>
      )}

      <ModalAssistir
        treinamento={aberto}
        proximo={proximo}
        aoAbrir={setAssistindo}
        aoFechar={() => setAssistindo(null)}
        aoProgresso={(p) => aberto && mudarProgresso(aberto.id, p)}
      />
    </>
  )
}

/**
 * A capa do cartao: a thumbnail escolhida (`miniatura`) ou, sem ela, a
 * miniatura do video no YouTube; sem nenhuma, o fundo com o "play".
 */
function Capa({ url, miniatura = null, pequena = false }) {
  const [falhou, setFalhou] = useState(false)
  const imagem = miniatura || miniaturaDoVideo(url)
  const semVideo = tipoDoVideo(url).tipo === 'nenhum' && !miniatura
  useEffect(() => setFalhou(false), [imagem])
  return (
    <span className={`trcapa ${pequena ? 'trcapa--pequena' : ''}`.trim()} aria-hidden="true">
      {imagem && !falhou ? (
        <img src={imagem} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFalhou(true)} />
      ) : (
        <span className="trcapa__vazia">{semVideo && !pequena ? 'Vídeo em breve' : ''}</span>
      )}
      {!semVideo && (
        <span className="trcapa__play">
          <svg viewBox="0 0 24 24" width={pequena ? 12 : 18} height={pequena ? 12 : 18} fill="currentColor">
            <path d="M8 5.5v13l11-6.5-11-6.5Z" />
          </svg>
        </span>
      )}
    </span>
  )
}

function CardMeu({ treinamento: t, aoAbrir }) {
  return (
    <li>
      <button type="button" className="trcard" onClick={aoAbrir}>
        <Capa url={t.videoUrl} miniatura={t.miniatura} />
        <span className="trcard__topo">
          <strong>{t.titulo}</strong>
          <Situacao progresso={t.progresso} />
        </span>
        {t.descricao && <span className="trcard__desc">{t.descricao}</span>}
        <Barra progresso={t.progresso} />
        <span className="trcard__base">
          {t.prazo ? (
            <span className={atrasado(t, t.progresso) ? 'is-atrasado' : ''}>
              {atrasado(t, t.progresso) ? 'Atrasado · ' : ''}até {dataBR(t.prazo)}
            </span>
          ) : (
            <span>sem prazo</span>
          )}
          {t.progresso?.concluidoEm && <span>concluído {dataHora(t.progresso.concluidoEm)}</span>}
        </span>
      </button>
    </li>
  )
}

function ModalAssistir({ treinamento: t, proximo, aoAbrir, aoFechar, aoProgresso }) {
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  if (!t) return null
  const video = tipoDoVideo(t.videoUrl)

  /* o link de fora: abrir ja conta como "assistindo"; o "Concluí" fecha */
  const abrirLink = () => {
    window.open(t.videoUrl, '_blank', 'noopener,noreferrer')
    if (!t.progresso) guardarProgresso(t.id, { assistidoSeg: 0 }).then(aoProgresso).catch(() => {})
  }
  const concluir = async () => {
    setOcupado(true)
    setErro('')
    try {
      aoProgresso(await guardarProgresso(t.id, { assistidoSeg: 0, concluir: true }))
    } catch (e) {
      setErro(e.message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <Modal aberto={Boolean(t)} aoFechar={aoFechar} titulo={t.titulo} subtitulo={t.prazo ? `Até ${dataBR(t.prazo)}` : undefined} largura={860}>
      <div className="tr__assistir">
        {video.tipo === 'nenhum' && (
          <p className="tr__aviso">O vídeo deste treinamento ainda não foi cadastrado. Você será avisado quando estiver disponível.</p>
        )}
        {['youtube', 'vimeo', 'arquivo'].includes(video.tipo) && (
          <Player key={t.id} treinamento={t} progresso={t.progresso} aoProgresso={aoProgresso} />
        )}
        {video.tipo === 'link' && (
          <div className="tr__link">
            <p>Este vídeo abre fora do Atmosfera. Assista até o fim e marque “Concluí”.</p>
            <div className="tr__link-acoes">
              <Button variant="ghost" onClick={abrirLink}>
                Abrir o vídeo
              </Button>
              {!t.progresso?.concluidoEm && !t.progresso?.assistidoEm && (
                <Button onClick={concluir} loading={ocupado}>
                  Concluí
                </Button>
              )}
            </div>
          </div>
        )}
        <div className="tr__andamento">
          <Situacao progresso={t.progresso} />
          <Barra progresso={t.progresso} />
          {t.progresso?.duracaoSeg && !t.progresso.concluidoEm && (
            <span className="tr__tempo">
              {tempo(t.progresso.assistidoSeg)} de {tempo(t.progresso.duracaoSeg)}
            </span>
          )}
        </div>
        {t.descricao && <p className="tr__descricao">{t.descricao}</p>}
        {erro && <p className="tr__erro">{erro}</p>}
        {t.questionario > 0 &&
          (t.progresso?.assistidoEm || t.progresso?.concluidoEm ? (
            <Questionario key={`q${t.id}`} treinamento={t} aoProgresso={aoProgresso} />
          ) : (
            <p className="tr__nota">
              Depois do vídeo há um questionário com {t.questionario} {t.questionario === 1 ? 'pergunta' : 'perguntas'}.
            </p>
          ))}
        {proximo && (
          <div className="tr__proximo">
            <span>Próximo da trilha</span>
            <Button onClick={() => aoAbrir(proximo.id)}>{proximo.titulo}</Button>
          </div>
        )}
      </div>
    </Modal>
  )
}

/* ------------------------------------------------------------
   O acompanhamento
   ------------------------------------------------------------ */

const PUBLICOS = [
  { valor: 'todos', rotulo: 'Toda a equipe' },
  { valor: 'setores', rotulo: 'Setores' },
  { valor: 'pessoas', rotulo: 'Pessoas' },
  { valor: 'trilha', rotulo: 'Só pelas trilhas' },
]

function Acompanhamento() {
  const { cargoPorChave } = useDados()
  const [lista, setLista] = useState(null)
  const [erro, setErro] = useState('')
  const [editando, setEditando] = useState(null)
  /* o treinamento das estatisticas abertas (o id: os numeros seguem a lista) */
  const [vendo, setVendo] = useState(null)
  /* ?ver=trilhas: a outra lista desta tela */
  const [busca, setBusca] = useSearchParams()
  const nasTrilhas = busca.get('ver') === 'trilhas'

  const ler = useCallback(async () => {
    try {
      setLista(await carregarTreinamentos())
      setErro('')
    } catch (e) {
      setErro(e.message)
      setLista((atual) => atual ?? [])
    }
  }, [])

  useEffect(() => {
    ler()
  }, [ler])

  const publicoDe = (t) =>
    t.publico === 'setores'
      ? t.setores.map((c) => cargoPorChave(c)?.nome ?? c).join(', ')
      : t.publico === 'pessoas'
        ? `${t.pessoas.length} pessoa${t.pessoas.length === 1 ? '' : 's'}`
        : t.publico === 'trilha'
          ? 'Só pelas trilhas'
          : 'Toda a equipe'

  /* abre as estatisticas e ja busca o progresso de agora */
  const verEstatisticas = (id) => {
    setVendo(id)
    ler()
  }

  useAcoesDoMais([lista !== null && !nasTrilhas && { id: 'treinamento', rotulo: 'Novo treinamento', aoClicar: () => setEditando({}) }])

  if (lista === null) return <p className="tr__vazio">Carregando...</p>
  const estatisticas = vendo ? lista.find((t) => t.id === vendo) ?? null : null
  const partes = (
    <div className="tr__abas" role="group" aria-label="O que acompanhar">
      {[
        ['', 'Treinamentos'],
        ['trilhas', 'Trilhas'],
      ].map(([id, rotulo]) => (
        <button
          key={id}
          type="button"
          className={`chip ${nasTrilhas === Boolean(id) ? 'is-atual' : ''}`.trim()}
          aria-pressed={nasTrilhas === Boolean(id)}
          onClick={() => setBusca(id ? { ver: id } : {}, { replace: true })}
        >
          {rotulo}
        </button>
      ))}
    </div>
  )
  if (nasTrilhas) {
    return (
      <>
        {erro && <p className="tr__erro">{erro}</p>}
        <AcompanhamentoTrilhas treinamentos={lista} partes={partes} />
      </>
    )
  }

  return (
    <>
      <div className="tr__barra-acoes">
        {partes}
        <Button onClick={() => setEditando({})}>
          <Mais /> Novo treinamento
        </Button>
      </div>
      {erro && <p className="tr__erro">{erro}</p>}
      {lista.length === 0 && !erro && <p className="tr__vazio">Nenhum treinamento cadastrado.</p>}

      <ul className="tr__lista">
        {lista.map((t) => {
          const contagem = { nao_iniciou: 0, assistindo: 0, concluido: 0 }
          t.participantes.forEach((p) => {
            contagem[situacaoDoTreinamento(p.progresso)] += 1
          })
          const video = tipoDoVideo(t.videoUrl)
          return (
            <li key={t.id} className={`tracomp ${t.ativo ? '' : 'is-inativo'}`.trim()}>
              <div className="tracomp__topo">
                <Capa url={t.videoUrl} miniatura={t.miniatura} pequena />
                <button
                  type="button"
                  className="tracomp__titulo"
                  onClick={() => verEstatisticas(t.id)}
                  title="Ver estatísticas"
                >
                  <strong>{t.titulo}</strong>
                  <span>
                    {publicoDe(t)}
                    {t.prazo ? ` · até ${dataBR(t.prazo)}` : ''}
                    {video.tipo === 'nenhum' ? ' · sem vídeo ainda' : video.tipo === 'link' ? ' · link de fora (a pessoa marca)' : ''}
                    {t.questionario ? ` · questionário (${t.questionario})` : ''}
                    {t.ativo ? '' : ' · desativado'}
                  </span>
                </button>
                <div className="tracomp__contagem">
                  <span className="tr__situacao" data-situacao="nao_iniciou">
                    {contagem.nao_iniciou} não iniciou
                  </span>
                  <span className="tr__situacao" data-situacao="assistindo">
                    {contagem.assistindo} assistindo
                  </span>
                  <span className="tr__situacao" data-situacao="concluido">
                    {contagem.concluido} concluído{contagem.concluido === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="tracomp__acoes">
                  <Button variant="ghost" onClick={() => verEstatisticas(t.id)}>
                    <Grafico /> Ver estatísticas
                  </Button>
                  <Button variant="ghost" onClick={() => setEditando(t)}>
                    Editar
                  </Button>
                </div>
              </div>
            </li>
          )
        })}
      </ul>

      <ModalTreinamento treinamento={editando} aoFechar={() => setEditando(null)} aoSalvar={ler} />
      <ModalEstatisticas treinamento={estatisticas} aoFechar={() => setVendo(null)} />
    </>
  )
}

const Grafico = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M4 20h16M7 16v-5M12 16V6M17 16v-8" />
  </svg>
)

/* as tres turmas das estatisticas, na ordem em que aparecem */
const GRUPOS = [
  { situacao: 'concluido', titulo: 'Concluíram', vazio: 'Ninguém concluiu ainda.' },
  { situacao: 'assistindo', titulo: 'Assistindo', vazio: 'Ninguém está no meio do vídeo.' },
  { situacao: 'nao_iniciou', titulo: 'Não iniciaram', vazio: 'Todo mundo já começou.' },
]

/* busca sem acento e sem caixa: "joao" acha "João" */
const semAcento = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/**
 * Quem deve assistir o treinamento, em tres colunas — concluiram,
 * assistindo e nao iniciaram —, cada pessoa com a foto e o nome, e o
 * resumo em cima (quantos, a porcentagem e os atrasados).
 */
function ModalEstatisticas({ treinamento: t, aoFechar }) {
  const { pessoaPorId, cargoPorChave } = useDados()
  const [busca, setBusca] = useState('')
  useEffect(() => setBusca(''), [t?.id])
  if (!t) return null

  const total = t.participantes.length
  const termo = semAcento(busca.trim())
  const grupos = GRUPOS.map((g) => {
    const pessoas = t.participantes
      .filter((p) => situacaoDoTreinamento(p.progresso) === g.situacao)
      .map((p) => ({ ...p, pessoa: pessoaPorId(p.usuarioId) }))
      .sort((a, b) => String(a.pessoa?.nome ?? '').localeCompare(String(b.pessoa?.nome ?? ''), 'pt-BR'))
    return { ...g, pessoas, visiveis: termo ? pessoas.filter((p) => semAcento(p.pessoa?.nome).includes(termo)) : pessoas }
  })
  const quantos = Object.fromEntries(grupos.map((g) => [g.situacao, g.pessoas.length]))
  const porcento = (n) => (total ? Math.round((n * 100) / total) : 0)
  const atrasados = t.participantes.filter((p) => atrasado(t, p.progresso)).length

  const detalhe = (situacao, progresso) => {
    const nota = progresso?.nota === null || progresso?.nota === undefined ? '' : `nota ${notaBR(progresso.nota)}`
    if (situacao === 'concluido') return [`concluiu ${dataHora(progresso.concluidoEm)}`, nota].filter(Boolean).join(' · ')
    const tarde = atrasado(t, progresso) ? 'atrasado' : ''
    if (situacao === 'assistindo') {
      return [progresso?.assistidoEm ? 'falta o questionário' : `${percentual(progresso)}%`, nota, progresso?.ultimoEm ? `visto ${dataHora(progresso.ultimoEm)}` : '', tarde]
        .filter(Boolean)
        .join(' · ')
    }
    return tarde
  }

  return (
    <Modal aberto aoFechar={aoFechar} titulo="Estatísticas" subtitulo={t.titulo} largura={960}>
      <div className="trstat">
        {total === 0 ? (
          <p className="tr__vazio">Ninguém deve assistir este treinamento.</p>
        ) : (
          <>
            <div className="trstat__resumo">
              <div className="trstat__numeros">
                <span>
                  <strong>{total}</strong> {total === 1 ? 'pessoa deve' : 'pessoas devem'} assistir
                </span>
                <span>
                  <strong>{porcento(quantos.concluido)}%</strong> concluíram
                </span>
                {atrasados > 0 && (
                  <span className="is-atrasado">
                    <strong>{atrasados}</strong> {atrasados === 1 ? 'atrasado' : 'atrasados'}
                  </span>
                )}
                {t.prazo && <span>prazo {dataBR(t.prazo)}</span>}
              </div>
              <span
                className="trstat__barra"
                role="img"
                aria-label={grupos.map((g) => `${g.pessoas.length} ${g.titulo.toLowerCase()}`).join(', ')}
              >
                {grupos.map(
                  (g) =>
                    g.pessoas.length > 0 && (
                      <span key={g.situacao} data-situacao={g.situacao} style={{ flexGrow: g.pessoas.length }} />
                    ),
                )}
              </span>
            </div>

            {total > 8 && (
              <input
                className="trform__busca"
                placeholder="Buscar pessoa..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                aria-label="Buscar pessoa"
              />
            )}

            <div className="trstat__grupos">
              {grupos.map((g) => (
                <section key={g.situacao} className="trstat__grupo" data-situacao={g.situacao}>
                  <h3 className="trstat__titulo">
                    <span className="trstat__ponto" aria-hidden="true" />
                    {g.titulo}
                    <em>
                      {g.pessoas.length} · {porcento(g.pessoas.length)}%
                    </em>
                  </h3>
                  {g.visiveis.length === 0 ? (
                    <p className="trstat__vazio">{termo && g.pessoas.length > 0 ? 'Ninguém com esse nome aqui.' : g.vazio}</p>
                  ) : (
                    <ul className="trstat__lista">
                      {g.visiveis.map(({ usuarioId, progresso, pessoa }) => (
                        <li key={usuarioId} className="trstat__pessoa">
                          <Avatar nome={pessoa?.nome ?? '?'} foto={pessoa?.foto} tamanho={34} />
                          <span className="trstat__nome">
                            <strong>{pessoa?.nome ?? 'Pessoa'}</strong>
                            <em>{cargoPorChave(pessoa?.cargo)?.nome ?? ''}</em>
                            {detalhe(g.situacao, progresso) && (
                              <span className={atrasado(t, progresso) ? 'is-atrasado' : ''}>{detalhe(g.situacao, progresso)}</span>
                            )}
                          </span>
                          {g.situacao === 'assistindo' && <Barra progresso={progresso} />}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

/**
 * A thumbnail do treinamento, logo abaixo do link: escolher um arquivo,
 * colar (Ctrl+V) ou arrastar uma imagem. Ela sai cortada em 16:9 e
 * reduzida (prepararCapa); `capa` e o que aparece agora — a data URL nova
 * ou o endereco da que ja esta gravada.
 */
function CampoCapa({ url, capa, doYoutube, aoEscolher, aoTirar }) {
  const entrada = useRef(null)
  const [erro, setErro] = useState('')
  const [lendo, setLendo] = useState(false)
  const [arrastando, setArrastando] = useState(false)

  const usar = useCallback(
    async (arquivo) => {
      if (!arquivo) return
      setErro('')
      setLendo(true)
      try {
        aoEscolher(await prepararCapa(arquivo))
      } catch (e) {
        setErro(e.message)
      } finally {
        setLendo(false)
      }
    },
    [aoEscolher],
  )

  /* Ctrl+V com uma imagem copiada (print, imagem do navegador) com o
     formulario aberto; colar texto nos campos continua normal */
  useEffect(() => {
    const colar = (evento) => {
      const arquivo = [...(evento.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'))
      if (!arquivo) return
      evento.preventDefault()
      usar(arquivo)
    }
    document.addEventListener('paste', colar)
    return () => document.removeEventListener('paste', colar)
  }, [usar])

  const temArquivo = (evento) => [...(evento.dataTransfer?.types ?? [])].includes('Files')

  return (
    <div
      className={`trcapaform ${arrastando ? 'is-arrastando' : ''}`.trim()}
      onDragOver={(e) => {
        if (!temArquivo(e)) return
        e.preventDefault()
        setArrastando(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setArrastando(false)
      }}
      onDrop={(e) => {
        if (!temArquivo(e)) return
        e.preventDefault()
        setArrastando(false)
        usar([...e.dataTransfer.files].find((f) => f.type.startsWith('image/')) ?? e.dataTransfer.files[0])
      }}
    >
      <span className="trcapaform__previa">
        <Capa url={url} miniatura={capa} />
      </span>
      <div className="trcapaform__lado">
        <span className="trcapaform__rotulo">Thumbnail</span>
        {/* com o link do YouTube e sem thumbnail, nenhuma frase: a previa
            ja mostra a imagem do proprio video */}
        {(capa || !doYoutube) && (
          <p className="tr__nota">
            {capa
              ? 'A capa do treinamento nos cartões e no aviso do Teams.'
              : 'Sem thumbnail, o cartão do treinamento fica sem imagem.'}
          </p>
        )}
        <div className="trcapaform__acoes">
          <Button variant="ghost" onClick={() => entrada.current?.click()} loading={lendo}>
            <Imagem /> {capa ? 'Trocar thumbnail' : 'Inserir thumbnail'}
          </Button>
          {capa && (
            <Button variant="ghost" onClick={aoTirar}>
              Tirar
            </Button>
          )}
        </div>
        {erro && <p className="tr__erro">{erro}</p>}
      </div>
      <input
        ref={entrada}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
        hidden
        onChange={(e) => {
          usar(e.target.files?.[0])
          e.target.value = ''
        }}
      />
    </div>
  )
}

const Imagem = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <circle cx="9" cy="10" r="2" />
    <path d="m21 16-5-5-9 9" />
  </svg>
)

const VAZIO = { titulo: '', descricao: '', videoUrl: '', publico: 'todos', setores: [], pessoas: [], prazo: '', ativo: true, perguntas: [], notaMinima: '7' }

function ModalTreinamento({ treinamento, aoFechar, aoSalvar }) {
  const { cargos, equipe } = useDados()
  const [form, setForm] = useState(VAZIO)
  const [busca, setBusca] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [apagando, setApagando] = useState(false)
  /* a thumbnail: undefined = a de agora fica; '' = tirar; data URL = a nova */
  const [novaCapa, setNovaCapa] = useState(undefined)
  const editando = Boolean(treinamento?.id)
  const capa = novaCapa === undefined ? (treinamento?.miniatura ?? null) : novaCapa || null

  useEffect(() => {
    if (!treinamento) return
    setForm(
      treinamento.id
        ? {
            ...VAZIO,
            ...treinamento,
            prazo: treinamento.prazo ?? '',
            setores: [...(treinamento.setores ?? [])],
            pessoas: [...(treinamento.pessoas ?? [])],
            perguntas: (treinamento.perguntas ?? []).map(paraEditar),
            notaMinima: String(treinamento.notaMinima ?? 7).replace('.', ','),
          }
        : VAZIO,
    )
    setBusca('')
    setErro('')
    setNovaCapa(undefined)
  }, [treinamento])

  const ativos = useMemo(
    () => equipe.filter((p) => p.ativo !== false).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [equipe],
  )
  const achados = ativos.filter((p) => !busca.trim() || p.nome.toLowerCase().includes(busca.trim().toLowerCase()))
  const video = tipoDoVideo(form.videoUrl)

  const mudar = (campo, valor) => {
    setForm((atual) => ({ ...atual, [campo]: valor }))
    setErro('')
  }
  const alternar = (campo, valor) =>
    mudar(campo, form[campo].includes(valor) ? form[campo].filter((v) => v !== valor) : [...form[campo], valor])

  const salvar = async () => {
    const perguntas = limparPerguntas(form.perguntas)
    const falta = perguntas.length ? erroParaPublicar(perguntas) : ''
    if (falta) return setErro(`Questionário — ${falta}`)
    setSalvando(true)
    setErro('')
    const campos = {
      titulo: form.titulo,
      descricao: form.descricao,
      videoUrl: form.videoUrl.trim(),
      publico: form.publico,
      setores: form.setores,
      pessoas: form.pessoas,
      prazo: form.prazo || null,
      ativo: form.ativo,
      /* so manda o questionario quando ha um, ou quando havia (tirar) */
      ...(perguntas.length || treinamento?.questionario ? { perguntas, notaMinima: Number(form.notaMinima.replace(',', '.')) } : {}),
      /* a thumbnail so vai quando mudou */
      ...(novaCapa !== undefined ? { miniatura: novaCapa || null } : {}),
    }
    try {
      if (editando) await alterarTreinamento(treinamento.id, campos)
      else await criarTreinamento(campos)
      await aoSalvar()
      aoFechar()
    } catch (e) {
      setErro(e.message)
    } finally {
      setSalvando(false)
    }
  }

  const apagar = async () => {
    await excluirTreinamento(treinamento.id)
    await aoSalvar()
    aoFechar()
  }

  return (
    <>
      <Modal
        aberto={Boolean(treinamento)}
        aoFechar={aoFechar}
        titulo={editando ? 'Editar treinamento' : 'Novo treinamento'}
        largura={720}
      >
        <div className="trform">
          <CampoTexto rotulo="Título" value={form.titulo} onChange={(e) => mudar('titulo', e.target.value)} maxLength={150} largo />
          <CampoArea
            rotulo="Descrição"
            value={form.descricao}
            onChange={(e) => mudar('descricao', e.target.value)}
            maxLength={2000}
            linhas={2}
            largo
          />
          <CampoTexto
            rotulo="Link do vídeo"
            value={form.videoUrl}
            onChange={(e) => mudar('videoUrl', e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            maxLength={600}
            largo
            dica={
              video.tipo === 'nenhum'
                ? undefined
                : video.tipo === 'link'
                  ? 'Link de fora (SharePoint, Drive...): abre numa aba e a pessoa marca “Concluí” — o site não acompanha o vídeo.'
                  : `${video.tipo === 'youtube' ? 'YouTube' : video.tipo === 'vimeo' ? 'Vimeo' : 'Arquivo de vídeo'}: o site acompanha até onde cada um assistiu.`
            }
          />
          {(video.tipo !== 'nenhum' || capa) && (
            <CampoCapa
              url={form.videoUrl}
              capa={capa}
              doYoutube={video.tipo === 'youtube'}
              aoEscolher={setNovaCapa}
              aoTirar={() => setNovaCapa('')}
            />
          )}
          {/* quem assiste e o prazo na mesma linha (o prazo ocupava uma linha sozinho) */}
          <div className="trform__linha trform__linha--publico">
            <CampoPastilhas
              rotulo="Quem deve assistir"
              valor={form.publico}
              aoMudar={(v) => mudar('publico', v)}
              opcoes={PUBLICOS}
            />
            <div className="trform__prazo">
              <CampoData rotulo="Prazo" valor={form.prazo} aoMudar={(v) => mudar('prazo', v ?? '')} vazio="Sem prazo" />
              {form.prazo && (
                <button type="button" className="trform__limpar" onClick={() => mudar('prazo', '')}>
                  Tirar prazo
                </button>
              )}
            </div>
          </div>
          {form.publico === 'setores' && (
            <div className="trform__escolhas">
              {cargos.map((c) => (
                <button
                  key={c.chave}
                  type="button"
                  className={`chip ${form.setores.includes(c.chave) ? 'is-atual' : ''}`.trim()}
                  onClick={() => alternar('setores', c.chave)}
                >
                  {c.nome}
                </button>
              ))}
            </div>
          )}
          {form.publico === 'pessoas' && (
            <div className="trform__pessoas">
              <input
                className="trform__busca"
                placeholder="Buscar pessoa..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                aria-label="Buscar pessoa"
              />
              <p className="trform__conta">
                {form.pessoas.length} escolhida{form.pessoas.length === 1 ? '' : 's'}
              </p>
              <ul>
                {achados.map((p) => (
                  <li key={p.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={form.pessoas.includes(String(p.id))}
                        onChange={() => alternar('pessoas', String(p.id))}
                      />
                      <Avatar nome={p.nome} foto={p.foto} tamanho={22} />
                      {p.nome}
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <details className="tr__montar-prova" open={form.perguntas.length > 0 || undefined}>
            <summary>Questionário depois do vídeo{form.perguntas.length ? ` (${form.perguntas.length})` : ' (opcional)'}</summary>
            <p className="tr__nota">Com perguntas, o treinamento só conclui quando a pessoa tira a nota mínima.</p>
            {form.perguntas.length > 0 && (
              <CampoTexto
                rotulo="Nota mínima (0 a 10)"
                inputMode="decimal"
                value={form.notaMinima}
                onChange={(e) => mudar('notaMinima', e.target.value.replace(/[^\d.,]/g, '').slice(0, 4))}
              />
            )}
            <EditorDePerguntas perguntas={form.perguntas} aoMudar={(v) => mudar('perguntas', v)} minimo={0} />
          </details>

          {editando && (
            <label className="trform__ativo">
              <input type="checkbox" checked={form.ativo} onChange={(e) => mudar('ativo', e.target.checked)} />
              Ativo (desmarcado, sai da lista de todos)
            </label>
          )}
          {erro && <p className="tr__erro">{erro}</p>}
          <footer className="trform__acoes">
            {editando && (
              <Button variant="ghost" onClick={() => setApagando(true)}>
                Excluir
              </Button>
            )}
            <span className="trform__espaco" />
            <Button variant="ghost" onClick={aoFechar}>
              Cancelar
            </Button>
            <Button onClick={salvar} loading={salvando}>
              Salvar
            </Button>
          </footer>
        </div>
      </Modal>
      <Confirma
        aberto={apagando}
        nivel={1}
        titulo="Excluir este treinamento?"
        mensagem="O treinamento e o progresso de cada pessoa saem, e não dá para desfazer."
        rotuloConfirmar="Excluir"
        aoConfirmar={apagar}
        aoFechar={() => setApagando(false)}
      />
    </>
  )
}
