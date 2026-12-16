/**
 * Os questionarios que a equipe monta no site (server/routes/formularios.js),
 * para os colaboradores (atualizacao 75, com a permissao
 * `formularios_equipe`) ou para os clientes (atualizacao 80, com
 * `editar_avaliacoes`; o envio deles e do enviosService.js). A API confere.
 *
 * Quem responde nao passa por aqui: abre o link (src/pesquisa).
 */

import { del, get, patch, post } from './api'

const de = (id) => `/formularios/${encodeURIComponent(id)}`

/**
 * A lista, sem as perguntas: [{ id, titulo, cor, perguntas (quantas),
 * enviados, respondidos... }]. `publico`: 'equipe' ou 'cliente'.
 */
export const carregarFormularios = async (publico = 'equipe') =>
  (await get(`/formularios?publico=${publico}`)).formularios ?? []

/** `campos.publico`: 'cliente' para o que vai ao cliente; sem ele, da equipe. */
export const criarFormulario = async (campos = {}) => (await post('/formularios', campos)).formulario

export const carregarFormulario = async (id) => (await get(de(id))).formulario

/**
 * Grava o formulario inteiro. `base`: o atualizadoEm que a tela tinha; se
 * outra pessoa gravou no meio, a API recusa (erro.conflito). Devolve o novo.
 */
export const gravarFormulario = async (id, base, formulario) => (await patch(de(id), { base, formulario })).atualizadoEm

export const duplicarFormulario = async (id) => (await post(`${de(id)}/duplicar`)).formulario

/** Para de receber respostas (ou volta). Devolve o encerradoEm. */
export const encerrarFormulario = async (id, encerrado) => (await post(`${de(id)}/encerrar`, { encerrado })).encerradoEm

export const excluirFormulario = (id) => del(de(id))

/** { pessoas, canais } — para quem o formulario pode ir (e o que ja houve com cada um, naquela obra). */
export const carregarPessoas = (id, obraId = '') =>
  get(`${de(id)}/pessoas${obraId ? `?obra=${encodeURIComponent(obraId)}` : ''}`)

/** { resultados: [{ nome, link, meios, falhas }], foraDoEnvio }. Com `obraId`, a nota aparece na obra. */
export const enviarFormulario = (id, { pessoas, meios, recado, soLinks, obraId }) =>
  post(`${de(id)}/enviar`, { pessoas, meios, recado, soLinks, obraId })

/** Para quem ainda nao respondeu: { lembrados, resultados } */
export const lembrarFormulario = (id, { meios, recado }) => post(`${de(id)}/lembrar`, { meios, recado })

/** { envios, respostas, enviados, respondidos } */
export const carregarRespostas = (id) => get(`${de(id)}/respostas`)

export const cancelarEnvio = (id, envio) => del(`${de(id)}/envios/${encodeURIComponent(envio)}`)

export const excluirResposta = (id, resposta) => del(`${de(id)}/respostas/${encodeURIComponent(resposta)}`)
