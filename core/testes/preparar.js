/**
 * Monta o banco dos testes do zero: a instalacao, todas as atualizacoes e as
 * pessoas de mentira. Roda uma vez, antes dos testes (npm test).
 *
 * Ja e um teste: uma atualizacao que quebra num banco limpo para aqui.
 */
import './ambiente.js'
import fs from 'node:fs'
import bcrypt from 'bcryptjs'
import { pool, query } from '../server/db.js'
import { ATUALIZACOES, aplicarPendentes, numeroDe, sqlDe } from '../server/atualizacoes.js'
import { PESSOAS, SENHA, SETORES } from './pessoas.js'

const ler = (nome) => fs.readFileSync(new URL(`../db/${nome}`, import.meta.url), 'utf8')

const { rows } = await query("SELECT to_regclass('public.usuario') IS NOT NULL AS cheio")
if (rows[0].cheio) {
  console.error('O banco dos testes já tem tabelas. Apague e crie de novo, vazio.')
  process.exit(1)
}

const db = await pool.connect()
const rodar = async (nome, sql) => {
  try {
    await db.query(sql)
  } catch (erro) {
    throw new Error(`${nome}: ${erro.message}`, { cause: erro })
  }
}
const usuario = ler('usuario.sql.txt')
/* o comeco dele cria o banco, que aqui ja existe */
await rodar('usuario.sql.txt', usuario.slice(usuario.indexOf('CREATE TABLE usuario')))
await rodar('sistema.sql.txt', ler('sistema.sql.txt'))
await rodar('quadro.sql.txt', ler('quadro.sql.txt'))
/* da 91 em diante quem aplica e o proprio servidor, como no NAS */
for (const arquivo of ATUALIZACOES.filter((a) => !(Number(numeroDe(a)) >= 91))) await rodar(arquivo, sqlDe(arquivo))
db.release()

const { aplicadas, erro } = await aplicarPendentes()
if (erro) throw new Error(`atualizacao ${erro.numero}: ${erro.message}`)

const hash = bcrypt.hashSync(SENHA, 4)
for (const [chave, s] of Object.entries(SETORES)) {
  await query('INSERT INTO cargo (chave, nome, curto, acesso_total, permissoes) VALUES ($1, $2, left($2, 6), $3, $4)', [
    `teste_${chave}`, s.nome, s.acessoTotal === true, s.permissoes ?? [],
  ])
}
for (const p of Object.values(PESSOAS)) {
  await query(
    `INSERT INTO usuario (name, email, cargo, cargo_id, senha_hash, ativo)
     SELECT $1, $2, nome, id, $4, $5 FROM cargo WHERE chave = $3`,
    [p.nome, p.email, `teste_${p.setor}`, hash, p.ativo !== false],
  )
}
console.log(`banco dos testes pronto: ${ATUALIZACOES.length} atualizacoes, da ${aplicadas[0]} à ${aplicadas.at(-1)} pelo servidor`)
await pool.end()
