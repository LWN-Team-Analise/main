/* ============================================================
   OS EVENTOS E O LWN CAST (Excelência > Comunicação e Marketing,
   atualizacao 87)

   Sem import nenhum: o servidor (server/routes/eventos.js) confere os
   mesmos tipos e as mesmas redes.

   O evento tem um tipo (interno, externo ou o LWN Cast, o podcast da
   empresa), o titulo, a descricao, a data (a hora e opcional), o local —
   uma filial da LWN (as de Clientes, domain/clientes.js) ou um endereco
   escrito —, o banner, as fotos e os links, cada um com a rede dele.
   ============================================================ */

export const TIPOS_DE_EVENTO = [
  { id: 'interno', rotulo: 'Evento interno' },
  { id: 'externo', rotulo: 'Evento externo' },
  { id: 'cast', rotulo: 'LWN Cast' },
]

export const ROTULO_DO_TIPO = Object.fromEntries(TIPOS_DE_EVENTO.map((t) => [t.id, t.rotulo]))

export const tipoValido = (tipo) => TIPOS_DE_EVENTO.some((t) => t.id === tipo)

/**
 * As redes que um link pode ter, na ordem da lista. `hosts`: os enderecos
 * que a escolhem sozinha quando a pessoa cola o link (ver `redeDoLink`).
 */
export const REDES = [
  { id: 'instagram', rotulo: 'Instagram', hosts: ['instagram.com', 'instagr.am'] },
  { id: 'youtube', rotulo: 'YouTube', hosts: ['youtube.com', 'youtu.be', 'youtube-nocookie.com'] },
  { id: 'spotify', rotulo: 'Spotify', hosts: ['spotify.com', 'spotify.link'] },
  { id: 'linkedin', rotulo: 'LinkedIn', hosts: ['linkedin.com', 'lnkd.in'] },
  { id: 'facebook', rotulo: 'Facebook', hosts: ['facebook.com', 'fb.com', 'fb.me', 'fb.watch'] },
  { id: 'tiktok', rotulo: 'TikTok', hosts: ['tiktok.com'] },
  { id: 'pinterest', rotulo: 'Pinterest', hosts: ['pinterest.com', 'pin.it'] },
  { id: 'x', rotulo: 'X (Twitter)', hosts: ['x.com', 'twitter.com'] },
  { id: 'threads', rotulo: 'Threads', hosts: ['threads.net', 'threads.com'] },
  { id: 'whatsapp', rotulo: 'WhatsApp', hosts: ['whatsapp.com', 'wa.me'] },
  { id: 'apple_podcasts', rotulo: 'Apple Podcasts', hosts: ['podcasts.apple.com'] },
  { id: 'deezer', rotulo: 'Deezer', hosts: ['deezer.com', 'deezer.page.link'] },
  { id: 'site', rotulo: 'Site', hosts: [] },
]

export const ROTULO_DA_REDE = Object.fromEntries(REDES.map((r) => [r.id, r.rotulo]))

export const redeValida = (rede) => REDES.some((r) => r.id === rede)

/** A rede de um endereco pelo host dele; um endereco qualquer e 'site'. */
export function redeDoLink(url) {
  let host
  try {
    host = new URL(String(url ?? '').trim()).hostname.toLowerCase().replace(/^www\.|^m\./, '')
  } catch {
    return null
  }
  const achada = REDES.find((r) => r.hosts.some((h) => host === h || host.endsWith(`.${h}`)))
  return achada ? achada.id : 'site'
}

/** O link comeca com http(s)://? */
export const linkValido = (url) => /^https?:\/\/\S+$/i.test(String(url ?? '').trim())

/* quantos links e quantas fotos cabem num evento */
export const MAXIMO_DE_LINKS = 12
export const MAXIMO_DE_FOTOS = 30

/** Os filtros do alto da tela: todos e cada tipo, nesta ordem. */
export const FILTROS_DE_EVENTO = [{ id: 'todos', rotulo: 'Todos' }, ...TIPOS_DE_EVENTO]

/**
 * O local escrito numa linha: a unidade da LWN (com a cidade, quando ha)
 * ou o endereco. Sem local, o evento e online (22/12).
 */
export function textoDoLocal(evento) {
  const local = evento?.local
  if (!local) return 'Online'
  if (local.tipo === 'filial') return local.nome || 'LWN'
  return local.endereco || ''
}

/** O endereco completo da filial (rua, bairro, cidade - UF), quando a filial tem. */
export function enderecoDaFilial(local) {
  if (!local || local.tipo !== 'filial') return ''
  const cidade = [local.cidade, local.estado].filter(Boolean).join(' - ')
  return [local.endereco, local.bairro, cidade].filter(Boolean).join(', ')
}

/** O evento ja passou? (o dia dele antes de hoje, `hoje` em 'AAAA-MM-DD') */
export const jaPassou = (evento, hoje) => Boolean(evento?.data) && evento.data < hoje
