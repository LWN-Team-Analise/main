import crypto from 'node:crypto'
import { SEGREDO } from './sessao.js'

/**
 * Cifra o que precisa voltar a ser lido (a senha de uma licenca), com
 * AES-256-GCM — diferente da senha de entrar no site, que so guarda o hash.
 * A chave sai do JWT_SECRET e do `uso`: quem le so o banco nao abre nada.
 *
 * Trocar o JWT_SECRET do servidor torna ilegivel o que foi cifrado antes;
 * `decifrar` devolve null nesse caso, e a tela pede a senha de novo.
 */
const chaveDe = (uso) => crypto.createHash('sha256').update(`${SEGREDO}:${uso}`).digest()

export function cifrar(texto, uso) {
  const iv = crypto.randomBytes(12)
  const cifra = crypto.createCipheriv('aes-256-gcm', chaveDe(uso), iv)
  const dados = Buffer.concat([cifra.update(String(texto), 'utf8'), cifra.final()])
  return [iv, cifra.getAuthTag(), dados].map((b) => b.toString('base64url')).join('.')
}

export function decifrar(pacote, uso) {
  try {
    const [iv, etiqueta, dados] = String(pacote).split('.').map((p) => Buffer.from(p, 'base64url'))
    const decifra = crypto.createDecipheriv('aes-256-gcm', chaveDe(uso), iv, { authTagLength: 16 })
    decifra.setAuthTag(etiqueta)
    return Buffer.concat([decifra.update(dados), decifra.final()]).toString('utf8')
  } catch {
    return null
  }
}
