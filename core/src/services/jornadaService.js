/**
 * A Jornada do Cliente (server/routes/jornada.js) e o rastreio publico
 * (server/routes/rastreio.js), atualizacao 92.
 */

import { get } from './api'

export const carregarJornadas = async () => (await get('/jornada')).obras ?? []
export const carregarJornada = async (id) => (await get(`/jornada/${encodeURIComponent(id)}`)).obra

/** O endereco publico do rastreio, para mandar ao cliente. */
export const ENDERECO_DO_RASTREIO = `${window.location.origin}${import.meta.env.BASE_URL}rastreio`
