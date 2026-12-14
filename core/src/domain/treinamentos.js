/* ============================================================
   OS TREINAMENTOS (Seu espaco > Treinamentos, atualizacao 67)

   Sem import nenhum: o servidor (server/routes/treinamentos.js) usa as
   mesmas regras para saber se o video e acompanhado e quando ele conta
   como assistido.

   O video pode ser:
     youtube   o link do YouTube (watch, youtu.be, shorts, embed) — abre
               no player do proprio YouTube (youtube-nocookie) e o site
               acompanha ate onde a pessoa assistiu;
     vimeo     o link do Vimeo — igual;
     arquivo   um .mp4/.webm/.mov — o player do navegador, igual;
     link      qualquer outro (SharePoint, Stream, Drive): abre numa aba
               nova, e a propria pessoa marca "Concluí" — esse nao tem
               como ser acompanhado de dentro do site.
   ============================================================ */

/** O que o link e: { tipo, id? }. */
export function tipoDoVideo(url) {
  const texto = String(url ?? '').trim()
  if (!/^https?:\/\//i.test(texto)) return { tipo: 'nenhum' }
  let endereco
  try {
    endereco = new URL(texto)
  } catch {
    return { tipo: 'nenhum' }
  }
  const host = endereco.hostname.replace(/^www\.|^m\./, '')
  if (host === 'youtu.be') {
    const id = endereco.pathname.slice(1).split('/')[0]
    return /^[\w-]{6,20}$/.test(id) ? { tipo: 'youtube', id } : { tipo: 'link' }
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const pedacos = endereco.pathname.split('/').filter(Boolean)
    const id = endereco.searchParams.get('v') || (['embed', 'shorts', 'live'].includes(pedacos[0]) ? pedacos[1] : null)
    return id && /^[\w-]{6,20}$/.test(id) ? { tipo: 'youtube', id } : { tipo: 'link' }
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const id = endereco.pathname.split('/').filter(Boolean).find((p) => /^\d{5,12}$/.test(p))
    return id ? { tipo: 'vimeo', id } : { tipo: 'link' }
  }
  if (/\.(mp4|webm|mov|m4v|ogg)$/i.test(endereco.pathname)) return { tipo: 'arquivo' }
  return { tipo: 'link' }
}

/**
 * A miniatura do video: a mesma do YouTube (a imagem que o proprio
 * YouTube mostra do video). Os outros nao tem: null.
 */
export function miniaturaDoVideo(url) {
  const video = tipoDoVideo(url)
  return video.tipo === 'youtube' ? `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg` : null
}

/** O site acompanha ate onde a pessoa assistiu? */
export const acompanhado = (url) => ['youtube', 'vimeo', 'arquivo'].includes(tipoDoVideo(url).tipo)

/* assistiu 95% sem pular: conta como concluido (os creditos do fim nao seguram ninguem) */
export const PARTE_QUE_CONCLUI = 0.95

export function concluiu(assistidoSeg, duracaoSeg) {
  const d = Number(duracaoSeg)
  return d > 0 && Number(assistidoSeg) >= d * PARTE_QUE_CONCLUI
}

/** A situacao de uma pessoa num treinamento: nao_iniciou, assistindo ou concluido. */
export function situacaoDoTreinamento(progresso) {
  if (!progresso) return 'nao_iniciou'
  if (progresso.concluidoEm) return 'concluido'
  return 'assistindo'
}

export const ROTULO_DA_SITUACAO = {
  nao_iniciou: 'Não iniciou',
  assistindo: 'Assistindo',
  concluido: 'Concluído',
}

/** 0 a 100. */
export function percentual(progresso) {
  if (!progresso) return 0
  if (progresso.concluidoEm) return 100
  const d = Number(progresso.duracaoSeg)
  if (!(d > 0)) return 0
  return Math.min(99, Math.floor((Number(progresso.assistidoSeg) / d) * 100))
}

/** 125 -> "2:05" */
export function tempo(segundos) {
  const s = Math.max(0, Math.round(Number(segundos) || 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`
}
