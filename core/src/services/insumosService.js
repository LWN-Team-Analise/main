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
 * observacao, obraId } -> os pedidos gravados (um por item, na ordem do envio).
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

/* ---------------- a entrega e o estoque (atualizacao 94) ---------------- */

/** Entregou: `itemId` nulo e o que nao se controla no estoque. */
export async function confirmarEntrega(id, { itemId, quantidade }) {
  const { pedido } = await post(`/insumos/${encodeURIComponent(id)}/entrega`, { itemId, quantidade })
  return pedido
}

/** A saida sai do estoque, e o pedido volta a "Falta entregar". */
export async function desfazerEntrega(id) {
  const { pedido } = await del(`/insumos/${encodeURIComponent(id)}/entrega`)
  return pedido
}

const ESTOQUE = '/insumos/estoque'
const comFiltros = (caminho, filtros) => {
  const q = new URLSearchParams(Object.entries(filtros).filter(([, v]) => v))
  return `${ESTOQUE}${caminho}${q.size ? `?${q}` : ''}`
}

/** [{ id, nome, unidade }]: os nomes, para quem pede. */
export async function carregarCatalogo() {
  const { itens } = await get(`${ESTOQUE}/catalogo`)
  return itens ?? []
}

/** Os itens com o saldo, o consumo e a previsao (`gerenciar_insumos`). */
export async function carregarEstoque() {
  const { itens } = await get(ESTOQUE)
  return itens ?? []
}

export const salvarItem = (id, campos) =>
  id ? patch(`${ESTOQUE}/itens/${encodeURIComponent(id)}`, campos) : post(`${ESTOQUE}/itens`, campos)

export const excluirItem = (id) => del(`${ESTOQUE}/itens/${encodeURIComponent(id)}`)

export const registrarMovimento = (campos) => post(`${ESTOQUE}/movimentos`, campos)

/** { movimentos, cortado } de { de, ate, item, tipo }. */
export const carregarMovimentos = (filtros) => get(comFiltros('/movimentos', filtros))

/** As saidas do periodo, somadas por item, pessoa, setor e obra. */
export async function carregarConsumo(filtros) {
  const { linhas } = await get(comFiltros('/consumo', filtros))
  return linhas ?? []
}
