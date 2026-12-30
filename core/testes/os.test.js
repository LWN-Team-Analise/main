import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { entrar, novaObra, query } from './site.js'

let ana
let bruno
let responsavel
let obra
before(async () => {
  ;[ana, bruno, responsavel] = await Promise.all(['ana', 'bruno', 'responsavel'].map(entrar))
  obra = await novaObra({ inicio: '2027-01-11', prazo: '2027-01-15' })
})

const pedido = (mudar = {}) => ({
  cliente: obra.cliente,
  cliente_id: obra.clienteId,
  obra_id: obra.id,
  responsavel: responsavel.eu.name,
  responsavel_id: responsavel.eu.id,
  solicitado_por: ana.eu.name,
  solicitado_por_id: ana.eu.id,
  data_inicio: '2027-01-11',
  data_fim: '2027-01-15',
  quantidades: { Termômetro: 2 },
  ...mudar,
})
const gravada = async (id) =>
  (await query(
    `SELECT status, obra_id::text, to_char(data_inicio, 'YYYY-MM-DD') AS inicio, to_char(data_fim, 'YYYY-MM-DD') AS fim
       FROM almox.solicitacoes WHERE id = $1`,
    [id],
  )).rows[0]

test('as datas vêm da obra, podem ser trocadas, e a obra não muda', async () => {
  const antes = await ana.ler(`/almox/obras/${obra.id}`)
  assert.equal(antes.corpo.execucao_inicio, '2027-01-11')
  assert.equal(antes.corpo.execucao_prazo, '2027-01-15')

  const { status, corpo } = await ana.criar('/almox/solicitacoes', pedido({ data_inicio: '2027-01-08', data_fim: '2027-01-20' }))
  assert.equal(status, 201, JSON.stringify(corpo))
  assert.deepEqual(await gravada(corpo.id), { status: 'aguardando_aprovacao', obra_id: obra.id, inicio: '2027-01-08', fim: '2027-01-20' })
  assert.deepEqual((await ana.ler(`/almox/obras/${obra.id}`)).corpo, antes.corpo)
})

test('sem permissão, sem data ou com a obra de outro cliente, a OS não entra', async () => {
  const visita = await entrar('visita')
  assert.equal((await visita.criar('/almox/solicitacoes', pedido())).status, 403)
  assert.equal((await ana.criar('/almox/solicitacoes', pedido({ data_fim: '' }))).status, 400)
  const outra = await novaObra()
  assert.equal((await ana.criar('/almox/solicitacoes', pedido({ obra_id: outra.id }))).status, 400)
})

test('duas OS pedidas juntas não ficam com o mesmo número', async () => {
  const feitas = await Promise.all([ana, bruno, ana].map((quem) => quem.criar('/almox/solicitacoes', pedido())))
  assert.deepEqual(feitas.map((f) => f.status), [201, 201, 201])
  assert.equal(new Set(feitas.map((f) => String(f.corpo.numero_os))).size, 3)
})

test('só o responsável aprova, uma vez, mesmo que outra pessoa diga que é ele', async () => {
  const { corpo: os } = await ana.criar('/almox/solicitacoes', pedido())
  const usuario = { id: responsavel.eu.id, nome: responsavel.eu.name, permissoes: ['*'] }
  assert.equal((await bruno.trocar(`/almox/solicitacoes/${os.id}/aprovar`, { usuario })).status, 403)
  assert.equal((await gravada(os.id)).status, 'aguardando_aprovacao')

  assert.equal((await responsavel.trocar(`/almox/solicitacoes/${os.id}/aprovar`, { usuario })).status, 200)
  assert.equal((await gravada(os.id)).status, 'aguardando_conferencia')
  assert.equal((await responsavel.trocar(`/almox/solicitacoes/${os.id}/aprovar`, { usuario })).status, 409)
})
