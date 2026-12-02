import { useId, useLayoutEffect, useRef, useState } from 'react'
import { SALA_MAXIMA, SALA_MINIMA, ehPosto, metros, temTamanho } from '@/domain/planta'
import { AparelhoNoSvg, aparelhoPrincipal, emDestaque } from './Aparelho'

/**
 * O DESENHO de uma sala da planta (SVG, em cm).
 *
 * Fora da edicao, os postos com itens viram PINOS como os do Buscar do
 * iPhone: a bolha cinza com o desenho do aparelho principal (o numero diz
 * quantos itens ha) e a pontinha descendo ate o ponto do posto. Postos
 * muito juntos para a escala viram uma bolha so; clicar nela aproxima.
 * Clicar no pino (ou no ponto de um posto vazio) abre o posto.
 *
 * Na edicao: clicar escolhe; arrastar move; os cantos mudam o tamanho; a
 * bolinha de cima gira (de 15 em 15 graus; com Alt, livre). As BORDAS DA
 * SALA tambem arrastam (as quatro e o canto), com a medida aparecendo. A
 * grade e de 5 cm (com Alt, 1 cm). Nada aqui grava: cada passo volta para
 * a Planta por `aoMudar` / `aoMudarSala`.
 */

const GRADE = 5
/* as margens em volta da sala, em pixels de tela: em cima cabe a bolha
   do pino do posto encostado na parede; dos lados, as medidas da edicao */
const MARGEM_TOPO = 104
const MARGEM = 46
/* o pino, em pixels de tela */
const PINO_RAIO = 28
const PINO_ALTURA = 58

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

/** O ponto do posto: o avulso e ele mesmo; o da cadeira, na frente dela (na mesa). */
export function pontoDoPosto(el) {
  if (el.tipo === 'posto') return { x: el.x, y: el.y }
  return noMundo(el, 0, -(el.h / 2 + Math.max(10, el.h * 0.3)))
}

/* escurece uma cor #rrggbb (a borda da mesa e um tom da propria cor) */
function escurecer(hex, quanto = 0.28) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex ?? ''))
  if (!m) return '#8a8f98'
  const n = parseInt(m[1], 16)
  const c = (d) => Math.round(((n >> d) & 255) * (1 - quanto))
  return `rgb(${c(16)}, ${c(8)}, ${c(0)})`
}

/* quebra o rotulo em linhas que cabem na largura (fonte em cm) */
function linhas(texto, largura, fonte) {
  const palavras = String(texto ?? '').split(/\s+/).filter(Boolean)
  const cabe = Math.max(1, Math.floor(largura / (fonte * 0.58)))
  const saida = []
  for (const p of palavras) {
    const ultima = saida[saida.length - 1]
    if (ultima && `${ultima} ${p}`.length <= cabe) saida[saida.length - 1] = `${ultima} ${p}`
    else saida.push(p)
  }
  return saida
}

/* deitado (90 ou 270 graus): a largura que o texto ve e a altura */
const deitado = (el) => Math.round(((el.rot ?? 0) % 180) / 90) % 2 === 1

/* o tamanho do rotulo de mesa e bloco: pelo retangulo, e a palavra mais
   longa sempre cabe na largura */
function fonteDoRotulo(el) {
  const maior = Math.max(...String(el.rotulo ?? '').split(/\s+/).map((p) => p.length), 1)
  const largura = deitado(el) ? el.h : el.w
  const altura = deitado(el) ? el.w : el.h
  return Math.max(4, Math.min(22, altura * 0.36, largura * 0.2, (largura * 0.86) / (maior * 0.6)))
}

/* o retangulo que o texto ocupa (para a selecao), aproximado pela fonte */
const caixaDoTexto = (el) => ({ w: Math.max(20, String(el.rotulo ?? '').length * el.tam * 0.58), h: el.tam * 1.3 })

/* a ordem de desenho: comodos e paredes embaixo, textos por cima */
const CAMADA = { bloco: 0, parede: 1, porta: 1, mesa: 2, cadeira: 3, texto: 4, posto: 5 }

export default function PlantaDesenho({
  sala,
  editando,
  selecionado,
  aoSelecionar,
  aoMudar,
  aoMudarSala,
  aoComecarMudanca,
  aoAbrirPosto,
  aoPrevia,
  itensDoPosto,
  rotuloDoPosto,
  postoAberto,
  zoom = 1,
  aoZoom,
  children,
}) {
  const caixa = useRef(null)
  const svg = useRef(null)
  const arrasto = useRef(null)
  const alvoDoZoom = useRef(null)
  const id = useId().replace(/:/g, '')
  const [tela, setTela] = useState({ largura: 900, altura: 640 })
  /* a escala fica parada enquanto uma borda da sala e arrastada: senao o
     desenho se reajusta a cada passo e a alca foge do cursor */
  const [escalaParada, setEscalaParada] = useState(null)

  useLayoutEffect(() => {
    const alvo = caixa.current
    if (!alvo) return undefined
    const medir = () =>
      setTela({
        largura: alvo.clientWidth || 900,
        /* a altura da janela menos o cabecalho e a barra da planta */
        altura: Math.max(380, Math.min(window.innerHeight - 190, 1000)),
      })
    medir()
    const observador = new ResizeObserver(medir)
    observador.observe(alvo)
    window.addEventListener('resize', medir)
    return () => {
      observador.disconnect()
      window.removeEventListener('resize', medir)
    }
  }, [])

  const W = sala.largura
  const H = sala.altura
  /* 100% = a sala inteira na tela, na largura E na altura */
  const escalaBase = Math.max(
    0.05,
    Math.min((tela.largura - MARGEM * 2) / W, (tela.altura - MARGEM_TOPO - MARGEM) / H),
  )
  const escala = (escalaParada ?? escalaBase) * zoom
  const px = (n) => n / escala
  const larguraSvg = W * escala + MARGEM * 2
  const alturaSvg = H * escala + MARGEM_TOPO + MARGEM

  /* depois do zoom que veio do clique numa bolha de varios postos: centra nela */
  useLayoutEffect(() => {
    const alvo = alvoDoZoom.current
    const c = caixa.current
    if (!alvo || !c) return
    alvoDoZoom.current = null
    c.scrollLeft = alvo.x * escala + MARGEM - c.clientWidth / 2
    c.scrollTop = alvo.y * escala + MARGEM_TOPO - c.clientHeight / 2
  }, [escala])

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
    if (el) aoSelecionar(el.id)
    aoComecarMudanca?.()
    arrasto.current = {
      modo,
      id: el?.id,
      inicio: ponto(evento),
      orig: el ? { ...el } : null,
      sala: { largura: W, altura: H, elementos: sala.elementos },
    }
    if (modo.startsWith('sala-')) setEscalaParada(escalaBase)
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
      aoMudar(a.id, { rot: (((Math.round(graus / passoGiro) * passoGiro) % 360) + 360) % 360 })
    } else if (a.modo.startsWith('sala-')) {
      /* as bordas da sala: a da direita e a de baixo so crescem a sala; a da
         esquerda e a de cima tambem empurram o desenho, para ele ficar no lugar */
      const lado = a.modo.slice(5)
      const limitar = (v) => Math.min(SALA_MAXIMA, Math.max(SALA_MINIMA, v))
      const dx = enc(p.x - a.inicio.x)
      const dy = enc(p.y - a.inicio.y)
      let largura = a.sala.largura
      let altura = a.sala.altura
      let desX = 0
      let desY = 0
      if (lado.includes('e')) largura = limitar(a.sala.largura + dx)
      if (lado.includes('s')) altura = limitar(a.sala.altura + dy)
      if (lado.includes('w')) {
        largura = limitar(a.sala.largura - dx)
        desX = a.sala.largura - largura
      }
      if (lado.includes('n')) {
        altura = limitar(a.sala.altura - dy)
        desY = a.sala.altura - altura
      }
      const empurra = lado.includes('w') || lado.includes('n')
      aoMudarSala({
        largura,
        altura,
        ...(empurra ? { elementos: a.sala.elementos.map((e) => ({ ...e, x: e.x - desX, y: e.y - desY })) } : {}),
      })
    }
  }

  const soltar = (evento) => {
    if (!arrasto.current) return
    arrasto.current = null
    setEscalaParada(null)
    svg.current.releasePointerCapture?.(evento.pointerId)
  }

  /* fora da edicao: a previa (so com mouse) */
  const mostrarPrevia = (evento, ids) => {
    if (editando || evento.pointerType === 'touch' || !caixa.current) return
    const r = evento.currentTarget.getBoundingClientRect()
    const c = caixa.current.getBoundingClientRect()
    aoPrevia?.({
      ids,
      left: r.left + r.width / 2 - c.left + caixa.current.scrollLeft,
      top: r.top - c.top + caixa.current.scrollTop,
    })
  }

  /* os nomes e os pontos com o mesmo tamanho na tela em qualquer zoom */
  const fonteNome = px(Math.min(12.5, Math.max(9, 50 * escala * 0.42)))
  const raioPonto = px(4.5)
  const parede = px(Math.min(8, Math.max(3, 10 * escala)))

  const postos = sala.elementos.filter(ehPosto)

  /* os pinos: cada posto com itens; os que ficam a menos de uma bolha um
     do outro na tela juntam numa bolha so */
  const pinos = (() => {
    if (editando) return []
    const comItens = postos
      .map((el) => ({ el, p: pontoDoPosto(el), itens: itensDoPosto(el.id) }))
      .filter((x) => x.itens.length > 0)
      .sort((a, b) => a.p.y - b.p.y || a.p.x - b.p.x)
    const distancia = (PINO_RAIO * 2 + 6) / escala
    const grupos = []
    for (const x of comItens) {
      const perto = grupos.find((g) => Math.hypot(g.membros[0].p.x - x.p.x, g.membros[0].p.y - x.p.y) < distancia)
      if (perto) perto.membros.push(x)
      else grupos.push({ membros: [x] })
    }
    return grupos.map((g) => ({
      ...g,
      p: {
        x: g.membros.reduce((s, m) => s + m.p.x, 0) / g.membros.length,
        y: Math.min(...g.membros.map((m) => m.p.y)),
      },
      itens: g.membros.flatMap((m) => m.itens),
    }))
  })()
  const noPino = new Set(pinos.flatMap((g) => g.membros.map((m) => m.el.id)))

  const ordem = [...sala.elementos].sort((a, b) => (CAMADA[a.tipo] ?? 9) - (CAMADA[b.tipo] ?? 9))

  return (
    <div className={`pl ${editando ? 'is-editando' : ''}`.trim()} ref={caixa}>
      <svg
        ref={svg}
        className="pl__svg"
        viewBox={`${-px(MARGEM)} ${-px(MARGEM_TOPO)} ${W + px(MARGEM * 2)} ${H + px(MARGEM_TOPO + MARGEM)}`}
        width={larguraSvg}
        height={alturaSvg}
        onPointerMove={mover}
        onPointerUp={soltar}
        onPointerCancel={soltar}
        onPointerDown={() => editando && aoSelecionar(null)}
        role="img"
        aria-label={`Planta da sala ${sala.nome}`}
      >
        <defs>
          <filter id={`${id}chao`} x="-10%" y="-10%" width="120%" height="120%">
            <feDropShadow dx="0" dy={px(6)} stdDeviation={px(10)} floodColor="#0f172a" floodOpacity="0.16" />
          </filter>
          <filter id={`${id}mesa`} x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy={px(1.2)} stdDeviation={px(1.4)} floodColor="#0f172a" floodOpacity="0.22" />
          </filter>
          <filter id={`${id}pino`} x="-50%" y="-50%" width="200%" height="200%">
            <feDropShadow dx="0" dy={px(3)} stdDeviation={px(4)} floodColor="#000000" floodOpacity="0.35" />
          </filter>
          <pattern id={`${id}grade`} width="50" height="50" patternUnits="userSpaceOnUse">
            <path d="M 50 0 L 0 0 0 50" className="pl__grade" />
          </pattern>
        </defs>

        {/* o chao da sala */}
        <rect x="0" y="0" width={W} height={H} className="pl__chao" filter={`url(#${id}chao)`} />
        {editando && <rect x="0" y="0" width={W} height={H} fill={`url(#${id}grade)`} pointerEvents="none" />}

        {ordem.map((el) => {
          const sel = editando && el.id === selecionado
          return (
            <g key={el.id} className={`pl__el pl__el--${el.tipo} ${sel ? 'is-sel' : ''}`.trim()}>
              <Forma el={el} filtroMesa={`url(#${id}mesa)`} aoApertar={editando ? (evento) => comecar(evento, el, 'mover') : undefined} />
            </g>
          )
        })}

        {/* a parede de fora: o tamanho da sala */}
        <rect
          x={-parede / 2}
          y={-parede / 2}
          width={W + parede}
          height={H + parede}
          className="pl__contorno"
          strokeWidth={parede}
          pointerEvents="none"
        />

        {/* os nomes de quem senta (com o contorno da cor do chao, para ler por
            cima de tudo). O posto que virou pino leva o nome embaixo do ponto,
            como legenda do pino: na cadeira ele ficaria escondido pela bolha */}
        {sala.elementos.map((el) => {
          if (el.tipo !== 'cadeira' || noPino.has(el.id)) return null
          const texto = el.posto ? rotuloDoPosto(el) : el.apelido
          if (!texto) return null
          return <NomeDaCadeira key={`n${el.id}`} el={el} texto={texto} fonte={fonteNome} halo={px(3)} fraco={!el.posto} />
        })}
        {pinos.map((g) => {
          const nomes = g.membros.map((m) => rotuloDoPosto(m.el))
          const texto = nomes.length <= 2 ? nomes.join(' · ') : `${nomes.slice(0, 2).join(' · ')} +${nomes.length - 2}`
          return (
            <text
              key={`l${g.membros[0].el.id}`}
              x={g.p.x}
              y={Math.max(...g.membros.map((m) => m.p.y)) + px(15)}
              className="pl__nome pl__nome--pino"
              fontSize={fonteNome}
              strokeWidth={px(3.5)}
            >
              {texto}
            </text>
          )
        })}
        {postos
          .filter((el) => el.tipo === 'posto' && !noPino.has(el.id))
          .map((el) => (
            <text key={`n${el.id}`} x={el.x} y={el.y + px(14)} className="pl__nome" fontSize={fonteNome} strokeWidth={px(3)}>
              {rotuloDoPosto(el)}
            </text>
          ))}

        {/* o ponto de cada posto */}
        {postos.map((el) => {
          const p = pontoDoPosto(el)
          const aceso = postoAberto === el.id || (editando && selecionado === el.id)
          return (
            <g
              key={`p${el.id}`}
              className={`pl__posto ${aceso ? 'is-aceso' : ''} ${editando ? '' : 'is-clicavel'}`.trim()}
              onPointerDown={(evento) => editando && comecar(evento, el, 'mover')}
              onClick={() => !editando && aoAbrirPosto(el.id)}
              onPointerEnter={(evento) => mostrarPrevia(evento, [el.id])}
              onPointerLeave={() => aoPrevia?.(null)}
              role={editando ? undefined : 'button'}
              tabIndex={editando ? undefined : 0}
              aria-label={editando ? undefined : `Posto ${rotuloDoPosto(el)}: ${itensDoPosto(el.id).length} item(ns)`}
              onKeyDown={(evento) => {
                if (!editando && (evento.key === 'Enter' || evento.key === ' ')) {
                  evento.preventDefault()
                  aoAbrirPosto(el.id)
                }
              }}
            >
              <circle cx={p.x} cy={p.y} r={px(14)} className="pl__toque" />
              <circle cx={p.x} cy={p.y} r={raioPonto * (itensDoPosto(el.id).length ? 1 : 1.35)} className="pl__ponto" strokeWidth={px(1.6)} />
            </g>
          )
        })}

        {/* os pinos, como no Buscar */}
        {pinos.map((g) => (
          <Pino
            key={g.membros.map((m) => m.el.id).join('-')}
            grupo={g}
            px={px}
            filtro={`url(#${id}pino)`}
            aceso={g.membros.some((m) => m.el.id === postoAberto)}
            aoClicar={() => {
              if (g.membros.length === 1) {
                aoAbrirPosto(g.membros[0].el.id)
                return
              }
              /* varios postos na mesma bolha: aproxima ate eles se separarem */
              alvoDoZoom.current = g.p
              aoZoom?.(Math.min(4, zoom * 2))
            }}
            aoEntrar={(evento) => mostrarPrevia(evento, g.membros.map((m) => m.el.id))}
            aoSair={() => aoPrevia?.(null)}
          />
        ))}

        {/* a selecao do elemento */}
        {editando &&
          (() => {
            const el = sala.elementos.find((e) => e.id === selecionado)
            return el ? <Alcas el={el} px={px} aoApertar={(evento, modo) => comecar(evento, el, modo)} /> : null
          })()}

        {/* as bordas da sala e as medidas */}
        {editando && <BordasDaSala W={W} H={H} px={px} aoApertar={(evento, lado) => comecar(evento, null, `sala-${lado}`)} />}
      </svg>
      {/* a previa do posto, que rola junto com o desenho */}
      {children}
    </div>
  )
}

/** O pino do Buscar: a bolha com o aparelho, o numero e a pontinha ate o ponto. */
function Pino({ grupo, px, filtro, aceso, aoClicar, aoEntrar, aoSair }) {
  const R = px(PINO_RAIO)
  const cx = grupo.p.x
  const cy = grupo.p.y - px(PINO_ALTURA)
  const pontaY = grupo.p.y - px(5)
  const varios = grupo.membros.length > 1
  const destaque = emDestaque(grupo.itens)
  const principal = varios ? null : aparelhoPrincipal(grupo.itens)
  const total = grupo.itens.length
  return (
    <g
      className={`pl__pino ${aceso ? 'is-aceso' : ''}`.trim()}
      onClick={aoClicar}
      onPointerEnter={aoEntrar}
      onPointerLeave={aoSair}
      role="button"
      tabIndex={0}
      aria-label={varios ? `${grupo.membros.length} postos juntos: aproximar` : `Abrir o posto (${total} item(ns))`}
      onKeyDown={(evento) => {
        if (evento.key === 'Enter' || evento.key === ' ') {
          evento.preventDefault()
          aoClicar()
        }
      }}
    >
      <g filter={filtro}>
        <path
          d={`M ${cx - R * 0.42} ${cy + R * 0.86} Q ${cx} ${cy + R * 1.1} ${grupo.p.x} ${pontaY} Q ${cx} ${cy + R * 1.1} ${cx + R * 0.42} ${cy + R * 0.86} Z`}
          className="pl__pino-bolha"
        />
        <circle cx={cx} cy={cy} r={R} className="pl__pino-bolha" />
      </g>
      {varios ? (
        destaque.slice(0, 3).map((item, i, lista) => {
          const s = px(lista.length === 1 ? 38 : 26)
          const posicoes =
            lista.length === 1
              ? [[0, 0]]
              : lista.length === 2
                ? [
                    [-0.42, 0],
                    [0.42, 0],
                  ]
                : [
                    [-0.42, 0.24],
                    [0.42, 0.24],
                    [0, -0.36],
                  ]
          const [ox, oy] = posicoes[i]
          return <AparelhoNoSvg key={item.id} tipo={item.tipo} x={cx + ox * R - s / 2} y={cy + oy * R - s / 2} tamanho={s} />
        })
      ) : (
        <AparelhoNoSvg tipo={principal.tipo} x={cx - px(21)} y={cy - px(21)} tamanho={px(42)} />
      )}
      {total > 1 && (
        <g className="pl__pino-conta">
          <circle cx={cx + R * 0.74} cy={cy - R * 0.74} r={px(10)} />
          <text x={cx + R * 0.74} y={cy - R * 0.74} fontSize={px(11)}>
            {total}
          </text>
        </g>
      )}
    </g>
  )
}

/* o nome embaixo da cadeira (em cima, quando a cadeira olha para baixo) */
function NomeDaCadeira({ el, texto, fonte, halo, fraco = false }) {
  const frente = noMundo(el, 0, -1)
  const olhaParaBaixo = frente.y - el.y > 0.5
  const y = olhaParaBaixo ? el.y - el.h / 2 - fonte * 0.7 : el.y + el.h / 2 + fonte * 0.95
  return (
    <text x={el.x} y={y} className={`pl__nome ${fraco ? 'is-fraco' : ''}`.trim()} fontSize={fonte} strokeWidth={halo}>
      {texto}
    </text>
  )
}

/** O desenho de cada tipo, no lugar e no angulo dele. */
function Forma({ el, aoApertar, filtroMesa }) {
  const t = `translate(${el.x} ${el.y}) rotate(${el.rot ?? 0})${escalaDoEspelho(el)}`
  const eventos = aoApertar ? { onPointerDown: aoApertar } : {}
  if (el.tipo === 'texto') {
    return (
      <text transform={`translate(${el.x} ${el.y}) rotate(${el.rot ?? 0})`} className="pl__texto" fontSize={el.tam} {...eventos}>
        {el.rotulo}
      </text>
    )
  }
  /* o posto avulso e so o ponto, desenhado com os outros postos */
  if (el.tipo === 'posto') return null
  const { w, h } = el
  if (el.tipo === 'mesa' || el.tipo === 'bloco') {
    const mesa = el.tipo === 'mesa'
    const fonte = el.rotulo ? fonteDoRotulo(el) : 0
    const partes = el.rotulo ? linhas(el.rotulo, (deitado(el) ? h : w) * 0.88, fonte) : []
    const raio = mesa ? Math.min(6, Math.min(w, h) * 0.08) : 0
    return (
      <>
        <g transform={t} {...eventos}>
          <rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            rx={raio}
            className={mesa ? 'pl__mesa' : 'pl__bloco'}
            style={mesa ? { fill: el.cor, stroke: escurecer(el.cor) } : undefined}
            filter={mesa ? filtroMesa : undefined}
          />
        </g>
        {partes.length > 0 && (
          <text
            x={el.x}
            y={el.y - ((partes.length - 1) * fonte * 1.12) / 2}
            className={mesa ? 'pl__rotulo' : 'pl__rotulo pl__rotulo--bloco'}
            fontSize={fonte}
          >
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
        <path d={`M ${-w / 2} ${-h / 2} A ${w} ${h} 0 0 1 ${w / 2} ${h / 2} L ${-w / 2} ${h / 2} Z`} className="pl__abertura" />
        <path d={`M ${-w / 2} ${-h / 2} A ${w} ${h} 0 0 1 ${w / 2} ${h / 2}`} className="pl__arco" />
        <line x1={-w / 2} y1={h / 2} x2={-w / 2} y2={-h / 2} className="pl__folha" />
      </g>
    )
  }
  /* a cadeira vista de cima, com a frente para cima: o assento e o encosto */
  return (
    <g transform={t} {...eventos}>
      <rect x={-w / 2} y={-h / 2} width={w} height={h} className="pl__vao" />
      <rect x={-w * 0.4} y={-h * 0.44} width={w * 0.8} height={h * 0.68} rx={w * 0.2} className="pl__assento" />
      <rect x={-w * 0.45} y={h * 0.22} width={w * 0.9} height={h * 0.24} rx={h * 0.12} className="pl__encosto" />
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
      <circle cx="0" cy={-h / 2 - px(26)} r={r * 1.2} className="pl__alca pl__alca--girar" onPointerDown={(evento) => aoApertar(evento, 'girar')} />
      {cantos.map(([sx, sy]) => (
        <rect
          key={`${sx}${sy}`}
          x={(sx * (w + folga * 2)) / 2 - r}
          y={(sy * (h + folga * 2)) / 2 - r}
          width={r * 2}
          height={r * 2}
          rx={px(2)}
          className="pl__alca"
          onPointerDown={(evento) => aoApertar(evento, 'tamanho')}
        />
      ))}
    </g>
  )
}

/** As bordas da sala na edicao: as alcas dos quatro lados e do canto, e as medidas. */
function BordasDaSala({ W, H, px, aoApertar }) {
  const d = px(24)
  const tique = px(6)
  const alca = (x, y, lado, larga, alta) => (
    <rect
      key={lado}
      x={x - larga / 2}
      y={y - alta / 2}
      width={larga}
      height={alta}
      rx={Math.min(larga, alta) / 2}
      className={`pl__borda pl__borda--${lado}`}
      onPointerDown={(evento) => aoApertar(evento, lado)}
    >
      <title>Arraste para mudar o tamanho da sala</title>
    </rect>
  )
  const comprida = px(44)
  const fina = px(10)
  return (
    <g className="pl__bordas">
      {/* a medida da largura, em cima, e a da altura, a esquerda */}
      <g className="pl__medida">
        <line x1="0" y1={-d} x2={W} y2={-d} />
        <line x1="0" y1={-d - tique} x2="0" y2={-d + tique} />
        <line x1={W} y1={-d - tique} x2={W} y2={-d + tique} />
        <rect x={W / 2 - px(34)} y={-d - px(10)} width={px(68)} height={px(20)} rx={px(10)} className="pl__medida-fundo" />
        <text x={W / 2} y={-d} fontSize={px(11.5)}>
          {metros(W)}
        </text>
        <line x1={-d} y1="0" x2={-d} y2={H} />
        <line x1={-d - tique} y1="0" x2={-d + tique} y2="0" />
        <line x1={-d - tique} y1={H} x2={-d + tique} y2={H} />
        <g transform={`translate(${-d} ${H / 2}) rotate(-90)`}>
          <rect x={-px(34)} y={-px(10)} width={px(68)} height={px(20)} rx={px(10)} className="pl__medida-fundo" />
          <text x="0" y="0" fontSize={px(11.5)}>
            {metros(H)}
          </text>
        </g>
      </g>
      {alca(W, H / 2, 'e', fina, comprida)}
      {alca(0, H / 2, 'w', fina, comprida)}
      {alca(W / 2, H, 's', comprida, fina)}
      {alca(W / 2, 0, 'n', comprida, fina)}
      <circle cx={W} cy={H} r={px(8)} className="pl__borda pl__borda--se" onPointerDown={(evento) => aoApertar(evento, 'se')}>
        <title>Arraste para mudar o tamanho da sala</title>
      </circle>
    </g>
  )
}
