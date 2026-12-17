/**
 * Mensagem no Teams, mandada pela conta da empresa no chat 1:1 com cada
 * pessoa — a conta de TEAMS_REMETENTE (por padrao
 * lwnteamanalise@lwnengenharia.com.br).
 *
 * O Graph so manda mensagem de chat em nome de uma PESSOA (permissao
 * delegada; com as credenciais de aplicativo, as do e-mail, nao da). Por
 * isso a conta e CONECTADA uma vez: em Configuracoes > Notificacoes no
 * Teams, alguem com acesso total clica em "Conectar a conta" e entra com
 * ela na janela da Microsoft (a mesma do login com Outlook, com o MFA de
 * sempre). O servidor guarda o token de renovacao — cifrado com o
 * JWT_SECRET — em configuracao ('teams_remetente') e, a cada aviso, pega
 * um token novo, abre (ou reaproveita) o chat 1:1 com a pessoa e posta.
 *
 * No Entra ID, o mesmo aplicativo do login com Outlook precisa das
 * permissoes DELEGADAS do Microsoft Graph Chat.Create e ChatMessage.Send,
 * com o consentimento do administrador.
 *
 * Sem a conta conectada nada e enviado, e o resto do sistema segue igual.
 *
 * O aviso do chat da obra tambem pode levar a imagem da mensagem (inline,
 * em hostedContents) e o link "Responder aqui": a resposta dada no Teams
 * volta para o chat da obra em nome de quem respondeu
 * (server/respostasTeams.js). Ler as respostas pede mais uma permissao
 * delegada, Chat.Read, pedida a parte (tokenDeLeitura): sem ela os avisos
 * continuam saindo e so as respostas ficam desligadas.
 *
 * O AVISO DO CHAT DA OBRA (atualizacao 70, mandarAvisoDoChat) leva a
 * PREVIA das mensagens — um cartao (Adaptive Card) desenhado como o print
 * do chat: quem escreveu, a hora, o texto e as imagens. Cada aviso que a
 * conta manda fica guardado como o ULTIMO daquele chat 1:1
 * (teams_ultimo_aviso). Mensagem nova na mesma obra EDITA o aviso, trocando
 * o cartao por um com as mensagens novas, enquanto ele for o ultimo; se
 * outro aviso saiu depois, vai um aviso novo. Editar pede a permissao
 * delegada Chat.ReadWrite (tokenDeEdicao, tambem a parte): sem ela, toda
 * leva de mensagens vai como aviso novo.
 */
import crypto from 'node:crypto'
import { query } from './db.js'
import { logger } from './logger.js'
import { emLotes } from './utils/lotes.js'
import { SEGREDO } from './sessao.js'

const CLIENTE = process.env.OUTLOOK_CLIENT_ID
const SEGREDO_APP = process.env.OUTLOOK_CLIENT_SECRET
const INQUILINO = process.env.OUTLOOK_TENANT || 'organizations'
const BASE = `https://login.microsoftonline.com/${INQUILINO}/oauth2/v2.0`
const GRAPH = 'https://graph.microsoft.com/v1.0'
/* o endereco do site SEM o /core: em producao o APP_URL e
   "https://www.lwnengenharia.com.br/core" (os links do e-mail somam
   "/app/..." a ele), e os caminhos daqui ja vem com o /core. Sem tirar,
   o link saia ".../core/core/...": o sistema nao conhecia o endereco e
   mandava para o login — o formulario do cliente pedia login */
const SITE = (process.env.APP_URL || 'https://www.lwnengenharia.com.br').replace(/\/+$/, '').replace(/\/core$/i, '')

/** A conta que manda as mensagens. */
export const REMETENTE = (process.env.TEAMS_REMETENTE || 'lwnteamanalise@lwnengenharia.com.br').trim().toLowerCase()

/* o que a conta concede: quem ela e, abrir chat e mandar mensagem */
const ESCOPOS = 'openid profile email offline_access User.Read Chat.Create ChatMessage.Send'
const ESCOPOS_RENOVAR = 'offline_access User.Read Chat.Create ChatMessage.Send'
const CHAVE = 'teams_remetente'

/** O endereco completo de uma tela do sistema, para o link da mensagem. */
export const linkDoSite = (caminho = '/core/app') => `${SITE}${caminho.startsWith('/') ? caminho : `/${caminho}`}`

/* ---------------- o token guardado, cifrado ---------------- */

const chaveCifra = () => crypto.createHash('sha256').update(`${SEGREDO}:teams`).digest()

function cifrar(texto) {
  const iv = crypto.randomBytes(12)
  const cifra = crypto.createCipheriv('aes-256-gcm', chaveCifra(), iv)
  const dados = Buffer.concat([cifra.update(texto, 'utf8'), cifra.final()])
  return [iv, cifra.getAuthTag(), dados].map((b) => b.toString('base64url')).join('.')
}

function decifrar(pacote) {
  const [iv, etiqueta, dados] = String(pacote).split('.').map((p) => Buffer.from(p, 'base64url'))
  const decifra = crypto.createDecipheriv('aes-256-gcm', chaveCifra(), iv)
  decifra.setAuthTag(etiqueta)
  return Buffer.concat([decifra.update(dados), decifra.final()]).toString('utf8')
}

/* o token foi cifrado com o JWT_SECRET de outro servidor (a ida da Vercel
   para o NAS, em 10/12/2026) e nao abre mais neste. Sem esta conferencia a
   conta parecia conectada e nenhuma mensagem saia. So se le: o banco fica
   como esta, porque no servidor que conectou a conta ele ainda abre */
const OUTRO_SERVIDOR = 'ela foi conectada no endereço antigo do site e não vale neste. Conecte de novo.'
function abre(pacote) {
  try {
    return Boolean(decifrar(pacote))
  } catch {
    return false
  }
}

async function lerConexao() {
  try {
    const { rows } = await query('SELECT valor FROM configuracao WHERE chave = $1', [CHAVE])
    const conexao = rows[0] ? JSON.parse(rows[0].valor) : null
    if (conexao?.refresh && !conexao.erro && !abre(conexao.refresh)) return { ...conexao, erro: OUTRO_SERVIDOR }
    return conexao
  } catch (erro) {
    if (erro.code !== '42P01') logger.error('teams', erro.message)
    return null
  }
}

async function gravarConexao(conexao) {
  await query(
    `INSERT INTO configuracao (chave, valor) VALUES ($1, $2)
     ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`,
    [CHAVE, JSON.stringify(conexao)],
  )
}

/* ---------------- conectar a conta (uma vez) ---------------- */

/** O aplicativo da Microsoft esta configurado (o mesmo do login com Outlook)? */
export const appConfigurado = () => Boolean(CLIENTE && SEGREDO_APP)

/** A janela da Microsoft para entrar com a conta que manda as mensagens. */
export function urlDeConexao({ redirecionar, estado }) {
  const parametros = new URLSearchParams({
    client_id: CLIENTE,
    response_type: 'code',
    redirect_uri: redirecionar,
    response_mode: 'query',
    scope: ESCOPOS,
    state: estado,
    login_hint: REMETENTE,
    prompt: 'select_account',
  })
  return `${BASE}/authorize?${parametros}`
}

async function pedirToken(campos) {
  const resposta = await fetch(`${BASE}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENTE, client_secret: SEGREDO_APP, ...campos }),
    signal: AbortSignal.timeout(10000),
  })
  const corpo = await resposta.json().catch(() => null)
  if (!resposta.ok) {
    const erro = new Error(corpo?.error_description?.split('\r\n')[0] ?? 'A Microsoft recusou o pedido.')
    erro.codigo = corpo?.error
    throw erro
  }
  return corpo
}

/**
 * Troca o code da janela pelos tokens, confere que a conta e a de
 * REMETENTE e guarda a conexao. Devolve { email, nome }.
 */
export async function conectarRemetente({ codigo, redirecionar, porId }) {
  const tokens = await pedirToken({ grant_type: 'authorization_code', code: codigo, redirect_uri: redirecionar, scope: ESCOPOS })
  if (!tokens.refresh_token) throw new Error('A Microsoft não devolveu a permissão de uso contínuo (offline_access).')
  const resposta = await fetch(`${GRAPH}/me?$select=id,displayName,mail,userPrincipalName`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  })
  const eu = await resposta.json().catch(() => null)
  if (!resposta.ok || !eu?.id) throw new Error('Não foi possível ler a conta da Microsoft.')
  const email = String(eu.mail || eu.userPrincipalName || '').toLowerCase()
  if (email !== REMETENTE && String(eu.userPrincipalName ?? '').toLowerCase() !== REMETENTE) {
    throw new Error(`Entre com a conta ${REMETENTE} (você entrou com ${email || 'outra conta'}).`)
  }
  await gravarConexao({
    id: eu.id,
    email,
    nome: eu.displayName ?? email,
    refresh: cifrar(tokens.refresh_token),
    conectadoEm: new Date().toISOString(),
    conectadoPor: porId ? String(porId) : null,
    erro: null,
  })
  guardado = { token: tokens.access_token, vence: Date.now() + (Number(tokens.expires_in ?? 3600) - 60) * 1000 }
  return { email, nome: eu.displayName ?? email }
}

/* o que a Microsoft disse ao recusar a conta, para quem vai resolver */
const RECUSAS = [
  [/AADSTS(65001|65004|90094)/, 'falta o consentimento do administrador no Entra ID para Chat.Create e ChatMessage.Send.'],
  [/AADSTS(50132|50133|50173)/, 'a senha da conta mudou ou o acesso dela foi encerrado. Conecte de novo.'],
  [/AADSTS(70008|700082|700084)/, 'a autorização venceu. Conecte de novo.'],
  [/AADSTS(50076|50078|50079|53003)/, 'a Microsoft pediu a verificação em duas etapas de novo. Conecte de novo.'],
]

/** Por que as mensagens nao estao saindo (null = esta tudo certo). */
function porqueParado(conexao) {
  if (!appConfigurado()) return 'O login com a Microsoft não está configurado neste servidor.'
  if (!conexao?.refresh) return `A conta ${REMETENTE} ainda não foi conectada.`
  if (!conexao.erro) return null
  const recusa = RECUSAS.find(([codigo]) => codigo.test(conexao.erro))?.[1]
  return `A conexão da conta ${conexao.email ?? REMETENTE} caiu: ${recusa ?? conexao.erro}`
}

/** Para a tela: o app esta configurado? a conta esta conectada? */
export async function estadoDoTeams() {
  const conexao = await lerConexao()
  return {
    appConfigurado: appConfigurado(),
    remetente: REMETENTE,
    motivo: porqueParado(conexao),
    conectado: Boolean(conexao?.refresh) && !conexao?.erro,
    email: conexao?.email ?? null,
    conectadoEm: conexao?.conectadoEm ?? null,
    erro: conexao?.erro ?? null,
  }
}

/* ---------------- mandar ---------------- */

/* o token de acesso vale cerca de uma hora: guardado, poupa uma ida a
   Microsoft por aviso (a folga de 60s cobre o relogio fora de hora) */
let guardado = { token: null, vence: 0 }

async function tokenDoRemetente(conexao) {
  if (guardado.token && Date.now() < guardado.vence) return guardado.token
  try {
    const tokens = await pedirToken({
      grant_type: 'refresh_token',
      refresh_token: decifrar(conexao.refresh),
      scope: ESCOPOS_RENOVAR,
    })
    guardado = { token: tokens.access_token, vence: Date.now() + (Number(tokens.expires_in ?? 3600) - 60) * 1000 }
    /* a Microsoft troca o token de renovacao: o novo e o que vale daqui pra frente */
    if (tokens.refresh_token) await gravarConexao({ ...conexao, refresh: cifrar(tokens.refresh_token), erro: null })
    return guardado.token
  } catch (erro) {
    /* a senha da conta mudou, o acesso foi revogado ou passou 90 dias sem uso:
       a tela pede para conectar de novo */
    if (erro.codigo === 'invalid_grant') await gravarConexao({ ...conexao, erro: erro.message })
    logger.error('teams', `token da conta ${conexao.email}: ${erro.message}`)
    return null
  }
}

/* o token para LER os chats (as respostas aos avisos): Chat.Read, pedido a
   parte. Sem o consentimento dessa permissao a Microsoft recusa so este
   pedido — e por isso ele nunca marca a conexao como caida, como o de
   mandar faz (os avisos continuam saindo). */
let guardadoLeitura = { token: null, vence: 0 }

/* o token que EDITA as mensagens da conta (Chat.ReadWrite): o aviso do
   chat da obra que ainda e o ultimo do chat ganha as mensagens novas.
   Sem o consentimento, null — e o aviso vai como novo */
let guardadoEdicao = { token: null, vence: 0, falhou: 0 }
const ESPERA_SEM_EDICAO = 30 * 60 * 1000

export async function tokenDeEdicao() {
  if (!appConfigurado()) return null
  if (guardadoEdicao.token && Date.now() < guardadoEdicao.vence) return guardadoEdicao.token
  /* recusado ha pouco (sem consentimento): nao pergunta de novo a cada aviso */
  if (Date.now() - guardadoEdicao.falhou < ESPERA_SEM_EDICAO) return null
  const conexao = await lerConexao()
  if (!conexao?.refresh || conexao.erro) return null
  try {
    const tokens = await pedirToken({
      grant_type: 'refresh_token',
      refresh_token: decifrar(conexao.refresh),
      scope: `${ESCOPOS_RENOVAR} Chat.ReadWrite`,
    })
    guardadoEdicao = { token: tokens.access_token, vence: Date.now() + (Number(tokens.expires_in ?? 3600) - 60) * 1000, falhou: 0 }
    if (tokens.refresh_token) await gravarConexao({ ...conexao, refresh: cifrar(tokens.refresh_token) })
    return guardadoEdicao.token
  } catch (erro) {
    guardadoEdicao = { token: null, vence: 0, falhou: Date.now() }
    logger.warn('teams', `editar os avisos (Chat.ReadWrite): ${erro.message}`)
    return null
  }
}

/**
 * { token, remetenteId } com permissao de ler os chats da conta, ou null
 * (conta nao conectada, Chat.Read sem consentimento...). `novo` ignora o
 * token guardado: e o que a renovacao da escuta pede quando o Graph avisa
 * que o token dela venceu.
 */
export async function tokenDeLeitura({ novo = false } = {}) {
  if (!appConfigurado()) return null
  const conexao = await lerConexao()
  if (!conexao?.refresh || conexao.erro) return null
  if (!novo && guardadoLeitura.token && Date.now() < guardadoLeitura.vence) {
    return { token: guardadoLeitura.token, remetenteId: conexao.id }
  }
  try {
    const tokens = await pedirToken({
      grant_type: 'refresh_token',
      refresh_token: decifrar(conexao.refresh),
      scope: `${ESCOPOS_RENOVAR} Chat.Read`,
    })
    guardadoLeitura = { token: tokens.access_token, vence: Date.now() + (Number(tokens.expires_in ?? 3600) - 60) * 1000 }
    if (tokens.refresh_token) await gravarConexao({ ...conexao, refresh: cifrar(tokens.refresh_token) })
    return { token: guardadoLeitura.token, remetenteId: conexao.id }
  } catch (erro) {
    logger.warn('teams', `leitura dos chats (Chat.Read): ${erro.message}`)
    return null
  }
}

/**
 * Uma chamada ao Graph. `bruto` devolve { bytes, tipo } (a imagem de uma
 * mensagem); sem corpo na resposta (204), devolve null.
 */
export async function pedirGraph(token, caminho, { metodo = 'GET', corpo, bruto = false } = {}) {
  const resposta = await fetch(caminho.startsWith('https://') ? caminho : `${GRAPH}${caminho}`, {
    method: metodo,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(corpo === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    signal: AbortSignal.timeout(15000),
  })
  if (!resposta.ok) {
    const json = await resposta.json().catch(() => null)
    const erro = new Error(`${resposta.status} ${json?.error?.code ?? ''} ${json?.error?.message ?? ''}`.trim())
    erro.status = resposta.status
    erro.espera = Number(resposta.headers.get('retry-after')) || null
    throw erro
  }
  if (bruto) {
    return { bytes: Buffer.from(await resposta.arrayBuffer()), tipo: resposta.headers.get('content-type') ?? '' }
  }
  if (resposta.status === 204) return null
  return resposta.json().catch(() => null)
}

/* mandar para a equipe inteira passa do ritmo que a Microsoft aceita: ela
   responde 429 com a espera, e o pedido vai de novo (nada saiu) */
const TENTATIVAS = 3
const PEDIU_ESPERA = [429, 503]
async function chamarGraph(token, caminho, corpo) {
  for (let vez = 1; ; vez++) {
    try {
      return await pedirGraph(token, caminho, { metodo: 'POST', corpo })
    } catch (erro) {
      if (vez >= TENTATIVAS || !PEDIU_ESPERA.includes(erro.status)) throw erro
      await new Promise((seguir) => setTimeout(seguir, Math.min(erro.espera ?? vez * 2, 10) * 1000))
    }
  }
}

/* o chat 1:1 da conta com a pessoa: o Graph devolve o que ja existe. A
   pessoa e achada pelo id da conta Microsoft dela (o Outlook vinculado); sem
   ele, pelo e-mail, que so serve quando e tambem o nome de login */
const chats = new Map()
async function chatCom(token, remetenteId, { email, outlook_id: contaId }) {
  if (chats.has(email)) return chats.get(email)
  const membro = (quem) => ({
    '@odata.type': '#microsoft.graph.aadUserConversationMember',
    roles: ['owner'],
    'user@odata.bind': `${GRAPH}/users('${quem}')`,
  })
  const abrir = (quem) =>
    chamarGraph(token, '/chats', { chatType: 'oneOnOne', members: [membro(remetenteId), membro(quem)] })
  try {
    const chat = contaId
      ? await abrir(contaId).catch((erro) => {
          if (PEDIU_ESPERA.includes(erro.status)) throw erro
          return abrir(email)
        })
      : await abrir(email)
    chats.set(email, chat.id)
    return chat.id
  } catch (erro) {
    if ([400, 403, 404].includes(erro.status)) erro.motivo = 'a Microsoft não achou a conta desta pessoa no Teams'
    throw erro
  }
}

const escapar = (texto) =>
  String(texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

/* "**negrito**" e as linhas "- item" das mensagens de avisosObra.js */
const linhaEmHtml = (linha) =>
  escapar(linha)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .split('\n')
    .map((l) => (l.startsWith('- ') ? `• ${l.slice(2)}` : l))
    .join('<br>')

/* a mesma mensagem para o mesmo endereco nao sai duas vezes em seguida
   (o mesmo pedido chegando duas vezes, duas contas com o mesmo e-mail):
   endereco + mensagem -> quando saiu */
const JANELA_REPETIDA = 2 * 60 * 1000
const recentes = new Map()
function jaSaiu(email, html) {
  const agora = Date.now()
  for (const [chave, quando] of recentes) if (agora - quando > JANELA_REPETIDA) recentes.delete(chave)
  const chave = `${email}
${html}`
  if (recentes.has(chave)) return true
  recentes.set(chave, agora)
  return false
}

/**
 * O link "Responder aqui": abre o proprio chat com a conta que avisa, com o
 * comeco da resposta ja escrito na caixa (`texto`, a marca da obra — ver
 * server/respostasTeams.js). A pessoa escreve depois dela e manda.
 */
export const linkResponderNoTeams = (texto) =>
  /* encodeURIComponent, e nao URLSearchParams: o espaco como "+" aparece como "+" na caixa */
  `https://teams.microsoft.com/l/chat/0/0?users=${encodeURIComponent(REMETENTE)}&message=${encodeURIComponent(texto)}`

/* a imagem que vai dentro da mensagem: o Graph recebe os bytes junto
   (hostedContents) e o html aponta para ela pelo id temporario */
const ID_DA_IMAGEM = '1'
/* o pedido inteiro ao Graph tem teto de alguns MB; a imagem do chat ja
   chega reduzida pela tela (640 px), isto so barra o caso estranho */
const IMAGEM_MAXIMA = 3 * 1024 * 1024

/** "data:image/jpeg;base64,..." -> { tipo, base64 }, ou null se nao for imagem que o Teams mostra. */
export function imagemDoDataUrl(dataUrl) {
  const achado = /^data:(image\/(?:png|jpeg|jpg|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? '').trim())
  if (!achado) return null
  if ((achado[2].length * 3) / 4 > IMAGEM_MAXIMA) return null
  return { tipo: achado[1] === 'image/jpg' ? 'image/jpeg' : achado[1], base64: achado[2] }
}

function mensagemEmHtml(
  { titulo, linhas, link, rotuloLink, imagem, cartao, responder, rotuloResponder, rodape },
  { comImagem = true } = {},
) {
  const links = [
    link ? `<a href="${escapar(link)}">${escapar(rotuloLink || 'Abrir no site')}</a>` : '',
    responder ? `<a href="${escapar(responder)}">${escapar(rotuloResponder || 'Responder aqui')}</a>` : '',
  ].filter(Boolean)
  return [
    '<p><em>Mensagem automática · Atmosfera LWN</em></p>',
    `<p><strong>${escapar(titulo)}</strong></p>`,
    ...(linhas ?? []).filter(Boolean).map((l) => `<p>${linhaEmHtml(l)}</p>`),
    imagem && comImagem ? `<p><img src="../hostedContents/${ID_DA_IMAGEM}/$value" alt="Imagem enviada no chat"></p>` : '',
    /* o cartao (a previa do chat da obra) entra aqui, no lugar da marca */
    cartao ? `<attachment id="${escapar(cartao.id)}"></attachment>` : '',
    links.length ? `<p>${links.join(' &nbsp;·&nbsp; ')}</p>` : '',
    /* duas linhas em branco separam o rodape do aviso */
    '<p>&nbsp;</p><p>&nbsp;</p>',
    `<p><em>${escapar(rodape || 'Não responda esta mensagem.')}</em></p>`,
  ].join('')
}

/* o corpo do POST /chats/{id}/messages (e do PATCH da edicao): o html e,
   com imagem, os bytes dela; com cartao, o anexo dele. Na edicao a lista
   de anexos vai inteira: o cartao antigo sai e o novo entra */
function corpoDaMensagem(mensagem, { comImagem = true, edicao = false } = {}) {
  const imagem = comImagem ? mensagem.imagem : null
  const cartao = mensagem.cartao
  return {
    body: { contentType: 'html', content: mensagemEmHtml(mensagem, { comImagem: Boolean(imagem) }) },
    ...(cartao || edicao
      ? {
          attachments: cartao
            ? [
                {
                  id: cartao.id,
                  contentType: 'application/vnd.microsoft.card.adaptive',
                  contentUrl: null,
                  content: JSON.stringify(cartao.conteudo),
                  name: null,
                  thumbnailUrl: null,
                },
              ]
            : [],
        }
      : {}),
    ...(imagem
      ? {
          hostedContents: [
            { '@microsoft.graph.temporaryId': ID_DA_IMAGEM, contentBytes: imagem.base64, contentType: imagem.tipo },
          ],
        }
      : {}),
  }
}

/**
 * Manda a mensagem no Teams para cada pessoa de `usuarioIds` (menos
 * `exceto`). `montar` e a mensagem — { titulo, linhas, link, rotuloLink }
 * e, se quiser, `imagem` ({ tipo, base64 }: vai dentro da mensagem),
 * `responder` + `rotuloResponder` (o segundo link, ao lado do primeiro) e
 * `rodape` (no lugar do "Nao responda esta mensagem.") — ou uma funcao
 * (pessoa) => mensagem, para personalizar ("suas tarefas"); devolver null
 * pula a pessoa.
 *
 * O endereco e o da conta Microsoft da pessoa (o Outlook vinculado) ou,
 * sem ele, o e-mail do cadastro. Espera os envios (na Vercel, o que fica
 * pendente depois da resposta pode nao sair) e nunca derruba quem chamou.
 * Devolve quantos sairam, `entregues` (os ids de quem recebeu) e o motivo de
 * quem nao recebeu: `motivo`, se parou para todos, ou `motivos`, por id.
 */
export async function mandarNoTeams(usuarioIds, montar, { exceto = null } = {}) {
  const parado = { enviados: 0, entregues: [], motivo: 'a conta do Teams não está conectada (Configurações)' }
  if (!appConfigurado()) return parado
  const ids = [...new Set((usuarioIds ?? []).map(String))].filter((id) => id && id !== String(exceto ?? ''))
  if (ids.length === 0) return { enviados: 0, entregues: [] }

  try {
    const conexao = await lerConexao()
    if (!conexao?.refresh || conexao.erro) return parado
    const token = await tokenDoRemetente(conexao)
    if (!token) return { ...parado, motivo: 'a Microsoft recusou a conta que manda as mensagens no Teams' }

    const saiu = []
    const entregues = []
    const motivos = {}
    await emLotes(await destinatarios(ids, conexao), 8, async (p) => {
      const id = String(p.id)
      const mensagem = typeof montar === 'function' ? montar({ id, nome: p.name, setor: p.cargo }) : montar
      if (!mensagem) return
      /* o html de duas imagens diferentes e o mesmo: a chave leva a imagem */
      const html =
        mensagemEmHtml(mensagem) +
        (mensagem.imagem ? crypto.createHash('sha1').update(mensagem.imagem.base64).digest('hex') : '')
      /* acabou de sair igual para ela: conta como entregue */
      if (jaSaiu(p.email, html)) {
        entregues.push(id)
        return
      }
      try {
        const chatId = await chatCom(token, conexao.id, p)
        const postar = (opcoes) => chamarGraph(token, `/chats/${chatId}/messages`, corpoDaMensagem(mensagem, opcoes))
        const nova = await postar().catch((erro) => {
          /* a imagem recusada nao segura o aviso: vai sem ela */
          if (!mensagem.imagem) throw erro
          logger.warn('teams', `imagem do aviso recusada (${erro.message}); vai sem ela`)
          return postar({ comImagem: false })
        })
        /* o aviso que saiu e agora o ultimo deste chat */
        if (nova?.id) saiu.push({ chatId, mensagemId: nova.id })
        entregues.push(id)
      } catch (erro) {
        /* nao saiu: libera para a proxima tentativa */
        recentes.delete(`${p.email}
${html}`)
        logger.warn('teams', `mensagem para ${id} nao saiu (${erro.message})`)
        motivos[id] = erro.motivo ?? (PEDIU_ESPERA.includes(erro.status) ? 'a Microsoft pediu para esperar: mande de novo em alguns minutos' : 'não chegou no Teams')
      }
    })
    await registrarAvisos(saiu)
    return { enviados: entregues.length, entregues, motivos }
  } catch (erro) {
    logger.error('teams', erro.message)
    return { enviados: 0, entregues: [] }
  }
}

/* quem recebe: o endereco da conta Microsoft da pessoa (ou o e-mail do
   cadastro), sem o painel da TV, sem a propria conta e um por endereco */
async function destinatarios(ids, conexao) {
  const { rows } = await query(
    `SELECT u.id, u.name, u.cargo, u.outlook_id, lower(coalesce(nullif(u.outlook_email, ''), u.email)) AS email
       FROM usuario u
       LEFT JOIN cargo c ON c.id = u.cargo_id
      WHERE u.id = ANY($1::bigint[]) AND coalesce(u.ativo, true)
        AND NOT coalesce((to_jsonb(c) ->> 'painel_tv')::boolean, false)`,
    [ids],
  )
  const vistos = new Set()
  /* a propria conta nao conversa com ela mesma; duas contas com o mesmo
     endereco caem no mesmo chat: uma mensagem so */
  return rows.filter((p) => p.email && p.email !== conexao.email && !vistos.has(p.email) && vistos.add(p.email))
}

/* ------------------------------------------------------------
   O ULTIMO AVISO DE CADA CHAT (atualizacao 70)
   ------------------------------------------------------------ */

/**
 * Guarda os avisos que acabaram de sair (ou de ser editados) como o ultimo
 * de cada chat 1:1. `avisos`: [{ chatId, mensagemId, obraId?, de?, ate? }] —
 * o do chat da obra leva a obra e as mensagens que ele mostra (ids do
 * obra_chat); qualquer outro aviso (obraId vazio) tira do anterior a
 * chance de ser editado.
 */
export async function registrarAvisos(avisos) {
  const lista = (avisos ?? []).filter((a) => a?.chatId && a?.mensagemId)
  if (lista.length === 0) return
  try {
    await query(
      `INSERT INTO teams_ultimo_aviso (chat_id, mensagem_id, obra_id, chat_de, chat_ate, atualizado_em)
       SELECT chat_id, mensagem_id, obra_id, chat_de, chat_ate, now()
         FROM unnest($1::text[], $2::text[], $3::bigint[], $4::bigint[], $5::bigint[])
              AS a(chat_id, mensagem_id, obra_id, chat_de, chat_ate)
       ON CONFLICT (chat_id) DO UPDATE
          SET mensagem_id = EXCLUDED.mensagem_id, obra_id = EXCLUDED.obra_id,
              chat_de = EXCLUDED.chat_de, chat_ate = EXCLUDED.chat_ate, atualizado_em = now()`,
      [
        lista.map((a) => String(a.chatId)),
        lista.map((a) => String(a.mensagemId)),
        lista.map((a) => a.obraId ?? null),
        lista.map((a) => a.de ?? null),
        lista.map((a) => a.ate ?? null),
      ],
    )
  } catch (erro) {
    /* sem a atualizacao 70: os avisos saem, so nao ha edicao */
    if (erro.code !== '42P01') logger.warn('teams', `ultimo aviso nao foi guardado (${erro.message})`)
  }
}

/**
 * O aviso do chat da obra, pessoa por pessoa: EDITA o ultimo aviso do chat
 * dela quando ele e desta obra (e a conta pode editar), senao manda um
 * novo. `montar(pessoa, anterior)` devolve { mensagem, de, ate } — a
 * mensagem (com o `cartao` da previa) e as mensagens do chat da obra que
 * ela mostra — ou null (nada novo para a pessoa); `anterior` e o { de, ate }
 * do aviso que vai ser editado, ou null quando vai um novo.
 */
export async function mandarAvisoDoChat(usuarioIds, obraId, montar) {
  if (!appConfigurado()) return { enviados: 0, editados: 0 }
  const ids = [...new Set((usuarioIds ?? []).map(String))].filter(Boolean)
  if (ids.length === 0) return { enviados: 0, editados: 0 }
  try {
    const conexao = await lerConexao()
    if (!conexao?.refresh || conexao.erro) return { enviados: 0, editados: 0 }
    const token = await tokenDoRemetente(conexao)
    if (!token) return { enviados: 0, editados: 0 }

    const pessoas = await destinatarios(ids, conexao)
    const chatsDe = await Promise.all(
      pessoas.map((p) =>
        chatCom(token, conexao.id, p).catch((erro) => {
          logger.warn('teams', `chat com ${p.id} nao abriu (${erro.message})`)
          return null
        }),
      ),
    )
    const comChat = pessoas.map((p, i) => ({ ...p, chatId: chatsDe[i] })).filter((p) => p.chatId)
    if (comChat.length === 0) return { enviados: 0, editados: 0 }

    const ultimos = await query(
      'SELECT chat_id, mensagem_id, obra_id, chat_de, chat_ate FROM teams_ultimo_aviso WHERE chat_id = ANY($1::text[])',
      [comChat.map((p) => p.chatId)],
    ).then(
      ({ rows }) => new Map(rows.map((l) => [l.chat_id, l])),
      (erro) => {
        if (erro.code !== '42P01') logger.warn('teams', `ultimos avisos: ${erro.message}`)
        return new Map()
      },
    )
    const daObra = (l) => l && String(l.obra_id ?? '') === String(obraId)
    const editor = [...ultimos.values()].some(daObra) ? await tokenDeEdicao() : null

    const feitos = await Promise.all(
      comChat.map(async (p) => {
        const ultimo = ultimos.get(p.chatId)
        const editavel = Boolean(editor) && daObra(ultimo)
        const pronto = montar({ id: String(p.id), nome: p.name }, editavel ? { de: ultimo.chat_de, ate: ultimo.chat_ate } : null)
        if (!pronto) return null
        const { mensagem, de, ate } = pronto
        if (editavel) {
          try {
            await pedirGraph(editor, `/chats/${p.chatId}/messages/${ultimo.mensagem_id}`, {
              metodo: 'PATCH',
              corpo: corpoDaMensagem(mensagem, { edicao: true }),
            })
            return { chatId: p.chatId, mensagemId: ultimo.mensagem_id, obraId, de, ate, editado: true }
          } catch (erro) {
            /* nao deu para editar (apagada, sem permissao): vai como aviso novo */
            logger.warn('teams', `aviso do chat nao foi editado (${erro.message}); vai um novo`)
          }
        }
        try {
          const nova = await chamarGraph(token, `/chats/${p.chatId}/messages`, corpoDaMensagem(mensagem))
          return nova?.id ? { chatId: p.chatId, mensagemId: nova.id, obraId, de, ate } : null
        } catch (erro) {
          logger.warn('teams', `aviso do chat para ${p.id} nao saiu (${erro.message})`)
          return null
        }
      }),
    )
    const certos = feitos.filter(Boolean)
    await registrarAvisos(certos)
    return { enviados: certos.filter((f) => !f.editado).length, editados: certos.filter((f) => f.editado).length }
  } catch (erro) {
    logger.error('teams', erro.message)
    return { enviados: 0, editados: 0 }
  }
}

/* ------------------------------------------------------------
   A IMAGEM DO CHAT NO CARTAO
   O cartao do Teams so mostra imagem por endereco publico: o da imagem
   de uma mensagem do chat da obra leva uma assinatura tirada do
   JWT_SECRET, e so abre com ela (GET /api/teams/imagem/:id/:assinatura)
   ------------------------------------------------------------ */

const assinaturaDaImagem = (id) =>
  crypto.createHmac('sha256', `${SEGREDO}:imagem-do-chat`).update(String(id)).digest('base64url').slice(0, 32)

/** O endereco publico da imagem de uma mensagem do chat da obra. */
export const linkDaImagemDoChat = (id) => linkDoSite(`/api/teams/imagem/${id}/${assinaturaDaImagem(id)}`)

/** A assinatura confere com a da mensagem? */
export function imagemAssinada(id, assinatura) {
  const certa = Buffer.from(assinaturaDaImagem(id))
  const veio = Buffer.from(String(assinatura ?? ''))
  return certa.length === veio.length && crypto.timingSafeEqual(certa, veio)
}
