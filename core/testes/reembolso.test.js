import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { entrar, novaObra, query } from './site.js'

let ana
let bruno
let revisora
let obra
before(async () => {
  ;[ana, bruno, revisora] = await Promise.all(['ana', 'bruno', 'revisora'].map(entrar))
  obra = await novaObra()
})

/* um dia que ja passou, sempre no mesmo mes */
const DIA = '2026-03-10'
const envio = (mudar = {}) => ({ categoria: 'despesa', tipo: 'transporte_intermunicipal', data: DIA, clienteId: obra.clienteId, obraId: obra.id, valor: '10,00', ...mudar })
const doMes = async (quem, resto = '') => (await quem.ler(`/despesas/envios?mes=2026-03${resto}`)).corpo

test('os centavos somam certo', async () => {
  for (const valor of ['0,10', '0,20', '33,33']) {
    const { status, corpo } = await ana.criar('/despesas/envios', envio({ valor }))
    assert.equal(status, 201, JSON.stringify(corpo))
  }
  const mes = await doMes(ana)
  assert.equal(mes.total, 33.63)
  assert.equal(mes.quantidade, 3)
})

test('a refeição só vai para cliente que não oferece, e o valor da casa vale mais que o digitado', async () => {
  const almoco = envio({ categoria: 'refeicao', tipo: 'almoco', valor: '999,00' })
  assert.equal((await ana.criar('/despesas/envios', almoco)).status, 400)
  await query('UPDATE cliente SET oferece_alimentacao = false WHERE id = $1', [obra.clienteId])
  const { status, corpo } = await ana.criar('/despesas/envios', almoco)
  assert.equal(status, 201, JSON.stringify(corpo))
  assert.equal(corpo.valor, 41.5)
})

test('data no futuro, valor zerado, obra de outro cliente e combustível sem comprovante são recusados', async () => {
  const outra = await novaObra()
  const casos = [
    ['data', { data: '2099-01-01' }],
    ['valor', { valor: '0' }],
    ['valor', { valor: '-5' }],
    ['obraId', { obraId: outra.id }],
    ['anexo', { tipo: 'combustivel' }],
  ]
  for (const [campo, mudar] of casos) {
    const { status, corpo } = await ana.criar('/despesas/envios', envio(mudar))
    assert.equal(status, 400, JSON.stringify(mudar))
    assert.equal(corpo.campo, campo)
  }
})

test('cada pessoa vê só o seu; quem revisa vê e exclui o dos outros', async () => {
  const { corpo } = await bruno.criar('/despesas/envios', envio({ valor: '77,00' }))
  assert.ok(!(await doMes(ana)).envios.some((e) => String(e.id) === corpo.id))
  assert.equal((await ana.ler(`/despesas/envios?mes=2026-03&usuarios=${bruno.eu.id}`)).status, 403)
  assert.equal((await ana.apagar(`/despesas/envios/${corpo.id}`)).status, 403)
  assert.equal((await (await entrar('visita')).ler('/despesas/envios')).status, 403)

  const visto = await doMes(revisora, `&usuarios=${bruno.eu.id}`)
  assert.equal(visto.total, 77)
  assert.equal((await revisora.apagar(`/despesas/envios/${corpo.id}`)).status, 204)
  assert.equal((await doMes(bruno)).quantidade, 0)
})
