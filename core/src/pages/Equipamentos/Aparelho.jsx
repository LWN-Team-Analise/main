import { useId } from 'react'

/* ============================================================
   O DESENHO DE CADA APARELHO do inventario (notebook, PC, monitor,
   mouse...), como as imagens do Buscar do iPhone: o pino da planta, a
   lista do posto e a ficha do item usam o mesmo.

   Tudo numa caixa de 64 x 64, com gradientes (aluminio, tela, plastico
   branco). `Aparelho` e o <svg> solto (HTML); `AparelhoNoSvg` vai dentro
   de outro SVG (o pino da planta).
   ============================================================ */

/* a ordem de quem aparece na bolha do pino quando o posto tem varios itens */
const PRIORIDADE = ['notebook', 'desktop', 'monitor', 'roteador', 'impressora', 'telefone', 'dock', 'webcam', 'headset', 'kit', 'teclado', 'mouse', 'outro']

/** O item que representa o posto na bolha (o computador antes do mouse). */
export function aparelhoPrincipal(itens) {
  const peso = (t) => {
    const i = PRIORIDADE.indexOf(t)
    return i === -1 ? PRIORIDADE.length : i
  }
  return [...(itens ?? [])].sort((a, b) => peso(a.tipo) - peso(b.tipo))[0] ?? null
}

/** Os itens em ordem de destaque (para os pinos que juntam varios postos). */
export const emDestaque = (itens) => {
  const peso = (t) => {
    const i = PRIORIDADE.indexOf(t)
    return i === -1 ? PRIORIDADE.length : i
  }
  return [...(itens ?? [])].sort((a, b) => peso(a.tipo) - peso(b.tipo))
}

export default function Aparelho({ tipo, tamanho = 40, className }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg viewBox="0 0 64 64" width={tamanho} height={tamanho} className={className} aria-hidden="true">
      <Desenho tipo={tipo} id={id} />
    </svg>
  )
}

export function AparelhoNoSvg({ tipo, x, y, tamanho }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg x={x} y={y} width={tamanho} height={tamanho} viewBox="0 0 64 64" overflow="visible" pointerEvents="none">
      <Desenho tipo={tipo} id={id} />
    </svg>
  )
}

function Desenho({ tipo, id }) {
  const u = (nome) => `url(#${id}${nome})`
  const defs = (
    <defs>
      <linearGradient id={`${id}tela`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#4a5d7c" />
        <stop offset="0.55" stopColor="#1d2738" />
        <stop offset="1" stopColor="#0b0f16" />
      </linearGradient>
      <linearGradient id={`${id}brilho`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#ffffff" stopOpacity="0.38" />
        <stop offset="0.6" stopColor="#ffffff" stopOpacity="0" />
      </linearGradient>
      <linearGradient id={`${id}prata`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#f5f6f8" />
        <stop offset="1" stopColor="#b3b8c0" />
      </linearGradient>
      <linearGradient id={`${id}prataEsc`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#d2d5da" />
        <stop offset="1" stopColor="#8e939b" />
      </linearGradient>
      <linearGradient id={`${id}escuro`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#4a4d54" />
        <stop offset="1" stopColor="#1c1d21" />
      </linearGradient>
      <linearGradient id={`${id}branco`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset="1" stopColor="#d3d7dd" />
      </linearGradient>
    </defs>
  )

  switch (tipo) {
    case 'notebook':
      return (
        <>
          {defs}
          <path d="M14 14h36a3.5 3.5 0 0 1 3.5 3.5V44h-43V17.5A3.5 3.5 0 0 1 14 14z" fill="#18181b" />
          <rect x="13" y="17" width="38" height="25" rx="1" fill={u('tela')} />
          <path d="M13 17h21L21 42h-8z" fill={u('brilho')} />
          <path d="M3 44h58l-2.6 4.4a2.4 2.4 0 0 1-2 1.1H7.6a2.4 2.4 0 0 1-2-1.1z" fill={u('prata')} />
          <rect x="26.5" y="44" width="11" height="1.8" rx="0.9" fill="#9aa0a8" />
        </>
      )
    case 'desktop':
      return (
        <>
          {defs}
          <rect x="19" y="7" width="26" height="50" rx="4" fill={u('escuro')} />
          <rect x="19.5" y="7.5" width="25" height="49" rx="3.5" fill="none" stroke="#62656d" strokeWidth="1" />
          <rect x="24" y="12.5" width="16" height="2.4" rx="1.2" fill="#5a5d64" />
          <circle cx="32" cy="20.5" r="2.1" fill="#5ac8fa" />
          <circle cx="32" cy="20.5" r="3.6" fill="#5ac8fa" opacity="0.2" />
          {[29, 32.6, 36.2, 39.8, 43.4, 47].map((y) => (
            <rect key={y} x="24.5" y={y} width="15" height="1.3" rx="0.65" fill="#3b3e44" />
          ))}
        </>
      )
    case 'monitor':
      return (
        <>
          {defs}
          <rect x="5" y="9" width="54" height="35" rx="3" fill="#18181b" />
          <rect x="7.5" y="11.5" width="49" height="29" rx="1" fill={u('tela')} />
          <path d="M7.5 11.5h27L18 40.5H7.5z" fill={u('brilho')} />
          <path d="M27.5 44h9l1.6 7.5h-12.2z" fill={u('prataEsc')} />
          <rect x="19" y="50.5" width="26" height="4" rx="2" fill={u('prata')} />
        </>
      )
    case 'mouse':
      return (
        <>
          {defs}
          <path
            d="M32 9c9.4 0 14.5 7.3 14.5 17.5v10.5C46.5 47.6 40.4 55 32 55s-14.5-7.4-14.5-18V26.5C17.5 16.3 22.6 9 32 9z"
            fill={u('branco')}
            stroke="#aeb3ba"
            strokeWidth="1.1"
          />
          <path d="M32 9.5v16" stroke="#b9bdc4" strokeWidth="1.1" />
          <path d="M17.8 25.5h28.4" stroke="#cdd0d5" strokeWidth="0.9" />
          <rect x="30.3" y="13.5" width="3.4" height="7.5" rx="1.7" fill="#8e939b" />
        </>
      )
    case 'teclado':
      return (
        <>
          {defs}
          <rect x="3" y="20" width="58" height="24" rx="3.5" fill={u('prata')} stroke="#a4a9b1" strokeWidth="1" />
          {[24, 29.2, 34.4].map((y) =>
            Array.from({ length: 10 }, (_, i) => (
              <rect key={`${y}-${i}`} x={6.4 + i * 5.2} y={y} width="4.2" height="3.8" rx="0.8" fill="#ffffff" stroke="#c4c8ce" strokeWidth="0.5" />
            )),
          )}
          <rect x="17" y="39.4" width="30" height="3.4" rx="0.8" fill="#ffffff" stroke="#c4c8ce" strokeWidth="0.5" />
        </>
      )
    case 'headset':
      return (
        <>
          {defs}
          <path d="M13.5 36v-5a18.5 18.5 0 0 1 37 0v5" fill="none" stroke="#2a2c31" strokeWidth="4.5" strokeLinecap="round" />
          <rect x="8" y="32" width="12" height="19" rx="5.5" fill={u('escuro')} />
          <rect x="44" y="32" width="12" height="19" rx="5.5" fill={u('escuro')} />
          <rect x="11.5" y="35.5" width="5" height="12" rx="2.5" fill="#5a5d64" />
          <rect x="47.5" y="35.5" width="5" height="12" rx="2.5" fill="#5a5d64" />
        </>
      )
    case 'webcam':
      return (
        <>
          {defs}
          <rect x="12" y="16" width="40" height="20" rx="10" fill={u('escuro')} />
          <circle cx="32" cy="26" r="7" fill="#0b0f16" stroke="#5a5d64" strokeWidth="1.6" />
          <circle cx="29.8" cy="23.8" r="1.8" fill="#7fa7d9" />
          <circle cx="44.5" cy="26" r="1.3" fill="#34c759" />
          <path d="M28 36h8l2 9.5H26z" fill={u('prataEsc')} />
          <rect x="21" y="44.5" width="22" height="3.6" rx="1.8" fill={u('prata')} />
        </>
      )
    case 'dock':
      return (
        <>
          {defs}
          <path d="M8 33c-4 0-5 4-5 8" fill="none" stroke="#2a2c31" strokeWidth="2.4" strokeLinecap="round" />
          <rect x="8" y="23" width="50" height="18" rx="3.5" fill={u('prataEsc')} stroke="#8e939b" strokeWidth="1" />
          <rect x="13" y="29.5" width="6" height="4.5" rx="0.8" fill="#26282c" />
          <rect x="22" y="29.5" width="6" height="4.5" rx="0.8" fill="#26282c" />
          <rect x="31" y="29.8" width="5" height="3.8" rx="1.9" fill="#26282c" />
          <rect x="39" y="29.5" width="8.5" height="4.5" rx="0.8" fill="#26282c" />
          <circle cx="52.5" cy="31.8" r="1.4" fill="#34c759" />
        </>
      )
    case 'roteador':
      /* o Deco: um cilindro branco */
      return (
        <>
          {defs}
          <path d="M17 16a15 5.5 0 0 1 30 0v31a15 5.5 0 0 1-30 0z" fill={u('branco')} stroke="#bfc3ca" strokeWidth="1" />
          <ellipse cx="32" cy="16" rx="15" ry="5.5" fill="#f8f9fa" stroke="#bfc3ca" strokeWidth="1" />
          <circle cx="32" cy="16" r="1.5" fill="#34c759" />
          <path d="M17 41a15 5.5 0 0 0 30 0" fill="none" stroke="#d6d9de" strokeWidth="1" />
        </>
      )
    case 'impressora':
      return (
        <>
          {defs}
          <rect x="18" y="8" width="28" height="14" rx="1.5" fill="#ffffff" stroke="#c3c7cd" strokeWidth="1" />
          <rect x="7" y="19" width="50" height="24" rx="4.5" fill={u('prataEsc')} />
          <rect x="7" y="19" width="50" height="9" rx="4.5" fill={u('prata')} />
          <circle cx="50" cy="27" r="1.6" fill="#34c759" />
          <rect x="15" y="37" width="34" height="16" rx="1" fill="#ffffff" stroke="#c3c7cd" strokeWidth="1" />
          <path d="M20 43h24M20 47h17" stroke="#c9ccd2" strokeWidth="1.2" />
        </>
      )
    case 'telefone':
      return (
        <>
          {defs}
          <rect x="20" y="5" width="24" height="54" rx="6" fill="#18181b" />
          <rect x="22.5" y="8" width="19" height="48" rx="3.6" fill={u('tela')} />
          <path d="M22.5 8h13L22.5 38z" fill={u('brilho')} />
          <rect x="28.5" y="9.5" width="7" height="2.2" rx="1.1" fill="#18181b" />
        </>
      )
    case 'kit':
      /* uma caixa aberta, com o que vem nela aparecendo */
      return (
        <>
          {defs}
          <rect x="13" y="10" width="23" height="30" rx="2.6" fill={u('prata')} stroke="#a4a9b1" strokeWidth="1" />
          {[14, 19.4, 24.8].map((y) =>
            [16.6, 22.2, 27.8].map((x) => (
              <rect key={`${x}-${y}`} x={x} y={y} width="4.4" height="4.2" rx="0.8" fill="#ffffff" stroke="#c4c8ce" strokeWidth="0.5" />
            )),
          )}
          <path d="M45.5 12c4.6 0 7 3.6 7 8.6V40h-14V20.6c0-5 2.4-8.6 7-8.6z" fill={u('branco')} stroke="#aeb3ba" strokeWidth="1" />
          <rect x="44.4" y="15.2" width="2.2" height="5" rx="1.1" fill="#8e939b" />
          <path d="M7 31h50v21a4 4 0 0 1-4 4H11a4 4 0 0 1-4-4z" fill="#d9bb8c" />
          <path d="M7 31h50v5H7z" fill="#c7a472" />
          <rect x="25" y="42" width="14" height="4.4" rx="2.2" fill="#a9875a" />
        </>
      )
    default:
      /* outro: uma caixa */
      return (
        <>
          {defs}
          <path d="M32 7l23 10.5v27L32 57 9 44.5v-27z" fill="#d9bb8c" />
          <path d="M32 28 9 17.5v27L32 57z" fill="#c7a472" />
          <path d="M9 17.5 32 28l23-10.5M32 28v29" fill="none" stroke="#a9875a" strokeWidth="1.2" />
          <path d="M20.5 12.2 43.5 22.8v7" fill="none" stroke="#efe3cb" strokeWidth="3.4" />
        </>
      )
  }
}
