/** A Avaliação de Desempenho (server/routes/desempenho.js, atualizacao 93). */
import { del, get, patch, post, put } from './api'

const id = encodeURIComponent

export const carregarProvas = () => get('/desempenho')
export const carregarProva = async (prova) => (await get(`/desempenho/${id(prova)}`)).prova
export const salvarProva = async (prova, campos) =>
  (prova ? await patch(`/desempenho/${id(prova)}`, campos) : await post('/desempenho', campos)).prova
export const excluirProva = (prova) => del(`/desempenho/${id(prova)}`)
/** acao: 'publicar' | 'rascunho' | 'encerrar' | 'duplicar' */
export const fazerNaProva = (prova, acao) => post(`/desempenho/${id(prova)}/${acao}`)
export const carregarResultados = (prova) => get(`/desempenho/${id(prova)}/resultados`)
export const liberarDeNovo = (prova, pessoa) => del(`/desempenho/${id(prova)}/respostas/${id(pessoa)}`)

export const carregarMinhas = () => get('/desempenho/minhas')
export const carregarMinha = (prova) => get(`/desempenho/minhas/${id(prova)}`)
export const iniciarProva = (prova) => post(`/desempenho/minhas/${id(prova)}/iniciar`)
export const guardarRespostas = (prova, corpo) => put(`/desempenho/minhas/${id(prova)}/rascunho`, corpo)
export const enviarProva = async (prova, corpo) => (await post(`/desempenho/minhas/${id(prova)}/enviar`, corpo)).correcao
