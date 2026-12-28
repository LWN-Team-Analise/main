/**
 * A aba "Atualizações" da pagina inicial (server/routes/meuPainel.js): as
 * tarefas e as notas de quem esta logado.
 */

import { get } from './api'

/** `dias` '' = desde sempre. Vale para as concluidas e as notas. */
export const carregarMeuPainel = (dias = '') => get(`/meu-painel${dias ? `?dias=${dias}` : ''}`)
