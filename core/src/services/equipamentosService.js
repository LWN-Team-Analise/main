/**
 * Os notebooks e PCs da empresa (server/routes/equipamentos.js,
 * atualizacao 59). Ver e `ver_equipamentos`; mexer e
 * `editar_equipamentos` — a API confere as duas.
 */

import { del, get, post, put } from './api'

export async function carregarEquipamentos() {
  const { equipamentos } = await get('/equipamentos')
  return equipamentos ?? []
}

/** Cadastra (sem id) ou edita (com id) -> o equipamento gravado. */
export async function salvarEquipamento(id, campos) {
  const { equipamento } = id ? await put(`/equipamentos/${encodeURIComponent(id)}`, campos) : await post('/equipamentos', campos)
  return equipamento
}

export const apagarEquipamento = (id) => del(`/equipamentos/${encodeURIComponent(id)}`)

/* ---------------- o historico (atualizacao 89) ----------------
   O formato de cada evento esta em domain/movimentacoes.js. */

/** Tudo o que aconteceu com o item -> { item, excluido, eventos } (do mais novo para o mais antigo). */
export const carregarHistorico = (id) => get(`/equipamentos/${encodeURIComponent(id)}/historico`)

/** As movimentacoes de todos os itens -> { eventos, proximo }; `depois` = o `proximo` da pagina anterior. */
export const carregarMovimentacoes = (depois = null) =>
  get(`/equipamentos/movimentacoes${depois ? `?depois=${encodeURIComponent(depois)}` : ''}`)

/** Os itens em manutencao e as manutencoes que ja acabaram -> { emManutencao, voltaram }. */
export const carregarManutencoes = () => get('/equipamentos/manutencoes')

/**
 * Manda para a manutencao: a situacao muda, o item sai de quem estava com
 * ele e do lugar da planta. -> os equipamentos como ficaram.
 */
export async function enviarParaManutencao(ids, nota = '') {
  const { equipamentos } = await post('/equipamentos/manutencao', { ids, nota })
  return equipamentos ?? []
}

/** Voltaram da manutencao: disponiveis, sem responsavel e sem lugar. -> os equipamentos como ficaram. */
export async function voltarDaManutencao(ids, nota = '') {
  const { equipamentos } = await post('/equipamentos/manutencao/volta', { ids, nota })
  return equipamentos ?? []
}
