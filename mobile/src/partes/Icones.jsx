/* Os desenhos do site (IconesObra.jsx e AppShell.jsx), mais os do aplicativo. */
import Svg, { Circle, Path, Rect } from 'react-native-svg'

const TRACO = {
  voltar: ['M19 12H5', 'm11 6-6 6 6 6'],
  fechar: ['M6 6l12 12M18 6 6 18'],
  visto: ['m5 12.5 4.5 4.5L19 7'],
  xis: ['M7 7l10 10M17 7 7 17'],
  mais: ['M12 5v14M5 12h14'],
  busca: ['m20 20-4.2-4.2', 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z'],
  obras: ['M4 20V6.5a1 1 0 0 1 .7-.95l7-2.2a1 1 0 0 1 1.3.95V20', 'M13 10h6a1 1 0 0 1 1 1v9M3 20h18', 'M7 8.5h2M7 12h2M7 15.5h2M16 13.5h1M16 16.5h1'],
  prazo: ['M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z', 'M8 3v4M16 3v4M4 10h16'],
  clipe: ['m20.5 11.5-8.6 8.6a5.3 5.3 0 0 1-7.5-7.5l8.6-8.6a3.5 3.5 0 0 1 5 5l-8.6 8.6a1.8 1.8 0 0 1-2.5-2.5l7.9-7.9'],
  relogio: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7v5.2l3.4 2'],
  enviar: ['M12 19V6', 'm6 11.5 6-6 6 6', 'M5 21h14'],
  site: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M3 12h18', 'M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9s1.2-6.4 3.8-9z'],
  semrede: ['M3 3l18 18', 'M8.6 15.4a5 5 0 0 1 6.8 0', 'M5.3 11.8a10 10 0 0 1 4.3-2.4M14.7 9.5a10 10 0 0 1 4 2.3', 'M12 19h.01', 'M2 8.4a15 15 0 0 1 4-2.4M10.5 5a15 15 0 0 1 11.5 3.4'],
  cadeado: ['M7 10.5h10a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5.5a2 2 0 0 1 2-2z', 'M8.4 10.5V7.8a3.6 3.6 0 0 1 7.2 0v2.7'],
}

export function Icone({ nome, cor, tamanho = 16, grosso = 1.9 }) {
  return (
    <Svg viewBox="0 0 24 24" width={tamanho} height={tamanho} fill="none" stroke={cor} strokeWidth={grosso} strokeLinecap="round" strokeLinejoin="round">
      {TRACO[nome].map((d) => (
        <Path key={d} d={d} />
      ))}
    </Svg>
  )
}

/** O sinal da etapa: fechada, em andamento ou ainda travada. */
export function SinalDaEtapa({ estado, c }) {
  if (estado === 'bloqueada') {
    return (
      <Svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke={c.travada} strokeWidth={1.9} strokeLinecap="round">
        <Rect x="5" y="10.5" width="14" height="9.5" rx="2" />
        <Path d="M8.4 10.5V7.8a3.6 3.6 0 0 1 7.2 0v2.7" />
      </Svg>
    )
  }
  return (
    <Svg viewBox="0 0 24 24" width={18} height={18} fill="none">
      <Circle cx="12" cy="12" r="10" fill={estado === 'concluida' ? c.ok : c.atual} />
      {estado === 'concluida' ? (
        <Path d="m8 12.3 2.6 2.6L16 9.5" stroke="#ffffff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <Circle cx="12" cy="12" r="3.4" fill="#ffffff" />
      )}
    </Svg>
  )
}
