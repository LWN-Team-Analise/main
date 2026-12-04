/**
 * As NOTIFICACOES NO TEAMS por setor (a aba "Notificações no Teams" da
 * tela do setor, as chaves com `aviso: true` em src/domain/permissoes.js).
 *
 * Quem recebe e quem esta num setor com a chave marcada, mais quem a tem
 * como permissao especifica (atualizacao 63). E aviso, e nao acesso: o
 * acesso total NAO entra sozinho — senao a diretoria receberia tudo.
 *
 * Nada aqui derruba quem chamou: o aviso que falhar vai para o log. Sem a
 * conta do Teams conectada (Configuracoes), mandarNoTeams nao manda nada.
 */
import { query } from './db.js'
import { logger } from './logger.js'
import { idsComPermissaoEspecifica } from './sessao.js'
import { linkDoSite, mandarNoTeams } from './teams.js'

export { linkDoSite }

/** Os ids de quem recebe a notificacao `chave` (setor + especificas). */
export async function quemRecebeAviso(chave) {
  const { rows } = await query(
    `SELECT u.id FROM usuario u JOIN cargo c ON c.id = u.cargo_id
      WHERE coalesce(u.ativo, true) AND $1 = ANY (coalesce(c.permissoes, '{}'::text[]))`,
    [chave],
  )
  return [...new Set([...rows.map((l) => String(l.id)), ...(await idsComPermissaoEspecifica(chave))])]
}

/**
 * Manda `mensagem` ({ titulo, linhas, link, rotuloLink }) no Teams para
 * quem recebe a `chave`. `exceto`: quem fez a coisa (nao precisa saber do
 * que ele mesmo fez); `tambemFora`: ids que ja receberam por outro
 * caminho (os membros da obra, por exemplo) e nao recebem de novo.
 */
export async function avisarSetores(chave, mensagem, { exceto = null, tambemFora = [] } = {}) {
  try {
    const fora = new Set((tambemFora ?? []).map(String))
    const ids = (await quemRecebeAviso(chave)).filter((id) => !fora.has(id))
    if (!ids.length) return { enviados: 0 }
    return await mandarNoTeams(ids, mensagem, { exceto })
  } catch (erro) {
    logger.error(`avisos/${chave}`, erro.message)
    return { enviados: 0 }
  }
}

/** O nome de quem fez (para o "por Fulano" da mensagem), ou ''. */
export async function nomeDe(usuarioId) {
  if (!usuarioId) return ''
  try {
    const { rows } = await query('SELECT name FROM usuario WHERE id = $1', [usuarioId])
    return rows[0]?.name ?? ''
  } catch {
    return ''
  }
}

/** 1234.5 -> "R$ 1.234,50" */
export const emReais = (valor) =>
  Number(valor ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 })

/** '2026-12-04' -> '04/12/2026' */
export const dataBr = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '')
