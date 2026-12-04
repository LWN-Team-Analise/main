import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { SALA_MAXIMA, SALA_MINIMA, clarear, ehPosto, emOrdemDeCamada, girar, metros, partesDaMesa, regraDoTamanho, temTamanho } from '@/domain/planta'
import { AparelhoNoSvg, aparelhoPrincipal, emDestaque } from './Aparelho'

/**
 * O DESENHO de uma sala da planta (SVG, em cm).
 *
 * Fora da edicao, os postos com itens viram PINOS como os do Buscar do
 * iPhone: a bolha com o desenho do aparelho principal (o numero diz
 * quantos itens ha) e a pontinha descendo ate o ponto do posto. Os pinos
 * entram com um pulinho e crescem como bolha sob o mouse. Postos muito
 * juntos para a escala viram uma bolha so; clicar nela abre a bolha em
 * LEQUE ali mesmo, sem mudar o zoom: um pino por posto, cada um com a
 * linha ate o seu ponto (antes o clique aproximava ate eles se separarem).
 * Clicar no pino, na cadeira do posto ou no armario (bloco que guarda
 * itens) abre o posto.
 *
 * Na edicao: clicar escolhe; arrastar move, com IMA: as bordas e o meio
 * encostam nos dos outros elementos e nas paredes, com a linha-guia (Alt
 * solta). A porta encosta na parede mais perto (da sala ou de um comodo)
 * e vira sozinha para ela. Os cantos e os lados mudam o tamanho com o
 * lado oposto parado; a bolinha de cima gira (de 15 em 15 graus; com Alt,
 * livre). As BORDAS DA SALA tambem arrastam, com a medida aparecendo. A
 * grade e de 5 cm (com Alt, 1 cm). Nada aqui grava: cada passo volta
 * para a Planta por `aoMudar` / `aoMudarSala`.
 */

const GRADE = 5
/* as margens em volta da sala, em pixels de tela: em cima cabe a bolha
   do pino do posto encostado na parede; dos lados, as medidas da edicao */
const MARGEM_TOPO = 104
const MARGEM = 46
/* o pino, em pixels de tela */
const PINO_RAIO = 28
const PINO_ALTURA = 58
/* o ima, em pixels de tela: a borda encosta na outra a esta distancia; a porta, na parede */
const IMA = 8
const IMA_PORTA = 28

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

/* o retangulo que o texto ocupa (para a selecao), aproximado pela fonte */
const caixaDoTexto = (el) => ({ w: Math.max(20, String(el.rotulo ?? '').length * el.tam * 0.58), h: el.tam * 1.3 })

/** A caixa do elemento no desenho (alinhada aos eixos, ja girada). */
function caixaDe(el) {
  const t = el.tipo === 'texto' ? caixaDoTexto(el) : temTamanho(el.tipo) ? { w: el.w, h: el.h } : { w: 0, h: 0 }
  const r = ((el.rot ?? 0) * Math.PI) / 180
  const cw = Math.abs(t.w * Math.cos(r)) + Math.abs(t.h * Math.sin(r))
  const ch = Math.abs(t.w * Math.sin(r)) + Math.abs(t.h * Math.cos(r))
  return { x0: el.x - cw / 2, x1: el.x + cw / 2, cx: el.x, y0: el.y - ch / 2, y1: el.y + ch / 2, cy: el.y }
}

/** O ponto do posto: o avulso e ele mesmo; o da cadeira, na frente dela (na mesa); o do armario, em cima dele. */
export function pontoDoPosto(el) {
  if (el.tipo === 'posto') return { x: el.x, y: el.y }
  if (el.tipo === 'bloco') return { x: el.x, y: caixaDe(el).y0 }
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

/* a cor e clara (o branco, o amarelo...)? Pela luminancia do #rrggbb */
function corClara(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex ?? ''))
  if (!m) return false
  const n = parseInt(m[1], 16)
  const [r, g, b] = [16, 8, 0].map((d) => ((n >> d) & 255) / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6
}

/* a largura do texto em "em" (medida no canvas, com a fonte da pagina) */
let pincel = null
let familia = 'system-ui, sans-serif'
function larguraDoTexto(texto, peso = 650) {
  if (typeof document === 'undefined') return String(texto).length * 0.6
  if (!pincel) {
    pincel = document.createElement('canvas').getContext('2d')
    familia = getComputedStyle(document.body).fontFamily || familia
  }
  if (!pincel) return String(texto).length * 0.6
  pincel.font = `${peso} 100px ${familia}`
  return pincel.measureText(String(texto)).width / 100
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
const redondo = (el) => el.forma === 'redonda' || el.forma === 'poligono'

/* o tamanho do rotulo: pelo retangulo, e a palavra mais longa sempre cabe na largura */
function fonteDoRotulo(el, maximo = 22) {
  const maior = Math.max(...String(el.rotulo ?? '').split(/\s+/).map((p) => p.length), 1)
  const fator = redondo(el) ? 0.72 : 1
  const largura = (deitado(el) ? el.h : el.w) * fator
  const altura = (deitado(el) ? el.w : el.h) * fator
  return Math.max(4, Math.min(maximo, altura * 0.36, largura * 0.2, (largura * 0.86) / (maior * 0.6)))
}

/* o caminho do retangulo com cada canto no seu raio (cima-esq, cima-dir, baixo-dir, baixo-esq) */
function retangulo(x, y, w, h, [a, b, c, d]) {
  return `M ${x + a} ${y} H ${x + w - b} A ${b} ${b} 0 0 1 ${x + w} ${y + b} V ${y + h - c} A ${c} ${c} 0 0 1 ${x + w - c} ${y + h} H ${x + d} A ${d} ${d} 0 0 1 ${x} ${y + h - d} V ${y + a} A ${a} ${a} 0 0 1 ${x + a} ${y} Z`
}

/* os vertices do poligono regular (o lado de cima reto) */
function pontosDoPoligono(w, h, lados) {
  const n = Math.max(3, lados ?? 6)
  const inicio = -90 + 180 / n
  return Array.from({ length: n }, (_, k) => {
    const a = ((inicio + (k * 360) / n) * Math.PI) / 180
    return `${((w / 2) * Math.cos(a)).toFixed(2)},${((h / 2) * Math.sin(a)).toFixed(2)}`
  }).join(' ')
}

/** O contorno pela forma: retangulo (com raio), elipse ou poligono, centrado. */
function Contorno({ forma, w, h, lados, raio = 0, ...resto }) {
  if (forma === 'redonda') return <ellipse cx="0" cy="0" rx={w / 2} ry={h / 2} {...resto} />
  if (forma === 'poligono') return <polygon points={pontosDoPoligono(w, h, lados)} {...resto} />
  return <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={raio} {...resto} />
}

/* a ordem de desenho e a das camadas (domain/planta: camadaPadrao, ou a
   escolhida a mao). As portas vem depois da parede de fora (o vao corta a
   parede) */

/* os alvos do ima: as bordas e o meio de cada elemento e da sala (menos
   os que estao sendo arrastados: `sem`, os ids) */
function alvosDe(elementos, sem, W, H) {
  const xs = [0, W / 2, W]
  const ys = [0, H / 2, H]
  for (const e of elementos) {
    if (sem.has(e.id) || e.tipo === 'texto' || e.tipo === 'posto' || e.tipo === 'porta') continue
    const c = caixaDe(e)
    xs.push(c.x0, c.cx, c.x1)
    ys.push(c.y0, c.cy, c.y1)
  }
  return { xs, ys }
}

/* a caixa que junta varias caixas (o grupo escolhido) */
function caixaDoGrupo(elementos) {
  const caixas = elementos.map(caixaDe)
  const x0 = Math.min(...caixas.map((c) => c.x0))
  const x1 = Math.max(...caixas.map((c) => c.x1))
  const y0 = Math.min(...caixas.map((c) => c.y0))
  const y1 = Math.max(...caixas.map((c) => c.y1))
  return { x0, x1, cx: (x0 + x1) / 2, y0, y1, cy: (y0 + y1) / 2 }
}

/* o comodo (o bloco "sala") e como o chao: arrastar nele escolhe a area */
const ehComodo = (el) => el?.tipo === 'bloco' && el.variante === 'sala'
const dezena = (v) => Math.round(v * 10) / 10

/* o melhor encaixe de qualquer um dos `meus` valores num dos `alvos` */
function encaixe(meus, alvos, limite) {
  let melhor = null
  for (const v of meus) {
    for (const t of alvos) {
      const d = t - v
      if (Math.abs(d) <= limite && (!melhor || Math.abs(d) < Math.abs(melhor.d))) melhor = { d, t }
    }
  }
  return melhor
}

/* as paredes onde a porta encosta: as quatro da sala, as dos comodos e as paredes soltas */
function paredesDe(elementos, semId, W, H) {
  const centro = { x: W / 2, y: H / 2 }
  const lista = [
    { a: { x: 0, y: 0 }, b: { x: W, y: 0 }, dentro: centro },
    { a: { x: W, y: 0 }, b: { x: W, y: H }, dentro: centro },
    { a: { x: W, y: H }, b: { x: 0, y: H }, dentro: centro },
    { a: { x: 0, y: H }, b: { x: 0, y: 0 }, dentro: centro },
  ]
  for (const e of elementos) {
    if (e.id === semId) continue
    if (e.tipo === 'bloco' && e.variante === 'sala') {
      const c = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([sx, sy]) => noMundo(e, (sx * e.w) / 2, (sy * e.h) / 2))
      for (let i = 0; i < 4; i++) lista.push({ a: c[i], b: c[(i + 1) % 4], reserva: { x: e.x, y: e.y } })
    } else if (e.tipo === 'parede') {
      const longa = e.w >= e.h
      lista.push({
        a: noMundo(e, longa ? -e.w / 2 : 0, longa ? 0 : -e.h / 2),
        b: noMundo(e, longa ? e.w / 2 : 0, longa ? 0 : e.h / 2),
        reserva: centro,
      })
    }
  }
  return lista
}

/**
 * A porta encostada na parede mais perto: o meio do vao (o lado de baixo
 * do quadrado dela) vai para a linha da parede, e ela vira para abrir
 * para dentro (na parede da sala) ou para o lado de onde veio.
 */
function encostarNaParede(el, paredes, limite) {
  const m = noMundo(el, 0, el.h / 2)
  let melhor = null
  for (const s of paredes) {
    const dx = s.b.x - s.a.x
    const dy = s.b.y - s.a.y
    const L = Math.hypot(dx, dy)
    if (L < 1) continue
    const ux = dx / L
    const uy = dy / L
    let t = (m.x - s.a.x) * ux + (m.y - s.a.y) * uy
    t = L >= el.w ? Math.min(L - el.w / 2, Math.max(el.w / 2, t)) : L / 2
    const q = { x: s.a.x + ux * t, y: s.a.y + uy * t }
    const d = Math.hypot(m.x - q.x, m.y - q.y)
    if (d <= limite && (!melhor || d < melhor.d)) melhor = { d, q, ux, uy, s }
  }
  if (!melhor) return null
  const { q, ux, uy, s } = melhor
  /* a folha abre para o -y da porta: a normal (sen, -cos) do angulo da parede */
  const n = { x: uy, y: -ux }
  const lado = (p) => (p.x - q.x) * n.x + (p.y - q.y) * n.y
  let quanto = lado(s.dentro ?? m)
  if (Math.abs(quanto) < 0.5 && s.reserva) quanto = lado(s.reserva)
  let graus = (Math.atan2(uy, ux) * 180) / Math.PI
  if (quanto < 0) graus += 180
  const rot = Math.round(((((graus % 360) + 360) % 360) * 10)) / 10
  const meio = girar(0, el.h / 2, rot)
  return { x: Math.round((q.x - meio.x) * 10) / 10, y: Math.round((q.y - meio.y) * 10) / 10, rot }
}

/**
 * O tamanho novo puxando um canto (ou um lado): o lado oposto fica parado.
 * `canto` [sx, sy] e o canto pego (0 = o lado). A porta mantem a linha da parede.
 */
function redimensionar(o, p, [sx, sy], passo) {
  const enc = (v) => Math.round(v / passo) * passo
  const minimo = passo * 2
  const rot = o.rot ?? 0
  const local = girar(p.x - o.x, p.y - o.y, -rot)
  const ax = (-sx * o.w) / 2
  const ay = (-sy * o.h) / 2
  let w = sx ? Math.max(minimo, enc(sx * (local.x - ax))) : o.w
  let h = sy ? Math.max(minimo, enc(sy * (local.y - ay))) : o.h
  const regra = regraDoTamanho(o)
  if (regra === 'quadrado') w = h = sx && sy ? Math.max(w, h) : sx ? w : h
  if (regra === 'fila') {
    const q = o.qtd ?? 1
    h = Math.max(minimo, Math.round(sx && sy ? Math.max(h, w / q) : sx ? w / q : h))
    w = h * q
  }
  const cx = sx ? ax + (sx * w) / 2 : 0
  let cy = sy ? ay + (sy * h) / 2 : 0
  if (o.tipo === 'porta') cy = o.h / 2 - h / 2
  const g = girar(cx, cy, rot)
  return { w, h, x: Math.round((o.x + g.x) * 10) / 10, y: Math.round((o.y + g.y) * 10) / 10 }
}

/**
 * As etiquetas de nome sem cobrir umas as outras NEM as bolhas dos pinos
 * (`obstaculos`): cada uma vai para o primeiro lugar livre — o dela (embaixo
 * do ponto), as alternativas que ela traz (`alternativas`: em cima da propria
 * bolha, do outro lado da cadeira), uma linha abaixo, do lado da bolha que
 * esta no caminho ou mais abaixo. Sem lugar livre, fica onde cobre menos.
 */
function arrumarEtiquetas(lista, folga, obstaculos = []) {
  const postas = []
  const caixa = (e, x, y) => ({
    x0: x - e.largura / 2 - folga / 2,
    x1: x + e.largura / 2 + folga / 2,
    y0: y - e.altura / 2 - folga / 2,
    y1: y + e.altura / 2 + folga / 2,
  })
  const quantoBate = (c) =>
    obstaculos.reduce((soma, o) => soma + sobrepoe(c, o), 0) + postas.reduce((soma, o) => soma + sobrepoe(c, caixa(o, o.x, o.y)), 0)
  for (const e of lista) {
    const passo = e.altura + folga
    const candidatos = [{ x: e.x, y: e.y }, ...(e.alternativas ?? []), { x: e.x, y: e.y + passo }]
    /* do lado da bolha que esta no caminho */
    const noCaminho = obstaculos.find((o) => sobrepoe(caixa(e, e.x, e.y), o) > 0)
    if (noCaminho) {
      candidatos.push({ x: noCaminho.x1 + e.largura / 2 + folga, y: e.y }, { x: noCaminho.x0 - e.largura / 2 - folga, y: e.y })
    }
    candidatos.push({ x: e.x, y: e.y + passo * 2 }, { x: e.x, y: e.y + passo * 3 })
    let melhor = null
    for (const c of candidatos) {
      const bate = quantoBate(caixa(e, c.x, c.y))
      if (!melhor || bate < melhor.bate) melhor = { ...c, bate }
      if (bate === 0) break
    }
    postas.push({ ...e, x: melhor.x, y: melhor.y })
  }
  return postas
}

/* quanto duas caixas { x0, x1, y0, y1 } se cobrem (a area; 0 = nada) */
function sobrepoe(a, b) {
  return Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0))
}

export default function PlantaDesenho({
  sala,
  editando,
  selecionados = [],
  aoSelecionar,
  aoMudar,
  aoMudarVarios,
  aoPonteiro,
  aoMudarSala,
  aoComecarMudanca,
  aoAbrirPosto,
  aoFecharPosto,
  aoPrevia,
  itensDoPosto,
  nomeCurto,
  corDoSetor,
  postoAberto,
  zoom = 1,
  children,
}) {
  const caixa = useRef(null)
  const svg = useRef(null)
  const arrasto = useRef(null)
  const id = useId().replace(/:/g, '')
  const [tela, setTela] = useState({ largura: 900, altura: 640 })
  /* a escala fica parada enquanto uma borda da sala e arrastada: senao o
     desenho se reajusta a cada passo e a alca foge do cursor */
  const [escalaParada, setEscalaParada] = useState(null)
  /* as linhas-guia do ima, enquanto arrasta */
  const [guias, setGuias] = useState(null)
  /* o retangulo de escolher a area, enquanto arrasta no chao */
  const [area, setArea] = useState(null)
  const marcados = new Set(selecionados)
  const unico = selecionados.length === 1 ? selecionados[0] : null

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

  /* a bolha de varios postos aberta em leque (a chave do grupo), ou null.
     Fecha sozinha ao trocar de sala, de zoom ou entrar na edicao — e com
     o Esc, ou clicando fora dos pinos */
  const [leque, setLeque] = useState(null)
  useEffect(() => setLeque(null), [sala.id, editando, zoom])
  useEffect(() => {
    if (!leque) return undefined
    const tecla = (evento) => {
      if (evento.key === 'Escape') setLeque(null)
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [leque])

  const ponto = (evento) => {
    const p = svg.current.createSVGPoint()
    p.x = evento.clientX
    p.y = evento.clientY
    return p.matrixTransform(svg.current.getScreenCTM().inverse())
  }

  /* com Ctrl (ou Shift) o clique soma a selecao em vez de trocar */
  const somando = (evento) => evento.ctrlKey || evento.metaKey || evento.shiftKey

  /* arrastar no chao (ou num comodo ainda nao escolhido) desenha a area:
     o que fica inteiro dentro dela e escolhido. `comodo`: o clique sem
     arrastar escolhe ele */
  const comecarArea = (evento, comodo = null) => {
    if (!editando || evento.button > 0) return
    evento.stopPropagation()
    evento.preventDefault()
    arrasto.current = { modo: 'area', inicio: ponto(evento), comodo, somar: somando(evento), mexeu: false, ret: null }
    svg.current.setPointerCapture?.(evento.pointerId)
  }

  const comecar = (evento, el, modo, canto = null) => {
    if (!editando) return
    if (el && modo === 'mover') {
      /* Ctrl + clique: poe ou tira da selecao, um por um */
      if (somando(evento)) {
        evento.stopPropagation()
        evento.preventDefault()
        aoSelecionar(marcados.has(el.id) ? selecionados.filter((x) => x !== el.id) : [...selecionados, el.id])
        return
      }
      if (ehComodo(el) && !marcados.has(el.id)) {
        comecarArea(evento, el.id)
        return
      }
    }
    evento.stopPropagation()
    evento.preventDefault()
    /* pegou um dos escolhidos: vai o grupo inteiro junto */
    const grupo =
      el && modo === 'mover' && selecionados.length > 1 && marcados.has(el.id) ? sala.elementos.filter((e) => marcados.has(e.id)) : null
    if (el && !grupo) aoSelecionar([el.id])
    const sem = new Set(grupo ? grupo.map((e) => e.id) : el ? [el.id] : [])
    arrasto.current = {
      modo: grupo ? 'grupo' : modo,
      canto,
      id: el?.id,
      inicio: ponto(evento),
      orig: el ? { ...el } : null,
      origs: grupo ? grupo.map((e) => ({ ...e })) : null,
      caixa: grupo ? caixaDoGrupo(grupo) : null,
      sala: { largura: W, altura: H, elementos: sala.elementos },
      alvos: el && (modo === 'mover' || modo === 'tamanho') ? alvosDe(sala.elementos, sem, W, H) : null,
      paredes: !grupo && el?.tipo === 'porta' && modo === 'mover' ? paredesDe(sala.elementos, el.id, W, H) : null,
      mexeu: false,
    }
    if (modo.startsWith('sala-')) setEscalaParada(escalaBase)
    svg.current.setPointerCapture?.(evento.pointerId)
  }

  const mover = (evento) => {
    const a = arrasto.current
    if (!a) return
    const p = ponto(evento)
    /* so conta como arrasto depois de uns pixels: o clique parado nao
       mexe em nada (nem vira um passo do Desfazer) */
    if (!a.mexeu) {
      if (Math.hypot(p.x - a.inicio.x, p.y - a.inicio.y) * escala < 3) return
      a.mexeu = true
      if (a.modo !== 'area') aoComecarMudanca?.()
    }
    if (a.modo === 'area') {
      a.ret = {
        x0: Math.min(a.inicio.x, p.x),
        y0: Math.min(a.inicio.y, p.y),
        x1: Math.max(a.inicio.x, p.x),
        y1: Math.max(a.inicio.y, p.y),
      }
      setArea(a.ret)
      return
    }
    const livre = evento.altKey
    const passo = livre ? 1 : GRADE
    const enc = (v) => Math.round(v / passo) * passo
    const o = a.orig
    if (a.modo === 'mover') {
      let x = o.x + enc(p.x - a.inicio.x)
      let y = o.y + enc(p.y - a.inicio.y)
      let rot = o.rot ?? 0
      let novasGuias = null
      if (!livre && o.tipo === 'porta') {
        const encostada = encostarNaParede({ ...o, x, y }, a.paredes, IMA_PORTA / escala)
        if (encostada) ({ x, y, rot } = encostada)
      } else if (!livre) {
        const c = caixaDe({ ...o, x, y })
        const ex = encaixe([c.x0, c.cx, c.x1], a.alvos.xs, IMA / escala)
        const ey = encaixe([c.y0, c.cy, c.y1], a.alvos.ys, IMA / escala)
        if (ex) x = Math.round((x + ex.d) * 10) / 10
        if (ey) y = Math.round((y + ey.d) * 10) / 10
        if (ex || ey) novasGuias = { x: ex?.t ?? null, y: ey?.t ?? null }
      }
      aoMudar(a.id, o.tipo === 'porta' ? { x, y, rot } : { x, y })
      setGuias(novasGuias)
    } else if (a.modo === 'grupo') {
      /* o grupo anda junto; a caixa dele encosta nas bordas dos outros */
      let dx = enc(p.x - a.inicio.x)
      let dy = enc(p.y - a.inicio.y)
      let novasGuias = null
      if (!livre) {
        const c = a.caixa
        const ex = encaixe([c.x0 + dx, c.cx + dx, c.x1 + dx], a.alvos.xs, IMA / escala)
        const ey = encaixe([c.y0 + dy, c.cy + dy, c.y1 + dy], a.alvos.ys, IMA / escala)
        if (ex) dx += ex.d
        if (ey) dy += ey.d
        if (ex || ey) novasGuias = { x: ex?.t ?? null, y: ey?.t ?? null }
      }
      aoMudarVarios(Object.fromEntries(a.origs.map((e) => [e.id, { x: dezena(e.x + dx), y: dezena(e.y + dy) }])))
      setGuias(novasGuias)
    } else if (a.modo === 'tamanho') {
      let alvo = p
      let novasGuias = null
      /* o canto puxado encosta nas bordas dos outros (so de 90 em 90 graus) */
      if (!livre && Math.round(o.rot ?? 0) % 90 === 0) {
        const virado = Math.round(o.rot ?? 0) % 180 !== 0
        const ex = (virado ? a.canto[1] : a.canto[0]) ? encaixe([p.x], a.alvos.xs, IMA / escala) : null
        const ey = (virado ? a.canto[0] : a.canto[1]) ? encaixe([p.y], a.alvos.ys, IMA / escala) : null
        alvo = { x: p.x + (ex?.d ?? 0), y: p.y + (ey?.d ?? 0) }
        if (ex || ey) novasGuias = { x: ex?.t ?? null, y: ey?.t ?? null }
      }
      /* encostada, a borda fica exatamente no alvo (sem a grade) */
      aoMudar(a.id, redimensionar(o, alvo, a.canto, novasGuias ? 0.1 : passo))
      setGuias(novasGuias)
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
    const a = arrasto.current
    if (!a) return
    arrasto.current = null
    setEscalaParada(null)
    setGuias(null)
    setArea(null)
    svg.current.releasePointerCapture?.(evento.pointerId)
    if (a.modo === 'area') {
      if (!a.mexeu) {
        /* o clique: no comodo, escolhe ele; no chao, solta a selecao */
        if (a.comodo) aoSelecionar([a.comodo])
        else if (!a.somar) aoSelecionar([])
        return
      }
      const r = a.ret
      const dentro = sala.elementos
        .filter((e) => {
          const c = caixaDe(e)
          return c.x0 >= r.x0 && c.x1 <= r.x1 && c.y0 >= r.y0 && c.y1 <= r.y1
        })
        .map((e) => e.id)
      aoSelecionar(a.somar ? [...new Set([...selecionados, ...dentro])] : dentro)
      return
    }
    /* o clique parado num dos escolhidos: fica so ele */
    if (a.modo === 'grupo' && !a.mexeu) aoSelecionar([a.id])
  }

  /* fora da edicao: a previa (so com mouse). Em coordenadas da TELA — o
     meio do pino, o alto e o pe dele: a previa vai por cima de tudo, e a
     caixa da planta (que rola) nao a corta */
  const mostrarPrevia = (evento, ids) => {
    if (editando || evento.pointerType === 'touch') return
    const r = evento.currentTarget.getBoundingClientRect()
    aoPrevia?.({ ids, x: r.left + r.width / 2, topo: r.top, base: r.bottom })
  }

  /* os nomes e os pontos com o mesmo tamanho na tela em qualquer zoom */
  const fonteNome = px(Math.min(12, Math.max(10, 50 * escala * 0.4)))
  const raioPonto = px(4.5)
  const parede = px(Math.min(8, Math.max(3, 10 * escala)))

  const corDaCadeira = (el) => (el.setor ? corDoSetor?.(el.setor) : null) ?? (el.cor || null)
  const ctx = {
    filtroMesa: `url(#${id}mesa)`,
    hachura: `url(#${id}hachura)`,
    hachuraEscura: `url(#${id}hachuraEscura)`,
    paredeFina: Math.max(px(2.5), parede * 0.55),
    corte: parede + px(2),
    corDaParte: (p) => {
      const s = p.setor ? corDoSetor?.(p.setor) : null
      return s ? clarear(s, 0.5) : p.cor || '#fce9a4'
    },
    corDaCadeira,
    /* fora da edicao os nomes vao para a camada de cima (TextoDe) */
    textosEmCima: !editando,
  }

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

  /* O FOCO: com um leque aberto, ou com um posto aberto, so ele aparece —
     os outros pinos, os pontos e os nomes de cima deles somem de vez (antes
     ficavam apagados pela metade). Clicar fora fecha e tudo volta. */
  const grupoDoLeque = leque ? (pinos.find((g) => chaveDoGrupo(g) === leque) ?? null) : null
  const foco = (() => {
    if (editando) return null
    if (grupoDoLeque) return new Set(grupoDoLeque.membros.map((m) => m.el.id))
    if (!postoAberto || !sala.elementos.some((e) => e.id === postoAberto)) return null
    const doGrupo = pinos.find((g) => g.membros.some((m) => m.el.id === postoAberto))
    return new Set([postoAberto, ...(doGrupo ? doGrupo.membros.map((m) => m.el.id) : [])])
  })()
  const foraDoFoco = (ids) => Boolean(foco) && !ids.some((id) => foco.has(id))

  /* O LEQUE: a bolha de varios postos aberta ali mesmo, sem zoom. Um pino
     por posto (da esquerda para a direita, como estao na sala), lado a
     lado num arco por cima dos pontos — ou por baixo, quando o posto
     encosta no alto e a bolha nao caberia —, ate 5 por linha. Em pixels
     de tela, como o pino: cabe igual em qualquer zoom. */
  const posicoesDoLeque = (g) => {
    const membros = [...g.membros].sort((a, b) => a.p.x - b.p.x || a.p.y - b.p.y)
    const n = membros.length
    const porLinha = Math.min(n, 5)
    const linhas = Math.ceil(n / porLinha)
    const passo = px(PINO_RAIO * 2 + 12)
    const subida = px(PINO_ALTURA + 30)
    const entreLinhas = px(PINO_RAIO * 2 + 16)
    const raio = px(PINO_RAIO)
    const topo = g.p.y - subida - (linhas - 1) * entreLinhas - raio * 1.3
    const acima = topo >= -px(MARGEM_TOPO)
    const base = acima ? g.p.y : Math.max(...membros.map((m) => m.p.y))
    const largura = (porLinha - 1) * passo
    const minX = -px(MARGEM) + largura / 2 + raio
    const maxX = W + px(MARGEM) - largura / 2 - raio
    const meio = minX <= maxX ? Math.min(maxX, Math.max(minX, g.p.x)) : W / 2
    return membros.map((m, i) => {
      const linha = Math.floor(i / porLinha)
      const naLinha = Math.min(porLinha, n - linha * porLinha)
      const coluna = i % porLinha
      const t = naLinha > 1 ? (coluna / (naLinha - 1)) * 2 - 1 : 0
      /* o do meio um pouco mais alto: o arco */
      const dy = subida + linha * entreLinhas + px(12) * (1 - t * t)
      return {
        m,
        indice: i,
        c: { x: meio + (coluna - (naLinha - 1) / 2) * passo, y: acima ? base - dy : base + dy },
      }
    })
  }

  /* de baixo para cima: a camada de cada um (a escolhida, ou a do tipo) */
  const ordem = emOrdemDeCamada(sala.elementos.filter((e) => e.tipo !== 'porta'))
  const portas = sala.elementos.filter((e) => e.tipo === 'porta')

  /* o que cada elemento faz com o ponteiro: na edicao arrasta; fora, a
     cadeira do posto e o armario abrem o posto */
  const abreSozinho = (el) => !editando && ehPosto(el) && el.tipo !== 'posto'
  const eventosDe = (el) => {
    if (editando) return { onPointerDown: (evento) => comecar(evento, el, 'mover') }
    if (!abreSozinho(el)) return {}
    return {
      onClick: () => aoAbrirPosto(el.id),
      onPointerEnter: (evento) => mostrarPrevia(evento, [el.id]),
      onPointerLeave: () => aoPrevia?.(null),
      role: 'button',
      tabIndex: 0,
      'aria-label': `Abrir ${nomeCurto(el).texto || (el.tipo === 'bloco' ? 'o armário' : 'o assento')} (${itensDoPosto(el.id).length} item(ns))`,
      onKeyDown: (evento) => {
        if (evento.key === 'Enter' || evento.key === ' ') {
          evento.preventDefault()
          aoAbrirPosto(el.id)
        }
      },
    }
  }

  /* as etiquetas de nome: as legendas dos pinos primeiro, depois as das cadeiras */
  const alturaEtiqueta = fonteNome * 1.7
  const etiqueta = (chave, x, y, texto, { cor = null, fraca = false, ids = [] } = {}) => {
    const larguraTexto = larguraDoTexto(texto) * fonteNome
    const bolinha = cor ? fonteNome * 0.3 : 0
    const largura = larguraTexto + fonteNome * 1.3 + (cor ? bolinha * 2 + fonteNome * 0.4 : 0)
    /* ids: os postos do pino (ou o posto avulso) — o nome some com eles
       fora do foco; o nome da cadeira sem item fica (nao e equipamento) */
    return { chave, x, y, texto, cor, fraca, ids, largura, altura: alturaEtiqueta, larguraTexto, bolinha }
  }
  /* o que os nomes nao podem cobrir: a bolha de cada pino (com o numero), a
     pontinha ate o ponto e os pontos dos postos */
  const raioPino = px(PINO_RAIO)
  const obstaculos = [
    ...pinos.flatMap((g) => {
      const cy = g.p.y - px(PINO_ALTURA)
      return [
        { x0: g.p.x - raioPino, x1: g.p.x + raioPino + px(4), y0: cy - raioPino - px(4), y1: cy + raioPino },
        { x0: g.p.x - raioPino * 0.45, x1: g.p.x + raioPino * 0.45, y0: cy + raioPino, y1: g.p.y - px(3) },
      ]
    }),
    ...postos
      .filter((el) => el.tipo !== 'bloco')
      .map((el) => {
        const p = pontoDoPosto(el)
        return { x0: p.x - px(4), x1: p.x + px(4), y0: p.y - px(4), y1: p.y + px(4) }
      }),
  ]
  const etiquetas = arrumarEtiquetas(
        [
          ...pinos.flatMap((g) => {
            const nomes = g.membros
              .filter((m) => m.el.tipo !== 'bloco')
              .map((m) => nomeCurto(m.el).texto)
              .filter(Boolean)
            if (!nomes.length) return []
            const texto = nomes.length <= 2 ? nomes.join(' · ') : `${nomes.slice(0, 2).join(' · ')} +${nomes.length - 2}`
            const membro = g.membros.find((m) => m.el.tipo === 'cadeira')?.el
            const e = etiqueta(`l${g.membros[0].el.id}`, g.p.x, Math.max(...g.membros.map((m) => m.p.y)) + px(6) + alturaEtiqueta / 2, texto, {
              cor: g.membros.length === 1 && membro ? corDaCadeira(membro) : null,
              ids: g.membros.map((m) => m.el.id),
            })
            /* tapado embaixo (pela bolha de quem senta na frente): em cima da propria bolha */
            e.alternativas = [{ x: g.p.x, y: g.p.y - px(PINO_ALTURA) - raioPino - px(8) - alturaEtiqueta / 2 }]
            return [e]
          }),
          ...postos
            .filter((el) => el.tipo === 'posto' && !noPino.has(el.id))
            .map((el) => etiqueta(`n${el.id}`, el.x, el.y + px(8) + alturaEtiqueta / 2, nomeCurto(el).texto, { ids: [el.id] })),
          ...sala.elementos.flatMap((el) => {
            if (el.tipo !== 'cadeira' || noPino.has(el.id)) return []
            const { texto, fraco } = nomeCurto(el)
            if (!texto) return []
            const c = caixaDe(el)
            const frente = noMundo(el, 0, -1)
            const olhaParaBaixo = frente.y - el.y > 0.5
            const emCima = c.y0 - alturaEtiqueta / 2 - px(3)
            const embaixo = c.y1 + alturaEtiqueta / 2 + px(3)
            const e = etiqueta(`n${el.id}`, el.x, olhaParaBaixo ? emCima : embaixo, texto, { cor: corDaCadeira(el), fraca: fraco })
            /* tapado: do outro lado da cadeira */
            e.alternativas = [{ x: el.x, y: olhaParaBaixo ? embaixo : emCima }]
            return [e]
          }),
        ],
        px(3),
        obstaculos,
      )

  /* O NOME DA MESA, DA SALA E DO MOVEL: no meio, ou, se uma bolha (ou um
     nome) tapa o meio, no primeiro lugar livre dentro do proprio desenho; a
     mesa e o movel ainda podem ir para fora, colados num dos lados. Sem
     lugar livre, fica no meio, por baixo das bolhas (o aparelho nao some
     atras do texto). O texto solto fica onde foi posto: por cima, ou por
     baixo se bate numa bolha. */
  const caixasDosNomes = etiquetas.map((e) => ({ x0: e.x - e.largura / 2, x1: e.x + e.largura / 2, y0: e.y - e.altura / 2, y1: e.y + e.altura / 2 }))
  const tapa = (c) => obstaculos.some((o) => sobrepoe(c, o) > 0) || caixasDosNomes.some((o) => sobrepoe(c, o) > 0)
  const lugarDosTextos = new Map()
  if (!editando) {
    for (const el of ordem) {
      if (el.tipo === 'texto') {
        lugarDosTextos.set(el.id, { dx: 0, dy: 0, livre: !obstaculos.some((o) => sobrepoe(caixaDe(el), o) > 0) })
        continue
      }
      const maximo = el.tipo === 'bloco' && (el.variante ?? 'bloco') === 'sala' ? 26 : 22
      const medida = medidaDoRotulo(el, maximo)
      if (!medida) continue
      const c = caixaDe(el)
      const folgaX = Math.max(0, (c.x1 - c.x0 - medida.largura) / 2 - px(2))
      const folgaY = Math.max(0, (c.y1 - c.y0 - medida.altura) / 2 - px(2))
      const passoY = medida.altura * 0.55
      const passoX = medida.largura * 0.35
      const desvios = [[0, 0]]
      for (let i = 1; i * passoY <= folgaY; i++) desvios.push([0, -i * passoY], [0, i * passoY])
      for (let i = 1; i * passoX <= folgaX; i++) desvios.push([-i * passoX, 0], [i * passoX, 0])
      const caixaEm = (dx, dy) => ({
        x0: el.x + dx - medida.largura / 2,
        x1: el.x + dx + medida.largura / 2,
        y0: el.y + dy - medida.altura / 2,
        y1: el.y + dy + medida.altura / 2,
      })
      const i = desvios.findIndex(([dx, dy]) => !tapa(caixaEm(dx, dy)))
      let lugar = i >= 0 ? { dx: desvios[i][0], dy: desvios[i][1], livre: true, fora: false } : null
      if (!lugar && (el.tipo === 'mesa' || (el.variante ?? 'bloco') === 'bloco')) {
        /* fora: colado num lado (direita, esquerda, embaixo, em cima); se uma
           bolha ou um nome bate ali, empurra para longe ate passar dele, sem
           se afastar demais do proprio desenho */
        const lado = px(6)
        const limite = Math.max(px(70), medida.largura)
        const coisas = [...obstaculos, ...caixasDosNomes]
        for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          let dx = sx > 0 ? c.x1 + lado + medida.largura / 2 - el.x : sx < 0 ? c.x0 - lado - medida.largura / 2 - el.x : 0
          let dy = sy > 0 ? c.y1 + lado + medida.altura / 2 - el.y : sy < 0 ? c.y0 - lado - medida.altura / 2 - el.y : 0
          for (let passo = 0; passo < 6 && !lugar; passo++) {
            const caixaAqui = caixaEm(dx, dy)
            const batem = coisas.filter((o) => sobrepoe(caixaAqui, o) > 0)
            if (!batem.length) {
              lugar = { dx, dy, livre: true, fora: true }
              break
            }
            if (sx > 0) dx += Math.max(...batem.map((o) => o.x1)) - caixaAqui.x0 + px(2)
            else if (sx < 0) dx -= caixaAqui.x1 - Math.min(...batem.map((o) => o.x0)) + px(2)
            else if (sy > 0) dy += Math.max(...batem.map((o) => o.y1)) - caixaAqui.y0 + px(2)
            else dy -= caixaAqui.y1 - Math.min(...batem.map((o) => o.y0)) + px(2)
            const longe = sx > 0 ? el.x + dx - medida.largura / 2 - c.x1 : sx < 0 ? c.x0 - (el.x + dx + medida.largura / 2) : sy > 0 ? el.y + dy - medida.altura / 2 - c.y1 : c.y0 - (el.y + dy + medida.altura / 2)
            if (longe > limite) break
          }
          if (lugar) break
        }
      }
      lugarDosTextos.set(el.id, lugar ?? { dx: 0, dy: 0, livre: false })
    }
  }

  return (
    <div
      className={`pl ${editando ? 'is-editando' : ''}`.trim()}
      ref={caixa}
      onClick={(evento) => {
        /* clicar fora dos pinos (na sala ou no fundo em volta) fecha o leque
           e o posto aberto; clicar noutro posto (a cadeira, o armario) abre ele */
        if (editando || evento.target.closest?.('.pl__pino, .pl__leque-fechar, .is-clicavel')) return
        if (leque) setLeque(null)
        if (postoAberto) aoFecharPosto?.()
      }}
    >
      <svg
        ref={svg}
        className="pl__svg"
        viewBox={`${-px(MARGEM)} ${-px(MARGEM_TOPO)} ${W + px(MARGEM * 2)} ${H + px(MARGEM_TOPO + MARGEM)}`}
        width={larguraSvg}
        height={alturaSvg}
        onPointerMove={(evento) => {
          /* onde o mouse esta (o Ctrl+V cola ali) */
          if (editando) aoPonteiro?.(ponto(evento))
          mover(evento)
        }}
        onPointerLeave={() => aoPonteiro?.(null)}
        onPointerUp={soltar}
        onPointerCancel={soltar}
        onPointerDown={(evento) => editando && comecarArea(evento)}
        role="img"
        aria-label={`Planta da sala ${sala.nome}`}
      >
        <defs>
          <filter id={`${id}chao`} x="-10%" y="-10%" width="120%" height="120%">
            <feDropShadow dx="0" dy={px(6)} stdDeviation={px(10)} floodColor="#0f172a" floodOpacity="0.16" />
          </filter>
          <filter id={`${id}mesa`} x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy={px(1.5)} stdDeviation={px(1.8)} floodColor="#0f172a" floodOpacity="0.2" />
          </filter>
          <filter id={`${id}pino`} x="-50%" y="-50%" width="200%" height="200%">
            <feDropShadow dx="0" dy={px(3)} stdDeviation={px(4)} floodColor="#000000" floodOpacity="0.35" />
          </filter>
          <radialGradient id={`${id}brilho`} cx="34%" cy="28%" r="70%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.32" />
            <stop offset="55%" stopColor="#ffffff" stopOpacity="0.05" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
          <pattern id={`${id}grade`} width="50" height="50" patternUnits="userSpaceOnUse">
            <path d="M 50 0 L 0 0 0 50" className="pl__grade" />
          </pattern>
          <pattern id={`${id}hachura`} width={px(7)} height={px(7)} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2={px(7)} className="pl__hachura" strokeWidth={px(1.6)} />
          </pattern>
          {/* a hachura escura, para o pilar de cor clara (a branca sumia nele) */}
          <pattern id={`${id}hachuraEscura`} width={px(7)} height={px(7)} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2={px(7)} className="pl__hachura pl__hachura--escura" strokeWidth={px(1.6)} />
          </pattern>
        </defs>

        {/* o chao da sala */}
        <rect x="0" y="0" width={W} height={H} className="pl__chao" filter={`url(#${id}chao)`} />
        {editando && <rect x="0" y="0" width={W} height={H} fill={`url(#${id}grade)`} pointerEvents="none" />}

        {ordem.map((el) => {
          const sel = editando && marcados.has(el.id)
          return (
            <g
              key={el.id}
              className={`pl__el pl__el--${el.tipo} ${sel ? 'is-sel' : ''} ${abreSozinho(el) ? 'is-clicavel' : ''} ${postoAberto === el.id ? 'is-aceso' : ''}`.trim()}
              {...eventosDe(el)}
            >
              <Forma el={el} ctx={ctx} />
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

        {/* as portas, por cima da parede (o vao corta a linha) */}
        {portas.map((el) => (
          <g key={el.id} className={`pl__el pl__el--porta ${editando && marcados.has(el.id) ? 'is-sel' : ''}`.trim()} {...eventosDe(el)}>
            <Porta el={el} ctx={ctx} />
          </g>
        ))}

        {/* as linhas-guia do ima */}
        {editando && guias && (
          <g className="pl__guias" pointerEvents="none">
            {guias.x !== null && <line x1={guias.x} y1={-px(14)} x2={guias.x} y2={H + px(14)} />}
            {guias.y !== null && <line x1={-px(14)} y1={guias.y} x2={W + px(14)} y2={guias.y} />}
          </g>
        )}

        {/* o ponto de cada posto (o armario nao tem: e ele mesmo que abre) */}
        {postos
          .filter((el) => el.tipo !== 'bloco')
          .map((el) => {
            const p = pontoDoPosto(el)
            const aceso = postoAberto === el.id || (editando && marcados.has(el.id))
            /* o posto com itens abre pelo pino (o equipamento): o ponto embaixo
               dele so marca o lugar, sem clique. O posto vazio abre pelo ponto */
            const clicavel = !editando && !noPino.has(el.id)
            const oculto = foraDoFoco([el.id])
            return (
              <g
                key={`p${el.id}`}
                className={`pl__posto ${aceso ? 'is-aceso' : ''} ${clicavel ? 'is-clicavel' : ''} ${!editando && !clicavel ? 'is-mudo' : ''} ${oculto ? 'is-oculto' : ''}`
                  .replace(/\s+/g, ' ')
                  .trim()}
                onPointerDown={(evento) => editando && comecar(evento, el, 'mover')}
                onClick={() => clicavel && aoAbrirPosto(el.id)}
                onPointerEnter={(evento) => clicavel && mostrarPrevia(evento, [el.id])}
                onPointerLeave={() => clicavel && aoPrevia?.(null)}
                role={clicavel ? 'button' : undefined}
                tabIndex={clicavel ? 0 : undefined}
                aria-hidden={oculto || undefined}
                aria-label={clicavel ? `${el.equipamento ? 'Equipamento' : 'Assento'} ${nomeCurto(el).texto || ''}: ${itensDoPosto(el.id).length} item(ns)` : undefined}
                onKeyDown={(evento) => {
                  if (clicavel && (evento.key === 'Enter' || evento.key === ' ')) {
                    evento.preventDefault()
                    aoAbrirPosto(el.id)
                  }
                }}
              >
                {/* a area de toque, maior que o ponto: so no ponto que abre (ou arrasta) */}
                {(clicavel || editando) && <circle cx={p.x} cy={p.y} r={px(14)} className="pl__toque" />}
                {el.equipamento ? (
                  /* o equipamento independente: uma telinha no lugar do ponto */
                  <g className="pl__ponto pl__ponto--equip" strokeWidth={px(1.4)}>
                    <rect x={p.x - px(7)} y={p.y - px(6)} width={px(14)} height={px(9.5)} rx={px(1.8)} />
                    <rect x={p.x - px(3.5)} y={p.y + px(4.4)} width={px(7)} height={px(2.4)} rx={px(1)} />
                  </g>
                ) : (
                  <circle cx={p.x} cy={p.y} r={raioPonto * (itensDoPosto(el.id).length ? 1 : 1.35)} className="pl__ponto" strokeWidth={px(1.6)} />
                )}
              </g>
            )
          })}

        {/* os textos que nao acharam lugar livre: por baixo das bolhas */}
        <g className="pl__textos" pointerEvents="none">
          {ordem.map((el) => {
            const lugar = lugarDosTextos.get(el.id)
            return lugar && !lugar.livre ? <TextoDe key={`t${el.id}`} el={el} /> : null
          })}
        </g>

        {/* os pinos, como no Buscar. Com um leque (ou um posto) aberto, os
            outros somem (o foco) e o leque vem por ultimo, por cima de todos */}
        <g className="pl__pinos">
          {pinos.map((g, i) => {
            const chave = chaveDoGrupo(g)
            if (chave === leque) return null
            return (
              <Pino
                key={chave}
                grupo={g}
                indice={i}
                px={px}
                filtro={`url(#${id}pino)`}
                brilho={`url(#${id}brilho)`}
                aceso={g.membros.some((m) => m.el.id === postoAberto)}
                oculto={foraDoFoco(g.membros.map((m) => m.el.id))}
                aoClicar={() => {
                  if (g.membros.length === 1) {
                    aoAbrirPosto(g.membros[0].el.id)
                    return
                  }
                  /* varios postos na mesma bolha: abre em leque ali mesmo,
                     sem mudar o zoom (so um leque aberto por vez) */
                  aoPrevia?.(null)
                  setLeque(chave)
                }}
                aoEntrar={(evento) => mostrarPrevia(evento, g.membros.map((m) => m.el.id))}
                aoSair={() => aoPrevia?.(null)}
              />
            )
          })}
        </g>
        {(() => {
          const g = grupoDoLeque
          if (!g) return null
          return (
            <Leque
              key={leque}
              posicoes={posicoesDoLeque(g)}
              origem={g.p}
              px={px}
              filtro={`url(#${id}pino)`}
              brilho={`url(#${id}brilho)`}
              postoAberto={postoAberto}
              aoAbrir={(postoId) => {
                aoPrevia?.(null)
                aoAbrirPosto(postoId)
              }}
              aoEntrar={mostrarPrevia}
              aoSair={() => aoPrevia?.(null)}
              aoFechar={() => setLeque(null)}
            />
          )
        })()}

        {/* OS TEXTOS, por cima dos pinos: o nome das mesas, das salas, dos
            moveis e os textos soltos; o nome das portas; e o de quem senta.
            Antes ficavam embaixo e o pino tapava. Sem clique: o clique passa
            para o que esta embaixo */}
        <g className="pl__textos" pointerEvents="none">
          {ordem.map((el) => {
            const lugar = lugarDosTextos.get(el.id)
            return lugar?.livre ? <TextoDe key={`t${el.id}`} el={el} dx={lugar.dx} dy={lugar.dy} fora={lugar.fora} /> : null
          })}
          {portas
            .filter((el) => el.rotulo)
            .map((el) => {
              const p = noMundo(el, 0, el.h / 2 + ctx.corte / 2 + alturaEtiqueta * 0.62)
              let giro = ((el.rot ?? 0) % 360 + 360) % 360
              if (giro > 90 && giro <= 270) giro -= 180
              const e = etiqueta(`p${el.id}`, p.x, p.y, el.rotulo)
              return (
                <g key={e.chave} transform={`rotate(${giro} ${p.x} ${p.y})`} className="pl__porta-nome">
                  <Etiqueta e={e} fonte={fonteNome * 0.95} />
                </g>
              )
            })}
          {/* os nomes de quem senta: etiquetas com a cor do setor */}
          {etiquetas.map((e) => (
            <Etiqueta key={e.chave} e={e} fonte={fonteNome} oculta={foraDoFoco(e.ids)} />
          ))}
        </g>

        {/* a selecao: um elemento tem as alcas; varios, o contorno de cada um e a caixa do grupo */}
        {editando &&
          (() => {
            if (unico) {
              const el = sala.elementos.find((e) => e.id === unico)
              return el ? <Alcas el={el} px={px} aoApertar={(evento, modo, canto) => comecar(evento, el, modo, canto)} /> : null
            }
            const grupo = sala.elementos.filter((e) => marcados.has(e.id))
            if (grupo.length < 2) return null
            const c = caixaDoGrupo(grupo)
            const folga = px(10)
            return (
              <g pointerEvents="none">
                {grupo.map((el) => (
                  <Contornado key={el.id} el={el} px={px} />
                ))}
                <rect
                  x={c.x0 - folga}
                  y={c.y0 - folga}
                  width={c.x1 - c.x0 + folga * 2}
                  height={c.y1 - c.y0 + folga * 2}
                  className="pl__selecao pl__selecao--grupo"
                />
              </g>
            )
          })()}

        {/* a area sendo escolhida */}
        {editando && area && (
          <rect x={area.x0} y={area.y0} width={area.x1 - area.x0} height={area.y1 - area.y0} className="pl__area" pointerEvents="none" />
        )}

        {/* as bordas da sala e as medidas */}
        {editando && <BordasDaSala W={W} H={H} px={px} aoApertar={(evento, lado) => comecar(evento, null, `sala-${lado}`)} />}
      </svg>
      {/* a previa do posto (ela mesma vai num portal, por cima de tudo) */}
      {children}
    </div>
  )
}

/** O pino do Buscar: a bolha com o aparelho, o numero e a pontinha ate o ponto. */
function Pino({ grupo, indice, px, filtro, brilho, aceso, aoClicar, aoEntrar, aoSair, centro = null, oculto = false }) {
  const R = px(PINO_RAIO)
  /* no leque a bolha sai do lugar (`centro`) e a linha ate o ponto faz o
     papel da pontinha */
  const cx = centro ? centro.x : grupo.p.x
  const cy = centro ? centro.y : grupo.p.y - px(PINO_ALTURA)
  const pontaY = grupo.p.y - px(5)
  const varios = grupo.membros.length > 1
  const destaque = emDestaque(grupo.itens)
  const principal = varios ? null : aparelhoPrincipal(grupo.itens)
  const total = grupo.itens.length
  return (
    <g
      className={`pl__pino ${aceso ? 'is-aceso' : ''} ${oculto ? 'is-oculto' : ''}`.replace(/\s+/g, ' ').trim()}
      style={{ '--atraso': `${Math.min(indice, 20) * 45}ms` }}
      onClick={aoClicar}
      onPointerEnter={aoEntrar}
      onPointerLeave={aoSair}
      role="button"
      tabIndex={oculto ? -1 : 0}
      aria-hidden={oculto || undefined}
      aria-label={varios ? `${grupo.membros.length} assentos juntos: abrir aqui` : `Abrir o assento (${total} item(ns))`}
      onKeyDown={(evento) => {
        if (evento.key === 'Enter' || evento.key === ' ') {
          evento.preventDefault()
          aoClicar()
        }
      }}
    >
      {/* a onda que sai do ponto (no mouse e no posto aberto) */}
      <circle cx={grupo.p.x} cy={grupo.p.y} r={px(10)} className="pl__pino-onda" strokeWidth={px(2)} />
      <g className="pl__pino-corpo">
        <g filter={filtro}>
          {!centro && (
            <path
              d={`M ${cx - R * 0.42} ${cy + R * 0.86} Q ${cx} ${cy + R * 1.1} ${grupo.p.x} ${pontaY} Q ${cx} ${cy + R * 1.1} ${cx + R * 0.42} ${cy + R * 0.86} Z`}
              className="pl__pino-bolha"
            />
          )}
          <circle cx={cx} cy={cy} r={R} className="pl__pino-bolha" />
        </g>
        <circle cx={cx} cy={cy} r={R} fill={brilho} className="pl__pino-brilho" />
        <g className="pl__pino-icone">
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
        </g>
        {total > 1 && (
          <g className="pl__pino-conta">
            <circle cx={cx + R * 0.74} cy={cy - R * 0.74} r={px(10)} />
            <text x={cx + R * 0.74} y={cy - R * 0.74} fontSize={px(11)}>
              {total}
            </text>
          </g>
        )}
      </g>
    </g>
  )
}

/** A chave de um grupo de pinos: os ids dos postos dele. */
const chaveDoGrupo = (g) => g.membros.map((m) => m.el.id).join('-')

/**
 * A bolha de varios postos aberta em LEQUE: as linhas de cada ponto ate o
 * seu pino (por baixo), os pinos (um por posto, que abrem o posto como os
 * de sempre) e, no lugar da bolha, o x que fecha.
 */
function Leque({ posicoes, origem, px, filtro, brilho, postoAberto, aoAbrir, aoEntrar, aoSair, aoFechar }) {
  return (
    <g className="pl__leque">
      {posicoes.map(({ m, c, indice }) => (
        <g key={`l${m.el.id}`} className="pl__leque-linha" style={{ '--atraso': `${indice * 40}ms` }}>
          <line x1={m.p.x} y1={m.p.y} x2={c.x} y2={c.y} strokeWidth={px(1.6)} />
          <circle cx={m.p.x} cy={m.p.y} r={px(3.4)} />
        </g>
      ))}
      <g
        className="pl__leque-fechar"
        role="button"
        tabIndex={0}
        aria-label="Fechar os assentos"
        onClick={aoFechar}
        onKeyDown={(evento) => {
          if (evento.key === 'Enter' || evento.key === ' ') {
            evento.preventDefault()
            aoFechar()
          }
        }}
      >
        <circle cx={origem.x} cy={origem.y} r={px(11)} strokeWidth={px(1.4)} />
        <path
          d={`M ${origem.x - px(4)} ${origem.y - px(4)} L ${origem.x + px(4)} ${origem.y + px(4)} M ${origem.x + px(4)} ${origem.y - px(4)} L ${origem.x - px(4)} ${origem.y + px(4)}`}
          strokeWidth={px(1.8)}
        />
      </g>
      {posicoes.map(({ m, c, indice }) => (
        <Pino
          key={m.el.id}
          grupo={{ membros: [m], p: m.p, itens: m.itens }}
          centro={c}
          indice={indice}
          px={px}
          filtro={filtro}
          brilho={brilho}
          aceso={m.el.id === postoAberto}
          aoClicar={() => aoAbrir(m.el.id)}
          aoEntrar={(evento) => aoEntrar(evento, [m.el.id])}
          aoSair={aoSair}
        />
      ))}
    </g>
  )
}

/** A etiqueta do nome: a pilula com a bolinha da cor do setor. */
function Etiqueta({ e, fonte, oculta = false }) {
  const escalaFonte = fonte / (e.altura / 1.7)
  const largura = e.largura * escalaFonte
  const altura = e.altura * escalaFonte
  const larguraTexto = e.larguraTexto * escalaFonte
  const bolinha = e.bolinha * escalaFonte
  const x0 = e.x - largura / 2
  const inicioTexto = x0 + fonte * 0.65 + (e.cor ? bolinha * 2 + fonte * 0.4 : 0)
  return (
    <g className={`pl__etiqueta ${e.fraca ? 'is-fraca' : ''} ${oculta ? 'is-oculta' : ''}`.replace(/\s+/g, ' ').trim()} pointerEvents="none">
      <rect x={x0} y={e.y - altura / 2} width={largura} height={altura} rx={altura / 2} className="pl__etiqueta-fundo" />
      {e.cor && <circle cx={x0 + fonte * 0.65 + bolinha} cy={e.y} r={bolinha} fill={e.cor} className="pl__etiqueta-cor" />}
      <text x={inicioTexto + larguraTexto / 2} y={e.y} fontSize={fonte} className="pl__etiqueta-texto">
        {e.texto}
      </text>
    </g>
  )
}

/** O nome no meio da mesa, do bloco ou da sala (sem girar, sempre de pe). */
function Rotulo({ el, classe, maximo = 22, sub = '', dx = 0, dy = 0 }) {
  if (!el.rotulo) return null
  const fonte = fonteDoRotulo(el, maximo)
  const largura = (deitado(el) ? el.h : el.w) * (redondo(el) ? 0.72 : 1)
  const altura = deitado(el) ? el.w : el.h
  const partes = linhas(el.rotulo, largura * 0.88, fonte)
  const comSub = sub && altura > fonte * 1.12 * (partes.length + 2)
  const total = partes.length + (comSub ? 0.9 : 0)
  const x = el.x + dx
  return (
    <text x={x} y={el.y + dy - ((total - 1) * fonte * 1.12) / 2} className={classe} fontSize={fonte}>
      {partes.map((linha, i) => (
        <tspan key={i} x={x} dy={i === 0 ? 0 : fonte * 1.12}>
          {linha}
        </tspan>
      ))}
      {comSub && (
        <tspan x={x} dy={fonte * 1.05} className="pl__rotulo-sub" fontSize={fonte * 0.62}>
          {sub}
        </tspan>
      )}
    </text>
  )
}

/** O texto solto (a ferramenta Texto), girado como foi posto. */
function TextoSolto({ el }) {
  return (
    <text transform={`translate(${el.x} ${el.y}) rotate(${el.rot ?? 0})`} className="pl__texto" fontSize={el.tam}>
      {el.rotulo}
    </text>
  )
}

/**
 * O texto de um elemento, na camada de cima (fora da edicao): o mesmo que
 * a Forma desenharia dentro dela, so que depois dos pinos.
 */
function TextoDe({ el, dx = 0, dy = 0, fora = false }) {
  if (el.tipo === 'texto') return <TextoSolto el={el} />
  /* fora do desenho o nome fica no chao: a cor do texto do chao */
  const extra = fora ? ' pl__rotulo--fora' : ''
  if (el.tipo === 'mesa') return <Rotulo el={el} classe={`pl__rotulo${extra}`} dx={dx} dy={dy} />
  if (el.tipo !== 'bloco') return null
  const variante = el.variante ?? 'bloco'
  if (variante === 'pilar') return null
  if (variante === 'sala') return <Rotulo el={el} classe="pl__rotulo pl__rotulo--sala" maximo={26} dx={dx} dy={dy} />
  return <Rotulo el={el} classe={`pl__rotulo pl__rotulo--movel${extra}`} dx={dx} dy={dy} />
}

/**
 * O tamanho do nome no meio da mesa, da sala ou do movel (como o Rotulo o
 * desenha), para achar onde ele cabe sem bater nas bolhas. null = sem nome.
 */
function medidaDoRotulo(el, maximo) {
  if (!el.rotulo || (el.tipo !== 'mesa' && el.tipo !== 'bloco') || el.variante === 'pilar') return null
  const fonte = fonteDoRotulo(el, maximo)
  const largura = (deitado(el) ? el.h : el.w) * (redondo(el) ? 0.72 : 1)
  const partes = linhas(el.rotulo, largura * 0.88, fonte)
  return {
    largura: Math.max(...partes.map((p) => larguraDoTexto(p, 750) * fonte)),
    altura: partes.length * fonte * 1.12,
  }
}

/** O desenho de cada tipo, no lugar e no angulo dele. */
function Forma({ el, ctx }) {
  const t = `translate(${el.x} ${el.y}) rotate(${el.rot ?? 0})${escalaDoEspelho(el)}`
  if (el.tipo === 'texto') return ctx.textosEmCima ? null : <TextoSolto el={el} />
  /* o posto avulso e so o ponto, desenhado com os outros postos */
  if (el.tipo === 'posto') return null
  const { w, h } = el
  if (el.tipo === 'mesa') return <Mesa el={el} t={t} ctx={ctx} />
  if (el.tipo === 'bloco') return <Bloco el={el} t={t} ctx={ctx} />
  if (el.tipo === 'parede') {
    return (
      <g transform={t}>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} className="pl__parede" />
      </g>
    )
  }
  return <Cadeira el={el} t={t} cor={ctx.corDaCadeira(el)} />
}

/** A mesa: a fila de mesas juntas (cada uma com a cor do setor), a redonda ou a com pontas. */
function Mesa({ el, t, ctx }) {
  const { w, h } = el
  const cores = partesDaMesa(el).map(ctx.corDaParte)
  let tampo
  if (redondo(el)) {
    const cor = cores[0]
    tampo = (
      <>
        <g filter={ctx.filtroMesa}>
          <Contorno forma={el.forma} w={w} h={h} lados={el.lados} className="pl__mesa" style={{ fill: cor, stroke: escurecer(cor) }} />
        </g>
        <Contorno forma={el.forma} w={w * 0.88} h={h * 0.88} lados={el.lados} className="pl__tampo" />
      </>
    )
  } else {
    const n = cores.length
    const sw = w / n
    const r = Math.min(6, Math.min(sw, h) * 0.1)
    const folga = Math.min(3, Math.min(sw, h) * 0.07)
    const cantos = (i, raio) => [i === 0 ? raio : 0, i === n - 1 ? raio : 0, i === n - 1 ? raio : 0, i === 0 ? raio : 0]
    tampo = (
      <>
        <g filter={ctx.filtroMesa}>
          {cores.map((cor, i) => (
            <path key={i} d={retangulo(-w / 2 + i * sw, -h / 2, sw, h, cantos(i, r))} className="pl__mesa" style={{ fill: cor, stroke: escurecer(cor) }} />
          ))}
        </g>
        {sw > folga * 4 &&
          h > folga * 4 &&
          cores.map((_, i) => (
            <path
              key={`b${i}`}
              d={retangulo(-w / 2 + i * sw + folga, -h / 2 + folga, sw - folga * 2, h - folga * 2, cantos(i, Math.max(0, r - folga)))}
              className="pl__tampo"
            />
          ))}
      </>
    )
  }
  return (
    <>
      <g transform={t}>{tampo}</g>
      {!ctx.textosEmCima && <Rotulo el={el} classe="pl__rotulo" />}
    </>
  )
}

/** O bloco: o movel (armario), a sala (comodo, com paredes) ou o pilar. */
function Bloco({ el, t, ctx }) {
  const { w, h } = el
  const variante = el.variante ?? 'bloco'
  if (variante === 'pilar') {
    /* a cor escolhida (corPilar) ou, sem ela, a da parede (no CSS) */
    const cor = el.corPilar || null
    const raio = Math.min(2, Math.min(w, h) * 0.06)
    return (
      <g transform={t}>
        <Contorno
          forma={el.forma ?? 'quadrada'}
          w={w}
          h={h}
          lados={el.lados}
          raio={raio}
          className="pl__pilar"
          style={cor ? { fill: cor, stroke: escurecer(cor, 0.3) } : undefined}
        />
        <Contorno
          forma={el.forma ?? 'quadrada'}
          w={w}
          h={h}
          lados={el.lados}
          raio={raio}
          fill={cor && corClara(cor) ? ctx.hachuraEscura : ctx.hachura}
          className="pl__pilar-hachura"
        />
      </g>
    )
  }
  if (variante === 'sala') {
    const branco = !el.cor || el.cor === '#ffffff'
    return (
      <>
        <g transform={t}>
          <rect
            x={-w / 2}
            y={-h / 2}
            width={w}
            height={h}
            className="pl__sala"
            strokeWidth={ctx.paredeFina}
            style={branco ? undefined : { fill: `color-mix(in srgb, ${el.cor} 34%, var(--pl-chao))` }}
          />
        </g>
        {!ctx.textosEmCima && <Rotulo el={el} classe="pl__rotulo pl__rotulo--sala" maximo={26} />}
      </>
    )
  }
  const cor = el.cor || '#e7d3b5'
  const raio = Math.min(3, Math.min(w, h) * 0.08)
  const folga = Math.min(4, Math.min(w, h) * 0.12)
  const comprido = w >= h
  return (
    <>
      <g transform={t}>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={raio} className="pl__movel" style={{ fill: cor, stroke: escurecer(cor, 0.34) }} filter={ctx.filtroMesa} />
        {w > folga * 4 && h > folga * 4 && (
          <rect x={-w / 2 + folga} y={-h / 2 + folga} width={w - folga * 2} height={h - folga * 2} rx={Math.max(0, raio - 1)} className="pl__movel-tampa" />
        )}
        {/* as portas do armario: a divisao no meio do comprido */}
        {el.guarda && (comprido ? <line x1="0" y1={-h / 2 + folga} x2="0" y2={h / 2 - folga} className="pl__movel-porta" /> : <line x1={-w / 2 + folga} y1="0" x2={w / 2 - folga} y2="0" className="pl__movel-porta" />)}
      </g>
      {!ctx.textosEmCima && <Rotulo el={el} classe="pl__rotulo pl__rotulo--movel" />}
    </>
  )
}

/**
 * A porta: o vao corta a parede (a linha de baixo do quadrado), com os
 * batentes; com abertura, a folha aberta e o arco ate o outro lado; so a
 * porta, a folha fechada no vao. Espelhar abre para a direita.
 */
function Porta({ el, ctx }) {
  const { w, h } = el
  const t = `translate(${el.x} ${el.y}) rotate(${el.rot ?? 0})${escalaDoEspelho(el)}`
  const e = ctx.corte
  const base = h / 2
  const folha = Math.max(2.5, w * 0.045)
  const simples = el.estilo === 'simples'
  return (
    <g transform={t}>
      <rect x={-w / 2} y={simples ? base - e : -h / 2} width={w} height={simples ? e * 2 : h + e / 2} className="pl__vao" />
      <rect x={-w / 2} y={base - e / 2} width={w} height={e} className="pl__corte" />
      {simples ? (
        <rect x={-w / 2} y={base - folha / 2} width={w} height={folha} rx={folha / 3} className="pl__folha" />
      ) : (
        <>
          <path d={`M ${-w / 2} ${-h / 2} A ${w} ${h} 0 0 1 ${w / 2} ${base} L ${-w / 2} ${base} Z`} className="pl__abertura" />
          <path d={`M ${-w / 2} ${-h / 2} A ${w} ${h} 0 0 1 ${w / 2} ${base}`} className="pl__arco" />
          <rect x={-w / 2} y={-h / 2} width={folha} height={h} rx={folha / 3} className="pl__folha" />
        </>
      )}
      <line x1={-w / 2} y1={base - e / 2} x2={-w / 2} y2={base + e / 2} className="pl__batente" />
      <line x1={w / 2} y1={base - e / 2} x2={w / 2} y2={base + e / 2} className="pl__batente" />
    </g>
  )
}

/* as cinco pernas da base giratoria (graus no SVG: 90 = para tras) */
const PERNAS = [90, 162, 234, 306, 18].map((g) => {
  const a = (g * Math.PI) / 180
  return { x: 46 * Math.cos(a), y: 2 + 46 * Math.sin(a) }
})

/**
 * A cadeira de escritorio vista de cima, com a frente para cima: a base de
 * cinco rodinhas, o assento estofado (na cor do setor), os bracos e o
 * encosto curvo. Desenhada numa caixa de 100 x 100 e esticada ao tamanho.
 */
function Cadeira({ el, t, cor }) {
  const assento = cor ?? 'var(--pl-cadeira)'
  const encosto = cor ? escurecer(cor, 0.3) : 'var(--pl-encosto)'
  const borda = cor ? escurecer(cor, 0.22) : 'var(--pl-cadeira-borda)'
  return (
    <g transform={`${t} scale(${el.w / 100} ${el.h / 100})`}>
      <rect x="-50" y="-50" width="100" height="100" className="pl__vao" />
      <g className="pl__cadeira-base">
        {PERNAS.map((p, i) => (
          <g key={i}>
            <line x1="0" y1="2" x2={p.x} y2={p.y} />
            <circle cx={p.x} cy={p.y} r="5.5" />
          </g>
        ))}
      </g>
      <rect x="-33" y="-40" width="66" height="64" rx="19" className="pl__assento" style={{ fill: assento, stroke: borda }} />
      <rect x="-25" y="-32" width="50" height="46" rx="13" className="pl__assento-costura" />
      <rect x="-42" y="-20" width="8.5" height="34" rx="4.25" className="pl__braco" />
      <rect x="33.5" y="-20" width="8.5" height="34" rx="4.25" className="pl__braco" />
      <path d="M -37 20 Q 0 42 37 20 L 37 30 Q 0 56 -37 30 Z" className="pl__encosto" style={{ fill: encosto, stroke: encosto }} />
    </g>
  )
}

/** O contorno de um elemento do grupo escolhido (sem alcas). */
function Contornado({ el, px }) {
  const caixa = temTamanho(el.tipo) ? { w: el.w, h: el.h } : el.tipo === 'texto' ? caixaDoTexto(el) : null
  if (!caixa) return <circle cx={el.x} cy={el.y} r={px(16)} className="pl__selecao" />
  const folga = px(4)
  return (
    <rect
      x={-caixa.w / 2 - folga}
      y={-caixa.h / 2 - folga}
      width={caixa.w + folga * 2}
      height={caixa.h + folga * 2}
      transform={`translate(${el.x} ${el.y}) rotate(${el.rot ?? 0})`}
      className="pl__selecao"
    />
  )
}

/** A selecao: o contorno, os cantos e os lados (tamanho) e a bolinha de girar. */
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
  /* os lados, so quando o elemento e grande na tela (senao as alcas se amontoam) */
  const lados =
    temTamanho(el.tipo) && w > px(56) && h > px(56)
      ? [
          [0, -1],
          [1, 0],
          [0, 1],
          [-1, 0],
        ]
      : temTamanho(el.tipo) && el.tipo === 'parede'
        ? w >= h
          ? [
              [1, 0],
              [-1, 0],
            ]
          : [
              [0, 1],
              [0, -1],
            ]
        : []
  return (
    <g transform={t}>
      <rect x={-w / 2 - folga} y={-h / 2 - folga} width={w + folga * 2} height={h + folga * 2} className="pl__selecao" />
      <line x1="0" y1={-h / 2 - folga} x2="0" y2={-h / 2 - px(26)} className="pl__selecao" />
      <circle cx="0" cy={-h / 2 - px(26)} r={r * 1.2} className="pl__alca pl__alca--girar" onPointerDown={(evento) => aoApertar(evento, 'girar')} />
      {lados.map(([sx, sy]) => (
        <rect
          key={`l${sx}${sy}`}
          x={(sx * (w + folga * 2)) / 2 - (sx ? r * 0.55 : r * 1.4)}
          y={(sy * (h + folga * 2)) / 2 - (sy ? r * 0.55 : r * 1.4)}
          width={sx ? r * 1.1 : r * 2.8}
          height={sy ? r * 1.1 : r * 2.8}
          rx={r * 0.55}
          className={`pl__alca pl__alca--${sx ? 'ew' : 'ns'}`}
          onPointerDown={(evento) => aoApertar(evento, 'tamanho', [sx, sy])}
        />
      ))}
      {cantos.map(([sx, sy]) => (
        <rect
          key={`${sx}${sy}`}
          x={(sx * (w + folga * 2)) / 2 - r}
          y={(sy * (h + folga * 2)) / 2 - r}
          width={r * 2}
          height={r * 2}
          rx={px(2)}
          className={`pl__alca ${sx === sy ? '' : 'pl__alca--nesw'}`.trim()}
          onPointerDown={(evento) => aoApertar(evento, 'tamanho', [sx, sy])}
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
