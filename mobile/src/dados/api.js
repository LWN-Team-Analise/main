/* As chamadas ao servidor feitas pelo proprio app.

   A sessao e a mesma do site: no Android, o `fetch` daqui e o site aberto
   dentro do app dividem os cookies. Entrar no site ja vale para os dois, e o
   app nunca ve a senha nem o token. */
import { SITE } from '../config'

export class SemRede extends Error {}
export class SemSessao extends Error {}
export class Recusado extends Error {
  constructor(mensagem, status) {
    super(mensagem)
    this.status = status
  }
}

export async function chamar(caminho, { metodo = 'GET', corpo, espera = 25_000 } = {}) {
  const corte = new AbortController()
  const relogio = setTimeout(() => corte.abort(), espera)
  let resposta
  let texto
  try {
    resposta = await fetch(`${SITE}/api${caminho}`, {
      method: metodo,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
        ...(corpo === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: corte.signal,
    })
    texto = await resposta.text()
  } catch {
    throw new SemRede('Sem conexão com o servidor.')
  } finally {
    clearTimeout(relogio)
  }

  let dados = null
  try {
    dados = texto ? JSON.parse(texto) : null
  } catch {
    /* a pagina de login de um Wi-Fi publico, ou o servidor fora do ar */
    throw new SemRede('O servidor não respondeu.')
  }
  if (resposta.ok) return dados
  if (resposta.status === 401) throw new SemSessao(dados?.erro ?? 'Entre de novo no Atmosfera.')
  if (resposta.status >= 500 || resposta.status === 429 || resposta.status === 408) {
    throw new SemRede(dados?.erro ?? 'O servidor não respondeu.')
  }
  throw new Recusado(dados?.erro ?? 'O servidor recusou esta alteração.', resposta.status)
}

/** O servidor responde? Wi-Fi ligado sem internet conta como "nao". */
export async function servidorResponde() {
  try {
    return (await chamar('/health', { espera: 6000 }))?.ok === true
  } catch (e) {
    return e instanceof SemSessao || e instanceof Recusado
  }
}
