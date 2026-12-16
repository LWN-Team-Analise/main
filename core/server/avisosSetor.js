/**
 * As NOTIFICACOES do site (a aba "Notificações" de Gerenciar permissoes, as
 * chaves com `aviso: true` em src/domain/permissoes.js).
 *
 * Todo aviso sai por aqui, e cada um por ate quatro canais, cada canal com
 * a sua lista no setor (atualizacoes 73 e 79):
 *
 *   Site e celular  a chave em `avisos_site`: o sino e o web push;
 *   Teams           a chave em `permissoes`;
 *   E-mail          a chave em `avisos_email`;
 *   WhatsApp        a chave em `avisos_whatsapp`, no telefone do cadastro.
 *
 * Ha dois jeitos de mandar:
 *   avisarSetores(chave, ...)       vai a TODO MUNDO do setor marcado;
 *   avisarPessoas(chave, ids, ...)  vai a `ids` (os membros da obra, quem
 *                                   pediu...), so nos canais marcados no
 *                                   setor de cada um.
 *
 * A permissao dada so a uma pessoa ou a um cargo (atualizacao 63) vale no
 * site e no Teams; a tirada (atualizacao 74) cala todos os canais.
 *
 * E aviso, e nao acesso: o acesso total NAO entra sozinho — senao a
 * diretoria receberia tudo. E a notificacao precisa da aba dela (o
 * `dependeDe`): quem nao abre Obras nao recebe aviso de obra.
 *
 * Nada aqui derruba quem chamou: o aviso que falhar vai para o log. Sem a
 * conta do Teams conectada (Configuracoes), sem o e-mail configurado ou
 * sem o WhatsApp ligado, aquele canal so nao manda nada.
 */
import { query } from './db.js'
import { logger } from './logger.js'
import { comAsEspecificas, idsComPermissaoNegada } from './sessao.js'
import { avisar } from './notificacoes.js'
import { notificar } from './push.js'
import { linkDoSite, mandarNoTeams } from './teams.js'
import { enviarNotificacao, temEmail } from './email.js'
import { MODELO_AVISO, mandarWhatsApp, numeroDoWhatsApp, whatsappLigado } from './whatsapp.js'
import { ALTERACAO, CANAIS_AVISO } from '../src/domain/permissoes.js'

export { linkDoSite }

const AVISOS = Object.fromEntries(ALTERACAO.filter((p) => p.aviso).map((p) => [p.chave, p]))
const CANAIS = CANAIS_AVISO.map((c) => c.id)
/* a permissao especifica (da pessoa ou do cargo) vale nestes */
const COM_ESPECIFICAS = ['site', 'teams']

/**
 * Quem recebe a `chave`, canal a canal: { site, teams, email, whatsapp },
 * cada um com a lista de { id, nome, setor, email, telefone }.
 *
 * `ids`: so entre estas pessoas (as que o acontecimento escolheu); null =
 * a equipe inteira, o setor marcado decide sozinho.
 *
 * O banco sem a atualizacao 79 (e a pessoa sem setor) segue o `padrao` da
 * notificacao: sai pelos canais de sempre.
 */
export async function quemRecebe(chave, ids = null) {
  const aviso = AVISOS[chave] ?? {}
  const vazio = Object.fromEntries(CANAIS.map((c) => [c, []]))
  const pedidos = ids === null ? null : [...new Set(ids.map(String))].filter((id) => /^\d{1,18}$/.test(id))
  if (pedidos?.length === 0) return vazio

  const { rows } = await query(
    `SELECT u.id, u.name, u.cargo, u.telefone, c.id AS cargo_id, c.acesso_total, to_jsonb(c) AS setor,
            lower(coalesce(nullif(btrim(u.email), ''), nullif(btrim(u.outlook_email), ''))) AS email
       FROM usuario u LEFT JOIN cargo c ON c.id = u.cargo_id
      WHERE coalesce(u.ativo, true) AND ($1::bigint[] IS NULL OR u.id = ANY ($1::bigint[]))
        AND NOT coalesce((to_jsonb(c) ->> 'painel_tv')::boolean, false)`,
    [pedidos],
  )
  if (rows.length === 0) return vazio

  const tela = aviso.dependeDe ?? null
  const [especificas, tiradas, comTela] = await Promise.all([
    comAsEspecificas([], chave),
    idsComPermissaoNegada(chave),
    tela
      ? comAsEspecificas(
          rows.filter((l) => l.acesso_total || (l.setor?.permissoes ?? []).includes(tela)).map((l) => l.id),
          tela,
        )
      : null,
  ])
  const deu = new Set(especificas)
  const tirou = new Set(tiradas)
  const abre = comTela && new Set(comTela)

  const marcada = (l, canal) => {
    const s = l.setor
    const dePadrao = aviso.padrao?.includes(canal) && (!aviso.soEm || aviso.soEm.includes(l.cargo))
    /* sem a 79 ninguem pode ter desmarcado nada: vale o de sempre */
    if (!s || (aviso.padrao && s.avisos_site === undefined)) return Boolean(dePadrao)
    if (canal === 'teams') return [...(s.permissoes ?? []), ...(s.permissoes_guardadas ?? [])].includes(chave)
    return (s[CANAIS_AVISO.find((c) => c.id === canal).coluna] ?? []).includes(chave)
  }

  return Object.fromEntries(
    CANAIS.map((canal) => [
      canal,
      rows
        .filter((l) => {
          const id = String(l.id)
          if (tirou.has(id)) return false
          if (deu.has(id) && COM_ESPECIFICAS.includes(canal)) return true
          return marcada(l, canal) && (!abre || !l.setor || abre.has(id))
        })
        .map((l) => ({ id: String(l.id), nome: l.name, setor: l.cargo, email: l.email, telefone: l.telefone })),
    ]),
  )
}

/** A mensagem de uma pessoa: o objeto, ou o que a funcao devolve para ela (null pula). */
const mensagemDe = (montar, pessoa) =>
  typeof montar === 'function' ? montar({ id: pessoa.id, nome: pessoa.nome, setor: pessoa.setor }) : montar

/** A mensagem em texto de WhatsApp: *negrito*, uma linha por paragrafo e o link no fim. */
export function textoDoWhatsApp({ titulo, linhas, link, rotuloLink }) {
  const corpo = (linhas ?? []).filter(Boolean).map((l) => String(l).replace(/\*\*(.+?)\*\*/g, '*$1*'))
  return [`*${titulo}*`, ...corpo, link ? `${rotuloLink || 'Abrir no site'}: ${link}` : null].filter(Boolean).join('\n')
}

/* ---------------- cada canal ----------------
   Cada um devolve os ids de quem recebeu. */

/* um por endereco (ou por numero): duas contas da mesma pessoa, uma mensagem */
const umPor = (pessoas, dado) => {
  const vistos = new Set()
  return pessoas.filter((p) => dado(p) && !vistos.has(dado(p)) && vistos.add(dado(p)))
}

async function mandarUmAUm(chave, canal, pessoas, montar, mandar) {
  const ids = await Promise.all(
    pessoas.map(async (p) => {
      const mensagem = mensagemDe(montar, p)
      if (!mensagem) return null
      const r = await mandar(p, mensagem)
      if (!r?.ok) logger.warn(`avisos/${chave}/${canal}`, `para ${p.id} nao saiu (${r?.motivo ?? 'sem motivo'})`)
      return r?.ok ? p.id : null
    }),
  )
  return ids.filter(Boolean)
}

/** A pendencia do sino no formato do celular (quando o sino e de todos e so o celular segue a caixa). */
export const celularDoSino = ({ titulo, corpo, url, chave }) => ({ titulo, corpo, url, tag: chave })

let sequencia = 0

/** A mensagem do Teams no formato do sino: o texto corrido e o endereco dentro do site. */
function sinoDaMensagem(chave, { titulo, linhas, link }) {
  sequencia += 1
  const url = link ? new URL(link, linkDoSite('/')) : null
  return {
    tipo: 'informe',
    /* cada acontecimento e um recado: so informa, e sai do sino ao ser visto */
    chave: `informe:${chave}:${Date.now()}-${sequencia}`,
    titulo,
    corpo: (linhas ?? []).filter(Boolean).join(' ').replace(/\*\*(.+?)\*\*/g, '$1').replace(/\s*\n-?\s*/g, ' '),
    url: url ? `${url.pathname}${url.search}` : null,
    detalhes: { informe: true },
  }
}

async function mandarNoSite(chave, pessoas, { sino, celular, mensagem }) {
  const ids = pessoas.map((p) => p.id)
  if (celular) await notificar(ids, celular)
  else if (sino) await avisar(ids, sino)
  else if (typeof mensagem === 'function') {
    for (const p of pessoas) {
      const dela = mensagemDe(mensagem, p)
      if (dela) await avisar([p.id], sinoDaMensagem(chave, dela))
    }
  } else if (mensagem) await avisar(ids, sinoDaMensagem(chave, mensagem))
  return ids
}

/**
 * Manda a `chave` a `ids` (null = o setor marcado inteiro).
 *
 *   mensagem  { titulo, linhas, link, rotuloLink, imagem? }, ou (pessoa) =>
 *             mensagem: a do Teams, do e-mail e do WhatsApp — e a do sino,
 *             quando nao vem um dos dois de baixo;
 *   sino      os campos de avisar() (server/notificacoes.js): a pendencia
 *             que fica no sino ate se resolver, e o celular junto;
 *   celular   { titulo, corpo, url, tag }: so o celular, sem sino (o chat);
 *   canais    so estes (quando outro caminho cuida dos que faltam).
 *
 * `exceto`: quem fez a coisa (nao precisa saber do que ele mesmo fez).
 * `tambemFora`: quem ja recebeu por outro caminho — uma lista, que vale em
 * todos os canais, ou o que esta funcao devolveu, canal a canal.
 *
 * Devolve quem recebeu em cada canal: { site: [ids], teams: [ids], ... }.
 */
export async function avisarPessoas(
  chave,
  ids,
  { mensagem = null, sino = null, celular = null, canais = CANAIS },
  { exceto = null, tambemFora = [] } = {},
) {
  const saiu = Object.fromEntries(CANAIS.map((c) => [c, []]))
  let quem
  try {
    quem = await quemRecebe(chave, ids)
  } catch (erro) {
    logger.error(`avisos/${chave}`, erro.message)
    return saiu
  }
  const deFora = (canal) => {
    const lista = Array.isArray(tambemFora) ? tambemFora : (tambemFora?.[canal] ?? [])
    return new Set([...lista, ...(exceto ? [exceto] : [])].map(String))
  }
  const mandar = {
    site: (pessoas) => mandarNoSite(chave, pessoas, { sino, celular, mensagem }),
    teams: async (pessoas) => (await mandarNoTeams(pessoas.map((p) => p.id), mensagem)).entregues ?? [],
    email: (pessoas) =>
      temEmail()
        ? mandarUmAUm(chave, 'email', umPor(pessoas, (p) => p.email), mensagem, (p, m) => enviarNotificacao({ para: p.email, ...m }))
        : [],
    whatsapp: (pessoas) =>
      whatsappLigado()
        ? mandarUmAUm(chave, 'whatsapp', umPor(pessoas, (p) => numeroDoWhatsApp(p.telefone)), mensagem, (p, m) =>
            mandarWhatsApp({ numero: p.telefone, texto: textoDoWhatsApp(m), modelo: MODELO_AVISO }),
          )
        : [],
  }
  await Promise.all(
    CANAIS.filter((c) => canais.includes(c) && (mensagem || (c === 'site' && (sino || celular)))).map(async (canal) => {
      const fora = deFora(canal)
      const pessoas = quem[canal].filter((p) => !fora.has(p.id))
      if (pessoas.length === 0) return
      try {
        saiu[canal] = await mandar[canal](pessoas)
      } catch (erro) {
        logger.error(`avisos/${chave}/${canal}`, erro.message)
      }
    }),
  )
  return saiu
}

/**
 * Manda `mensagem` a todo mundo dos setores com a `chave` marcada, por cada
 * canal (e a quem a tem como permissao especifica). As opcoes sao as de
 * avisarPessoas, mais `sino`, `celular` e `canais`.
 */
export const avisarSetores = (chave, mensagem, { sino, celular, canais, ...opcoes } = {}) =>
  avisarPessoas(chave, null, { mensagem, sino, celular, canais }, opcoes)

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
