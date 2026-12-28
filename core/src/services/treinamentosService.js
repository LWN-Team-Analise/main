/**
 * Os treinamentos (server/routes/treinamentos.js, atualizacao 67).
 *
 * Assistir os proprios e `ver_treinamentos` (Seu espaco > Treinamentos);
 * cadastrar e acompanhar quem assistiu e `gerenciar_treinamentos`.
 */

import { del, get, patch, post, put } from './api'

/**
 * Os da pessoa: { treinamentos, trilhas }. Cada treinamento com o seu
 * progresso; cada trilha com a situacao de cada um nela.
 */
export async function carregarMeusTreinamentos() {
  const { treinamentos, trilhas } = await get('/treinamentos/meus')
  return { treinamentos: treinamentos ?? [], trilhas: trilhas ?? [] }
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

/* ---------------- o questionario (atualizacao 94) ---------------- */

/** { perguntas, notaMinima }, sem o gabarito: so depois do video. */
export const carregarQuestionario = (id) => get(`/treinamentos/${encodeURIComponent(id)}/prova`)

/** { nota, acertos, total, aprovado, erradas, progresso, perguntas } */
export const enviarQuestionario = (id, respostas) => post(`/treinamentos/${encodeURIComponent(id)}/prova`, { respostas })

/* ---------------- as trilhas (server/routes/trilhas.js) ---------------- */

/** Todas, com o andamento de cada pessoa (`gerenciar_treinamentos`). */
export async function carregarTrilhas() {
  const { trilhas } = await get('/treinamentos/trilhas')
  return trilhas ?? []
}

export const salvarTrilha = (id, campos) =>
  id ? patch(`/treinamentos/trilhas/${encodeURIComponent(id)}`, campos) : post('/treinamentos/trilhas', campos)

export const excluirTrilha = (id) => del(`/treinamentos/trilhas/${encodeURIComponent(id)}`)

/** { nome, trilha, treinamentos, codigo, concluidaEm }: o da propria pessoa. */
export async function carregarCertificado(id) {
  const { certificado } = await get(`/treinamentos/trilhas/${encodeURIComponent(id)}/certificado`)
  return certificado
}
