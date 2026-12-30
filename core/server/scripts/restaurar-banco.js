/**
 * RESTAURA UM BACKUP DO ATMOSFERA num banco VAZIO.
 *
 *   npm run db:restaurar -- backup.atmosfera                 confere e recria o banco
 *   npm run db:restaurar -- backup.atmosfera --sql saida.sql  so gera o SQL (para o psql)
 *
 * A chave de recuperacao (a que o site mostra em Saúde do Site) vem da variavel
 * CHAVE_DO_BACKUP; sem ela, o script pergunta. O banco e o do .env (DB_HOST...
 * ou DATABASE_URL) e precisa existir e estar vazio: ele NUNCA grava por cima de
 * um banco com o site dentro.
 *
 * Entra tudo ou nada: numa falha, o banco continua vazio.
 */
import fs from 'node:fs'
import readline from 'node:readline/promises'
import { comandosDoBackup, conferirBackup } from '../arquivoDoBackup.js'

const [arquivo, opcao, saida] = process.argv.slice(2)
if (!arquivo || (opcao && (opcao !== '--sql' || !saida))) {
  console.error('Use: npm run db:restaurar -- <arquivo.atmosfera> [--sql saida.sql]')
  process.exit(1)
}

async function lerChave() {
  if (process.env.CHAVE_DO_BACKUP) return process.env.CHAVE_DO_BACKUP
  const pergunta = readline.createInterface({ input: process.stdin, output: process.stdout })
  const chave = await pergunta.question('Chave de recuperação: ')
  pergunta.close()
  return chave
}

async function gerarSql(chave) {
  const sql = fs.createWriteStream(saida, { mode: 0o600 })
  for await (const comando of comandosDoBackup(arquivo, chave)) {
    if (!sql.write(`${comando}\n`)) await new Promise((pronto) => sql.once('drain', pronto))
  }
  await new Promise((pronto) => sql.end(pronto))
  console.log(`SQL escrito em ${saida}. Ele tem todos os dados do site, sem criptografia: apague depois de usar.`)
}

async function recriar(chave) {
  const { pool } = await import('../db.js')
  const db = await pool.connect()
  let feitos = 0
  try {
    const { rows } = await db.query(
      `SELECT count(*)::int AS n, current_database() AS banco FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE c.relkind = 'r' AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'`,
    )
    if (rows[0].n > 0) throw new Error(`O banco "${rows[0].banco}" já tem ${rows[0].n} tabelas. Restaure num banco vazio.`)
    console.log(`Recriando no banco "${rows[0].banco}"...`)
    await db.query('BEGIN')
    for await (const comando of comandosDoBackup(arquivo, chave)) {
      await db.query(comando)
      feitos += 1
    }
    await db.query('COMMIT')
    console.log(`Banco restaurado: ${feitos} comandos.`)
  } catch (erro) {
    await db.query('ROLLBACK').catch(() => {})
    throw erro
  } finally {
    db.release(true)
    await pool.end()
  }
}

try {
  const chave = await lerChave()
  const { criadoEm } = await conferirBackup(arquivo, chave)
  console.log(`Arquivo conferido: backup de ${new Date(criadoEm).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.`)
  await (opcao ? gerarSql(chave) : recriar(chave))
} catch (erro) {
  console.error(`NÃO restaurou: ${erro.message}`)
  process.exitCode = 1
}
