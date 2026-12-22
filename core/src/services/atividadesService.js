/**
 * O Historico — o que a PROPRIA pessoa fez no sistema
 * (server/routes/atividades.js). Nao ha como pedir o de outra pessoa:
 * a API responde sempre o de quem esta logado.
 */

import { get, post } from './api'

/**
 * { atividades, temMais, aviso? } — so os ultimos 7 dias (a API corta).
 * `antes` e o id da ultima ja mostrada; `tipo` e 'todos' | 'checks' | 'despesas'.
 */
export function carregarAtividades({ antes, limite = 20, tipo } = {}) {
  const partes = [`limite=${limite}`]
  if (antes) partes.push(`antes=${encodeURIComponent(antes)}`)
  if (tipo && tipo !== 'todos') partes.push(`tipo=${encodeURIComponent(tipo)}`)
  return get(`/atividades?${partes.join('&')}`)
}

/**
 * Os checks concluidos por QUALQUER pessoa depois de `depois` (o id da
 * ultima atividade vista) — o aviso verde da tela da TV. Sem `depois`, so
 * devolve onde a lista esta agora ({ ultimo }), para a TV comecar dali.
 * { ultimo, checks: [{ id, quem, check, obra, cliente, criadoEm }] }
 */
export function carregarChecksRecentes(depois) {
  return get(`/atividades/checks-recentes${depois ? `?depois=${encodeURIComponent(depois)}` : ''}`)
}

/**
 * O historico INTEIRO de uma pessoa (Usuarios > card > Historico), com
 * ver_historico_usuarios. { pessoa, atividades, temMais, categorias? }.
 * `categorias`: as do filtro (lista), ou vazio para todas.
 */
export function carregarHistoricoDoUsuario(usuarioId, { antes, categorias, limite = 40 } = {}) {
  const partes = [`limite=${limite}`]
  if (antes) partes.push(`antes=${encodeURIComponent(antes)}`)
  if (categorias?.length) partes.push(`tipo=${encodeURIComponent(categorias.join(','))}`)
  return get(`/atividades/usuario/${encodeURIComponent(usuarioId)}?${partes.join('&')}`)
}

/**
 * A decisao sobre o que foi feito sem internet no app: 'enviou' ou
 * 'nao_enviou', com a lista ({ descricao, feitoEm, resultado?, motivo? }).
 */
export function registrarDecisaoSemInternet(decisao, itens) {
  return post('/atividades/offline', { decisao, itens })
}
