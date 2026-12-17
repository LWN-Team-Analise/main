import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Check, Eye, Keyboard, Palette, Redo2, Send, Settings, Undo2 } from 'lucide-react'
import AppShell from '@/components/AppShell/AppShell'
import Confirma from '@/components/Confirma/Confirma'
import ModalEnviarFormulario from '@/components/FormularioCliente/ModalEnviarFormulario'
import ModalEnviarEquipe from '@/components/FormularioEquipe/ModalEnviarEquipe'
import PreviaDoFormulario from '@/components/FormularioEquipe/PreviaDoFormulario'
import { CORES, LIMITES, problemasDoFormulario } from '@/domain/formularioEquipe'
import useHistorico from '@/hooks/useHistorico'
import {
  carregarFormulario,
  carregarRespostas,
  duplicarFormulario,
  encerrarFormulario,
  excluirFormulario,
} from '@/services/formulariosService'
import { AreaDeTexto, BotaoDeImagem, Chave } from './CartaoPergunta'
import Enviados from './Enviados'
import QuadroPerguntas from './QuadroPerguntas'
import Respostas from './Respostas'
import useGravacao from './useGravacao'
import './EditorFormulario.css'

/* ============================================================
   /app/avaliacoes/formularios/:id — o formulario montado no site, para a
   equipe (atualizacao 75) ou para o cliente (atualizacao 80), com as abas do
   Forms: Perguntas (montar), Respostas (o resumo e cada uma) e Enviados
   (para quem foi e quem falta).

   O do cliente nao e anonimo (o link e de uma empresa) nem pede arquivo, e
   sai pelo mesmo pop-up dos outros formularios do cliente.

   Grava sozinho (useGravacao) e tem desfazer (useHistorico): Ctrl+Z,
   Ctrl+Y ou Ctrl+Shift+Z, Ctrl+S. As teclas das perguntas estao em
   QuadroPerguntas.jsx.
   ============================================================ */

const listaDe = (publico) => `/app/avaliacoes?formularios=${publico}`

/* o que o formulario do cliente nao pergunta */
const SEM_ARQUIVO = ['arquivo']
const TODOS_OS_TIPOS = []

const ESTADO = {
  salvo: 'Salvo',
  mudou: 'Salvando...',
  gravando: 'Salvando...',
  semRede: 'Sem conexão: tentando salvar',
  erro: 'Não salvou',
  conflito: 'Não salvou',
}

const ATALHOS = [
  ['Ctrl + Z', 'Desfazer'],
  ['Ctrl + Y ou Ctrl + Shift + Z', 'Refazer'],
  ['Ctrl + S', 'Salvar agora'],
  ['Ctrl + D', 'Duplicar'],
  ['Ctrl + C, X, V', 'Copiar, recortar e colar perguntas'],
  ['Ctrl + A', 'Selecionar todas'],
  ['Ctrl ou Shift + clique', 'Selecionar várias'],
  ['↑ ↓', 'Andar (com Shift, esticar a seleção)'],
  ['Alt + ↑ ↓', 'Mudar de lugar'],
  ['Enter', 'Abrir a pergunta; numa opção, criar outra'],
  ['Delete', 'Excluir'],
  ['Esc', 'Fechar a pergunta ou soltar a seleção'],
]

/** Um botao que abre um painel embaixo dele. */
function Painel({ rotulo, icone: Icone, soIcone = false, children }) {
  const [aberto, setAberto] = useState(false)
  const caixa = useRef(null)
  useEffect(() => {
    if (!aberto) return undefined
    const fora = (e) => !caixa.current?.contains(e.target) && setAberto(false)
    const esc = (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      setAberto(false)
    }
    document.addEventListener('pointerdown', fora)
    /* antes do ouvinte do quadro: o Esc fecha so o painel */
    window.addEventListener('keydown', esc, true)
    return () => {
      document.removeEventListener('pointerdown', fora)
      window.removeEventListener('keydown', esc, true)
    }
  }, [aberto])
  return (
    <div className={`ef-painel ${soIcone ? 'ef-painel--atalhos' : ''}`.trim()} ref={caixa}>
      <button type="button" className="ef-botao" aria-expanded={aberto} aria-label={rotulo} title={rotulo} onClick={() => setAberto((a) => !a)}>
        <Icone size={17} aria-hidden="true" />
        {!soIcone && <span>{rotulo}</span>}
      </button>
      {aberto && <div className="ef-painel__caixa">{children}</div>}
    </div>
  )
}

function PainelDeEstilo({ f, mudar, avisar }) {
  return (
    <Painel rotulo="Estilo" icone={Palette}>
      <h3>Cor</h3>
      <div className="ef-cores">
        {CORES.map((cor) => (
          <button
            key={cor}
            type="button"
            style={{ background: cor }}
            aria-label={`Cor ${cor}`}
            aria-pressed={f.cor === cor}
            onClick={() => mudar((d) => (d.cor === cor ? d : { ...d, cor }))}
          >
            {f.cor === cor && <Check size={16} aria-hidden="true" />}
          </button>
        ))}
        <label className="ef-cores__outra" title="Outra cor">
          <input type="color" value={f.cor} aria-label="Outra cor" onChange={(e) => {
            const cor = e.target.value
            mudar((d) => ({ ...d, cor }), 'cor')
          }} />
        </label>
      </div>
      <h3>Imagem do topo</h3>
      <div className="ef-linha">
        <BotaoDeImagem className="ef-botao" aoEscolher={(imagem) => mudar((d) => ({ ...d, imagem }))} aoFalhar={avisar}>
          {f.imagem ? 'Trocar' : 'Escolher imagem'}
        </BotaoDeImagem>
        {f.imagem && (
          <button type="button" className="ef-botao" onClick={() => mudar((d) => ({ ...d, imagem: null }))}>
            Tirar
          </button>
        )}
      </div>
    </Painel>
  )
}

function PainelDeAjustes({ f, mudar, doCliente, enviados, encerrado, aoEncerrar, aoDuplicar, aoExcluir }) {
  return (
    <Painel rotulo="Configurações" icone={Settings}>
      <Chave marcada={!encerrado} aoMudar={(v) => aoEncerrar(!v)}>
        Receber respostas
      </Chave>
      {!doCliente && (
        <>
          <Chave marcada={f.anonimo} disabled={enviados > 0} aoMudar={(v) => mudar((d) => ({ ...d, anonimo: v }))}>
            Respostas anônimas
          </Chave>
          <p className="ef-dica">
            {enviados > 0
              ? 'Depois de enviado, não muda. Duplique o formulário para mudar.'
              : 'No anônimo, o nome e a hora não são guardados com a resposta.'}
          </p>
        </>
      )}
      <label className="ef-campo-rotulado">
        Mensagem de agradecimento
        <AreaDeTexto
          className="ef-campo"
          valor={f.agradecimento}
          placeholder="Sua resposta foi enviada."
          maxLength={LIMITES.descricao}
          aoMudar={(v) => mudar((d) => ({ ...d, agradecimento: v }), 'agradecimento')}
        />
      </label>
      <div className="ef-linha ef-linha--fim">
        <button type="button" className="ef-botao" onClick={aoDuplicar}>
          Duplicar formulário
        </button>
        <button type="button" className="ef-botao ef-botao--perigo" onClick={aoExcluir}>
          Excluir
        </button>
      </div>
    </Painel>
  )
}

function Editor({ inicial, recarregar }) {
  const { id } = inicial
  const doCliente = inicial.publico === 'cliente'
  const lista = listaDe(inicial.publico)
  const navegar = useNavigate()
  const [params, setParams] = useSearchParams()
  const aba = ['respostas', 'enviados'].includes(params.get('aba')) ? params.get('aba') : 'perguntas'
  const irPara = (qual) => setParams(qual === 'perguntas' ? {} : { aba: qual }, { replace: true })

  const { valor: f, mudar, desfazer, refazer, podeDesfazer, podeRefazer } = useHistorico({
    titulo: inicial.titulo,
    descricao: inicial.descricao,
    imagem: inicial.imagem,
    cor: inicial.cor,
    agradecimento: inicial.agradecimento,
    anonimo: inicial.anonimo,
    perguntas: inicial.perguntas,
  })
  const { estado, erro, gravar } = useGravacao(id, f, inicial.atualizadoEm)

  const [encerradoEm, setEncerradoEm] = useState(inicial.encerradoEm)
  const [lidas, setLidas] = useState(null)
  const [falha, setFalha] = useState('')
  const [previa, setPrevia] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [excluindo, setExcluindo] = useState(false)
  const [saindo, setSaindo] = useState(false)
  const [conferindo, setConferindo] = useState(false)
  const [focar, setFocar] = useState(null)
  const [recado, setRecado] = useState('')

  const avisar = useCallback((texto) => setRecado(texto), [])
  useEffect(() => {
    if (!recado) return undefined
    const t = setTimeout(() => setRecado(''), 7000)
    return () => clearTimeout(t)
  }, [recado])

  const lerRespostas = useCallback(async () => {
    try {
      setLidas(await carregarRespostas(id))
      setFalha('')
    } catch (e) {
      setFalha(e.message)
    }
  }, [id])

  /* ao abrir, ao trocar de aba e ao voltar para a janela */
  useEffect(() => {
    lerRespostas()
    const voltou = () => document.visibilityState === 'visible' && lerRespostas()
    document.addEventListener('visibilitychange', voltou)
    return () => document.removeEventListener('visibilitychange', voltou)
  }, [lerRespostas, aba])

  const faltas = useMemo(() => (conferindo ? problemasDoFormulario(f) : []), [conferindo, f])
  const enviados = lidas?.enviados ?? inicial.enviados
  /* quem nao ve as respostas do cliente recebe so quantas sao */
  const respondidas = (doCliente ? lidas?.respondidos : lidas?.respostas.length) ?? 0
  const modal = previa || enviando || excluindo || saindo

  /** Faz `acao`; o que der errado aparece no recado do rodape. */
  const tentar = async (acao) => {
    try {
      await acao()
    } catch (e) {
      avisar(e.message)
    }
  }

  /* grava antes de sair; se nao deu, pergunta em vez de perder */
  const voltar = () =>
    gravar().then(
      () => navegar(lista),
      () => setSaindo(true),
    )

  const abrirEnvio = () =>
    tentar(async () => {
      const achadas = problemasDoFormulario(f)
      if (achadas.length > 0) {
        setConferindo(true)
        irPara('perguntas')
        setFocar({ id: achadas.find((x) => x.id)?.id ?? null })
        avisar(achadas.length === 1 ? achadas[0].texto : `${achadas[0].texto} E mais ${achadas.length - 1} para acertar.`)
        return
      }
      if (encerradoEm) {
        avisar('Este formulário está encerrado. Ligue “Receber respostas” em Configurações para enviar.')
        return
      }
      await gravar()
      setEnviando(true)
    })

  const encerrar = (v) =>
    tentar(async () => {
      setEncerradoEm(await encerrarFormulario(id, v))
      avisar(v ? 'Encerrado: os links não recebem mais respostas.' : 'Reaberto: os links voltaram a receber respostas.')
    })

  const duplicar = () =>
    tentar(async () => {
      await gravar()
      const copia = await duplicarFormulario(id)
      navegar(`/app/avaliacoes/formularios/${copia.id}`)
    })

  const agora = useRef({})
  agora.current = { modal, aba, desfazer, refazer, salvar: () => gravar().catch(() => {}) }
  useEffect(() => {
    const teclar = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const tecla = e.key.toLowerCase()
      const { modal: coberto, aba: onde, ...fazer } = agora.current
      if (tecla === 's') {
        e.preventDefault()
        fazer.salvar()
      } else if (!coberto && onde === 'perguntas' && (tecla === 'y' || (tecla === 'z' && e.shiftKey))) {
        e.preventDefault()
        fazer.refazer()
      } else if (!coberto && onde === 'perguntas' && tecla === 'z') {
        e.preventDefault()
        fazer.desfazer()
      }
    }
    window.addEventListener('keydown', teclar)
    return () => window.removeEventListener('keydown', teclar)
  }, [])

  const abas = [
    { id: 'perguntas', rotulo: 'Perguntas' },
    { id: 'respostas', rotulo: 'Respostas', n: respondidas },
    { id: 'enviados', rotulo: 'Enviados', n: lidas?.enviados },
  ]

  return (
    <section className="ef">
      <header className="ef-topo">
        <button type="button" className="ef-icone" onClick={voltar} title="Voltar aos formulários" aria-label="Voltar aos formulários">
          <ArrowLeft size={19} aria-hidden="true" />
        </button>
        <div className="ef-topo__nome">
          <h1>{f.titulo || 'Formulário sem título'}</h1>
          <span className={`ef-estado ef-estado--${estado}`} role="status">
            {encerradoEm && 'Encerrado · '}
            {ESTADO[estado]}
          </span>
        </div>
        {aba === 'perguntas' && (
          <>
            <button type="button" className="ef-icone" onClick={desfazer} disabled={!podeDesfazer} title="Desfazer (Ctrl+Z)" aria-label="Desfazer">
              <Undo2 size={18} aria-hidden="true" />
            </button>
            <button type="button" className="ef-icone" onClick={refazer} disabled={!podeRefazer} title="Refazer (Ctrl+Y)" aria-label="Refazer">
              <Redo2 size={18} aria-hidden="true" />
            </button>
            <Painel rotulo="Atalhos" icone={Keyboard} soIcone>
              <dl className="ef-atalhos">
                {ATALHOS.map(([tecla, faz]) => (
                  <div key={tecla}>
                    <dt>{tecla}</dt>
                    <dd>{faz}</dd>
                  </div>
                ))}
              </dl>
            </Painel>
            <PainelDeEstilo f={f} mudar={mudar} avisar={avisar} />
          </>
        )}
        <PainelDeAjustes
          f={f}
          mudar={mudar}
          doCliente={doCliente}
          enviados={enviados}
          encerrado={Boolean(encerradoEm)}
          aoEncerrar={encerrar}
          aoDuplicar={duplicar}
          aoExcluir={() => setExcluindo(true)}
        />
        <button type="button" className="ef-botao" onClick={() => setPrevia(true)}>
          <Eye size={17} aria-hidden="true" />
          <span>Visualizar</span>
        </button>
        <button type="button" className="ef-botao ef-botao--forte" onClick={abrirEnvio}>
          <Send size={16} aria-hidden="true" />
          <span>Enviar</span>
        </button>
      </header>

      {(estado === 'conflito' || estado === 'erro') && (
        <div className="ef-alerta" role="alert">
          <span>
            {erro} {estado === 'conflito' ? 'O que você mudou por último não foi salvo.' : ''}
          </span>
          <button type="button" className="ef-botao" onClick={estado === 'conflito' ? recarregar : () => gravar().catch(() => {})}>
            {estado === 'conflito' ? 'Abrir a versão mais nova' : 'Tentar de novo'}
          </button>
        </div>
      )}

      <nav className="ef-abas" role="tablist" aria-label="Formulário">
        {abas.map((a) => (
          <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} onClick={() => irPara(a.id)}>
            {a.rotulo}
            {a.n > 0 && <span>{a.n}</span>}
          </button>
        ))}
      </nav>

      {aba === 'perguntas' && (
        <QuadroPerguntas
          formulario={f}
          mudar={mudar}
          faltas={faltas}
          focar={focar}
          ativo={!modal}
          avisar={avisar}
          semTipos={doCliente ? SEM_ARQUIVO : TODOS_OS_TIPOS}
        />
      )}
      {aba !== 'perguntas' && falha && <p className="ef-falta">{falha}</p>}
      {aba !== 'perguntas' && !lidas && !falha && <p className="avaliacoes__vazio">Carregando...</p>}
      {aba === 'respostas' && lidas && (
        <Respostas id={id} formulario={f} doCliente={doCliente} lidas={lidas} aoMudar={lerRespostas} aoEnviar={abrirEnvio} />
      )}
      {aba === 'enviados' && lidas && (
        <Enviados
          id={id}
          formulario={f}
          doCliente={doCliente}
          lidas={lidas}
          encerrado={Boolean(encerradoEm)}
          aoMudar={lerRespostas}
          aoEnviar={abrirEnvio}
        />
      )}

      {recado && (
        <p className="ef-recado" role="status">
          {recado}
        </p>
      )}

      <PreviaDoFormulario
        qual={previa ? { formulario: { ...f, publico: inicial.publico } } : null}
        aoFechar={() => setPrevia(false)}
      />
      {doCliente ? (
        <ModalEnviarFormulario
          aberto={enviando}
          aoFechar={() => setEnviando(false)}
          formulario={{ id, titulo: f.titulo }}
          aoMudar={lerRespostas}
        />
      ) : (
        <ModalEnviarEquipe
          aberto={enviando}
          aoFechar={() => setEnviando(false)}
          formulario={{ id, titulo: f.titulo, anonimo: f.anonimo }}
          aoEnviar={lerRespostas}
        />
      )}
      <Confirma
        aberto={saindo}
        titulo="Sair sem salvar?"
        mensagem={`${erro} Saindo agora, as últimas mudanças se perdem.`}
        rotuloConfirmar="Sair sem salvar"
        aoConfirmar={() => navegar(lista)}
        aoFechar={() => setSaindo(false)}
      />
      <Confirma
        aberto={excluindo}
        titulo="Excluir este formulário?"
        mensagem={
          respondidas > 0
            ? `As respostas (${respondidas}) e os links saem junto, e não dá para desfazer.`
            : 'As perguntas e os links saem junto, e não dá para desfazer.'
        }
        ciencia={respondidas > 0 ? 'Entendi: as respostas também serão apagadas' : undefined}
        rotuloConfirmar="Excluir"
        aoConfirmar={async () => {
          await excluirFormulario(id)
          navegar(lista)
        }}
        aoFechar={() => setExcluindo(false)}
      />
    </section>
  )
}

export default function EditorFormulario() {
  const { id } = useParams()
  const [formulario, setFormulario] = useState(null)
  const [erro, setErro] = useState('')
  /* muda a cada leitura: a versao nova entra com o historico zerado */
  const [vez, setVez] = useState(0)

  const ler = useCallback(async () => {
    setErro('')
    try {
      setFormulario(await carregarFormulario(id))
      setVez((n) => n + 1)
    } catch (e) {
      setFormulario(null)
      setErro(e.message)
    }
  }, [id])

  useEffect(() => {
    setFormulario(null)
    ler()
  }, [ler])

  return (
    <AppShell>
      {formulario ? (
        <Editor key={`${formulario.id}-${vez}`} inicial={formulario} recarregar={ler} />
      ) : (
        <p className="avaliacoes__vazio">{erro || 'Carregando...'}</p>
      )}
    </AppShell>
  )
}
