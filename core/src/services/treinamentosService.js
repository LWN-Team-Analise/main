/**
 * Os treinamentos (server/routes/treinamentos.js, atualizacao 67).
 *
 * Assistir os proprios e `ver_treinamentos` (Seu espaco > Treinamentos);
 * cadastrar e acompanhar quem assistiu e `gerenciar_treinamentos`.
 */

import { del, get, patch, post, put } from './api'

/** Os treinamentos da pessoa, cada um com o seu progresso. */
export async function carregarMeusTreinamentos() {
  const { treinamentos } = await get('/treinamentos/meus')
  return treinamentos ?? []
}

/**
 * Guarda quanto a pessoa ja assistiu: { assistidoSeg, duracaoSeg } — o
 * servidor fica com o maior e conclui sozinho aos 95%. `concluir` e o
 * "Concluí" do video que o site nao acompanha (link de fora).
 */
export async function guardarProgresso(id, campos) {
  const { progresso } = await put(`/treinamentos/${encodeURIComponent(id)}/progresso`, campos)
  return progresso
}

/** Todos, com o progresso de cada pessoa que deve assistir. */
export async function carregarTreinamentos() {
  const { treinamentos } = await get('/treinamentos')
  return treinamentos ?? []
}

export async function criarTreinamento(campos) {
  const { treinamento } = await post('/treinamentos', campos)
  return treinamento
}

export async function alterarTreinamento(id, campos) {
  const { treinamento } = await patch(`/treinamentos/${encodeURIComponent(id)}`, campos)
  return treinamento
}

export function excluirTreinamento(id) {
  return del(`/treinamentos/${encodeURIComponent(id)}`)
}
