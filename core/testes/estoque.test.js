import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { entrar } from './site.js'

let ana
let estoquista
before(async () => {
  ;[ana, estoquista] = await Promise.all(['ana', 'estoquista'].map(entrar))
})

let n = 0
const novoItem = async (inicial) => {
  n += 1
  const { status, corpo } = await estoquista.criar('/insumos/estoque/itens', {
    nome: `Item de teste ${n}`, unidade: 'un', minimo: 0, reposicaoDias: 30, inicial,
  })
  assert.equal(status, 201, JSON.stringify(corpo))
  return corpo.item
}
const saldo = async (item) => (await estoquista.ler('/insumos/estoque')).corpo.itens.find((i) => i.id === item.id).estoque
const pedir = async (item, quantidade) =>
  (await ana.criar('/insumos', { itens: [{ item: item.nome, quantidade }] })).corpo.pedido

test('o estoque só baixa na entrega, uma vez, e desfazer devolve', async () => {
  const item = await novoItem(10)
  const pedido = await pedir(item, 4)
  const entregar = () => estoquista.criar(`/insumos/${pedido.id}/entrega`, { itemId: item.id, quantidade: 4 })

  assert.equal((await entregar()).status, 409, 'ainda não foi aprovado')
  assert.equal((await estoquista.mudar(`/insumos/${pedido.id}`, { situacao: 'atendido' })).status, 200)
  assert.equal(await saldo(item), 10)
  assert.equal((await entregar()).status, 200)
  assert.equal(await saldo(item), 6)
  assert.equal((await entregar()).status, 409)
  assert.equal(await saldo(item), 6)
  assert.equal((await estoquista.apagar(`/insumos/${pedido.id}/entrega`)).status, 200)
  assert.equal(await saldo(item), 10)
})

test('duas saídas ao mesmo tempo não deixam o estoque negativo', async () => {
  const item = await novoItem(10)
  const sair = () => estoquista.criar('/insumos/estoque/movimentos', { tipo: 'saida', itemId: item.id, quantidade: 6 })
  const feitas = await Promise.all([sair(), sair()])
  assert.deepEqual(feitas.map((f) => f.status).sort(), [201, 409])
  assert.equal(await saldo(item), 4)
})

test('quem só pede não aprova, não entrega e não mexe no estoque', async () => {
  const item = await novoItem(5)
  const pedido = await pedir(item, 1)
  assert.equal((await ana.mudar(`/insumos/${pedido.id}`, { situacao: 'atendido' })).status, 403)
  assert.equal((await ana.criar(`/insumos/${pedido.id}/entrega`, { itemId: item.id, quantidade: 1 })).status, 403)
  assert.equal((await ana.criar('/insumos/estoque/movimentos', { tipo: 'saida', itemId: item.id, quantidade: 1 })).status, 403)
  assert.equal((await ana.ler('/insumos/estoque')).status, 403)
  assert.equal(await saldo(item), 5)
})
