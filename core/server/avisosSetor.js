/**
 * As NOTIFICACOES por setor (a aba "Notificações" da tela do setor, as
 * chaves com `aviso: true` em src/domain/permissoes.js).
 *
 * Cada notificacao sai por ate tres canais, cada um com a sua lista no
 * setor (atualizacao 73):
 *
 *   Teams     quem esta num setor com a chave marcada em `permissoes`,
 *             mais quem a tem como permissao especifica (atualizacao 63);
 *   E-mail    quem esta num setor com a chave em `avisos_email`;
 *   WhatsApp  quem esta num setor com a chave em `avisos_whatsapp`, no
 *             telefone do cadastro.
 *
 * E aviso, e nao acesso: o acesso total NAO entra sozinho — senao a
 * diretoria receberia tudo. No e-mail e no WhatsApp a notificacao tambem
 * precisa da tela dela marcada no setor, como no Teams.
 *
 * Nada aqui derruba quem chamou: o aviso que falhar vai para o log. Sem a
 * conta do Teams conectada (Configuracoes), sem o e-mail configurado ou
 * sem o WhatsApp ligado, aquele canal so nao manda nada.
 */
import { query } from './db.js'
import { logger } from './logger.js'
import { comAsEspecificas, idsComPermissaoNegada } from './sessao.js'
import { linkDoSite, mandarNoTeams } from './teams.js'
import { enviarNotificacao, temEmail } from './email.js'
import { MODELO_AVISO, mandarWhatsApp, numeroDoWhatsApp, whatsappLigado } from './whatsapp.js'
import { ALTERACAO, CANAIS_AVISO } from '../src/domain/permissoes.js'

export { linkDoSite }

/** Os ids de quem recebe a notificacao `chave` no Teams (setor + especificas). */
export async function quemRecebeAviso(chave) {
  const { rows } = await query(
    `SELECT u.id FROM usuario u JOIN cargo c ON c.id = u.cargo_id
      WHERE coalesce(u.ativo, true) AND $1 = ANY (coalesce(c.permissoes, '{}'::text[]))`,
    [chave],
  )
  return comAsEspecificas(rows.map((l) => l.id), chave)
}

/* a coluna de cada canal fora do Teams: so nome conhecido entra no SQL */
const COLUNA = Object.fromEntries(CANAIS_AVISO.filter((c) => c.coluna).map((c) => [c.id, c.coluna]))
/* a tela de que cada notificacao depende */
const TELA = Object.fromEntries(ALTERACAO.filter((p) => p.aviso).map((p) => [p.chave, p.dependeDe ?? null]))

/**
 * Quem recebe a `chave` pelo `canal` ('email' ou 'whatsapp'): { id, nome,
 * setor, email, telefone }. Sem a coluna no banco (antes da 73), ninguem.
 */
export async function quemRecebePor(canal, chave) {
  const coluna = COLUNA[canal]
  if (!coluna) return []
  try {
    const { rows } = await query(
      `SELECT u.id, u.name, u.cargo, u.telefone,
              lower(coalesce(nullif(btrim(u.email), ''), nullif(btrim(u.outlook_email), ''))) AS email
         FROM usuario u JOIN cargo c ON c.id = u.cargo_id
        WHERE coalesce(u.ativo, true)
          AND NOT coalesce((to_jsonb(c) ->> 'painel_tv')::boolean, false)
          AND $1 = ANY (coalesce(c.${coluna}, '{}'::text[]))
          AND ($2::text IS NULL OR $2 = ANY (coalesce(c.permissoes, '{}'::text[])))`,
      [chave, TELA[chave] ?? null],
    )
    /* quem teve a notificacao tirada (atualizacao 74) nao recebe por canal nenhum */
    const fora = new Set(await idsComPermissaoNegada(chave))
    return rows
      .filter((l) => !fora.has(String(l.id)))
      .map((l) => ({ id: String(l.id), nome: l.name, setor: l.cargo, email: l.email, telefone: l.telefone }))
  } catch (erro) {
    if (erro.code === '42703') return []
    throw erro
  }
}

/** A mensagem de uma pessoa: o objeto, ou o que a funcao devolve para ela (null pula). */
const mensagemDe = (montar, pessoa) => (typeof montar === 'function' ? montar({ id: pessoa.id, nome: pessoa.nome, setor: pessoa.setor }) : montar)

/** A mensagem em texto de WhatsApp: *negrito*, uma linha por paragrafo e o link no fim. */
export function textoDoWhatsApp({ titulo, linhas, link, rotuloLink }) {
  const corpo = (linhas ?? []).filter(Boolean).map((l) => String(l).replace(/\*\*(.+?)\*\*/g, '*$1*'))
  return [`*${titulo}*`, ...corpo, link ? `${rotuloLink || 'Abrir no site'}: ${link}` : null].filter(Boolean).join('\n')
}

async function avisarPorEmail(chave, montar, fora) {
  if (!temEmail()) return 0
  const pessoas = (await quemRecebePor('email', chave)).filter((p) => p.email && !fora.has(p.id))
  const vistos = new Set()
  const envios = pessoas
    .filter((p) => !vistos.has(p.email) && vistos.add(p.email))
    .map(async (p) => {
      const mensagem = mensagemDe(montar, p)
      if (!mensagem) return false
      const r = await enviarNotificacao({ para: p.email, ...mensagem })
      if (!r?.ok) logger.warn(`avisos/${chave}/email`, `para ${p.id} nao saiu (${r?.motivo ?? 'sem motivo'})`)
      return Boolean(r?.ok)
    })
  return (await Promise.all(envios)).filter(Boolean).length
}

async function avisarPorWhatsApp(chave, montar, fora) {
  if (!whatsappLigado()) return 0
  const pessoas = (await quemRecebePor('whatsapp', chave)).filter((p) => numeroDoWhatsApp(p.telefone) && !fora.has(p.id))
  const vistos = new Set()
  const envios = pessoas
    .filter((p) => {
      const numero = numeroDoWhatsApp(p.telefone)
      return !vistos.has(numero) && vistos.add(numero)
    })
    .map(async (p) => {
      const mensagem = mensagemDe(montar, p)
      if (!mensagem) return false
      const r = await mandarWhatsApp({ numero: p.telefone, texto: textoDoWhatsApp(mensagem), modelo: MODELO_AVISO })
      if (!r?.ok) logger.warn(`avisos/${chave}/whatsapp`, `para ${p.id} nao saiu (${r?.motivo ?? 'sem motivo'})`)
      return Boolean(r?.ok)
    })
  return (await Promise.all(envios)).filter(Boolean).length
}

/**
 * Manda `mensagem` ({ titulo, linhas, link, rotuloLink, imagem? }, ou uma
 * funcao (pessoa) => mensagem) para quem recebe a `chave`, por cada canal
 * marcado no setor. `exceto`: quem fez a coisa (nao precisa saber do que
 * ele mesmo fez); `tambemFora`: ids que ja receberam por outro caminho (os
 * membros da obra, por exemplo) e nao recebem de novo.
 *
 * `enviados` continua sendo o do Teams; `email` e `whatsapp` dizem quantos
 * sairam por eles.
 */
export async function avisarSetores(chave, mensagem, { exceto = null, tambemFora = [] } = {}) {
  const fora = new Set((tambemFora ?? []).map(String))
  if (exceto) fora.add(String(exceto))
  const canal = async (nome, fazer) => {
    try {
      return await fazer()
    } catch (erro) {
      logger.error(`avisos/${chave}/${nome}`, erro.message)
      return nome === 'teams' ? { enviados: 0 } : 0
    }
  }
  const [teams, email, whatsapp] = await Promise.all([
    canal('teams', async () => {
      const ids = (await quemRecebeAviso(chave)).filter((id) => !fora.has(id))
      return ids.length ? mandarNoTeams(ids, mensagem, { exceto }) : { enviados: 0 }
    }),
    canal('email', () => avisarPorEmail(chave, mensagem, fora)),
    canal('whatsapp', () => avisarPorWhatsApp(chave, mensagem, fora)),
  ])
  return { enviados: teams?.enviados ?? 0, email, whatsapp }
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
