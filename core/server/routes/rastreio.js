import crypto from 'node:crypto'
import { query } from '../db.js'
import { anotar, estourou, ipDe } from '../limite.js'
import { logger } from '../logger.js'
import { SEGREDO } from '../sessao.js'
import { jornadaDaObra } from '../jornada.js'
import { PROCESSO_VALIDO, processoDigitado } from '../../src/domain/jornada.js'

/* ============================================================
   /api/rastreio — O RASTREIO PUBLICO DA OBRA (atualizacao 92)

   A pagina /core/rastreio, sem login: o cliente digita o numero do
   processo da obra (XXXX-XXXX, sorteado na criacao) e ve a jornada dela.

     GET  /api/rastreio/config    qual "Nao sou um robo" a pagina mostra
     GET  /api/rastreio/desafio   o desafio da confirmacao propria
     POST /api/rastreio           { numero, prova } -> a jornada

   O "Nao sou um robo" e o reCAPTCHA v2 do Google (a caixinha que, quando
   desconfia, abre as imagens para selecionar). A chave publica vai para a
   pagina; a secreta fica so no servidor (veja chaveDoRecaptcha). O token que a pagina manda e
   conferido no Google (siteverify) a cada consulta, e o Google so aceita
   cada um uma vez.

   Sem as duas chaves no servidor, a pagina usa a confirmacao propria: uma
   prova de trabalho. O servidor sorteia um numero secreto e manda so o
   hash dele (SHA-256 do sal + numero) e o tamanho da faixa; o navegador
   acha o numero tentando um a um, o que leva um ou dois segundos. O
   desafio vem assinado (HMAC com um segredo derivado do JWT_SECRET), vale
   10 minutos e so serve uma vez.

   Alem disso, o limite por IP (limite.js, no banco): poucas consultas por
   minuto e menos ainda as que erram o numero. Com 32^8 numeros possiveis
   (mais de um trilhao) e meia duzia de tentativas por hora, adivinhar o
   numero de uma obra nao e caminho.

   A resposta e so o que o cliente precisa: o cliente e a logo dele, a
   proposta, a etapa, o % e as datas das etapas. Nome de pessoa e check
   interno nao saem.
   ============================================================ */

const FAIXA = 60_000
const VALIDADE = 10 * 60_000
const LIMITE_DESAFIOS = { maximo: 40, minutos: 10 }
const LIMITE_CONSULTAS = { maximo: 15, minutos: 10 }
const LIMITE_ERROS = { maximo: 8, minutos: 30 }

/* o segredo do desafio: derivado, para o JWT_SECRET nunca assinar outra coisa */
const CHAVE = crypto.createHmac('sha256', String(SEGREDO)).update('rastreio-desafio-v1').digest()
const assinar = (texto) => crypto.createHmac('sha256', CHAVE).update(texto).digest('hex')
const sha256 = (texto) => crypto.createHash('sha256').update(texto).digest('hex')

/* os desafios ja usados (cada um vale uma vez), ate vencerem */
const usados = new Map()
function jaUsado(sal) {
  const agora = Date.now()
  for (const [s, vence] of usados) if (vence < agora) usados.delete(s)
  if (usados.has(sal)) return true
  usados.set(sal, agora + VALIDADE)
  return false
}

const iguais = (a, b) => {
  const x = Buffer.from(String(a ?? ''), 'utf8')
  const y = Buffer.from(String(b ?? ''), 'utf8')
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

/** Um desafio novo: { algoritmo, sal, desafio, maximo, assinatura }. */
export function novoDesafio(agora = Date.now()) {
  const sal = `${crypto.randomBytes(12).toString('hex')}.${agora + VALIDADE}`
  const desafio = sha256(`${sal}${crypto.randomInt(0, FAIXA)}`)
  return { algoritmo: 'SHA-256', sal, desafio, maximo: FAIXA, assinatura: assinar(`${sal}|${desafio}`) }
}

/** A prova confere? { sal, desafio, numero, assinatura }. Gasta o desafio. Devolve o motivo do erro ou null. */
export function conferirProva(prova, agora = Date.now()) {
  const sal = String(prova?.sal ?? '')
  const desafio = String(prova?.desafio ?? '')
  const numero = Number(prova?.numero)
  if (!/^[0-9a-f]{24}\.\d{13}$/.test(sal) || !/^[0-9a-f]{64}$/.test(desafio)) return 'Confirme que você não é um robô.'
  if (!iguais(prova?.assinatura, assinar(`${sal}|${desafio}`))) return 'Confirme que você não é um robô.'
  if (Number(sal.split('.')[1]) < agora) return 'A confirmação venceu. Marque de novo o "Não sou um robô".'
  if (!Number.isInteger(numero) || numero < 0 || numero > FAIXA || sha256(`${sal}${numero}`) !== desafio) {
    return 'Confirme que você não é um robô.'
  }
  if (jaUsado(sal)) return 'Esta confirmação já foi usada. Marque de novo o "Não sou um robô".'
  return null
}

/* ---------------- o reCAPTCHA do Google ---------------- */

/* As chaves ficam fora do repositorio (que e publico): nas variaveis
   RECAPTCHA_SITE_KEY e RECAPTCHA_SECRET_KEY do servidor ou, sem elas, no
   banco, em configuracao.recaptcha ({"publica": "...", "secreta": "..."}).
   O banco e lido no maximo a cada 5 minutos. */
const CHAVE_NO_BANCO = 'recaptcha'
let guardada = { em: 0, chave: null }

export async function chaveDoRecaptcha(agora = Date.now()) {
  const publica = process.env.RECAPTCHA_SITE_KEY?.trim()
  const secreta = process.env.RECAPTCHA_SECRET_KEY?.trim()
  if (publica && secreta) return { publica, secreta }
  if (agora - guardada.em < 5 * 60_000) return guardada.chave
  let chave = null
  try {
    const { rows } = await query('SELECT valor FROM configuracao WHERE chave = $1', [CHAVE_NO_BANCO])
    const valor = rows[0] ? JSON.parse(rows[0].valor) : null
    const p = String(valor?.publica ?? '').trim()
    const s = String(valor?.secreta ?? '').trim()
    chave = p && s ? { publica: p, secreta: s } : null
  } catch (erro) {
    logger.error('rastreio/recaptcha', `nao li a chave do banco: ${erro.message}`)
    return guardada.chave
  }
  guardada = { em: agora, chave }
  return chave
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
    logger.error('rastreio/recaptcha', erro.message)
    return 'Não foi possível confirmar o "Não sou um robô" agora. Tente de novo em instantes.'
  }
  if (resposta?.success === true) return null
  const codigos = resposta?.['error-codes'] ?? []
  if (codigos.includes('timeout-or-duplicate')) return 'A confirmação venceu. Marque de novo o "Não sou um robô".'
  if (codigos.some((c) => /secret/.test(c))) logger.error('rastreio/recaptcha', `chave recusada pelo Google: ${codigos.join(', ')}`)
  return 'Marque de novo o "Não sou um robô".'
}

/** GET /api/rastreio/config: a chave publica do reCAPTCHA, ou null (a confirmacao propria). */
export async function configDoRastreio(_req, res) {
  res.json({ recaptcha: (await chaveDoRecaptcha())?.publica ?? null })
}

const chaveDoIp = (req, tipo) => `rastreio:${tipo}:${ipDe(req) ?? 'sem-ip'}`

/** GET /api/rastreio/desafio */
export async function desafioDoRastreio(req, res) {
  try {
    const chave = chaveDoIp(req, 'desafio')
    if (await estourou([{ chave, ...LIMITE_DESAFIOS }])) {
      return res.status(429).json({ erro: 'Muitas tentativas. Espere alguns minutos e tente de novo.' })
    }
    await anotar(chave)
    return res.json(novoDesafio())
  } catch (erro) {
    logger.error('rastreio/desafio', erro.message)
    return res.status(500).json({ erro: 'Não foi possível começar agora. Tente de novo.' })
  }
}

/** POST /api/rastreio { numero, prova } */
export async function consultarRastreio(req, res) {
  try {
    const consultas = chaveDoIp(req, 'consulta')
    const erros = chaveDoIp(req, 'erro')
    if (await estourou([{ chave: consultas, ...LIMITE_CONSULTAS }, { chave: erros, ...LIMITE_ERROS }])) {
      return res.status(429).json({ erro: 'Muitas consultas seguidas. Espere alguns minutos e tente de novo.' })
    }
    /* com as chaves no servidor, so o reCAPTCHA vale; sem elas, a confirmacao propria */
    const chave = await chaveDoRecaptcha()
    const recusa = chave
      ? await conferirRecaptcha(req.body?.prova?.recaptcha, ipDe(req), { chave })
      : conferirProva(req.body?.prova)
    if (recusa) return res.status(400).json({ erro: recusa, robo: true })
    await anotar(consultas)

    const processo = processoDigitado(req.body?.numero)
    if (!PROCESSO_VALIDO.test(processo)) {
      return res.status(400).json({ erro: 'O número do processo tem 8 letras e números, no formato XXXX-XXXX.' })
    }
    const obra = await jornadaDaObra({ processo })
    if (!obra) {
      await anotar(erros)
      return res.status(404).json({ erro: 'Não achamos nenhuma obra com esse número. Confira o número com a LWN.' })
    }
    return res.json({
      processo: obra.processo,
      cliente: obra.cliente,
      logo: obra.logo,
      proposta: obra.proposta,
      situacao: obra.situacao,
      pct: obra.pct,
      etapaAtual: obra.etapaAtual,
      etapas: obra.etapas,
      eventos: obra.eventos,
      atualizadaEm: obra.atualizadaEm,
      criadaEm: obra.criadoEm,
      concluidaEm: obra.concluidaEm,
    })
  } catch (erro) {
    logger.error('rastreio/consulta', erro.message)
    return res.status(500).json({ erro: 'Não foi possível consultar agora. Tente de novo em instantes.' })
  }
}
