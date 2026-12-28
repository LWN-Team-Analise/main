/**
 * A integracao dos novos colaboradores e o POP (server/routes/integracao.js,
 * atualizacao 90). Toda mudanca numa pessoa devolve a pessoa inteira, ja
 * relida, com as etapas e os prazos.
 */

import { chamar, del, get, patch, post, put } from './api'

const id = encodeURIComponent

export const carregarIntegracao = () => get('/integracao')
export const carregarDesligamentos = async () => (await get('/integracao/desligamentos')).desligamentos ?? []

export const mudarEtapa = async (pessoa, etapa) => (await put(`/integracao/${id(pessoa)}/etapa`, { etapa })).pessoa
export const mudarInicio = async (pessoa, inicio) => (await patch(`/integracao/${id(pessoa)}`, { inicio })).pessoa
/** O desligamento, ou a troca de cargo (atualizacao 93). */
export const desligar = (campos) => post('/integracao/desligamentos', campos)
export const tirarPessoa = (pessoa) => del(`/integracao/${id(pessoa)}`)

/** O endereco do PDF: abre numa aba nova (no app do celular, no leitor de PDF). */
export const ENDERECO_DO_POP = '/api/integracao/pop'

/** Envia o PDF cru (sem virar texto), no lugar do POP atual. */
export const enviarPop = async (arquivo) =>
  (
    await chamar('/integracao/pop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/pdf', 'X-Nome-Arquivo': encodeURIComponent(arquivo.name) },
      body: arquivo,
    })
  ).pop
export const excluirPop = () => del('/integracao/pop')
