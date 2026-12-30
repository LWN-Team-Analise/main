import './ambiente.js'
import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { deFora } from './ambiente.js'
import { PESSOAS, SENHA } from './pessoas.js'

/* o e-mail sai pela Microsoft de mentira daqui: `caixa` guarda o que sairia */
Object.assign(process.env, {
  GRAPH_TENANT_ID: 'teste', GRAPH_CLIENT_ID: 'teste', GRAPH_CLIENT_SECRET: 'teste', MAIL_USUARIO: 'site@teste.test',
})
const caixa = []
let correioNoAr = true
deFora.responder = (url, opcoes) => {
  if (url.hostname === 'login.microsoftonline.com') return Response.json({ access_token: 'x.e30.x', expires_in: 3600 })
  if (url.pathname.endsWith('/sendMail')) {
    if (!correioNoAr) return Response.json({ error: { message: 'fora do ar' } }, { status: 503 })
    caixa.push(JSON.parse(opcoes.body).message)
    return new Response(null, { status: 202 })
  }
  return undefined
}
const { navegador, query } = await import('./site.js')
const codigoDoEmail = () => caixa.at(-1).subject.match(/\d{6}/)[0]
const outro = (codigo) => (codigo === '111111' ? '222222' : '111111')

/* { login_codigo: 'sim' ou 'nao', login_codigo_desde: o dia em que comeca } */
const configurar = async (valores) => {
  for (const par of Object.entries(valores)) {
    await query('INSERT INTO configuracao (chave, valor) VALUES ($1, $2) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor', par)
  }
}
/* o dia que a atualizacao 99 marcou, antes de os testes mexerem */
const marcado = (await query("SELECT valor FROM configuracao WHERE chave = 'login_codigo_desde'")).rows[0]?.valor
const PEDINDO = { login_codigo: 'sim', login_codigo_desde: '2026-01-01' }
before(() => configurar(PEDINDO))

test('senha errada e conta que não existe recebem a mesma resposta', async () => {
  const errada = await navegador().login(PESSOAS.visita.email, 'Errada#1')
  const ninguem = await navegador().login('ninguem@teste.test', 'Errada#1')
  assert.equal(errada.status, 401)
  assert.deepEqual(errada, ninguem)
})

test('a senha padrão antiga não abre conta nenhuma, e quem saiu não entra', async () => {
  assert.equal((await navegador().login(PESSOAS.ana.email, '123456')).status, 401)
  assert.equal((await navegador().login(PESSOAS.saiu.email)).status, 403)
})

test('sem entrar, a API não responde', async () => {
  for (const caminho of ['/auth/me', '/despesas/envios', '/insumos', '/almox/solicitacoes', '/saude']) {
    assert.equal((await navegador().ler(caminho)).status, 401, caminho)
  }
})

test('aparelho novo pede o código do e-mail, e o conhecido entra direto', async () => {
  const n = navegador()
  const { status, corpo } = await n.login(PESSOAS.ana.email)
  assert.equal(status, 403)
  assert.equal(corpo.user, undefined)
  assert.equal(caixa.at(-1).toRecipients[0].emailAddress.address, PESSOAS.ana.email)
  assert.equal((await n.ler('/auth/me')).status, 401, 'só com a senha ainda não entrou')

  const { permissao } = corpo.codigo
  const codigo = codigoDoEmail()
  assert.equal((await n.criar('/auth/login/codigo', { permissao, codigo: outro(codigo) })).status, 400)
  const certo = await n.criar('/auth/login/codigo', { permissao, codigo, lembrar: true })
  assert.equal(certo.status, 200)
  assert.equal(certo.corpo.user.email, PESSOAS.ana.email)
  assert.equal((await n.ler('/auth/me')).status, 200)
  assert.equal((await navegador().criar('/auth/login/codigo', { permissao, codigo })).status, 400, 'o código vale uma vez')

  await n.criar('/auth/sair')
  assert.equal((await n.login(PESSOAS.ana.email)).status, 200, 'o aparelho já é conhecido')
  assert.equal((await n.login(PESSOAS.bruno.email)).status, 403, 'mas não para outra conta')
})

test('até o dia marcado ninguém recebe código, e o aparelho usado fica conhecido', async () => {
  assert.ok(marcado > new Date().toISOString().slice(0, 10), `a atualização 99 marca um dia à frente: ${marcado}`)
  await configurar({ login_codigo_desde: marcado })
  const mandados = caixa.length
  const usado = navegador()
  assert.equal((await usado.login(PESSOAS.revisora.email)).status, 200)
  assert.equal(caixa.length, mandados, 'nenhum e-mail saiu')
  await configurar(PEDINDO)
  await usado.criar('/auth/sair')
  assert.equal((await usado.login(PESSOAS.revisora.email)).status, 200, 'o dia chegou e este aparelho já era usado')
  assert.equal((await navegador().login(PESSOAS.revisora.email)).status, 403, 'o novo pede o código')
})

test('o código desligado também ensina o aparelho, e trocar a senha não o faz novo', async () => {
  const conta = PESSOAS.revisora.email
  await configurar({ login_codigo: 'nao' })
  const n = navegador()
  await n.login(conta)
  await configurar(PEDINDO)
  const { rows } = await query('SELECT senha_hash FROM usuario WHERE email = $1', [conta])
  const nova = 'Outra#Senha2027'
  assert.equal((await n.criar('/auth/senha', { atual: SENHA, nova })).status, 200)
  await n.criar('/auth/sair')
  assert.equal((await n.login(conta, nova)).status, 200)
  assert.equal((await navegador().login(conta, nova)).status, 403)
  await query('UPDATE usuario SET senha_hash = $2 WHERE email = $1', [conta, rows[0].senha_hash])
})

test('quem não marcou para lembrar recebe o código de novo', async () => {
  const n = navegador()
  const { corpo } = await n.login(PESSOAS.visita.email)
  await n.criar('/auth/login/codigo', { permissao: corpo.codigo.permissao, codigo: codigoDoEmail(), lembrar: false })
  assert.equal((await n.ler('/auth/me')).status, 200)
  await n.criar('/auth/sair')
  assert.equal((await n.login(PESSOAS.visita.email)).status, 403)
})

test('com o e-mail fora do ar, a senha sozinha entra', async () => {
  correioNoAr = false
  try {
    assert.equal((await navegador().login(PESSOAS.revisora.email)).status, 200)
  } finally {
    correioNoAr = true
  }
})

test('sair encerra a sessão no servidor, e trocar a senha derruba as abertas', async () => {
  await configurar({ login_codigo: 'nao' })
  const n = navegador()
  await n.login(PESSOAS.estoquista.email)
  const guardado = new Map(n.cookies)
  await n.criar('/auth/sair')
  for (const [nome, valor] of guardado) n.cookies.set(nome, valor)
  assert.equal((await n.ler('/auth/me')).status, 401, 'o cookie copiado antes de sair não vale mais')

  await n.login(PESSOAS.estoquista.email)
  assert.equal((await n.ler('/auth/me')).status, 200)
  const { rows } = await query('SELECT senha_hash FROM usuario WHERE email = $1', [PESSOAS.estoquista.email])
  await query("UPDATE usuario SET senha_hash = senha_hash || 'x' WHERE email = $1", [PESSOAS.estoquista.email])
  assert.equal((await n.ler('/auth/me')).status, 401)
  await query('UPDATE usuario SET senha_hash = $2 WHERE email = $1', [PESSOAS.estoquista.email, rows[0].senha_hash])
})

test('oito senhas erradas travam a conta, até com a senha certa', async () => {
  await configurar({ login_codigo: 'nao' })
  for (let i = 0; i < 8; i += 1) assert.equal((await navegador().login(PESSOAS.bruno.email, 'Errada#1')).status, 401)
  assert.equal((await navegador().login(PESSOAS.bruno.email, SENHA)).status, 429)
  await query('DELETE FROM tentativa_acesso')
})
