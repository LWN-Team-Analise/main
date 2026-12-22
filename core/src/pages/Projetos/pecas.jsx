import { PRIORIDADE_PROJETO_POR_ID, SITUACAO_PROJETO_POR_ID, prazoDoProjeto } from '@/domain/projetos'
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

/** O selo vermelho do projeto aberto com o prazo ja passado. */
export const SeloAtrasado = ({ p }) =>
  p.atrasado ? (
    <span className="dselo" data-tom="vermelho" title={`O prazo era ${dataBR(prazoDoProjeto(p))}`}>
      Atrasado
    </span>
  ) : null

export const SeloTipo = ({ p }) => (
  <span className="dselo ptipo" data-tom="cinza" title={p.tipoExcluido ? 'Tipo excluído da lista' : p.tipoAtivo === false ? 'Tipo desativado' : undefined}>
    {p.tipo || 'Sem tipo'}
  </span>
)

/** A prioridade (urgente, alta, media, baixa); sem ela, nada. */
export function SeloPrioridade({ p }) {
  const pr = PRIORIDADE_PROJETO_POR_ID[p.prioridade]
  if (!pr) return null
  return (
    <span className="dselo pprioridade" data-tom={pr.tom} title="Prioridade">
      {pr.rotulo}
    </span>
  )
}

/** O link da entrega como endereco que abre: 'lwncontrol.vercel.app/' ganha o https://. Sem jeito, null. */
export function enderecoDoLink(texto) {
  const t = String(texto ?? '').trim()
  if (!t || /\s/.test(t)) return null
  const comProtocolo = /^https?:\/\//i.test(t) ? t : /^[\w-]+(\.[\w-]+)+(\/|$)/.test(t) ? `https://${t}` : null
  try {
    return comProtocolo && new URL(comProtocolo).protocol.startsWith('http') ? comProtocolo : null
  } catch {
    return null
  }
}

/** "10/01/2027 → 30/03/2027", "Prazo 30/03/2027", "Desde 10/01/2027" ou nada. O novo prazo, se houver, vale. */
export function periodoDe(p) {
  const { inicio } = p
  const prazo = prazoDoProjeto(p)
  if (inicio && prazo) return `${dataBR(inicio)} → ${dataBR(prazo)}`
  if (prazo) return `Prazo ${dataBR(prazo)}`
  if (inicio) return `Desde ${dataBR(inicio)}`
  return ''
}
