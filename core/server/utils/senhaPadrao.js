import bcrypt from 'bcryptjs'
import { query } from '../db.js'

/**
 * AS SENHAS PADRAO — a de todo cadastro novo e a antiga.
 *
 * A de hoje fica so no banco (configuracao, chave 'senha_padrao_cadastro'),
 * nunca aqui: o repositorio e publico, e quem lesse o codigo entraria na
 * conta de quem ainda nao trocou. Para mudar a senha, muda a linha.
 */
const CHAVE = 'senha_padrao_cadastro'

/** A de antes, que ficou escrita no repositorio. Nao abre mais conta nenhuma
    (ver /auth/login): serve para achar quem ainda esta com ela. */
export const SENHA_PADRAO_ANTIGA = '123456'

/** A senha com que o cadastro novo entra; null = banco sem a linha (o
    cadastro sorteia uma, como antes). */
export async function senhaPadraoDoCadastro() {
  try {
    const { rows } = await query('SELECT valor FROM configuracao WHERE chave = $1', [CHAVE])
    return rows[0]?.valor || null
  } catch (erro) {
    if (erro.code === '42P01') return null
    throw erro
  }
}

/**
 * A pessoa ({ senha_hash, senha_temporaria }) ainda esta numa senha padrao?
 *
 * Confere no hash: so a marca senha_temporaria nao serve (o vinculo com o
 * Outlook a liga de proposito, e conta antiga nasceu com ela desligada). A
 * de hoje so e conferida em quem tem a marca, porque toda conta que nasce
 * com ela nasce marcada — e cada conferencia do bcrypt e lenta.
 */
export async function estaNaSenhaPadrao(pessoa, deHoje) {
  if (deHoje && pessoa.senha_temporaria && (await bcrypt.compare(deHoje, pessoa.senha_hash))) return true
  return bcrypt.compare(SENHA_PADRAO_ANTIGA, pessoa.senha_hash)
}
