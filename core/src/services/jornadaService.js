/**
 * A Jornada do Cliente (server/routes/jornada.js) e o rastreio publico
 * (server/routes/rastreio.js), atualizacao 92.
 */

import { get } from './api'

export const carregarJornadas = async () => (await get('/jornada')).obras ?? []
export const carregarJornada = async (id) => (await get(`/jornada/${encodeURIComponent(id)}`)).obra

/** O endereco publico do rastreio, para mandar ao cliente (o do proprio Atmosfera + /core/rastreio). */
export const ENDERECO_DO_RASTREIO = `${window.location.origin}/core/rastreio`

/** O link que ja abre o rastreio com o numero do processo no campo. */
export const linkDoRastreio = (processo) => `${ENDERECO_DO_RASTREIO}/${encodeURIComponent(processo)}`
