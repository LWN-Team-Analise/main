/**
 * O ambiente dos testes. Vem ANTES de qualquer arquivo do servidor: as
 * configuracoes sao lidas quando ele carrega.
 *
 * Nada daqui sai da maquina. As contas de e-mail, SharePoint, Teams e WhatsApp
 * ficam vazias (o vazio ganha do .env de quem tiver um), e a chamada para
 * qualquer endereco de fora e barrada: o teste que precisa de uma resposta de
 * fora poe a dele em `deFora`.
 */
import crypto from 'node:crypto'

const VAZIAS = [
  'DATABASE_URL', 'VERCEL', 'VERCEL_ENV', 'CABECALHO_DO_IP',
  'OUTLOOK_TENANT', 'OUTLOOK_CLIENT_ID', 'OUTLOOK_CLIENT_SECRET',
  'GRAPH_TENANT_ID', 'GRAPH_CLIENT_ID', 'GRAPH_CLIENT_SECRET',
  'MAIL_USUARIO', 'MAIL_SENHA', 'SHAREPOINT_SITE', 'SHAREPOINT_PASTA',
  'TEAMS_REMETENTE', 'TEAMS_TURNOS_EQUIPE', 'TEAMS_RESPOSTAS',
  'WHATSAPP_TOKEN', 'WHATSAPP_NUMERO_ID', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY',
  'RECAPTCHA_SITE_KEY', 'RECAPTCHA_SECRET_KEY', 'PLANILHA_COLABORADORES_URL',
  'TAREFAS_DIARIAS', 'TOMTOM_KEY',
]
for (const nome of VAZIAS) process.env[nome] = ''
process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex')
process.env.DB_HOST ||= '127.0.0.1'
process.env.DB_NAME ||= 'atmosfera_teste'

/* so num banco de teste: o preparo cria tudo e os testes gravam e apagam */
if (!/^(localhost|127\.0\.0\.1|::1)$/.test(process.env.DB_HOST) || !/teste/.test(process.env.DB_NAME)) {
  throw new Error('Os testes só rodam num banco desta máquina, com "teste" no nome (DB_HOST e DB_NAME).')
}

/** As respostas de fora que o teste inventa: (url, opcoes) => Response, ou undefined. */
export const deFora = { responder: () => undefined }

const deVerdade = globalThis.fetch
globalThis.fetch = async (alvo, opcoes) => {
  const url = new URL(typeof alvo === 'string' || alvo instanceof URL ? alvo : alvo.url)
  if (url.hostname === '127.0.0.1') return deVerdade(alvo, opcoes)
  const inventada = await deFora.responder(url, opcoes)
  if (inventada) return inventada
  throw new Error(`O teste tentou sair da máquina: ${url.hostname}`)
}
