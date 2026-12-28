/** Desenvolvimento e Cultura (server/routes/cultura.js, atualizacao 93). */
import { del, get, patch, post } from './api'

const id = encodeURIComponent

export const carregarCultura = () => get('/cultura')
export const salvarPlano = async (plano, campos) =>
  (plano ? await patch(`/cultura/planos/${id(plano)}`, campos) : await post('/cultura/planos', campos)).plano
export const excluirPlano = (plano) => del(`/cultura/planos/${id(plano)}`)
export const reconhecer = async (campos) => (await post('/cultura/reconhecimentos', campos)).reconhecimento
export const excluirReconhecimento = (r) => del(`/cultura/reconhecimentos/${id(r)}`)
