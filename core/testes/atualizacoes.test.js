import './ambiente.js'
import assert from 'node:assert/strict'
import { after, test } from 'node:test'

const { ATUALIZACOES, aplicarPendentes, numeroDe, sqlDe } = await import('../server/atualizacoes.js')
const { pool } = await import('../server/db.js')
after(() => pool.end())

/* o servidor do NAS aplica sozinho da 91 em diante, e uma queda no meio faz a
   mesma rodar de novo: todas tem de aguentar */
test('as atualizações que rodam sozinhas podem rodar de novo', async () => {
  assert.deepEqual(await aplicarPendentes(), { aplicadas: [], erro: null })
  for (const arquivo of ATUALIZACOES.filter((a) => Number(numeroDe(a)) >= 91)) {
    await assert.doesNotReject(pool.query(sqlDe(arquivo)), arquivo)
  }
})

test('os números não se repetem nem voltam', () => {
  const numeros = ATUALIZACOES.map((a) => Number(numeroDe(a))).filter((n) => n >= 91)
  assert.deepEqual(numeros, [...new Set(numeros)].sort((a, b) => a - b))
})
