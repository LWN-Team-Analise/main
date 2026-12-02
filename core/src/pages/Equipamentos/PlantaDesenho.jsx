import { useId, useLayoutEffect, useRef, useState } from 'react'
import { ehPosto, temTamanho } from '@/domain/planta'

/**
 * O DESENHO de uma sala da planta (SVG, em cm). Fora da edicao, so os
 * postos respondem: passar o mouse mostra a previa dos itens; clicar abre
 * o posto. Na edicao, clicar escolhe o elemento; arrastar move; os cantos
 * mudam o tamanho; a bolinha de cima gira (de 15 em 15 graus; com Alt,
 * livre). A grade e de 5 cm (com Alt, 1 cm).
 *
 * Nada aqui grava: `aoMudar(id, campos)` devolve cada passo para a Planta.
 */

const MARGEM = 60 // cm em volta da sala: as alcas e os nomes da borda cabem
const GRADE = 5

/* gira (x, y) pelo angulo (graus, sentido do relogio, como o SVG) */
function girar(x, y, graus) {
  const r = (graus * Math.PI) / 180
  return { x: x * Math.cos(r) - y * Math.sin(r), y: x * Math.sin(r) + y * Math.cos(r) }
}

/* o espelho da cadeira troca a frente pelas costas; o do resto, os lados */
const escalaDoEspelho = (el) => (el.espelho ? (el.tipo === 'cadeira' ? ' scale(1 -1)' : ' scale(-1 1)') : '')

/** Onde fica, no desenho, um ponto do elemento (coordenadas dele). */
function noMundo(el, lx, ly) {
  let x = lx
  let y = ly
  if (el.espelho) {
    if (el.tipo === 'cadeira') y = -y
    else x = -x
  }
  const g = girar(x, y, el.rot ?? 0)
  return { x: el.x + g.x, y: el.y + g.y }
}

/** O ponto preto da cadeira: na frente dela, onde fica a mesa. */
export function pontoDoPosto(el) {
  if (el.tipo === 'posto') return { x: el.x, y: el.y }
  return noMundo(el, 0, -(el.h / 2 + Math.max(10, el.h * 0.3)))
}

/* quebra o rotulo em linhas que cabem na largura (fonte em cm) */
function linhas(texto, largura, fonte) {
  const palavras = String(texto ?? '').split(/\s+/).filter(Boolean)
  const cabe = Math.max(1, Math.floor(largura / (fonte * 0.56)))
  const saida = []
  for (const p of palavras) {
    const ultima = saida[saida.length - 1]
    if (ultima && `${ultima} ${p}`.length <= cabe) saida[saida.length - 1] = `${ultima} ${p}`
    else saida.push(p)
  }
  return saida
}

/* o tamanho do rotulo de mesa e bloco: pelo retangulo, e a palavra mais
   longa sempre cabe na largura */
function fonteDoRotulo(el) {
  const maior = Math.max(...String(el.rotulo ?? '').split(/\s+/).map((p) => p.length), 1)
  const largura = el.rot % 180 === 90 ? el.h : el.w
  const altura = el.rot % 180 === 90 ? el.w : el.h
  return Math.max(4, Math.min(24, altura * 0.4, largura * 0.22, (largura * 0.9) / (maior * 0.56)))
}

/* o retangulo que o texto ocupa (para a selecao), aproximado pela fonte */
const caixaDoTexto = (el) => ({ w: Math.max(20, String(el.rotulo ?? '').length * el.tam * 0.56), h: el.tam * 1.3 })

export default function PlantaDesenho({
  sala,
  editando,
  selecionado,
  aoSelecionar,
  aoMudar,
  aoAbrirPosto,
  aoPrevia,
  itensDoPosto,
  rotuloDoPosto,
  postoAberto,
  zoom = 1,
  children,
}) {
  const caixa = useRef(null)
  const svg = useRef(null)
  const arrasto = useRef(null)
  const idGrade = useId().replace(/:/g, '')
  const [larguraTela, setLarguraTela] = useState(900)

  useLayoutEffect(() => {
    const alvo = caixa.current
    if (!alvo) return undefined
    const medir = () => setLarguraTela(alvo.clientWidth || 900)
    medir()
    const observador = new ResizeObserver(medir)
    observador.observe(alvo)
    return () => observador.disconnect()
  }, [])

  const W = sala.largura
  const H = sala.altura
  /* 100% e a sala inteira na tela: cabe na largura E na altura (a sala
     quase quadrada do Comercial nao estoura para baixo) */
  const alturaLivre = Math.min(typeof window === 'undefined' ? 700 : window.innerHeight * 0.72, 880)
  const larguraBase = Math.min(larguraTela, (alturaLivre * (W + MARGEM * 2)) / (H + MARGEM * 2))
  const larguraDesenho = Math.max(320, larguraBase * zoom)
  /* pixels de tela por cm: o que deixa os nomes e os pontos com o mesmo
     tamanho na tela em qualquer sala e em qualquer zoom */
  const escala = larguraDesenho / (W + MARGEM * 2)
  const px = (n) => n / escala

  const ponto = (evento) => {
    const p = svg.current.createSVGPoint()
    p.x = evento.clientX
    p.y = evento.clientY
    return p.matrixTransform(svg.current.getScreenCTM().inverse())
  }

  const comecar = (evento, el, modo) => {
    if (!editando) return
    evento.stopPropagation()
    evento.preventDefault()
    aoSelecionar(el.id)
    arrasto.current = { modo, id: el.id, inicio: ponto(evento), orig: { ...el } }
    svg.current.setPointerCapture?.(evento.pointerId)
  }

  const mover = (evento) => {
    const a = arrasto.current
    if (!a) return
    const p = ponto(evento)
    const passo = evento.altKey ? 1 : GRADE
    const enc = (v) => Math.round(v / passo) * passo
    const o = a.orig
    if (a.modo === 'mover') {
      aoMudar(a.id, { x: o.x + enc(p.x - a.inicio.x), y: o.y + enc(p.y - a.inicio.y) })
    } else if (a.modo === 'tamanho') {
      const local = girar(p.x - o.x, p.y - o.y, -(o.rot ?? 0))
      let w = Math.max(passo * 2, enc(Math.abs(local.x) * 2))
      let h = Math.max(passo * 2, enc(Math.abs(local.y) * 2))
      if (o.tipo === 'porta') w = h = Math.max(w, h)
      aoMudar(a.id, { w, h })
    } else if (a.modo === 'girar') {
      const graus = (Math.atan2(p.y - o.y, p.x - o.x) * 180) / Math.PI + 90
      const passoGiro = evento.altKey ? 1 : 15
      aoMudar(a.id, { rot: ((Math.round(graus / passoGiro) * passoGiro) % 360 + 360) % 360 })
    }
  }

  const soltar = (evento) => {
    if (!arrasto.current) return
    arrasto.current = null
    svg.current.releasePointerCapture?.(evento.pointerId)
  }

  /* fora da edicao: a previa (so com mouse) e o clique no posto */
  const entrarNoPosto = (evento, el) => {
    if (editando || evento.pointerType === 'touch' || !caixa.current) return
    const r = evento.currentTarget.getBoundingClientRect()
    const c = caixa.current.getBoundingClientRect()
    aoPrevia?.({
      id: el.id,
      left: r.left + r.width / 2 - c.left + caixa.current.scrollLeft,
      top: r.top - c.top + caixa.current.scrollTop,
    })
  }

  /* os nomes acompanham o tamanho da cadeira na tela (de 8 a 12 px), para
     nao se encostarem com a sala inteira na tela; o ponto tem de 7 a 10 px */
  const fonteNome = px(Math.min(12, Math.max(8, 50 * escala * 0.42)))
  const raio = px(Math.min(10, Math.max(7, 50 * escala * 0.28)))

  return (
    <div className={`pl ${editando ? 'is-editando' : ''}`.trim()} ref={caixa}>
      <svg
        ref={svg}
        className="pl__svg"
        viewBox={`${-MARGEM} ${-MARGEM} ${W + MARGEM * 2} ${H + MARGEM * 2}`}
        width={larguraDesenho}
        height={(larguraDesenho * (H + MARGEM * 2)) / (W + MARGEM * 2)}
        onPointerMove={mover}
        onPointerUp={soltar}
        onPointerCancel={soltar}
        onPointerDown={() => editando && aoSelecionar(null)}
        role="img"
        aria-label={`Planta da sala ${sala.nome}`}
      >
        <defs>
          <pattern id={`g${idGrade}`} width="50" height="50" patternUnits="userSpaceOnUse">
            <path d="M 50 0 L 0 0 0 50" className="pl__grade" />
          </pattern>
        </defs>

        {/* a sala: o papel e, na edicao, a grade de 50 cm */}
        <rect x="0" y="0" width={W} height={H} className="pl__papel" />
        {editando && <rect x="0" y="0" width={W} height={H} fill={`url(#g${idGrade})`} pointerEvents="none" />}

        {sala.elementos.map((el) => {
          const sel = editando && el.id === selecionado
          const aoApertar = (evento) => {
            if (editando) comecar(evento, el, 'mover')
          }
          return (
            <g key={el.id} className={`pl__el pl__el--${el.tipo} ${sel ? 'is-sel' : ''}`.trim()}>
              <Forma el={el} aoApertar={editando ? aoApertar : undefined} />
              {sel && <Alcas el={el} px={px} aoApertar={(evento, modo) => comecar(evento, el, modo)} />}
            </g>
          )
        })}

        {/* os nomes e os pontos dos postos por cima de tudo */}
        {sala.elementos.map((el) => {
          if (el.tipo === 'cadeira' && !el.posto && el.apelido) {
            return <NomeDaCadeira key={`n${el.id}`} el={el} texto={el.apelido} fonte={fonteNome} fraco />
          }
          if (!ehPosto(el)) return null
          const itens = itensDoPosto(el.id)
          const p = pontoDoPosto(el)
          const aceso = postoAberto === el.id || (editando && selecionado === el.id)
          return (
            <g
              key={`p${el.id}`}
              className={`pl__posto ${aceso ? 'is-aceso' : ''} ${editando ? '' : 'is-clicavel'}`.trim()}
              onPointerDown={(evento) => {
                if (editando) comecar(evento, el, 'mover')
              }}
              onClick={() => !editando && aoAbrirPosto(el.id)}
              onPointerEnter={(evento) => entrarNoPosto(evento, el)}
              onPointerLeave={() => aoPrevia?.(null)}
              role={editando ? undefined : 'button'}
              tabIndex={editando ? undefined : 0}
              aria-label={editando ? undefined : `Posto ${rotuloDoPosto(el)}: ${itens.length} item(ns)`}
              onKeyDown={(evento) => {
                if (!editando && (evento.key === 'Enter' || evento.key === ' ')) {
                  evento.preventDefault()
                  aoAbrirPosto(el.id)
                }
              }}
            >
              {/* a area de toque e maior que o ponto */}
              <circle cx={p.x} cy={p.y} r={raio * 2.2} className="pl__toque" />
              <circle cx={p.x} cy={p.y} r={raio} className="pl__ponto" />
              {itens.length > 0 && (
                <text x={p.x} y={p.y} className="pl__conta" fontSize={raio * 1.15}>
                  {itens.length}
                </text>
              )}
              {el.tipo === 'posto' ? (
                <text x={p.x} y={p.y + raio + fonteNome * 1.1} className="pl__nome" fontSize={fonteNome}>
                  {rotuloDoPosto(el)}
                </text>
              ) : (
                <NomeDaCadeira el={el} texto={rotuloDoPosto(el)} fonte={fonteNome} />
              )}
            </g>
          )
        })}
      </svg>
      {/* a previa do posto, que rola junto com o desenho */}
      {children}
    </div>
  )
}

/* o nome embaixo da cadeira (em cima, quando a cadeira olha para baixo) */
function NomeDaCadeira({ el, texto, fonte, fraco = false }) {
  const frente = noMundo(el, 0, -1)
  const olhaParaBaixo = frente.y - el.y > 0.5
  const y = olhaParaBaixo ? el.y - el.h / 2 - fonte * 0.6 : el.y + el.h / 2 + fonte * 1.05
  return (
    <text x={el.x} y={y} className={`pl__nome ${fraco ? 'is-fraco' : ''}`.trim()} fontSize={fonte}>
      {texto}
    </text>
  )
}

/** O desenho de cada tipo, no lugar e no angulo dele. */
function Forma({ el, aoApertar }) {
  const t = `translate(${el.x} ${el.y}) rotate(${el.rot ?? 0})${escalaDoEspelho(el)}`
  const eventos = aoApertar ? { onPointerDown: aoApertar } : {}
  if (el.tipo === 'texto') {
    return (
      <text transform={`translate(${el.x} ${el.y}) rotate(${el.rot ?? 0})`} className="pl__texto" fontSize={el.tam} {...eventos}>
        {el.rotulo}
      </text>
    )
  }
  if (el.tipo === 'posto') {
    /* o ponto do posto avulso e desenhado com os outros postos, por cima */
    return null
  }
  const { w, h } = el
  if (el.tipo === 'mesa' || el.tipo === 'bloco') {
    const fonte = el.rotulo ? fonteDoRotulo(el) : 0
    const partes = el.rotulo ? linhas(el.rotulo, (el.rot % 180 === 90 ? h : w) * 0.9, fonte) : []
    return (
      <>
        <g transform={t} {...eventos}>
          <rect x={-w / 2} y={-h / 2} width={w} height={h} fill={el.cor} className={`pl__ret pl__ret--${el.tipo}`} />
        </g>
        {partes.length > 0 && (
          <text x={el.x} y={el.y - ((partes.length - 1) * fonte * 1.12) / 2} className="pl__rotulo" fontSize={fonte}>
            {partes.map((linha, i) => (
              <tspan key={i} x={el.x} dy={i === 0 ? 0 : fonte * 1.12}>
                {linha}
              </tspan>
            ))}
          </text>
        )}
      </>
    )
  }
  if (el.tipo === 'parede') {
    return (
      <g transform={t} {...eventos}>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} className="pl__parede" />
      </g>
    )
  }
  if (el.tipo === 'porta') {
    /* a dobradica no canto de baixo a esquerda; a folha aberta para cima e
       o arco ate o outro lado do vao */
    return (
      <g transform={t} {...eventos}>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} className="pl__vao" />
        <path d={`M ${-w / 2} ${-h / 2} A ${w} ${h} 0 0 1 ${w / 2} ${h / 2}`} className="pl__arco" />
        <line x1={-w / 2} y1={h / 2} x2={-w / 2} y2={-h / 2} className="pl__folha" />
      </g>
    )
  }
  /* a cadeira vista de cima, com a frente para cima: o assento e o encosto */
  return (
    <g transform={t} {...eventos}>
      <rect x={-w / 2} y={-h / 2} width={w} height={h} className="pl__vao" />
      <rect x={-w * 0.36} y={-h * 0.42} width={w * 0.72} height={h * 0.68} rx={w * 0.16} className="pl__assento" />
      <path
        d={`M ${-w * 0.46} ${h * 0.3} Q 0 ${h * 0.44} ${w * 0.46} ${h * 0.3} L ${w * 0.42} ${h * 0.48} Q 0 ${h * 0.62} ${-w * 0.42} ${h * 0.48} Z`}
        className="pl__encosto"
      />
    </g>
  )
}

/** A selecao: o contorno, os quatro cantos (tamanho) e a bolinha de girar. */
function Alcas({ el, px, aoApertar }) {
  const caixa = temTamanho(el.tipo) ? { w: el.w, h: el.h } : el.tipo === 'texto' ? caixaDoTexto(el) : null
  const r = px(6)
  if (!caixa) {
    /* o posto avulso: so o contorno (arrasta pelo ponto) */
    return <circle cx={el.x} cy={el.y} r={px(16)} className="pl__selecao" />
  }
  const { w, h } = caixa
  const t = `translate(${el.x} ${el.y}) rotate(${el.rot ?? 0})`
  const folga = px(4)
  const cantos = temTamanho(el.tipo)
    ? [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]
    : []
  return (
    <g transform={t}>
      <rect x={-w / 2 - folga} y={-h / 2 - folga} width={w + folga * 2} height={h + folga * 2} className="pl__selecao" />
      <line x1="0" y1={-h / 2 - folga} x2="0" y2={-h / 2 - px(26)} className="pl__selecao" />
      <circle
        cx="0"
        cy={-h / 2 - px(26)}
        r={r * 1.2}
        className="pl__alca pl__alca--girar"
        onPointerDown={(evento) => aoApertar(evento, 'girar')}
      />
      {cantos.map(([sx, sy]) => (
        <rect
          key={`${sx}${sy}`}
          x={(sx * (w + folga * 2)) / 2 - r}
          y={(sy * (h + folga * 2)) / 2 - r}
          width={r * 2}
          height={r * 2}
          className="pl__alca"
          onPointerDown={(evento) => aoApertar(evento, 'tamanho')}
        />
      ))}
    </g>
  )
}
