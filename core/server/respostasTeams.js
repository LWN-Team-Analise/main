/**
 * AS RESPOSTAS PELO TEAMS
 *
 * O aviso "Nova mensagem no chat da obra" (server/avisosObra.js) traz, ao
 * lado de "Abrir a obra", o link "Responder aqui". Ele abre o proprio chat
 * com a conta que avisa (lwnteamanalise@) com o comeco da resposta ja
 * escrito na caixa: a marca da obra, "[Obra #123]". A pessoa escreve
 * depois da marca e manda; o servidor le a mensagem e a grava no chat da
 * obra EM NOME DELA, como se tivesse escrito no site — com os mesmos
 * avisos no celular e no Teams para os outros membros (server/chatObra.js).
 * A resposta gravada ganha um 👍 no Teams; a que nao deu para gravar (obra
 * concluida, sem acesso, cadastro nao achado) ganha uma mensagem dizendo
 * por que.
 *
 * Tambem vale responder CITANDO o aviso (o "Responder" do proprio Teams):
 * a citacao aponta para o aviso, e o aviso tem o link da obra. A imagem
 * colada na resposta vai junto, como anexo da mensagem.
 *
 * Mensagem sem a marca e sem citar um aviso fica so no Teams: a conta pode
 * ter uma pessoa do outro lado, e conversa comum nao vira mensagem de obra.
 *
 * COMO O SERVIDOR FICA SABENDO: uma assinatura do Graph (change
 * notification) nas mensagens de todos os chats da conta
 * (/users/{id}/chats/getAllMessages, permissao delegada Chat.Read). A cada
 * mensagem nova o Graph chama POST /api/teams/notificacoes com SO o
 * endereco dela; o servidor busca a mensagem com o proprio token — um
 * aviso forjado nao grava nada — e confere o clientState, um segredo
 * tirado do JWT_SECRET.
 *
 * A assinatura vale ate 3 dias (aqui, 70 h). E renovada quando sai um
 * aviso com "Responder aqui" e faltam menos de 2 dias, todo dia no cron do
 * Teams (GET /api/turnos/teams/cron) e quando o Graph pede
 * (reauthorizationRequired: o token dela venceu). Se ela caiu, a nova
 * varre os chats desde a queda e pega as respostas que ficaram para tras.
 * O "Responder aqui" so aparece com a assinatura de pe: sem ela, a
 * resposta nao chegaria a lugar nenhum.
 *
 * Liga sozinha em producao na Vercel (VERCEL_ENV=production) ou com
 * TEAMS_RESPOSTAS=sim (o servidor do NAS); TEAMS_RESPOSTAS=nao desliga. Na
 * maquina de desenvolvimento fica desligada: o Graph so chama endereco
 * publico, e a assinatura apontaria para o site de producao.
 *
 * O estado fica em configuracao ('teams_respostas'): o id da assinatura,
 * quando vence e o ultimo erro.
 */
import crypto from 'node:crypto'
import { query } from './db.js'
import { logger } from './logger.js'
import { SEGREDO } from './sessao.js'
import { appConfigurado, linkDoSite, pedirGraph, registrarAvisos, tokenDeLeitura } from './teams.js'
import { podeVerObra, publicarNoChatDaObra } from './chatObra.js'

const CHAVE = 'teams_respostas'
const ENDERECO = linkDoSite('/api/teams/notificacoes')

/* o Graph aceita ate 72 h para mensagens do Teams */
const VALIDADE = 70 * 60 * 60 * 1000
/* renova quando falta menos que isto (o cron diario renova antes) */
const RENOVAR_COM = 48 * 60 * 60 * 1000
/* sem permissao ou com o Graph fora: nao tenta de novo a cada aviso */
const ESPERA_DEPOIS_DO_ERRO = 30 * 60 * 1000
/* a varredura depois de uma queda olha no maximo isto para tras */
const VARREDURA_MAXIMA = 3 * 24 * 60 * 60 * 1000
/* a imagem colada na resposta vira anexo da mensagem ate este tamanho
   (no site a imagem entra reduzida; a do Teams vem inteira) */
const IMAGEM_MAXIMA = 2 * 1024 * 1024

/** As respostas pelo Teams estao ligadas neste servidor? */
export function respostasLigadas() {
  const chave = String(process.env.TEAMS_RESPOSTAS ?? '').trim().toLowerCase()
  if (chave === 'nao' || chave === 'não') return false
  return appConfigurado() && (chave === 'sim' || process.env.VERCEL_ENV === 'production')
}

/** A marca que o "Responder aqui" escreve na caixa: diz de qual obra e a resposta. */
export const marcaDaObra = (obraId) => `[Obra #${obraId}] `
const MARCA = /\[\s*obra\s*#?\s*(\d{1,12})\s*\]/i

/* o clientState: o Graph devolve em cada aviso o que recebeu na assinatura */
const segredoDoAviso = () => crypto.createHmac('sha256', SEGREDO).update('teams-respostas').digest('base64url').slice(0, 40)

function segredoConfere(recebido) {
  const a = crypto.createHash('sha256').update(String(recebido ?? '')).digest()
  const b = crypto.createHash('sha256').update(segredoDoAviso()).digest()
  return crypto.timingSafeEqual(a, b)
}

/* ---------------- o estado guardado ---------------- */

async function lerEstado() {
  try {
    const { rows } = await query('SELECT valor FROM configuracao WHERE chave = $1', [CHAVE])
    return rows[0] ? JSON.parse(rows[0].valor) : {}
  } catch (erro) {
    if (erro.code !== '42P01') logger.error('teams/respostas', erro.message)
    return {}
  }
}

async function gravarEstado(estado) {
  await query(
    `INSERT INTO configuracao (chave, valor) VALUES ($1, $2)
     ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`,
    [CHAVE, JSON.stringify(estado)],
  )
}

/* ---------------- a escuta (a assinatura do Graph) ---------------- */

/* na memoria do processo: poupa ler o banco a cada aviso */
let memoria = { expira: 0, ativa: false, tentarDepois: 0 }

/**
 * A escuta de pe, renovada se faltar pouco. Devolve true se ela esta
 * ativa — e so entao o aviso leva o "Responder aqui".
 *
 * `renovar` renova mesmo com folga (o cron diario, o pedido do Graph);
 * `tokenNovo` pede um token novo em vez do guardado (o Graph avisou que o
 * token da assinatura venceu). Nunca derruba quem chamou.
 */
export async function garantirEscuta({ renovar = false, tokenNovo = false } = {}) {
  if (!respostasLigadas()) return false
  const agora = Date.now()
  if (!renovar) {
    if (memoria.ativa && memoria.expira - agora > RENOVAR_COM) return true
    if (agora < memoria.tentarDepois) return memoria.ativa && memoria.expira > agora
  }

  let estado = {}
  try {
    estado = await lerEstado()
    const expira = Date.parse(estado.expira ?? '') || 0
    const deEpe = Boolean(estado.id) && expira > agora
    if (!renovar && deEpe && expira - agora > RENOVAR_COM) {
      memoria = { expira, ativa: true, tentarDepois: 0 }
      return true
    }

    const acesso = await tokenDeLeitura({ novo: tokenNovo })
    if (!acesso) {
      memoria = { expira, ativa: deEpe, tentarDepois: agora + ESPERA_DEPOIS_DO_ERRO }
      const erro = 'Sem a permissão Chat.Read no aplicativo da Microsoft (ou a conta do Teams não está conectada).'
      if (estado.erro !== erro) await gravarEstado({ ...estado, erro })
      return deEpe
    }

    const vence = new Date(agora + VALIDADE).toISOString()
    if (deEpe) {
      try {
        await pedirGraph(acesso.token, `/subscriptions/${estado.id}`, {
          metodo: 'PATCH',
          corpo: { expirationDateTime: vence },
        })
        await gravarEstado({ ...estado, expira: vence, renovadaEm: new Date().toISOString(), erro: null })
        memoria = { expira: Date.parse(vence), ativa: true, tentarDepois: 0 }
        return true
      } catch (erro) {
        /* o Graph ja tinha apagado a assinatura: cria outra abaixo */
        if (erro.status !== 404) throw erro
      }
    }

    const assinatura = await pedirGraph(acesso.token, '/subscriptions', {
      metodo: 'POST',
      corpo: {
        changeType: 'created',
        notificationUrl: ENDERECO,
        /* obrigatorio para o Teams com mais de 1 h de validade */
        lifecycleNotificationUrl: ENDERECO,
        resource: `/users/${acesso.remetenteId}/chats/getAllMessages`,
        expirationDateTime: vence,
        clientState: segredoDoAviso(),
      },
    })
    const venceDe = assinatura?.expirationDateTime ?? vence
    await gravarEstado({ id: assinatura.id, expira: venceDe, criadaEm: new Date().toISOString(), erro: null })
    memoria = { expira: Date.parse(venceDe), ativa: true, tentarDepois: 0 }
    logger.info('teams/respostas', `escuta criada (vence ${venceDe})`)

    /* havia uma antes: o que chegou entre a queda e agora (a que venceu,
       desde que venceu; a que o Graph apagou, o ultimo dia) */
    if (estado.id || estado.expira) {
      const desde = Math.max(expira && expira < agora ? expira : agora - 24 * 60 * 60 * 1000, agora - VARREDURA_MAXIMA)
      await varrer(desde, acesso).catch((erro) => logger.warn('teams/respostas', `varredura: ${erro.message}`))
    }
    return true
  } catch (erro) {
    logger.error('teams/respostas', `escuta: ${erro.message}`)
    const expira = Date.parse(estado.expira ?? '') || 0
    const deEpe = Boolean(estado.id) && expira > agora
    memoria = { expira, ativa: deEpe, tentarDepois: agora + ESPERA_DEPOIS_DO_ERRO }
    await gravarEstado({ ...estado, erro: erro.message }).catch(() => {})
    return deEpe
  }
}

/** Para a tela e o cron: a escuta esta de pe? ate quando? o ultimo erro. */
export async function estadoDasRespostas() {
  const estado = await lerEstado()
  const expira = Date.parse(estado.expira ?? '') || 0
  return {
    ligadas: respostasLigadas(),
    ativa: Boolean(estado.id) && expira > Date.now(),
    vence: estado.expira ?? null,
    erro: estado.erro ?? null,
  }
}

/* ---------------- a mensagem do Teams em texto ---------------- */

const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

function decodificar(texto) {
  return String(texto ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (inteiro, nome) => {
    if (nome[0] === '#') {
      const codigo = nome[1].toLowerCase() === 'x' ? parseInt(nome.slice(2), 16) : Number(nome.slice(1))
      return Number.isFinite(codigo) && codigo > 0 && codigo < 0x110000 ? String.fromCodePoint(codigo) : ''
    }
    return ENTIDADES[nome.toLowerCase()] ?? inteiro
  })
}

/**
 * O html da mensagem em texto: a citacao (o aviso respondido) sai, o
 * emoji vira o proprio emoji, a quebra de linha fica, o resto das tags sai.
 */
export function htmlParaTexto(html) {
  return decodificar(
    String(html ?? '')
      /* a citacao: o "Responder" do Teams (o novo, <attachment>, e o antigo, <blockquote>) */
      .replace(/<attachment\b[^>]*>[\s\S]*?<\/attachment>/gi, '')
      .replace(/<blockquote\b[^>]*schema\.skype\.com\/Reply[\s\S]*?<\/blockquote>/gi, '')
      /* emoji e imagem: o emoji fica pelo alt; a imagem sai (vira anexo) */
      .replace(/<emoji\b[^>]*\balt="([^"]*)"[^>]*>(?:<\/emoji>)?/gi, '$1')
      .replace(/<img\b[^>]*>/gi, (img) =>
        /schema\.skype\.com\/Emoji/i.test(img) ? (/\balt="([^"]*)"/i.exec(img)?.[1] ?? '') : '',
      )
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<li\b[^>]*>/gi, '\n- ')
      .replace(/<\/(p|div|li|h[1-6]|blockquote|tr)>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/ /g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** O id da mensagem citada: o anexo messageReference (o novo) ou o blockquote (o antigo). */
function idCitado(mensagem) {
  for (const anexo of mensagem.attachments ?? []) {
    if (anexo.contentType !== 'messageReference') continue
    try {
      const conteudo = anexo.content ? JSON.parse(anexo.content) : null
      if (conteudo?.messageId) return String(conteudo.messageId)
    } catch {
      /* conteudo que nao e JSON: fica o id do anexo */
    }
    if (anexo.id) return String(anexo.id)
  }
  const antigo = /<blockquote\b[^>]*schema\.skype\.com\/Reply[^>]*\bitemid="(\d+)"/i.exec(mensagem.body?.content ?? '')
  return antigo?.[1] ?? null
}

/* ---------------- tratar uma mensagem ---------------- */

/* as ja tratadas neste processo: o Graph pode avisar duas vezes */
const tratadas = new Map()
function jaTratada(chave) {
  const agora = Date.now()
  for (const [c, quando] of tratadas) if (agora - quando > 60 * 60 * 1000) tratadas.delete(c)
  if (tratadas.has(chave)) return true
  tratadas.set(chave, agora)
  return false
}

const escapar = (texto) =>
  String(texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

/* o recado de volta no mesmo chat (a resposta que nao deu para gravar) */
async function recado(acesso, chatId, texto) {
  await pedirGraph(acesso.token, `/chats/${chatId}/messages`, {
    metodo: 'POST',
    corpo: {
      body: {
        contentType: 'html',
        content: `<p><em>Mensagem automática · Atmosfera LWN</em></p><p>${escapar(texto)}</p>`,
      },
    },
  })
    /* o recado e o ultimo aviso do chat agora: o do chat da obra acima dele
       nao e mais editado (server/teams.js, mandarAvisoDoChat) */
    .then((nova) => registrarAvisos([{ chatId, mensagemId: nova?.id }]))
    .catch((erro) => logger.warn('teams/respostas', `recado nao saiu (${erro.message})`))
}

/** De qual obra e a resposta: a marca no texto, ou o aviso citado (o link da obra). */
async function obraDaResposta(acesso, chatId, mensagem, texto) {
  const marca = MARCA.exec(texto)
  if (marca) return { obraId: marca[1], texto: texto.replace(marca[0], '').trim() }
  const citado = idCitado(mensagem)
  if (!citado) return null
  const original = await pedirGraph(acesso.token, `/chats/${chatId}/messages/${citado}`).catch(() => null)
  if (original?.from?.user?.id !== acesso.remetenteId) return null
  const link = /\/core\/app\/obras\/(\d{1,12})/.exec(original.body?.content ?? '')
  return link ? { obraId: link[1], texto } : null
}

/** Quem respondeu, no cadastro: a conta Microsoft vinculada (outlook_id) ou o e-mail. */
async function quemRespondeu(acesso, chatId, contaId) {
  const porConta = await query(
    'SELECT id, name FROM usuario WHERE outlook_id = $1 AND coalesce(ativo, true) LIMIT 1',
    [contaId],
  )
  if (porConta.rows[0]) return porConta.rows[0]
  /* sem o Outlook vinculado: o e-mail da pessoa no chat */
  const membros = await pedirGraph(acesso.token, `/chats/${chatId}/members`).catch(() => null)
  const email = String((membros?.value ?? []).find((m) => m.userId === contaId)?.email ?? '').toLowerCase()
  if (!email) return null
  const porEmail = await query(
    `SELECT id, name FROM usuario
      WHERE coalesce(ativo, true) AND (lower(outlook_email) = $1 OR lower(email) = $1)
      ORDER BY (lower(outlook_email) = $1) DESC NULLS LAST
      LIMIT 1`,
    [email],
  )
  return porEmail.rows[0] ?? null
}

/** A primeira imagem colada na resposta, como anexo do chat (data URL). */
async function imagemDaResposta(acesso, mensagem) {
  const src = /<img\b[^>]*\bsrc="([^"]*\/hostedContents\/[^"]+)"/i.exec(mensagem.body?.content ?? '')?.[1]
  if (!src) return { arquivo: null, grande: false }
  const endereco = decodificar(src)
  if (!endereco.startsWith('https://graph.microsoft.com/')) return { arquivo: null, grande: false }
  const { bytes, tipo } = await pedirGraph(acesso.token, endereco, { bruto: true })
  const tipoLimpo = String(tipo).split(';')[0].trim().toLowerCase()
  if (!tipoLimpo.startsWith('image/')) return { arquivo: null, grande: false }
  if (bytes.length > IMAGEM_MAXIMA) return { arquivo: null, grande: true }
  const extensao = tipoLimpo.split('/')[1]?.replace('jpeg', 'jpg') || 'png'
  return {
    arquivo: {
      nome: `imagem-do-teams.${extensao}`,
      tipo: tipoLimpo,
      conteudo: `data:${tipoLimpo};base64,${bytes.toString('base64')}`,
    },
    grande: false,
  }
}

/**
 * Uma mensagem de um chat da conta. So vira mensagem de obra a que tem a
 * marca ou cita um aviso de obra; o resto e ignorado em silencio.
 */
async function tratarMensagem(acesso, chatId, mensagem) {
  if (!mensagem || mensagem.messageType !== 'message' || mensagem.deletedDateTime) return
  const contaId = mensagem.from?.user?.id
  if (!contaId || contaId === acesso.remetenteId) return
  if (jaTratada(`${chatId}/${mensagem.id}`)) return

  const bruto =
    mensagem.body?.contentType === 'html' ? htmlParaTexto(mensagem.body?.content) : String(mensagem.body?.content ?? '').trim()
  const resposta = await obraDaResposta(acesso, chatId, mensagem, bruto)
  if (!resposta) return
  const { obraId } = resposta

  const { arquivo, grande } = await imagemDaResposta(acesso, mensagem).catch((erro) => {
    logger.warn('teams/respostas', `imagem da resposta nao veio (${erro.message})`)
    return { arquivo: null, grande: false }
  })
  const texto = [resposta.texto, grande ? '(a imagem enviada pelo Teams era grande demais para vir junto)' : '']
    .filter(Boolean)
    .join('\n')
  if (!texto && !arquivo) return

  const pessoa = await quemRespondeu(acesso, chatId, contaId)
  if (!pessoa) {
    await recado(acesso, chatId, 'Não achei o seu cadastro no Atmosfera: a resposta não foi para o chat da obra. Responda pelo site.')
    return
  }
  const { rows } = await query('SELECT concluida_em FROM obra WHERE id = $1', [obraId])
  if (!rows[0]) {
    await recado(acesso, chatId, `Não achei a obra #${obraId}: a resposta não foi para o chat.`)
    return
  }
  if (rows[0].concluida_em) {
    await recado(acesso, chatId, 'Esta obra foi concluída: o chat dela fica só para consulta, e a resposta não foi gravada.')
    return
  }
  if (!(await podeVerObra(pessoa.id, obraId))) {
    await recado(acesso, chatId, 'Você não tem acesso a esta obra: a resposta não foi para o chat dela.')
    return
  }

  const gravada = await publicarNoChatDaObra({
    obraId,
    usuarioId: pessoa.id,
    autorNome: pessoa.name ?? 'Usuário',
    texto: texto || null,
    arquivo,
    enviadaEm: mensagem.createdDateTime ?? null,
  })
  if (!gravada) return
  logger.info('teams/respostas', `resposta de ${pessoa.id} gravada no chat da obra ${obraId}`)
  /* o 👍 na resposta: chegou no chat da obra */
  await pedirGraph(acesso.token, `/chats/${chatId}/messages/${mensagem.id}/setReaction`, {
    metodo: 'POST',
    corpo: { reactionType: '👍' },
  }).catch((erro) => logger.warn('teams/respostas', `reacao nao saiu (${erro.message})`))
}

/**
 * Os chats da conta com mensagem desde `desde` (ms): as respostas que
 * chegaram com a escuta caida. A mensagem ja gravada nao grava de novo
 * (publicarNoChatDaObra confere pela hora dela).
 */
async function varrer(desde, acesso) {
  const desdeIso = new Date(desde).toISOString()
  const chats = await pedirGraph(
    acesso.token,
    '/me/chats?$expand=lastMessagePreview&$orderby=lastMessagePreview/createdDateTime desc&$top=50',
  )
  let vistas = 0
  for (const chat of chats?.value ?? []) {
    const ultima = Date.parse(chat.lastMessagePreview?.createdDateTime ?? '') || 0
    if (ultima < desde) continue
    const mensagens = await pedirGraph(
      acesso.token,
      `/chats/${chat.id}/messages?$top=50&$orderby=lastModifiedDateTime desc&$filter=lastModifiedDateTime gt ${desdeIso}`,
    ).catch(() => null)
    for (const mensagem of [...(mensagens?.value ?? [])].reverse()) {
      vistas += 1
      await tratarMensagem(acesso, chat.id, mensagem).catch((erro) =>
        logger.warn('teams/respostas', `mensagem ${mensagem.id}: ${erro.message}`),
      )
    }
  }
  logger.info('teams/respostas', `varredura desde ${desdeIso}: ${vistas} mensagem(ns) olhada(s)`)
}

/* ---------------- o aviso do Graph ---------------- */

async function tratarAviso(item) {
  if (!segredoConfere(item?.clientState)) {
    logger.warn('teams/respostas', 'aviso com clientState errado: ignorado')
    return
  }

  /* o ciclo de vida da assinatura */
  if (item.lifecycleEvent) {
    logger.info('teams/respostas', `ciclo de vida: ${item.lifecycleEvent}`)
    if (item.lifecycleEvent === 'subscriptionRemoved') {
      const estado = await lerEstado()
      if (!item.subscriptionId || estado.id === item.subscriptionId) {
        await gravarEstado({ ...estado, id: null, expira: new Date().toISOString() })
        memoria = { expira: 0, ativa: false, tentarDepois: 0 }
      }
    }
    await garantirEscuta({ renovar: true, tokenNovo: true })
    if (item.lifecycleEvent === 'missed') {
      const acesso = await tokenDeLeitura()
      if (acesso) await varrer(Date.now() - 24 * 60 * 60 * 1000, acesso)
    }
    return
  }

  /* mensagem nova: "chats('19:...')/messages('1700000000000')" */
  const achado = /chats\('([^']+)'\)\/messages\('([^']+)'\)/i.exec(String(item.resource ?? ''))
  if (!achado) return
  const [, chatId, mensagemId] = achado
  const acesso = await tokenDeLeitura()
  if (!acesso) return
  const mensagem = await pedirGraph(acesso.token, `/chats/${chatId}/messages/${mensagemId}`)
  await tratarMensagem(acesso, chatId, mensagem)
}

/**
 * POST /api/teams/notificacoes — quem chama e o Graph, sem sessao.
 *
 * Na criacao da assinatura o Graph confere o endereco mandando
 * ?validationToken=..., que volta como texto puro. Depois, cada aviso e
 * tratado ANTES da resposta: na Vercel o que fica para depois dela pode
 * nao rodar, e o Graph tolera alguns segundos (se falhar, ele tenta de novo).
 */
export async function receberAvisosDoTeams(req, res) {
  const validacao = req.query?.validationToken
  if (validacao !== undefined) return res.status(200).type('text/plain').send(String(validacao))

  const itens = Array.isArray(req.body?.value) ? req.body.value.slice(0, 50) : []
  for (const item of itens) {
    try {
      await tratarAviso(item)
    } catch (erro) {
      logger.error('teams/respostas', `aviso: ${erro.message}`)
    }
  }
  return res.status(202).end()
}
