/* o site ligado para um arquivo de teste: a API de verdade, numa porta livre */
import './ambiente.js'
import { after } from 'node:test'
import { PESSOAS, SENHA } from './pessoas.js'

const { default: app } = await import('../server/app.js')
const { pool, query } = await import('../server/db.js')
export { query }

const servidor = await new Promise((pronto) => {
  const s = app.listen(0, '127.0.0.1', () => pronto(s))
})
const API = `http://127.0.0.1:${servidor.address().port}/api`

after(async () => {
  servidor.close()
  servidor.closeAllConnections()
  await pool.end()
})

/** Um navegador: guarda os cookies e chama a API. Devolve { status, corpo }. */
export function navegador() {
  const cookies = new Map()
  const chamar = async (metodo, caminho, corpo) => {
    const r = await fetch(API + caminho, {
      method: metodo,
      headers: {
        cookie: [...cookies].map(([nome, valor]) => `${nome}=${valor}`).join('; '),
        ...(corpo ? { 'Content-Type': 'application/json' } : {}),
      },
      body: corpo ? JSON.stringify(corpo) : undefined,
    })
    for (const linha of r.headers.getSetCookie()) {
      const [, nome, valor] = linha.match(/^([^=]+)=([^;]*)/)
      if (valor) cookies.set(nome, valor)
      else cookies.delete(nome)
    }
    const texto = await r.text()
    return { status: r.status, corpo: texto ? JSON.parse(texto) : null }
  }
  return {
    ler: (caminho) => chamar('GET', caminho),
    criar: (caminho, corpo = {}) => chamar('POST', caminho, corpo),
    trocar: (caminho, corpo) => chamar('PUT', caminho, corpo),
    mudar: (caminho, corpo) => chamar('PATCH', caminho, corpo),
    apagar: (caminho) => chamar('DELETE', caminho),
    login: (email, senha = SENHA) => chamar('POST', '/auth/login', { identifier: email, password: senha }),
    cookies,
  }
}

/** Um navegador ja dentro da conta de uma pessoa de pessoas.js, com o `eu` dela. */
export async function entrar(chave) {
  const n = navegador()
  const { status, corpo } = await n.login(PESSOAS[chave].email)
  if (status !== 200) throw new Error(`${chave} não entrou: ${status} ${JSON.stringify(corpo)}`)
  return { ...n, eu: corpo.user }
}

/** Uma obra nova (com o cliente dela, se nao vier um): { id, clienteId, cliente }. */
export async function novaObra({ clienteId, inicio = null, prazo = null } = {}) {
  const nome = `Cliente Teste ${Math.random().toString(36).slice(2, 10)}`
  const cliente = clienteId ?? String((await query('INSERT INTO cliente (nome) VALUES ($1) RETURNING id', [nome])).rows[0].id)
  const { rows } = await query(
    `INSERT INTO obra (cliente_id, proposta, execucao_inicio, execucao_prazo)
     VALUES ($1, 'PT-' || (random() * 1e9)::bigint, $2, $3) RETURNING id`,
    [cliente, inicio, prazo],
  )
  return { id: String(rows[0].id), clienteId: cliente, cliente: nome }
}
