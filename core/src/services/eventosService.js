/**
 * Os eventos e o LWN Cast (server/routes/eventos.js, atualizacao 87).
 *
 * Ver e `ver_exc_eventos_e_lwn_cast` (a caixa da tela na Excelencia);
 * criar, editar e excluir e `editar_eventos`.
 */

import { del, get, patch, post } from './api'

export async function carregarEventos() {
  const { eventos } = await get('/eventos')
  return eventos ?? []
}

/** A pessoa abriu a tela: o numero vermelho da aba no menu apaga. */
export function marcarEventosVistos() {
  return post('/eventos/visto', {})
}

export async function criarEvento(campos) {
  const { evento } = await post('/eventos', campos)
  return evento
}

/** Os mesmos campos; `tirarFotos` [ids] apaga essas fotos. */
export async function alterarEvento(id, campos) {
  const { evento } = await patch(`/eventos/${encodeURIComponent(id)}`, campos)
  return evento
}

export function excluirEvento(id) {
  return del(`/eventos/${encodeURIComponent(id)}`)
}

/** Uma foto (data URL) por vez: { id, url }. */
export async function enviarFotoDoEvento(id, imagem) {
  const { foto } = await post(`/eventos/${encodeURIComponent(id)}/fotos`, { imagem })
  return foto
}

/**
 * A capa que a rede mostra para o link (a miniatura do YouTube, a capa do
 * Spotify, a og:image das outras), para virar o banner: um Blob de imagem.
 * Direto, sem a fila do aparelho: sem internet, so nao aparece a capa.
 */
export async function buscarCapaDoLink(url) {
  const resposta = await fetch(`/api/eventos/capa-do-link?url=${encodeURIComponent(url)}`, { credentials: 'same-origin' })
  if (!resposta.ok) throw new Error('Esse link não tem capa.')
  const imagem = await resposta.blob()
  if (!imagem.type.startsWith('image/')) throw new Error('Esse link não tem capa.')
  return imagem
}
