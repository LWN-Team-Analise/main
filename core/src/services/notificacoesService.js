import { get, post } from './api'

/* As notificacoes do site (server/routes/notificacoes.js, atualizacao 60):
   o selo do sino conta as pendentes; o pop-up do primeiro login do dia
   mostra o que chegou desde a ultima vez. */

/** { total, notificacoes } — as pendentes, da mais nova a mais velha. */
export const carregarNotificacoes = () => get('/notificacoes')

/** { itens, vistoEm } — o que chegou desde o ultimo pop-up. */
export const carregarNovas = () => get('/notificacoes/novas')

/** Marca a hora do pop-up (agora): o proximo so mostra o que chegar depois. */
export const marcarVisto = () => post('/notificacoes/visto', {})

export const marcarLida = (id) => post(`/notificacoes/${id}/lida`, {})

export const marcarTodasLidas = () => post('/notificacoes/lidas', {})

/** Os informes (so contam o que aconteceu) saem do sino: a pessoa abriu o painel. */
export const verInformes = () => post('/notificacoes/informes', {})
