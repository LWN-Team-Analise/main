/**
 * Os pedidos de insumos (server/routes/insumos.js, atualizacao 57).
 *
 * Pedir e acompanhar os proprios e `ver_insumos`; ver os de todos e
 * responder e `gerenciar_insumos` — a API confere as duas.
 */

import { del, get, patch, post } from './api'

/** Os proprios pedidos, ou os de todos (`todos`). */
export async function carregarPedidos({ todos = false } = {}) {
  const { pedidos } = await get(`/insumos${todos ? '?todos=1' : ''}`)
  return pedidos ?? []
}

/**
 * Um envio com um ou mais itens: { itens: [{ item, quantidade }],
 * observacao } -> os pedidos gravados (um por item, na ordem do envio).
 */
export async function pedirInsumos(campos) {
  const { pedidos, pedido } = await post('/insumos', campos)
  return pedidos ?? (pedido ? [pedido] : [])
}

/** Atendido, recusado (com a resposta) ou de volta a pendente. */
export async function responderPedido(id, { situacao, resposta }) {
  const { pedido } = await patch(`/insumos/${encodeURIComponent(id)}`, { situacao, resposta })
  return pedido
}

/**
 * Apaga o pedido: o proprio, enquanto pendente (o "Cancelar pedido"), ou
 * qualquer um, em qualquer situacao, com `gerenciar_insumos` (o "Excluir").
 */
export function excluirPedido(id) {
  return del(`/insumos/${encodeURIComponent(id)}`)
}
