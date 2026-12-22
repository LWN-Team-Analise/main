/**
 * Os Projetos da Excelencia (server/routes/projetos.js, atualizacao 88).
 *
 * Toda acao num projeto devolve o detalhe inteiro, ja atualizado; as dos
 * tipos devolvem a lista nova de tipos.
 */

import { del, get, patch, post, put } from './api'

const id = encodeURIComponent

/* ---------------- a lista e os tipos ---------------- */

export const carregarProjetos = () => get('/projetos')
export const criarTipo = (nome) => post('/projetos/tipos', { nome })
export const renomearTipo = (tipo, nome) => patch(`/projetos/tipos/${id(tipo)}`, { nome })
export const apagarTipo = (tipo) => del(`/projetos/tipos/${id(tipo)}`)

/* ---------------- um projeto ---------------- */

export const carregarProjeto = (projeto) => get(`/projetos/${id(projeto)}`)
export const criarProjeto = (campos) => post('/projetos', campos)
export const editarProjeto = (projeto, campos) => put(`/projetos/${id(projeto)}`, campos)
export const apagarProjeto = (projeto) => del(`/projetos/${id(projeto)}`)
/** { avanco: 0 a 100, texto? } */
export const mudarAvanco = (projeto, campos) => post(`/projetos/${id(projeto)}/avanco`, campos)

export const escreverObservacao = (projeto, texto) => post(`/projetos/${id(projeto)}/observacoes`, { texto })
export const apagarObservacao = (projeto, registro) => del(`/projetos/${id(projeto)}/observacoes/${id(registro)}`)

export const anexar = (projeto, arquivo) => post(`/projetos/${id(projeto)}/anexos`, arquivo)
export const lerAnexo = (projeto, anexo) => get(`/projetos/${id(projeto)}/anexos/${id(anexo)}`)
export const tirarAnexo = (projeto, anexo) => del(`/projetos/${id(projeto)}/anexos/${id(anexo)}`)

/* ---------------- os tipos e a planilha (atualizacao 91) ---------------- */

/** { nome } renomeia; { ativo } liga ou desliga. Devolve { tipos }. */
export const mudarTipo = (tipo, campos) => patch(`/projetos/tipos/${id(tipo)}`, campos)
/** As linhas da planilha "Controle de Entregas", ja traduzidas. Devolve { criados, atualizados, iguais, tiposNovos, projetos, tipos }. */
export const importarProjetos = (linhas) => post('/projetos/importar', { linhas })
