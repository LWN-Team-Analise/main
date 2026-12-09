import { useCallback, useEffect, useMemo, useState } from 'react'
import { NavLink } from 'react-router-dom'
import AppShell from '@/components/AppShell/AppShell'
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
import Player from './Player'
import './Treinamentos.css'

/* ============================================================
   TREINAMENTOS (atualizacao 67)

   /app/treinamentos (Seu espaco): os videos de cada um — nao iniciou,
   assistindo (com quanto ja foi) e concluido. O site acompanha ate
   onde a pessoa assistiu no YouTube, no Vimeo e no arquivo de video;
   o link de fora (SharePoint, Drive) abre numa aba e a pessoa marca
   "Concluí".

   /app/treinamentos/acompanhamento (`gerenciar_treinamentos`, a
   Excelencia): cadastrar o video e quem deve assistir, e ver quem nao
   iniciou, quem esta assistindo e quem terminou.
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
      {ROTULO_DA_SITUACAO[situacao]}
      {situacao === 'assistindo' && pct > 0 ? ` · ${pct}%` : ''}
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
      <section className="tr">
        <header className="tr__topo">
          <div>
            <h1 className="tela__titulo">Treinamentos</h1>
            <p className="tela__lead">
              {acompanhamento
                ? 'Cadastre os vídeos e acompanhe quem não iniciou, quem está assistindo e quem terminou.'
                : 'Os vídeos de treinamento que você precisa assistir.'}
            </p>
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
  const [erro, setErro] = useState('')
  const [assistindo, setAssistindo] = useState(null)

  useEffect(() => {
    carregarMeusTreinamentos()
      .then(setLista)
      .catch((e) => {
        setErro(e.message)
        setLista([])
      })
  }, [])

  const mudarProgresso = useCallback((id, progresso) => {
    if (!progresso) return
    setLista((atual) => (atual ?? []).map((t) => (t.id === id ? { ...t, progresso } : t)))
  }, [])

  const pendentes = (lista ?? []).filter((t) => !t.progresso?.concluidoEm)
  const feitos = (lista ?? []).filter((t) => t.progresso?.concluidoEm)
  const aberto = assistindo ? (lista ?? []).find((t) => t.id === assistindo) ?? null : null

  if (lista === null) return <p className="tr__vazio">Carregando...</p>

  return (
    <>
      {erro && <p className="tr__erro">{erro}</p>}
      {lista.length === 0 && !erro && <p className="tr__vazio">Nenhum treinamento para você agora.</p>}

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
        aoFechar={() => setAssistindo(null)}
        aoProgresso={(p) => aberto && mudarProgresso(aberto.id, p)}
      />
    </>
  )
}

/** A capa do cartao: a miniatura do video no YouTube; sem ela, o fundo com o "play". */
function Capa({ url, pequena = false }) {
  const [falhou, setFalhou] = useState(false)
  const imagem = miniaturaDoVideo(url)
  const semVideo = tipoDoVideo(url).tipo === 'nenhum'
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
        <Capa url={t.videoUrl} />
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

function ModalAssistir({ treinamento: t, aoFechar, aoProgresso }) {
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
              {!t.progresso?.concluidoEm && (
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
        {['youtube', 'vimeo', 'arquivo'].includes(video.tipo) && !t.progresso?.concluidoEm && (
          <p className="tr__nota">Assista sem pular: o treinamento conclui sozinho ao chegar perto do fim.</p>
        )}
        {t.descricao && <p className="tr__descricao">{t.descricao}</p>}
        {erro && <p className="tr__erro">{erro}</p>}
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
]

const ORDEM_DA_SITUACAO = { nao_iniciou: 0, assistindo: 1, concluido: 2 }

function Acompanhamento() {
  const { pessoaPorId, cargoPorChave } = useDados()
  const [lista, setLista] = useState(null)
  const [erro, setErro] = useState('')
  const [editando, setEditando] = useState(null)
  const [aberto, setAberto] = useState(null)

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
        : 'Toda a equipe'

  if (lista === null) return <p className="tr__vazio">Carregando...</p>

  return (
    <>
      <div className="tr__barra-acoes">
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
          const expandido = aberto === t.id
          const pessoas = [...t.participantes].sort(
            (a, b) =>
              ORDEM_DA_SITUACAO[situacaoDoTreinamento(a.progresso)] - ORDEM_DA_SITUACAO[situacaoDoTreinamento(b.progresso)] ||
              String(pessoaPorId(a.usuarioId)?.nome ?? '').localeCompare(String(pessoaPorId(b.usuarioId)?.nome ?? ''), 'pt-BR'),
          )
          const video = tipoDoVideo(t.videoUrl)
          return (
            <li key={t.id} className={`tracomp ${t.ativo ? '' : 'is-inativo'}`.trim()}>
              <div className="tracomp__topo">
                <Capa url={t.videoUrl} pequena />
                <button
                  type="button"
                  className="tracomp__titulo"
                  onClick={() => setAberto(expandido ? null : t.id)}
                  aria-expanded={expandido}
                >
                  <strong>{t.titulo}</strong>
                  <span>
                    {publicoDe(t)}
                    {t.prazo ? ` · até ${dataBR(t.prazo)}` : ''}
                    {video.tipo === 'nenhum' ? ' · sem vídeo ainda' : video.tipo === 'link' ? ' · link de fora (a pessoa marca)' : ''}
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
                <Button variant="ghost" onClick={() => setEditando(t)}>
                  Editar
                </Button>
              </div>
              {expandido && (
                <ul className="tracomp__pessoas">
                  {pessoas.length === 0 && <li className="tr__vazio">Ninguém deve assistir este treinamento.</li>}
                  {pessoas.map(({ usuarioId, progresso }) => {
                    const pessoa = pessoaPorId(usuarioId)
                    return (
                      <li key={usuarioId} className="tracomp__pessoa">
                        <Avatar nome={pessoa?.nome ?? '?'} foto={pessoa?.foto} tamanho={26} />
                        <span className="tracomp__nome">
                          {pessoa?.nome ?? 'Pessoa'}
                          <em>{cargoPorChave(pessoa?.cargo)?.nome ?? ''}</em>
                        </span>
                        <Barra progresso={progresso} />
                        <Situacao progresso={progresso} />
                        <span className="tracomp__quando">
                          {progresso?.concluidoEm
                            ? `concluiu ${dataHora(progresso.concluidoEm)}`
                            : progresso?.ultimoEm
                              ? `visto ${dataHora(progresso.ultimoEm)}`
                              : atrasado(t, progresso)
                                ? 'atrasado'
                                : '—'}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </li>
          )
        })}
      </ul>

      <ModalTreinamento treinamento={editando} aoFechar={() => setEditando(null)} aoSalvar={ler} />
    </>
  )
}

const VAZIO = { titulo: '', descricao: '', videoUrl: '', publico: 'todos', setores: [], pessoas: [], prazo: '', ativo: true }

function ModalTreinamento({ treinamento, aoFechar, aoSalvar }) {
  const { cargos, equipe } = useDados()
  const [form, setForm] = useState(VAZIO)
  const [busca, setBusca] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [apagando, setApagando] = useState(false)
  const editando = Boolean(treinamento?.id)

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
          }
        : VAZIO,
    )
    setBusca('')
    setErro('')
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
        largura={620}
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
          {video.tipo === 'youtube' && (
            <span className="trform__miniatura">
              <Capa url={form.videoUrl} />
            </span>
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
