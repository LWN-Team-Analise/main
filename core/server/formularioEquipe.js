import crypto from 'node:crypto'
import { emTransacao, query } from './db.js'
import { logger } from './logger.js'
import { estadoDoTeams, linkDoSite, mandarNoTeams } from './teams.js'
import { enviarNotificacao, temEmail } from './email.js'
import { MODELO_AVISO, mandarWhatsApp, numeroDoWhatsApp, whatsappLigado } from './whatsapp.js'
import { avisarPessoas, textoDoWhatsApp } from './avisosSetor.js'
import { avisar, concluir } from './notificacoes.js'
import { apagarDoLink, guardarArquivo, sharepointConfigurado } from './sharepoint.js'
import { emLotes } from './utils/lotes.js'
import { LIMITES, lerPerguntas, lerRespostas, notaDasRespostas } from '../src/domain/formularioEquipe.js'

/* ============================================================
   OS FORMULARIOS PARA A EQUIPE, do lado do servidor (atualizacao 75)

   Quem monta, envia e le: routes/formularios.js. Quem responde:
   routes/pesquisa.js, pelo link /core/pesquisa/<token> — o mesmo endereco
   dos formularios do cliente. Os dois usam o que esta aqui.

   Cada pessoa tem o SEU link (formulario_envio): e por ele que se sabe
   quem respondeu, sem pedir login. Um link, uma resposta.

   O envio pode ser de uma OBRA (atualizacao 77): a pessoa avalia aquela
   obra, e a nota aparece na 5a etapa dela (avaliacoesDaObra). O anonimo
   nao: com uma ou duas pessoas na obra, ela diria quem respondeu.

   No formulario ANONIMO a resposta entra sem o envio e sem a hora, so com
   o dia. O envio da pessoa diz que ela respondeu, para o link nao valer
   duas vezes, mas a tela nao mostra quem foi (respostasDoFormulario).
   ============================================================ */

export const PASTA_FORMULARIOS = 'Formulários'

/* o dia de hoje em Brasilia, sem a hora: a data do que e anonimo */
const SO_O_DIA = "(date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')"

const PESSOA_QUE_RECEBE = `coalesce(u.ativo, true) AND NOT coalesce((to_jsonb(c) ->> 'painel_tv')::boolean, false)`

/* a obra do envio. Pelo to_jsonb, a conta tambem vale no banco que ainda nao
   tem a coluna (antes da atualizacao 77): ali nenhum envio e de obra */
const OBRA_DO_ENVIO = "(to_jsonb(e) ->> 'obra_id')::bigint"
const COM_A_OBRA = `LEFT JOIN obra o ON o.id = ${OBRA_DO_ENVIO} LEFT JOIN cliente k ON k.id = o.cliente_id`
const NOME_DA_OBRA = "nullif(concat_ws(' - ', k.nome, nullif(btrim(o.proposta), '')), '') AS obra"

const linkDe = (token) => linkDoSite(`/core/pesquisa/${token}`)
/** A chave do aviso no sino de quem recebe; sem o envio, a de todos do formulario. */
export const chaveDoConvite = (formularioId, envioId) => `formulario:${formularioId}:${envioId ?? ''}`
export const chaveDasRespostas = (formularioId) => `formulario_respostas:${formularioId}`

const paraFormulario = (l) => ({
  id: String(l.id),
  titulo: l.titulo,
  descricao: l.descricao,
  imagem: l.imagem ?? null,
  cor: l.cor,
  agradecimento: l.agradecimento,
  anonimo: l.anonimo,
  /* 'equipe' ou 'cliente' (antes da atualizacao 80 todos sao da equipe) */
  publico: l.publico ?? 'equipe',
  /* o guardado passa pela mesma peneira: um formulario antigo ganha os
     campos que uma versao nova do site inventar */
  perguntas: lerPerguntas(l.perguntas),
  encerradoEm: l.encerrado_em,
  criadoPor: l.criado_por ? String(l.criado_por) : null,
  criadoPorNome: l.criador ?? null,
  criadoEm: l.criado_em,
  atualizadoPorNome: l.editor ?? null,
  atualizadoEm: l.atualizado_em,
  enviados: l.enviados ?? 0,
})

/** O formulario inteiro, como a tela de montar usa. null = nao existe. */
export async function formularioPorId(id, { db = { query }, travar = false } = {}) {
  const { rows } = await db.query(
    `SELECT f.*, q.name AS criador, a.name AS editor,
            (SELECT count(*)::int FROM formulario_envio e WHERE e.formulario_id = f.id) AS enviados
       FROM formulario f
       LEFT JOIN usuario q ON q.id = f.criado_por
       LEFT JOIN usuario a ON a.id = f.atualizado_por
      WHERE f.id = $1 ${travar ? 'FOR UPDATE OF f' : ''}`,
    [id],
  )
  if (!rows[0]) return null
  /* os envios do formulario do cliente moram em envio_cliente */
  if (rows[0].publico === 'cliente') {
    const { rows: n } = await db.query('SELECT count(*)::int AS n FROM envio_cliente WHERE formulario_id = $1', [id])
    rows[0].enviados = n[0].n
  }
  return paraFormulario(rows[0])
}

/* ---------------- para quem pode ir ---------------- */

/** O que funciona neste servidor: a tela avisa antes de a pessoa escolher. */
export async function canaisDoEnvio() {
  const teams = await estadoDoTeams().catch(() => null)
  return {
    teams: Boolean(teams?.appConfigurado && teams?.conectado),
    motivoTeams: teams?.motivo ?? null,
    /* da para resolver pela tela: falta so entrar com a conta */
    conectarTeams: Boolean(teams?.appConfigurado && !teams?.conectado),
    email: temEmail(),
    whatsapp: whatsappLigado(),
  }
}

/** Da para ligar o formulario a esta obra? Devolve o motivo, ou null. */
export async function obraNaoServe(formulario, obraId) {
  if (formulario.anonimo) return 'O formulário anônimo não é ligado a uma obra: ela diria quem respondeu.'
  const { rows } = await query('SELECT cancelamento_motivo FROM obra WHERE id = $1', [obraId])
  if (!rows[0]) return 'Esta obra não existe mais.'
  return rows[0].cancelamento_motivo ? 'Esta obra foi cancelada.' : null
}

/**
 * Todos os que podem receber, com o que ja aconteceu com cada um neste
 * formulario — naquela obra, ou fora de obra (`obraId` null).
 */
export async function pessoasParaEnviar(formulario, obraId = null) {
  const { rows } = await query(
    `SELECT u.id, u.name, u.email, u.telefone, u.cargo_titulo, c.id AS setor_id, c.nome AS setor, c.cor AS setor_cor,
            coalesce(bool_or(e.respondido_em IS NOT NULL), false) AS respondeu,
            coalesce(bool_or(e.id IS NOT NULL AND e.respondido_em IS NULL), false) AS aguardando
       FROM usuario u
       LEFT JOIN cargo c ON c.id = u.cargo_id
       LEFT JOIN formulario_envio e ON e.usuario_id = u.id AND e.formulario_id = $1
                                   AND ${OBRA_DO_ENVIO} IS NOT DISTINCT FROM $2::bigint
      WHERE ${PESSOA_QUE_RECEBE}
      GROUP BY u.id, c.id
      ORDER BY u.name`,
    [formulario.id, obraId],
  )
  /* no anonimo nao se diz quem respondeu: so que ja recebeu */
  const situacaoDe = (l) => {
    if (formulario.anonimo) return l.respondeu || l.aguardando ? 'enviado' : null
    if (l.aguardando) return 'aguardando'
    return l.respondeu ? 'respondeu' : null
  }
  return rows.map((l) => ({
    id: String(l.id),
    nome: l.name,
    cargo: l.cargo_titulo ?? null,
    setorId: l.setor_id ? String(l.setor_id) : null,
    setor: l.setor ?? null,
    setorCor: l.setor_cor ?? null,
    temEmail: Boolean(l.email),
    temTelefone: Boolean(numeroDoWhatsApp(l.telefone)),
    situacao: situacaoDe(l),
  }))
}

/* ---------------- mandar ---------------- */

const primeiroNome = (nome) => String(nome ?? '').trim().split(/\s+/)[0] ?? ''

function mensagemDoConvite(formulario, envio, { quem, recado, lembrete }) {
  const padrao = lembrete
    ? 'Ainda falta a sua resposta neste formulário.'
    : `**${quem}** enviou um formulário para você responder.`
  return {
    titulo: lembrete ? `Lembrete: ${formulario.titulo}` : formulario.titulo,
    linhas: [
      `Olá, ${primeiroNome(envio.nome)}!`,
      ...(recado ? recado.split(/\n+/) : [padrao]),
      envio.obra ? `Obra: **${envio.obra}**` : null,
      formulario.anonimo ? 'As respostas são anônimas.' : null,
      'O link é só seu: não encaminhe.',
    ],
    link: linkDe(envio.token),
    rotuloLink: 'Responder formulário',
  }
}

/**
 * Os links ainda sem resposta de um formulario: todos, ou so os de `ids`
 * naquela obra (`obraId` null = os que nao sao de obra).
 */
export async function enviosAbertos(formularioId, { ids = null, obraId = null } = {}) {
  const { rows } = await query(
    `SELECT e.id, e.usuario_id, e.token, u.name AS nome, u.email, u.telefone, ${NOME_DA_OBRA}
       FROM formulario_envio e
       JOIN usuario u ON u.id = e.usuario_id
       ${COM_A_OBRA}
      WHERE e.formulario_id = $1 AND e.respondido_em IS NULL AND coalesce(u.ativo, true)
        AND ($2::bigint[] IS NULL
             OR (e.usuario_id = ANY ($2::bigint[]) AND ${OBRA_DO_ENVIO} IS NOT DISTINCT FROM $3::bigint))
      ORDER BY u.name, e.id`,
    [formularioId, ids, obraId],
  )
  return rows.map((l) => ({
    id: String(l.id),
    usuarioId: String(l.usuario_id),
    token: l.token,
    nome: l.nome,
    email: l.email,
    telefone: l.telefone,
    obra: l.obra,
    link: linkDe(l.token),
  }))
}

/**
 * Cria o link de cada pessoa que ainda nao tem um por responder (naquela
 * obra, ou fora de obra), e devolve os abertos de `ids`. No anonimo, quem
 * ja respondeu fica de fora; nos outros, mandar de novo abre uma segunda
 * resposta.
 */
export async function criarLinks(formulario, ids, porId, obraId = null) {
  const tokens = ids.map(() => crypto.randomBytes(24).toString('base64url'))
  await emTransacao(async (db) => {
    /* um envio por vez em cada formulario: dois cliques juntos dariam dois
       links a mesma pessoa */
    await db.query('SELECT 1 FROM formulario WHERE id = $1 FOR NO KEY UPDATE', [formulario.id])
    await db.query(
      `INSERT INTO formulario_envio (formulario_id, usuario_id, token, criado_por${obraId ? ', obra_id' : ''})
       SELECT $1, u.id, t.token, $4${obraId ? ', $6::bigint' : ''}
         FROM unnest($2::bigint[], $3::text[]) AS t (usuario_id, token)
         JOIN usuario u ON u.id = t.usuario_id
         LEFT JOIN cargo c ON c.id = u.cargo_id
        WHERE ${PESSOA_QUE_RECEBE}
          AND NOT EXISTS (SELECT 1 FROM formulario_envio e
                           WHERE e.formulario_id = $1 AND e.usuario_id = u.id AND (e.respondido_em IS NULL OR $5)
                             AND ${OBRA_DO_ENVIO} IS NOT DISTINCT FROM $6::bigint)`,
      [formulario.id, ids, tokens, porId, formulario.anonimo, obraId],
    )
  })
  return enviosAbertos(formulario.id, { ids, obraId })
}

/* a mesma pessoa pode ter dois links do mesmo formulario (um por obra), e o
   Teams leva uma mensagem por pessoa de cada vez: os segundos vao depois */
function umPorPessoa(envios) {
  const levas = []
  const vez = new Map()
  for (const e of envios) {
    const n = vez.get(e.usuarioId) ?? 0
    vez.set(e.usuarioId, n + 1)
    levas[n] = [...(levas[n] ?? []), e]
  }
  return levas
}

/** O resultado de quem so recebe o link na tela (o envio manual). */
export const resultadoDoLink = ({ id, usuarioId, nome, obra, link }) => ({
  envioId: id,
  usuarioId,
  nome,
  obra,
  link,
  meios: [],
  falhas: [],
})

/**
 * Manda o link de cada envio pelos `meios` ('teams', 'email', 'whatsapp') e
 * pelo sino do site, que vai sempre. Devolve o que houve com cada pessoa:
 * [{ usuarioId, nome, link, meios: [os que sairam], falhas: [{ meio, motivo }] }].
 */
export async function mandarLinks(formulario, envios, { meios, quem, recado = '', lembrete = false }) {
  const resultado = new Map(envios.map((e) => [e.id, resultadoDoLink(e)]))
  const saiu = (e, meio) => resultado.get(e.id).meios.push(meio)
  const falhou = (e, meio, motivo) => resultado.get(e.id).falhas.push({ meio, motivo })
  const mensagens = new Map(envios.map((e) => [e.id, mensagemDoConvite(formulario, e, { quem, recado, lembrete })]))

  const peloSino = () =>
    emLotes(envios, 10, async (e) => {
      const n = await avisar([e.usuarioId], {
        tipo: 'formulario',
        chave: chaveDoConvite(formulario.id, e.id),
        titulo: lembrete ? `Lembrete: ${formulario.titulo}` : 'Formulário para responder',
        corpo: `${lembrete ? 'Ainda falta a sua resposta.' : `${formulario.titulo} (enviado por ${quem})`}${e.obra ? ` Obra: ${e.obra}` : ''}`,
        url: `/core/pesquisa/${e.token}`,
      })
      if (n > 0) saiu(e, 'sino')
    })

  const peloTeams = async () => {
    for (const leva of umPorPessoa(envios)) {
      const daPessoa = new Map(leva.map((e) => [e.usuarioId, mensagens.get(e.id)]))
      const { entregues = [], motivo, motivos = {} } = await mandarNoTeams(
        [...daPessoa.keys()],
        (pessoa) => daPessoa.get(pessoa.id) ?? null,
      )
      const chegou = new Set(entregues)
      for (const e of leva) {
        if (chegou.has(e.usuarioId)) saiu(e, 'teams')
        else falhou(e, 'teams', motivo ?? motivos[e.usuarioId] ?? 'não chegou no Teams')
      }
    }
  }

  const peloEmail = () =>
    emLotes(envios, 4, async (e) => {
      if (!e.email) return falhou(e, 'email', 'sem e-mail no cadastro')
      const r = await enviarNotificacao({ para: e.email, ...mensagens.get(e.id) })
      return r?.ok ? saiu(e, 'email') : falhou(e, 'email', 'o e-mail não saiu')
    })

  const peloWhatsApp = () =>
    emLotes(envios, 4, async (e) => {
      if (!numeroDoWhatsApp(e.telefone)) return falhou(e, 'whatsapp', 'sem celular no cadastro')
      const texto = textoDoWhatsApp(mensagens.get(e.id))
      const r = await mandarWhatsApp({ numero: e.telefone, texto, modelo: MODELO_AVISO })
      return r?.ok ? saiu(e, 'whatsapp') : falhou(e, 'whatsapp', 'o WhatsApp não saiu')
    })

  await Promise.all([
    peloSino(),
    meios.includes('teams') && peloTeams(),
    meios.includes('email') && peloEmail(),
    meios.includes('whatsapp') && peloWhatsApp(),
  ])

  const resultados = [...resultado.values()]
  for (const r of resultados.filter((x) => x.meios.length > 0)) {
    await query(
      `UPDATE formulario_envio
          SET enviado_em = now(), meios = (SELECT array_agg(DISTINCT m) FROM unnest(meios || $2::text[]) m)
        WHERE id = $1`,
      [r.envioId, r.meios],
    )
  }
  return resultados
}

/* ---------------- quem responde ---------------- */

/** O envio do token, com o formulario dele. null = o link nao e da equipe. */
export async function envioPorToken(token) {
  try {
    const { rows } = await query(
      `SELECT e.id, e.formulario_id, e.usuario_id, e.criado_por, e.aberto_em, e.respondido_em, u.name AS nome, ${NOME_DA_OBRA}
         FROM formulario_envio e
         JOIN usuario u ON u.id = e.usuario_id
         ${COM_A_OBRA}
        WHERE e.token = $1 AND coalesce(u.ativo, true)`,
      [token],
    )
    if (!rows[0]) return null
    const formulario = await formularioPorId(rows[0].formulario_id)
    return formulario && { ...rows[0], formulario }
  } catch (erro) {
    /* antes da atualizacao 75 nenhum link e da equipe */
    if (erro.code === '42P01') return null
    throw erro
  }
}

/**
 * O que a pagina publica recebe: o formulario, sem nada de quem montou.
 * `deQuem`: o que ela diz de quem responde ({ nome, obra } ou { empresa }).
 */
export function paginaDoFormulario(f, { respondido, deQuem }) {
  const base = { tipo: 'equipe', titulo: f.titulo, cor: f.cor }
  if (respondido) return { ...base, agradecimento: f.agradecimento, respondido: true }
  if (f.encerradoEm) return { ...base, encerrado: true }
  return {
    ...base,
    descricao: f.descricao,
    imagem: f.imagem,
    agradecimento: f.agradecimento,
    anonimo: f.anonimo,
    publico: f.publico,
    perguntas: f.perguntas,
    ...deQuem,
    respondido: false,
  }
}

export async function abrirFormulario(envio) {
  const { formulario: f } = envio
  if (!envio.respondido_em && !f.encerradoEm && !envio.aberto_em) {
    await query(
      `UPDATE formulario_envio SET aberto_em = ${f.anonimo ? SO_O_DIA : 'now()'} WHERE id = $1 AND aberto_em IS NULL`,
      [envio.id],
    )
  }
  return paginaDoFormulario(f, {
    respondido: Boolean(envio.respondido_em),
    deQuem: { nome: f.anonimo ? null : primeiroNome(envio.nome), obra: envio.obra },
  })
}

const erroDe = (status, mensagem, campo) => Object.assign(new Error(mensagem), { status, campo })
export const JA_RESPONDIDO = 'Este formulário já foi respondido. Obrigado!'
export const ENCERRADO = 'Este formulário não está mais recebendo respostas.'

/** Grava a resposta de um envio. Estoura com `status` e `campo` quando nao da. */
export async function responderFormulario(envio, corpo) {
  const f = envio.formulario
  if (f.encerradoEm) throw erroDe(410, ENCERRADO)
  await emTransacao(async (db) => {
    const { rows } = await db.query('SELECT respondido_em FROM formulario_envio WHERE id = $1 FOR UPDATE', [envio.id])
    if (!rows[0] || rows[0].respondido_em) throw erroDe(409, JA_RESPONDIDO)

    const { rows: enviados } = await db.query('SELECT id, nome, url FROM formulario_arquivo WHERE envio_id = $1', [envio.id])
    const arquivos = new Map(enviados.map((a) => [String(a.id), { nome: a.nome, url: a.url }]))
    const lida = lerRespostas(f.perguntas, corpo?.respostas, arquivos)
    if (lida.erro) throw erroDe(400, lida.erro, lida.campo)
    if (lida.respostas.length === 0) throw erroDe(400, 'Responda pelo menos uma pergunta.')

    const respostas = JSON.stringify(lida.respostas)
    if (f.anonimo) {
      await db.query(
        `INSERT INTO formulario_resposta (formulario_id, respondido_em, respostas) VALUES ($1, ${SO_O_DIA}, $2)`,
        [f.id, respostas],
      )
    } else {
      /* quanto tempo levou, dito pela pagina (a "Hora de início" do Forms) */
      const segundos = Math.min(Math.max(Math.round(Number(corpo?.segundos) || 0), 0), 86400)
      await db.query(
        `INSERT INTO formulario_resposta (formulario_id, envio_id, iniciado_em, respondido_em, respostas)
         VALUES ($1, $2, now() - make_interval(secs => $3), now(), $4)`,
        [f.id, envio.id, segundos, respostas],
      )
    }
    await db.query(`UPDATE formulario_envio SET respondido_em = ${f.anonimo ? SO_O_DIA : 'now()'} WHERE id = $1`, [envio.id])
    await db.query('DELETE FROM formulario_arquivo WHERE envio_id = $1', [envio.id])
  })
  await concluir(chaveDoConvite(f.id, envio.id))
  await avisarDaResposta(envio)
}

/* quem montou e quem enviou ficam sabendo: um aviso so por formulario, que
   cada resposta nova atualiza */
async function avisarDaResposta(envio) {
  const { formulario: f } = envio
  const { rows } = await query(
    `SELECT count(*)::int AS enviados, count(respondido_em)::int AS respondidos
       FROM formulario_envio WHERE formulario_id = $1`,
    [f.id],
  )
  const { enviados, respondidos } = rows[0]
  const quem = [f.criadoPor, envio.criado_por && String(envio.criado_por)].filter(Boolean)
  const titulo = respondidos >= enviados ? `Todos responderam: ${f.titulo}` : `Nova resposta: ${f.titulo}`
  const corpo = `${f.anonimo ? '' : `${envio.nome} respondeu${envio.obra ? ` (obra ${envio.obra})` : ''}. `}${respondidos} de ${enviados} já responderam.`
  const url = `/core/app/avaliacoes/formularios/${f.id}?aba=respostas`
  await avisarPessoas('aviso_formulario_respondido', quem, {
    sino: { tipo: 'formulario_resposta', chave: chaveDasRespostas(f.id), titulo, corpo, url },
    mensagem: { titulo, linhas: [corpo], link: linkDoSite(url), rotuloLink: 'Ver as respostas' },
  })
}

/* ---------------- o arquivo anexado na resposta ---------------- */

const TIPOS_DE_ARQUIVO = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
  csv: 'text/csv',
  zip: 'application/zip',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
}
/* quantos a mesma pessoa pode mandar antes de enviar a resposta: folga
   para quem troca de arquivo, sem virar deposito */
const ARQUIVOS_POR_ENVIO = 30

/** A pergunta de arquivo deste envio, ou null. */
export const perguntaDeArquivo = (envio, id) =>
  envio.formulario.perguntas.find((p) => p.id === String(id) && p.tipo === 'arquivo') ?? null

/** Guarda no SharePoint o arquivo que a pessoa anexou. Devolve { id, nome, tamanho }. */
export async function guardarArquivoDaResposta(envio, pergunta, nome, bytes) {
  const limpo = String(nome ?? '').trim().slice(-150)
  const extensao = limpo.includes('.') ? limpo.split('.').pop().toLowerCase() : ''
  if (!Object.hasOwn(TIPOS_DE_ARQUIVO, extensao)) {
    throw erroDe(400, 'Este tipo de arquivo não é aceito. Envie PDF, imagem, Word, Excel, PowerPoint, áudio, vídeo ou ZIP.')
  }
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) throw erroDe(400, 'O arquivo veio vazio.')
  if (bytes.length > LIMITES.bytesDoArquivo) throw erroDe(413, 'O arquivo passa de 10 MB.')
  if (!sharepointConfigurado()) throw erroDe(503, 'O envio de arquivos não está configurado neste servidor.')

  const { rows } = await query('SELECT count(*)::int AS n FROM formulario_arquivo WHERE envio_id = $1', [envio.id])
  if (rows[0].n >= ARQUIVOS_POR_ENVIO) throw erroDe(429, 'Muitos arquivos enviados neste formulário.')

  const { formulario: f } = envio
  const pasta = `${f.id} - ${f.titulo}`.replace(/["*:<>?/\\|.#%]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90).trim()
  const guardado = await guardarArquivo([PASTA_FORMULARIOS, pasta], limpo, bytes, TIPOS_DE_ARQUIVO[extensao])
  const { rows: novo } = await query(
    'INSERT INTO formulario_arquivo (envio_id, pergunta, nome, tamanho, url) VALUES ($1, $2, $3, $4, $5) RETURNING id',
    [envio.id, pergunta.id, guardado.nome, guardado.tamanho, guardado.webUrl],
  )
  return { id: String(novo[0].id), nome: guardado.nome, tamanho: Number(guardado.tamanho) }
}

/** O arquivo que a pessoa tirou antes de enviar: sai da lista e do SharePoint. */
export async function tirarArquivoDaResposta(envio, id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) return
  const { rows } = await query('DELETE FROM formulario_arquivo WHERE id = $1 AND envio_id = $2 RETURNING url', [id, envio.id])
  if (!rows[0]) return
  await apagarDoLink(rows[0].url).catch((erro) => logger.warn('formularios', `arquivo nao saiu do SharePoint: ${erro.message}`))
}

/* ---------------- ler as respostas ---------------- */

/**
 * { envios, respostas, enviados, respondidos } de um formulario. No anonimo
 * a lista de envios nao diz quem abriu nem quem respondeu, e as respostas
 * vem sem nome e fora de ordem (o id e sorteado).
 */
export async function respostasDoFormulario({ id, anonimo }) {
  const [{ rows: envios }, { rows: respostas }] = await Promise.all([
    query(
      `SELECT e.id, e.usuario_id, e.token, e.meios, e.criado_em, e.enviado_em, e.aberto_em, e.respondido_em,
              u.name AS nome, u.cargo AS setor, coalesce(u.ativo, true) AS ativo, ${NOME_DA_OBRA}
         FROM formulario_envio e JOIN usuario u ON u.id = e.usuario_id
         ${COM_A_OBRA}
        WHERE e.formulario_id = $1
        ORDER BY u.name, e.id`,
      [id],
    ),
    query(
      `SELECT r.id, r.iniciado_em, r.respondido_em, r.respostas, u.id AS usuario_id, u.name AS nome, u.email, u.cargo AS setor,
              ${NOME_DA_OBRA}
         FROM formulario_resposta r
         LEFT JOIN formulario_envio e ON e.id = r.envio_id
         LEFT JOIN usuario u ON u.id = e.usuario_id
         ${COM_A_OBRA}
        WHERE r.formulario_id = $1
        ORDER BY r.respondido_em, r.id`,
      [id],
    ),
  ])
  return {
    enviados: envios.length,
    respondidos: envios.filter((e) => e.respondido_em).length,
    envios: envios.map((e) => ({
      id: String(e.id),
      usuarioId: String(e.usuario_id),
      nome: e.nome,
      setor: e.setor,
      obra: e.obra,
      meios: e.meios,
      criadoEm: e.criado_em,
      enviadoEm: e.enviado_em,
      ...(anonimo
        ? { link: e.ativo ? linkDe(e.token) : null }
        : {
            abertoEm: e.aberto_em,
            respondidoEm: e.respondido_em,
            link: e.respondido_em || !e.ativo ? null : linkDe(e.token),
          }),
    })),
    respostas: respostas.map((r) => ({
      id: String(r.id),
      usuarioId: r.usuario_id ? String(r.usuario_id) : null,
      nome: r.nome ?? null,
      email: r.email ?? null,
      setor: r.setor ?? null,
      obra: r.obra,
      iniciadoEm: r.iniciado_em,
      respondidoEm: r.respondido_em,
      respostas: r.respostas,
    })),
  }
}

/**
 * As avaliacoes de colaborador de uma obra: cada envio, com quem recebeu e
 * quem ja respondeu. A nota e as respostas so com `comRespostas` (quem tem
 * `formularios_equipe`). A nota: { valor, ate }.
 */
export async function avaliacoesDaObra(obraId, { comRespostas = false } = {}) {
  try {
    const { rows } = await query(
      `SELECT e.id, e.usuario_id, e.criado_em, e.respondido_em, u.name AS nome, u.cargo AS setor,
              f.id AS formulario_id, f.titulo, f.perguntas, r.respostas
         FROM formulario_envio e
         JOIN formulario f ON f.id = e.formulario_id
         JOIN usuario u ON u.id = e.usuario_id
         LEFT JOIN formulario_resposta r ON r.envio_id = e.id
        WHERE e.obra_id = $1
        ORDER BY e.respondido_em DESC NULLS LAST, u.name, e.id`,
      [obraId],
    )
    return rows.map((l) => ({
      id: String(l.id),
      usuarioId: String(l.usuario_id),
      nome: l.nome,
      setor: l.setor ?? null,
      formularioId: String(l.formulario_id),
      formulario: l.titulo || 'Formulário sem título',
      criadoEm: l.criado_em,
      respondidoEm: l.respondido_em,
      nota: comRespostas && l.respostas ? notaDasRespostas(lerPerguntas(l.perguntas), l.respostas) : null,
      respostas: comRespostas ? (l.respostas ?? null) : null,
    }))
  } catch (erro) {
    /* antes das atualizacoes 75 e 77 nenhuma obra tem */
    if (erro.code === '42P01' || erro.code === '42703') return []
    throw erro
  }
}
