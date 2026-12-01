import { useEffect, useRef } from 'react'

/* ============================================================
   O CARD QUE DESCE SOZINHO (a tela da TV)

   O que nao cabe no card desliza para cima devagar ate o fim, para um
   instante, volta ao comeco e desce de novo — em laco, o dia inteiro.
   O que cabe fica parado (e volta a andar sozinho se a lista crescer).

     parado no topo   PAUSA_TOPO
     descendo         VELOCIDADE px/s, ate o ultimo item aparecer inteiro
     parado no fundo  PAUSA_FUNDO
     voltando         SUBIDA ms, suave

   Anda com `transform` (a placa de video move a camada, sem redesenhar
   a lista), num requestAnimationFrame. O tamanho e medido de novo a
   cada MEDIR ms: quando os dados chegam ou mudam no meio do caminho, o
   card segue do ponto em que esta, sem pular para o comeco.
   ============================================================ */

const PAUSA_TOPO = 4_000
const PAUSA_FUNDO = 3_000
const SUBIDA = 1_200
/* px por segundo: devagar, para ler de longe */
const VELOCIDADE = 24
const MEDIR = 600
/* o respiro abaixo do ultimo item quando a descida chega ao fim */
const FOLGA = 8

const suave = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2)

export default function Rolante({ children, velocidade = VELOCIDADE, className = '' }) {
  const caixa = useRef(null)
  const trilho = useRef(null)

  useEffect(() => {
    const c = caixa.current
    const t = trilho.current
    if (!c || !t) return undefined

    let pos = 0
    let max = 0
    let fase = 'topo'
    let desde = performance.now()
    let deSubida = 0
    let ultimo = performance.now()
    let medidoEm = 0
    let quadro = 0

    const medir = () => {
      max = Math.max(0, Math.ceil(t.scrollHeight - c.clientHeight + (t.scrollHeight > c.clientHeight ? FOLGA : 0)))
    }

    const passo = (agora) => {
      const dt = Math.min(100, agora - ultimo)
      ultimo = agora
      if (agora - medidoEm > MEDIR) {
        medir()
        medidoEm = agora
      }

      if (fase === 'topo') {
        pos = 0
        if (max > 1 && agora - desde >= PAUSA_TOPO) fase = 'descendo'
      } else if (fase === 'descendo') {
        pos += (velocidade * dt) / 1000
        if (pos >= max) {
          pos = max
          fase = 'fundo'
          desde = agora
        }
      } else if (fase === 'fundo') {
        pos = Math.min(pos, max)
        if (agora - desde >= PAUSA_FUNDO) {
          fase = 'subindo'
          desde = agora
          deSubida = pos
        }
      } else if (fase === 'subindo') {
        const k = Math.min(1, (agora - desde) / SUBIDA)
        pos = deSubida * (1 - suave(k))
        if (k >= 1) {
          pos = 0
          fase = 'topo'
          desde = agora
        }
      }

      /* a lista encolheu e ja cabe: volta ao topo e espera */
      if (max <= 1 && fase !== 'topo') {
        fase = 'topo'
        desde = agora
      }
      pos = Math.max(0, Math.min(pos, Math.max(max, 0)))
      t.style.transform = `translate3d(0, ${-pos}px, 0)`
      quadro = requestAnimationFrame(passo)
    }

    medir()
    quadro = requestAnimationFrame(passo)
    return () => {
      cancelAnimationFrame(quadro)
      t.style.transform = ''
    }
  }, [velocidade])

  return (
    <div ref={caixa} className={`rolante ${className}`.trim()}>
      <div ref={trilho} className="rolante__trilho">
        {children}
      </div>
    </div>
  )
}
