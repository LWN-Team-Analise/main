/**
 * As solicitacoes a Excelencia e a Central de Demandas
 * (server/routes/demandas.js, atualizacao 82).
 *
 * `como` 'solicitante' e a visao de quem pediu; sem ele, a de quem atende.
 * Toda acao numa demanda devolve o detalhe inteiro, ja atualizado.
 */

import { del, get, patch, post, put } from './api'

const id = encodeURIComponent
const visao = (como) => (como ? `?como=${como}` : '')

/* ---------------- quem pede ---------------- */

export const carregarOpcoes = () => get('/demandas/opcoes')
export const carregarMinhas = async () => (await get('/demandas/minhas')).demandas ?? []
export const abrirSolicitacao = async (campos) => (await post('/demandas', campos)).demanda

/* ---------------- a Central ---------------- */

export const carregarDemandas = () => get('/demandas')
export const carregarIndicadores = (de, ate) => get(`/demandas/indicadores?de=${de}&ate=${ate}`)

/* ---------------- uma demanda ---------------- */

export const carregarDemanda = (demanda, como) => get(`/demandas/${id(demanda)}${visao(como)}`)
/** 'aprovar', 'rejeitar', 'concluir', 'mensagens', 'horas', 'cronometro'... */
export const agir = (demanda, acao, campos = {}, como) =>
  post(`/demandas/${id(demanda)}/${acao}`, como ? { ...campos, como } : campos)
export const editarDemanda = (demanda, campos) => patch(`/demandas/${id(demanda)}`, campos)

export const lerAnexo = (demanda, anexo, como) => get(`/demandas/${id(demanda)}/anexos/${id(anexo)}${visao(como)}`)
export const tirarAnexo = (demanda, anexo, como) => del(`/demandas/${id(demanda)}/anexos/${id(anexo)}${visao(como)}`)
export const editarHora = (demanda, hora, campos) => put(`/demandas/${id(demanda)}/horas/${id(hora)}`, campos)
export const apagarHora = (demanda, hora) => del(`/demandas/${id(demanda)}/horas/${id(hora)}`)
export const marcarTarefa = (demanda, tarefa, feita) => patch(`/demandas/${id(demanda)}/tarefas/${id(tarefa)}`, { feita })
export const apagarTarefa = (demanda, tarefa) => del(`/demandas/${id(demanda)}/tarefas/${id(tarefa)}`)
export const desvincular = (demanda, outra) => del(`/demandas/${id(demanda)}/vinculos/${id(outra)}`)

/* ---------------- as configuracoes: cada uma devolve a lista nova ---------------- */

export const carregarConfig = () => get('/demandas/config')
export const criarCategoria = (nome, paiId = null) => post('/demandas/categorias', { nome, paiId })
export const editarCategoria = (categoria, campos) => patch(`/demandas/categorias/${id(categoria)}`, campos)
export const apagarCategoria = (categoria) => del(`/demandas/categorias/${id(categoria)}`)
export const gravarRegra = (regra, campos) =>
  regra ? put(`/demandas/regras/${id(regra)}`, campos) : post('/demandas/regras', campos)
export const apagarRegra = (regra) => del(`/demandas/regras/${id(regra)}`)
export const gravarPrazo = (campos) => post('/demandas/prazos', campos)
export const apagarPrazo = (prazo) => del(`/demandas/prazos/${id(prazo)}`)
