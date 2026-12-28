import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './Seletor.css'

/* ============================================================
   Lista de escolha propria, no lugar do <select> do navegador.

   O <select> nativo nao aceita estilo na lista aberta: ela sai
   quadrada, com a fonte do sistema, e ignora o vidro do resto do
   site. Aqui a lista e nossa — vidro, cantos arredondados, cor do
   cargo na bolinha e navegacao pelo teclado igual a do nativo.
   ============================================================ */

const Seta = () => (
  <svg
    className="sel__seta"
    viewBox="0 0 24 24"
    width="15"
    height="15"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="m6 9 6 6 6-6" />
  </svg>
)

const Confere = () => (
  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m5 12.5 4.5 4.5L19 7" />
  </svg>
)

/**
 * Fecha ao clicar fora e no Esc, e calcula onde a lista aberta cabe.
 *
 * A lista vai num portal com position: fixed em vez de ficar dentro do
 * .sel. Motivo: dentro de um pop-up o corpo rola (overflow-y: auto), e
 * um filho absoluto seria cortado na borda dele — a lista de estados
 * aparecia pela metade. Fixa e fora da arvore, ela nunca e cortada.
 *
 * Quando nao cabe embaixo do botao, abre para cima.
 */
/* ate onde a lista passa da largura do botao para mostrar um nome inteiro */
const LARGURA_DA_LISTA = 360

/**
 * A lista nunca e mais estreita que o botao, e cresce ate o maior nome: num
 * filtro pequeno ("Todos") ela tinha a largura dele, e os nomes das pessoas
 * saiam cortados. Sem espaco a direita, alinha pela direita e cresce para a
 * esquerda.
 */
function larguraDaLista(r) {
  const tela = document.documentElement.clientWidth
  const aDireita = tela - r.left - 12
  const paraEsquerda = aDireita < LARGURA_DA_LISTA && r.right - 12 > aDireita
  return {
    ...(paraEsquerda ? { right: tela - r.right } : { left: r.left }),
    minWidth: r.width,
    width: 'max-content',
    maxWidth: Math.max(r.width, Math.min(LARGURA_DA_LISTA, paraEsquerda ? r.right - 12 : aDireita)),
  }
}

function useListaFlutuante(aberto, fechar) {
  const caixa = useRef(null)
  const [posicao, setPosicao] = useState(null)

  const [emPopup, setEmPopup] = useState(false)

  const medir = useCallback(() => {
    const botao = caixa.current?.querySelector('.sel__botao')
    if (!botao) return
    // pop-up nao leva vidro; como a lista sai da arvore, ela precisa
    // saber sozinha que nasceu dentro de um
    setEmPopup(Boolean(botao.closest('.modal__caixa')))
    const r = botao.getBoundingClientRect()
    const folgaAbaixo = window.innerHeight - r.bottom
    const paraCima = folgaAbaixo < 220 && r.top > folgaAbaixo

    setPosicao({
      ...larguraDaLista(r),
      ...(paraCima
        ? { bottom: window.innerHeight - r.top + 6, maxHeight: Math.min(264, r.top - 16) }
        : { top: r.bottom + 6, maxHeight: Math.min(264, folgaAbaixo - 16) }),
    })
  }, [])

  useLayoutEffect(() => {
    if (!aberto) {
      setPosicao(null)
      return undefined
    }
    medir()

    const fora = (e) => {
      // o clique na lista nao fecha: ela vive fora do .sel, no portal
      if (caixa.current?.contains(e.target)) return
      if (e.target.closest?.('.sel__lista')) return
      fechar()
    }
    const tecla = (e) => {
      if (e.key === 'Escape') fechar()
    }

    // rolar a pagina (ou o pop-up) move o botao: a lista acompanha. A
    // rolagem da PROPRIA lista (a rodinha do mouse nela) nao move nada —
    // medir ali refazia a posicao a cada passo da rodinha
    const rolou = (e) => {
      if (e.target?.closest?.('.sel__lista')) return
      medir()
    }

    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', tecla)
    window.addEventListener('scroll', rolou, true)
    window.addEventListener('resize', medir)
    return () => {
      document.removeEventListener('mousedown', fora)
      document.removeEventListener('keydown', tecla)
      window.removeEventListener('scroll', rolou, true)
      window.removeEventListener('resize', medir)
    }
  }, [aberto, fechar, medir])

  return { caixa, posicao, emPopup }
}

const semAcento = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** A lista aberta, sempre no <body> para nao ser cortada por nada. */
function Lista({ posicao, emPopup, centralizado = false, children, ...rest }) {
  if (!posicao) return null
  return createPortal(
    <ul
      className={`sel__lista ${emPopup ? 'is-solida' : ''} ${centralizado ? 'is-centro' : ''}`.trim()}
      style={posicao}
      {...rest}
    >
      {children}
    </ul>,
    document.body,
  )
}

/**
 * Escolha de um item so.
 *
 * opcoes: [{ valor, rotulo, cor? }] — com `cor`, a opcao ganha a
 * bolinha do cargo/prioridade a esquerda.
 *
 * `busca`: o texto de um campo de procura no alto da lista aberta, para as
 * listas compridas (a equipe inteira). Sem ele, as letras pulam para a opcao.
 */
export default function Seletor({
  valor,
  aoMudar,
  opcoes = [],
  vazio = 'Selecione...',
  desabilitado = false,
  largo = false,
  /* o valor escolhido e as opcoes no meio, e nao encostados a esquerda */
  centralizado = false,
  busca = '',
  id: idFora,
  'aria-label': rotuloAria,
}) {
  const idAuto = useId()
  const id = idFora ?? idAuto
  const [aberto, setAberto] = useState(false)
  const fechar = useCallback(() => setAberto(false), [])
  const { caixa, posicao, emPopup } = useListaFlutuante(aberto, fechar)

  const escolhida = opcoes.find((o) => String(o.valor) === String(valor)) ?? null

  /* o que se procura na lista com `busca`; cada abertura comeca do zero */
  const [procura, setProcura] = useState('')
  const termos = busca ? semAcento(procura).split(/\s+/).filter(Boolean) : []
  const naLista = termos.length
    ? opcoes.filter((o) => o.valor !== '' && termos.every((t) => semAcento(o.rotulo).includes(t)))
    : opcoes

  const alternar = () => {
    setProcura('')
    setAberto((v) => !v)
  }

  const escolher = (opcao) => {
    aoMudar?.(opcao.valor)
    setAberto(false)
  }

  /* com a lista aberta, a escolhida fica a vista: digitar "Pa" numa lista
     de 250 paises tem de mostrar o Paraguai, e nao so marca-lo.

     So ao ABRIR e quando o valor muda (setas, letras) — e nao a cada
     posicao nova da lista. Antes dependia da posicao, que muda quando a
     pagina rola: a rodinha do mouse descia a lista e ela voltava para a
     escolhida, e so dava para andar pelas setas. A conta e na mao, no
     scrollTop da lista: scrollIntoView rolaria a pagina junto. */
  const listaAberta = Boolean(posicao)
  useLayoutEffect(() => {
    if (!aberto || !listaAberta) return
    const lista = document.querySelector(`[aria-labelledby="${CSS.escape(id)}"]`)
    const item = lista?.querySelector('.is-atual')
    if (!lista || !item) return
    const topo = item.getBoundingClientRect().top - lista.getBoundingClientRect().top + lista.scrollTop
    const fim = topo + item.offsetHeight
    if (topo < lista.scrollTop) lista.scrollTop = topo
    else if (fim > lista.scrollTop + lista.clientHeight) lista.scrollTop = fim - lista.clientHeight
  }, [aberto, listaAberta, valor, id])

  /* letras pulam para a opcao que comeca com elas, como no <select>: as
     digitadas em seguida se juntam ("par" acha o Paraguai) */
  const digitado = useRef({ texto: '', ate: 0 })
  const pularPara = (e) => {
    if (busca || e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return false
    const agora = Date.now()
    const antes = agora < digitado.current.ate ? digitado.current.texto : ''
    if (!antes && e.key === ' ') return false
    const texto = antes + semAcento(e.key)
    digitado.current = { texto, ate: agora + 800 }
    e.preventDefault()
    const achada = opcoes.find((o) => semAcento(o.rotulo).startsWith(texto))
    if (achada) aoMudar?.(achada.valor)
    return true
  }

  /* setas andam na lista mesmo com ela fechada, como no <select> */
  const aoTeclar = (e) => {
    if (pularPara(e)) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!aberto) {
        setAberto(true)
        return
      }
      const i = opcoes.findIndex((o) => String(o.valor) === String(valor))
      const proximo = e.key === 'ArrowDown' ? i + 1 : i - 1
      if (opcoes[proximo]) aoMudar?.(opcoes[proximo].valor)
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      alternar()
    }
  }

  return (
    <div className={`sel ${largo ? 'sel--largo' : ''} ${centralizado ? 'sel--centro' : ''}`.trim()} ref={caixa}>
      <button
        type="button"
        id={id}
        className={`sel__botao ${aberto ? 'is-aberto' : ''} ${escolhida ? '' : 'is-vazio'}`.trim()}
        onClick={alternar}
        onKeyDown={aoTeclar}
        disabled={desabilitado}
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-label={rotuloAria}
      >
        {escolhida?.cor && (
          <span className="sel__bolha" style={{ background: escolhida.cor }} aria-hidden="true" />
        )}
        <span className="sel__valor">{escolhida?.rotulo ?? vazio}</span>
        <Seta />
      </button>

      {aberto && (
        <Lista posicao={posicao} emPopup={emPopup} centralizado={centralizado} role="listbox" aria-labelledby={id}>
          {busca && (
            <li className="sel__busca" role="presentation">
              <input
                type="search"
                className="campo__controle"
                placeholder={busca}
                aria-label={busca}
                autoFocus
                value={procura}
                onChange={(e) => setProcura(e.target.value)}
                onKeyDown={(e) => {
                  /* o Enter fica com a primeira que sobrou, e nao envia o formulario */
                  if (e.key !== 'Enter') return
                  e.preventDefault()
                  if (termos.length && naLista[0]) escolher(naLista[0])
                }}
              />
            </li>
          )}
          {naLista.length === 0 && <li className="sel__nada">{opcoes.length ? 'Ninguém com esse nome' : 'Nada para escolher'}</li>}
          {naLista.map((o) => {
            const atual = String(o.valor) === String(valor)
            return (
              <li key={o.valor}>
                <button
                  type="button"
                  role="option"
                  aria-selected={atual}
                  className={`sel__item ${atual ? 'is-atual' : ''}`.trim()}
                  onClick={() => escolher(o)}
                >
                  {o.cor && (
                    <span className="sel__bolha" style={{ background: o.cor }} aria-hidden="true" />
                  )}
                  <span className="sel__rotulo">{o.rotulo}</span>
                  {atual && <Confere />}
                </button>
              </li>
            )
          })}
        </Lista>
      )}
    </div>
  )
}

/**
 * Escolha de varios itens. Mostra as escolhas como pastilhas no botao e
 * marca com um confere na lista.
 *
 * `aoMudar` recebe a lista nova inteira — quem chama nao precisa saber
 * se entrou ou saiu.
 *
 * `busca`: igual ao Seletor, o texto do campo de procura no alto da lista.
 * O que ja esta marcado continua marcado mesmo fora do que se procurou.
 */
/* quantas pastilhas aparecem no botao; as outras viram o "+N" (os nomes
   delas ficam na dica). Com 30 pessoas escolhidas o botao crescia ate
   virar um balao com todos os nomes. */
const PASTILHAS_A_VISTA = 8

export function SeletorMulti({
  valores = [],
  aoMudar,
  opcoes = [],
  vazio = 'Selecione...',
  largo = false,
  desabilitado = false,
  mostrarSelecionados = true,
  busca = '',
  'aria-label': rotuloAria,
}) {
  const id = useId()
  const [aberto, setAberto] = useState(false)
  const fechar = useCallback(() => setAberto(false), [])
  const { caixa, posicao, emPopup } = useListaFlutuante(aberto, fechar)

  const marcados = useMemo(() => valores.map(String), [valores])

  const [procura, setProcura] = useState('')
  const termos = busca ? semAcento(procura).split(/\s+/).filter(Boolean) : []
  const naLista = termos.length
    ? opcoes.filter((o) => termos.every((t) => semAcento(o.rotulo).includes(t)))
    : opcoes

  const alternar = (opcao) => {
    const chave = String(opcao.valor)
    aoMudar?.(
      marcados.includes(chave)
        ? valores.filter((v) => String(v) !== chave)
        : [...valores, opcao.valor],
    )
  }

  const escolhidas = opcoes.filter((o) => marcados.includes(String(o.valor)))
  const aVista = escolhidas.slice(0, PASTILHAS_A_VISTA)
  const resto = escolhidas.slice(PASTILHAS_A_VISTA)

  return (
    <div className={`sel ${largo ? 'sel--largo' : ''}`.trim()} ref={caixa}>
      <button
        type="button"
        id={id}
        className={`sel__botao sel__botao--multi ${aberto ? 'is-aberto' : ''} ${
          escolhidas.length && mostrarSelecionados ? '' : 'is-vazio'
        }`.trim()}
        onClick={() => {
          setProcura('')
          setAberto((v) => !v)
        }}
        disabled={desabilitado}
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-label={rotuloAria}
      >
        {escolhidas.length === 0 || !mostrarSelecionados ? (
          <span className="sel__valor">{vazio}</span>
        ) : (
          <span className="sel__pastilhas">
            {aVista.map((o) => (
              <span
                key={o.valor}
                className="sel__pastilha"
                style={o.cor ? { '--pastilha-cor': o.cor } : undefined}
              >
                {o.rotulo}
              </span>
            ))}
            {resto.length > 0 && (
              <span className="sel__pastilha sel__pastilha--mais" title={resto.map((o) => o.rotulo).join(', ')}>
                +{resto.length}
              </span>
            )}
          </span>
        )}
        <Seta />
      </button>

      {aberto && (
        <Lista posicao={posicao} emPopup={emPopup} role="listbox" aria-multiselectable="true" aria-labelledby={id}>
          {busca && opcoes.length > 0 && (
            <li className="sel__busca" role="presentation">
              <input
                type="search"
                className="campo__controle"
                placeholder={busca}
                aria-label={busca}
                autoFocus
                value={procura}
                onChange={(e) => setProcura(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return
                  e.preventDefault()
                  if (termos.length && naLista[0]) alternar(naLista[0])
                }}
              />
            </li>
          )}
          {naLista.length === 0 && (
            <li className="sel__nada">{opcoes.length ? 'Nada com esse nome' : 'Nada para escolher'}</li>
          )}
          {naLista.map((o) => {
            const marcado = marcados.includes(String(o.valor))
            return (
              <li key={o.valor}>
                <button
                  type="button"
                  role="option"
                  aria-selected={marcado}
                  className={`sel__item ${marcado ? 'is-atual' : ''}`.trim()}
                  onClick={() => alternar(o)}
                >
                  <span className={`sel__caixa ${marcado ? 'is-marcada' : ''}`.trim()} aria-hidden="true">
                    {marcado && <Confere />}
                  </span>
                  {o.cor && (
                    <span className="sel__bolha" style={{ background: o.cor }} aria-hidden="true" />
                  )}
                  <span className="sel__rotulo">{o.rotulo}</span>
                </button>
              </li>
            )
          })}
        </Lista>
      )}
    </div>
  )
}
