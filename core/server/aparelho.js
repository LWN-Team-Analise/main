import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { query } from './db.js'
import { enviarCodigoDeEntrada, temEmail } from './email.js'
import { logger } from './logger.js'
import { navegadorDe } from './navegador.js'
import { lerCookie, marcaDaSenha, PRODUCAO, SEGREDO } from './sessao.js'

/* ============================================================
   O CODIGO EM APARELHO NOVO (atualizacao 98)

   Quem entra com a senha num aparelho que o site nao conhece confirma com um
   codigo de 6 numeros mandado para o e-mail. Uma senha que vazou nao basta
   mais para entrar.

   O aparelho conhecido leva um cookie assinado, que o JavaScript nao le, com
   as contas que ja confirmaram nele. Vale 90 dias, e trocar a senha derruba:
   a marca dela vai junto.

   Nao pedem codigo: a entrada pelo Outlook (a Microsoft ja confere), a TV da
   empresa (nao tem quem leia o e-mail) e a conta sem e-mail. Sem e-mail
   configurado no servidor, ou se o envio falhar, a senha sozinha continua
   valendo: um problema no e-mail nao pode deixar a equipe inteira para fora.
   A falha vai para o log e aparece na Saúde do Site.
   ============================================================ */

const COOKIE = PRODUCAO ? '__Host-lwn_aparelho' : 'lwn_aparelho'
const DIAS = 90
/* o computador que varias pessoas usam guarda as ultimas */
const CONTAS_POR_APARELHO = 8
export const MINUTOS_DO_CODIGO_DE_ENTRADA = 10
const PALPITES = 5
const LIGADO = 'login_codigo'

const agora = () => Math.floor(Date.now() / 1000)

/** As contas que ja confirmaram neste aparelho: [[id, marca da senha, quando]]. */
function contasDoAparelho(req) {
  try {
    const { uso, contas } = jwt.verify(lerCookie(req, COOKIE) ?? '', SEGREDO, { algorithms: ['HS256'] })
    if (uso !== 'aparelho' || !Array.isArray(contas)) return []
    return contas.filter((c) => Array.isArray(c) && c[2] > agora() - DIAS * 86_400)
  } catch {
    return []
  }
}

/** Marca este aparelho como conhecido desta conta. */
export function lembrarAparelho(req, res, { id, senhaHash }) {
  const contas = [
    [String(id), marcaDaSenha(senhaHash), agora()],
    ...contasDoAparelho(req).filter(([outra]) => outra !== String(id)),
  ].slice(0, CONTAS_POR_APARELHO)
  const token = jwt.sign({ uso: 'aparelho', contas }, SEGREDO, { expiresIn: `${DIAS}d`, algorithm: 'HS256' })
  res.cookie(COOKIE, token, { httpOnly: true, secure: PRODUCAO, sameSite: 'strict', path: '/', maxAge: DIAS * 86_400_000 })
}

/** Ligado na Segurança Digital? Sem a atualizacao 98 (nem a linha dela), nao. */
export async function codigoLigado() {
  const { rows } = await query('SELECT valor FROM configuracao WHERE chave = $1', [LIGADO])
  return rows[0]?.valor === 'sim'
}

export const ligarCodigo = (ligado) =>
  query('INSERT INTO configuracao (chave, valor) VALUES ($1, $2) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor', [
    LIGADO,
    ligado ? 'sim' : 'nao',
  ])

/** Esta conta, neste aparelho, precisa do codigo? */
export async function pedeCodigo(req, { id, email, senhaHash, painelTv }) {
  if (painelTv || !email || !temEmail()) return false
  const marca = marcaDaSenha(senhaHash)
  if (contasDoAparelho(req).some(([conta, sh]) => conta === String(id) && sh === marca)) return false
  try {
    return await codigoLigado()
  } catch (erro) {
    if (erro.code === '42P01') return false
    throw erro
  }
}

/** "luis@empresa.com" -> "lu***@empresa.com": a pessoa reconhece, e quem so tem a senha nao aprende o endereco. */
const disfarcar = (email) => String(email).replace(/^(.{1,2})[^@]*/, '$1***')

/**
 * Cria e manda um codigo. Devolve { permissao, destino, minutos }, ou null se
 * o e-mail nao saiu. A `permissao` e o que liga o codigo a esta entrada: sem
 * ela (que so sai para quem acertou a senha) o codigo nao serve.
 */
export async function mandarCodigo(req, { id, nome, email, senhaHash }) {
  const codigo = String(crypto.randomInt(100000, 1000000))
  /* so o ultimo vale */
  await query('UPDATE login_codigo SET usado_em = now() WHERE usuario_id = $1 AND usado_em IS NULL', [id])
  const { rows } = await query(
    `INSERT INTO login_codigo (usuario_id, codigo_hash, expira_em)
     VALUES ($1, $2, now() + make_interval(mins => $3)) RETURNING id`,
    [id, await bcrypt.hash(codigo, 10), MINUTOS_DO_CODIGO_DE_ENTRADA],
  )
  const envio = await enviarCodigoDeEntrada({
    para: email,
    nome,
    codigo,
    minutos: MINUTOS_DO_CODIGO_DE_ENTRADA,
    aparelho: navegadorDe(req),
  })
  if (!envio.ok) {
    logger.error('auth/codigo-de-entrada', `o e-mail com o código não saiu: ${envio.motivo}`)
    return null
  }
  const permissao = jwt.sign({ sub: String(id), uso: 'entrar', cod: String(rows[0].id), sh: marcaDaSenha(senhaHash) }, SEGREDO, {
    expiresIn: `${MINUTOS_DO_CODIGO_DE_ENTRADA}m`,
    algorithm: 'HS256',
  })
  return { permissao, destino: disfarcar(email), minutos: MINUTOS_DO_CODIGO_DE_ENTRADA }
}

/** O dono de uma permissao, { sub, cod, sh }, ou null (vencida, inventada, de outro uso). */
export function lerPermissao(permissao) {
  try {
    const dono = jwt.verify(String(permissao ?? ''), SEGREDO, { algorithms: ['HS256'] })
    return dono.uso === 'entrar' ? dono : null
  } catch {
    return null
  }
}

/** O codigo confere? O palpite e contado antes de olhar, e o certo so vale uma vez. */
export async function conferirCodigoDeEntrada({ sub, cod }, codigo) {
  const { rows } = await query(
    `UPDATE login_codigo SET tentativas = tentativas + 1
      WHERE id = $1 AND usuario_id = $2 AND usado_em IS NULL AND expira_em > now() AND tentativas < $3
      RETURNING codigo_hash`,
    [cod, sub, PALPITES],
  )
  if (!rows[0] || !(await bcrypt.compare(codigo, rows[0].codigo_hash))) return false
  const gasto = await query('UPDATE login_codigo SET usado_em = now() WHERE id = $1 AND usado_em IS NULL RETURNING id', [cod])
  await query("DELETE FROM login_codigo WHERE criado_em < now() - interval '7 days'")
  return Boolean(gasto.rows[0])
}
