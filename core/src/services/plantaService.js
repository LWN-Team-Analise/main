/**
 * A planta do escritorio (server/routes/planta.js, atualizacao 65). Ver e
 * `ver_planta`; mexer e `editar_planta` — a API confere as duas.
 */

import { del, get, post, put } from './api'

export async function carregarSalas() {
  const { salas } = await get('/planta')
  return salas ?? []
}

export async function criarSala(campos) {
  const { sala } = await post('/planta/salas', campos)
  return sala
}

/** Grava a sala inteira (nome, tamanho e elementos) -> a sala gravada. */
export async function salvarSala(sala) {
  const { sala: gravada } = await put(`/planta/salas/${encodeURIComponent(sala.id)}`, {
    nome: sala.nome,
    largura: sala.largura,
    altura: sala.altura,
    elementos: sala.elementos,
    atualizadoEm: sala.atualizadoEm,
  })
  return gravada
}

export const excluirSala = (id) => del(`/planta/salas/${encodeURIComponent(id)}`)

/**
 * Poe o item no posto (salaId null tira). `trocaCom`: o item que sai do
 * posto no mesmo gesto. -> [{ id, plantaSalaId, plantaPosto }] dos que mudaram.
 */
export async function porNoPosto(itemId, { salaId, postoId, trocaCom = null }) {
  const { itens } = await put(`/planta/itens/${encodeURIComponent(itemId)}`, { salaId, postoId, trocaCom })
  return itens ?? []
}
