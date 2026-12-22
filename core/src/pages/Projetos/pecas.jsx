import { SITUACAO_PROJETO_POR_ID } from '@/domain/projetos'
import { dataBR } from '@/utils/formato'

/* As pecas que a lista e o projeto dividem. */

/** A cor da barra: a da situacao, ou vermelha no atrasado. */
const tomDe = (p) => (p.atrasado ? 'vermelho' : SITUACAO_PROJETO_POR_ID[p.situacao]?.tom ?? 'cinza')

/** A barra do % de avanco. `p`: { avanco, situacao, atrasado }. */
export function BarraAvanco({ p, grande = false }) {
  return (
    <span
      className={`pbarra ${grande ? 'pbarra--grande' : ''}`.trim()}
      data-tom={tomDe(p)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={p.avanco}
      aria-label={`Avanço: ${p.avanco}%`}
    >
      <span className="pbarra__feito" style={{ width: `${p.avanco}%` }} />
    </span>
  )
}

export function SeloSituacao({ p }) {
  const s = SITUACAO_PROJETO_POR_ID[p.situacao]
  if (!s) return null
  return (
    <span className="dselo" data-tom={s.tom}>
      {s.rotulo}
    </span>
  )
}

/** O selo vermelho do projeto aberto com a previsao ja passada. */
export const SeloAtrasado = ({ p }) =>
  p.atrasado ? (
    <span className="dselo" data-tom="vermelho" title={`A previsão era ${dataBR(p.previsao)}`}>
      Atrasado
    </span>
  ) : null

export const SeloTipo = ({ p }) => (
  <span className="dselo ptipo" data-tom="cinza">
    {p.tipo || 'Sem tipo'}
  </span>
)

/** "10/01/2027 → 30/03/2027", "Até 30/03/2027", "Desde 10/01/2027" ou nada. */
export function periodoDe({ inicio, previsao }) {
  if (inicio && previsao) return `${dataBR(inicio)} → ${dataBR(previsao)}`
  if (previsao) return `Previsão ${dataBR(previsao)}`
  if (inicio) return `Desde ${dataBR(inicio)}`
  return ''
}
