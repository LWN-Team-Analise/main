/**
 * O que o site manda ao cliente (server/routes/envios.js, atualizacao 67):
 * a mensagem de apresentacao da 2a etapa da obra e os dois formularios —
 * "Compartilhe sua experiencia" (Avaliacoes) e a pesquisa de satisfacao
 * da 5a etapa.
 *
 * Ver e `ver_avaliacoes` (a lista de uma obra tambem com `ver_obras`);
 * gerar, mandar e apagar e `editar_avaliacoes` — a API confere.
 */

import { del, get, post } from './api'

/**
 * { envios, canais } — de uma obra, de um cliente ou todos. Na de uma obra
 * vem tambem `colaboradores`, as avaliacoes de colaborador dela.
 */
export async function carregarEnvios({ obraId, clienteId } = {}) {
  const busca = new URLSearchParams()
  if (obraId) busca.set('obra', obraId)
  if (clienteId) busca.set('cliente', clienteId)
  const texto = busca.toString()
  const { envios, canais, colaboradores } = await get(`/envios${texto ? `?${texto}` : ''}`)
  return { envios: envios ?? [], canais: canais ?? { email: false, whatsapp: false }, colaboradores: colaboradores ?? [] }
}

/**
 * Gera o link do formulario: { tipo: 'experiencia' | 'satisfacao' |
 * 'formulario', clienteId, obraId, formularioId (o montado no site) }
 * -> { envio, contatos, canais }. A pesquisa de uma
 * obra e uma so: pedir de novo devolve a que ja existe. A 'experiencia' e
 * sempre um link novo, e pode ser de uma obra que esta na 5a etapa.
 */
export async function gerarFormulario({ tipo, clienteId, obraId, formularioId }) {
  const { envio, contatos, canais } = await post('/envios', { tipo, clienteId, obraId, formularioId })
  return { envio, contatos: contatos ?? [], canais: canais ?? { email: false, whatsapp: false } }
}

/** Manda pelo contato escolhido (e-mail ou WhatsApp) -> o envio. */
export async function mandarEnvio(id, contatoId) {
  const { envio } = await post(`/envios/${encodeURIComponent(id)}/enviar`, { contatoId })
  return envio
}

/** "Nos mesmos entraremos em contato": a equipe leva o link. */
export async function marcarManual(id) {
  const { envio } = await post(`/envios/${encodeURIComponent(id)}/manual`)
  return envio
}

/** Os que esperam o cadastro do cliente (sem nome, sem contato...). */
export async function carregarPendentes(clienteId) {
  const { pendentes } = await get(`/envios/pendentes?cliente=${encodeURIComponent(clienteId)}`)
  return pendentes ?? []
}

/** Manda os pendentes escolhidos -> [{ id, ok, motivo, envio }]. */
export async function mandarPendentes(ids) {
  const { resultados } = await post('/envios/pendentes/enviar', { ids })
  return resultados ?? []
}

/** A resposta foi aberta: o aviso dela sai do sino. */
export function marcarVista(id) {
  return post(`/envios/${encodeURIComponent(id)}/vista`).catch(() => null)
}

/** Apaga o envio: o link deixa de abrir. */
export function excluirEnvio(id) {
  return del(`/envios/${encodeURIComponent(id)}`)
}
