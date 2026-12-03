/**
 * COPIA o banco do Neon (o de producao ate dezembro de 2026) para o banco
 * desta conexao — o Postgres do NAS da empresa (lwn_atmosfera), que e o
 * que o .env aponta (DB_HOST/... ou DATABASE_URL, como a API).
 *
 *   npm run db:copiar-neon
 *
 * O endereco do Neon e colado na tela quando o script pede (o texto nao
 * aparece: tem a senha). Ou, sem perguntar, numa variavel so desta vez:
 *
 *   $env:NEON_URL="postgresql://..."; npm run db:copiar-neon
 *
 * O que ele faz, nesta ordem:
 *
 *   1. confere o DESTINO: tem que estar vazio (sem tabela nenhuma). Com
 *      `-- --substituir`, o que ja estiver la e apagado e trocado pelo
 *      do Neon (para repetir a copia antes da virada);
 *   2. pg_dump do Neon — so LEITURA, nada muda la — para
 *      backups/neon-AAAA-MM-DD-HHMM.dump (fica guardado: e o backup);
 *   3. pg_restore no destino numa transacao so: ou entra tudo, ou nada;
 *   4. ANALYZE e a conferencia: a contagem de linhas de cada tabela, nos
 *      dois bancos, lado a lado.
 *
 * Donos e permissoes do Neon (neondb_owner...) ficam para tras: tudo
 * passa a ser do usuario do .env (lwnadmin).
 *
 * Precisa do pg_dump e do pg_restore da versao do Neon (18) ou mais nova:
 * os do PostgreSQL instalado (C:\Program Files\PostgreSQL\18\bin) sao
 * achados sozinhos; PG_BIN aponta outra pasta.
 */
import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { spawn, execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { semTls } from '../db.js'

const SUBSTITUIR = process.argv.includes('--substituir')
const RAIZ = fileURLToPath(new URL('../../../', import.meta.url))

const sair = (texto) => {
  console.error(`\n${texto}\n`)
  process.exit(1)
}

/* o endereco de dentro do que foi colado (o "Copy snippet" do Neon vem
   embrulhado: psql '...', aspas, espacos), ou null */
const enderecoDe = (texto) => {
  const achado = String(texto ?? '').match(/postgres(?:ql)?:\/\/[^\s'"]+/i)
  return achado && achado[0].includes('@') ? achado[0] : null
}

async function perguntarEscondido(texto) {
  const entrada = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) })
  /* o readline redesenha a linha com o que foi digitado: aparece so a pergunta */
  entrada._writeToOutput = (escrito) => {
    if (escrito.startsWith(texto)) entrada.output.write(texto)
  }
  entrada.output.write(texto)
  const linhas = entrada[Symbol.asyncIterator]()
  const { value, done } = await linhas.next()
  entrada.output.write('\n')
  entrada.close()
  return done ? '' : value
}

async function enderecoDoNeon() {
  const pronto = enderecoDe(process.env.NEON_URL)
  if (pronto) return pronto
  console.log('\nO endereco do banco do Neon (projeto do site):')
  console.log('  1. abra https://console.neon.tech/app/projects/crimson-rice-67646817')
  console.log('  2. clique em Connect, depois em "Show password" e em "Copy snippet"')
  console.log('  3. cole aqui (Ctrl+V ou botao direito) e aperte Enter — o texto nao aparece, e normal\n')
  for (let tentativa = 1; tentativa <= 3; tentativa += 1) {
    const endereco = enderecoDe(await perguntarEscondido('Endereco do Neon: '))
    if (endereco) return endereco
    console.log('Isso nao e o endereco: ele comeca com postgresql:// e tem um @ no meio. Copie de novo no Neon.\n')
  }
  return sair('Sem o endereco do Neon nao da para copiar.')
}

/* O pg_dump vai direto no compute do Neon, sem o pooler (o PgBouncer em
   modo transacao nao segura a sessao longa do dump). */
function semPooler(endereco) {
  const u = new URL(endereco)
  u.hostname = u.hostname.replace('-pooler.', '.')
  return u.toString()
}

/* O destino: o mesmo do .env que a API usa (server/db.js). */
function destino() {
  const url = process.env.DATABASE_URL?.trim()
  if (url) {
    const u = new URL(url)
    return {
      descricao: `${u.hostname}:${u.port || 5432}/${u.pathname.replace(/^\//, '')}`,
      servidor: u.hostname,
      cliente: { connectionString: url },
      argumentos: [`--dbname=${url}`],
      ambiente: {},
    }
  }
  const host = process.env.DB_HOST || 'localhost'
  const porta = String(process.env.DB_PORT ?? 5432)
  const usuario = process.env.DB_USER || 'postgres'
  const banco = process.env.DB_NAME || 'TrajetoClientes'
  return {
    descricao: `${host}:${porta}/${banco} (usuario ${usuario})`,
    servidor: host,
    cliente: { host, port: Number(porta), user: usuario, password: process.env.DB_PASSWORD || '', database: banco },
    argumentos: [`--dbname=${banco}`],
    /* a senha vai pelo ambiente, e nao na linha de comando */
    ambiente: { PGHOST: host, PGPORT: porta, PGUSER: usuario, PGPASSWORD: process.env.DB_PASSWORD || '' },
  }
}

/* pg_dump/pg_restore: PG_BIN, depois o PostgreSQL mais novo instalado, depois o PATH */
function binario(nome) {
  const exe = process.platform === 'win32' ? `${nome}.exe` : nome
  const candidatos = []
  if (process.env.PG_BIN) candidatos.push(path.join(process.env.PG_BIN, exe))
  for (const raiz of [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean)) {
    const pasta = path.join(raiz, 'PostgreSQL')
    if (!fs.existsSync(pasta)) continue
    fs.readdirSync(pasta)
      .filter((v) => /^\d+$/.test(v))
      .sort((a, b) => Number(b) - Number(a))
      .forEach((v) => candidatos.push(path.join(pasta, v, 'bin', exe)))
  }
  return candidatos.find((c) => fs.existsSync(c)) ?? exe
}

function versaoDe(exe) {
  try {
    const saida = execFileSync(exe, ['--version'], { encoding: 'utf8' })
    return Number(saida.match(/(\d+)\.\d+/)?.[1] ?? 0)
  } catch {
    return 0
  }
}

function rodar(exe, argumentos, ambiente = {}) {
  return new Promise((resolve, reject) => {
    const filho = spawn(exe, argumentos, { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, ...ambiente } })
    filho.on('error', reject)
    filho.on('close', (codigo) => (codigo === 0 ? resolve() : reject(new Error(`${path.basename(exe)} terminou com erro (${codigo}).`))))
  })
}

const TABELAS = `
  SELECT table_schema AS esquema, table_name AS tabela
    FROM information_schema.tables
   WHERE table_type = 'BASE TABLE'
     AND table_schema NOT IN ('pg_catalog', 'information_schema')
   ORDER BY 1, 2`

const id = (nome) => `"${String(nome).replace(/"/g, '""')}"`

async function contagens(cliente) {
  const { rows } = await cliente.query(TABELAS)
  const mapa = new Map()
  for (const { esquema, tabela } of rows) {
    const { rows: n } = await cliente.query(`SELECT count(*)::bigint AS n FROM ${id(esquema)}.${id(tabela)}`)
    mapa.set(`${esquema}.${tabela}`, Number(n[0].n))
  }
  return mapa
}

async function principal() {
  const alvo = destino()
  if (/neon\.tech$/i.test(alvo.servidor)) {
    sair(`O .env aponta para o proprio Neon (${alvo.servidor}). Aponte o .env para o banco do NAS antes de copiar.`)
  }

  console.log(`\nDestino (do .env): ${alvo.descricao}`)
  const banco = new pg.Client({ ...alvo.cliente, connectionTimeoutMillis: 10_000 })
  try {
    await banco.connect()
  } catch (erro) {
    sair(`Nao consegui falar com o banco de destino: ${erro.message}\nConfira se o NAS esta ligado e se o .env tem o endereco, o usuario e a senha certos.`)
  }
  const { rows: ocupado } = await banco.query(`SELECT count(*)::int AS n FROM (${TABELAS}) t`)
  if (ocupado[0].n > 0 && !SUBSTITUIR) {
    await banco.end()
    sair(
      `O destino ja tem ${ocupado[0].n} tabela(s). Para apagar o que esta la e copiar de novo do Neon:\n` +
        '  npm run db:copiar-neon -- --substituir',
    )
  }

  const pgDump = binario('pg_dump')
  const pgRestore = binario('pg_restore')
  const origem = semPooler(await enderecoDoNeon())
  const servidorDaOrigem = new URL(origem).hostname
  if (servidorDaOrigem === alvo.servidor) sair('A origem e o destino sao o mesmo servidor.')
  console.log(`Origem: ${servidorDaOrigem}`)

  const neon = new pg.Client({
    connectionString: origem,
    ssl: semTls(origem) ? false : { rejectUnauthorized: true },
    connectionTimeoutMillis: 20_000,
  })
  try {
    await neon.connect()
  } catch (erro) {
    sair(`Nao consegui entrar no Neon: ${erro.message}`)
  }
  const { rows: versao } = await neon.query("SELECT current_setting('server_version_num')::int / 10000 AS v")
  const precisa = versao[0].v
  for (const exe of [pgDump, pgRestore]) {
    const tem = versaoDe(exe)
    if (tem < precisa) {
      sair(`O ${path.basename(exe)} encontrado (${exe}) e da versao ${tem || '?'}; o Neon e ${precisa}. Instale o PostgreSQL ${precisa} ou aponte PG_BIN.`)
    }
  }

  /* 2. o backup do Neon */
  const pasta = path.join(RAIZ, 'backups')
  fs.mkdirSync(pasta, { recursive: true })
  const agora = new Date()
  const doisDigitos = (n) => String(n).padStart(2, '0')
  const carimbo = `${agora.getFullYear()}-${doisDigitos(agora.getMonth() + 1)}-${doisDigitos(agora.getDate())}-${doisDigitos(agora.getHours())}${doisDigitos(agora.getMinutes())}`
  const arquivo = path.join(pasta, `neon-${carimbo}.dump`)
  console.log(`\n1/3  Backup do Neon em ${path.relative(RAIZ, arquivo)} (so leitura no Neon)...`)
  await rodar(pgDump, [`--dbname=${origem}`, '--format=custom', '--no-owner', '--no-privileges', '--no-publications', '--no-subscriptions', `--file=${arquivo}`])
  console.log(`     ok — ${(fs.statSync(arquivo).size / 1024 / 1024).toFixed(1)} MB`)

  /* 3. o restore no destino, tudo ou nada */
  console.log(`2/3  Restaurando em ${alvo.descricao}${SUBSTITUIR ? ' (apagando o que havia la)' : ''}...`)
  await rodar(
    pgRestore,
    [
      '--no-owner',
      '--no-privileges',
      '--single-transaction',
      '--exit-on-error',
      ...(SUBSTITUIR ? ['--clean', '--if-exists'] : []),
      ...alvo.argumentos,
      arquivo,
    ],
    alvo.ambiente,
  )
  await banco.query('ANALYZE')
  console.log('     ok')

  /* 4. a conferencia */
  console.log('3/3  Conferindo as linhas de cada tabela...')
  const [daOrigem, doDestino] = [await contagens(neon), await contagens(banco)]
  await neon.end()
  await banco.end()
  const diferentes = []
  let total = 0
  for (const [tabela, n] of daOrigem) {
    total += n
    const la = doDestino.get(tabela)
    if (la !== n) diferentes.push(`  ${tabela}: Neon ${n}, destino ${la ?? 'nao existe'}`)
  }
  if (diferentes.length > 0) {
    console.log(`\nATENCAO: ${diferentes.length} tabela(s) com contagem diferente (alguem gravou no Neon durante a copia?):`)
    console.log(diferentes.join('\n'))
    console.log('\nRode de novo com -- --substituir quando ninguem estiver usando o site.\n')
    process.exit(2)
  }
  console.log(`\nPronto: ${daOrigem.size} tabelas e ${total.toLocaleString('pt-BR')} linhas, iguais nos dois bancos.`)
  console.log(`O backup do Neon ficou em ${arquivo}\n`)
}

principal().catch((erro) => sair(`Falhou: ${erro.message}`))
