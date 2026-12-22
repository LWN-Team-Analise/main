/**
 * O "NAO SOU UM ROBO" DO GOOGLE (reCAPTCHA v2, a caixinha que abre as
 * imagens quando desconfia). Serve o rastreio publico e a tela de entrada.
 *
 * A chave publica vai para a pagina; a secreta fica so aqui. As duas ficam
 * fora do repositorio (que e publico): no banco, em configuracao.recaptcha
 * ({"publica": "...", "secreta": "..."}), lido no maximo a cada 5 minutos,
 * ou, sem ela, nas variaveis RECAPTCHA_SITE_KEY e RECAPTCHA_SECRET_KEY do
 * servidor. O banco vem primeiro: trocar a chave e trocar a linha, sem
 * reiniciar nada. Sem chave, o rastreio usa a confirmacao propria e a
 * entrada nao pede nada.
 */
import { query } from './db.js'
import { logger } from './logger.js'

const CHAVE_NO_BANCO = 'recaptcha'
let guardada = { em: 0, chave: null }

function chaveDasVariaveis() {
  const publica = process.env.RECAPTCHA_SITE_KEY?.trim()
  const secreta = process.env.RECAPTCHA_SECRET_KEY?.trim()
  return publica && secreta ? { publica, secreta } : null
}

async function chaveDoBanco(agora) {
  if (agora - guardada.em < 5 * 60_000) return guardada.chave
  try {
    const { rows } = await query('SELECT valor FROM configuracao WHERE chave = $1', [CHAVE_NO_BANCO])
    const valor = rows[0] ? JSON.parse(rows[0].valor) : null
    const p = String(valor?.publica ?? '').trim()
    const s = String(valor?.secreta ?? '').trim()
    guardada = { em: agora, chave: p && s ? { publica: p, secreta: s } : null }
  } catch (erro) {
    logger.error('recaptcha', `nao li a chave do banco: ${erro.message}`)
  }
  return guardada.chave
}

export async function chaveDoRecaptcha(agora = Date.now()) {
  return (await chaveDoBanco(agora)) ?? chaveDasVariaveis()
}

/**
 * O token do reCAPTCHA confere? Pergunta ao Google. Devolve o motivo do
 * erro ou null. `buscar` e o fetch (troca nos testes).
 */
export async function conferirRecaptcha(token, ip, { chave, buscar = fetch } = {}) {
  if (chave === undefined) chave = await chaveDoRecaptcha()
  if (!chave) return 'O "Não sou um robô" não está configurado no servidor.'
  const texto = String(token ?? '')
  if (!texto || texto.length > 4000) return 'Marque o "Não sou um robô".'
  let resposta
  try {
    const corpo = new URLSearchParams({ secret: chave.secreta, response: texto })
    if (ip) corpo.set('remoteip', ip)
    const r = await buscar('https://www.google.com/recaptcha/api/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: corpo,
      signal: AbortSignal.timeout(8000),
    })
    resposta = await r.json()
  } catch (erro) {
    logger.error('recaptcha', erro.message)
    return 'Não foi possível confirmar o "Não sou um robô" agora. Tente de novo em instantes.'
  }
  if (resposta?.success === true) return null
  const codigos = resposta?.['error-codes'] ?? []
  if (codigos.includes('timeout-or-duplicate')) return 'A confirmação venceu. Marque de novo o "Não sou um robô".'
  if (codigos.some((c) => /secret/.test(c))) logger.error('recaptcha', `chave recusada pelo Google: ${codigos.join(', ')}`)
  return 'Marque de novo o "Não sou um robô".'
}

/** O que a pagina recebe: so a chave publica, ou null (sem "Nao sou um robo" do Google). */
export async function chavePublicaDoRecaptcha() {
  return (await chaveDoRecaptcha())?.publica ?? null
}
