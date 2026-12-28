import 'dotenv/config'
import pg from 'pg'
import { logger } from './logger.js'

const { Pool, types } = pg

// DATE (oid 1082) volta como texto 'AAAA-MM-DD': sem Date, sem deslocamento de fuso
types.setTypeParser(1082, (valor) => valor)
// DATE[] (oid 1182) do mesmo jeito: '{2026-10-06,2026-10-08}' -> ['2026-10-06', '2026-10-08']
types.setTypeParser(1182, (valor) => String(valor).replace(/[{}]/g, '').split(',').filter(Boolean))
// BIGINT (oid 20) volta como numero: nossos ids cabem com folga em Number
types.setTypeParser(20, (valor) => Number(valor))

/* ------------------------------------------------------------
   De onde sai a conexao

   Duas formas, e a primeira ganha quando existe:

     DATABASE_URL   uma linha so, do jeito que o Neon entrega e que a
                    Vercel guarda. Senha com @ (ou : / #) vai escrita
                    com %40 (%3A %2F %23) dentro do endereco.
     DB_HOST/...    os campos separados: o Postgres do NAS da empresa
                    (192.168.68.57, banco lwn_atmosfera) ou o instalado
                    na maquina. A senha vai como e, sem trocar nada.

   O tamanho do pool muda conforme onde o codigo esta rodando. Num
   processo comum, um pool de dez conexoes e reaproveitado por todo
   mundo. Em serverless nao ha processo comum: cada chamada acorda uma
   copia da funcao e cada copia abre o proprio pool — dez copias com
   dez conexoes cada estouram o limite do banco sem precisar de dez
   pessoas usando o sistema. Por isso `max` cai para 4 na Vercel.

   Quatro, e nao uma: com uma so, as ~30 leituras da carga
   (server/carga.js) — que o codigo pede todas juntas — iam para o banco
   uma atras da outra, cada uma esperando a ida e volta da anterior.
   Com quatro elas andam de quatro em quatro.
   ------------------------------------------------------------ */

const url = process.env.DATABASE_URL?.trim()
const naVercel = Boolean(process.env.VERCEL)

/* Banco na nuvem exige TLS; o da maquina e o do NAS da empresa (o
   Postgres do Container Station, na rede interna: 192.168...) nao falam
   TLS nenhum. Decidir pelo endereco evita mais uma variavel de ambiente
   so para conseguir rodar. `sslmode=disable` no endereco tambem desliga. */
export function semTls(endereco) {
  if (/[?&]sslmode=disable(&|$)/i.test(endereco)) return true
  let servidor
  try {
    servidor = new URL(endereco).hostname.replace(/^\[|\]$/g, '').toLowerCase()
  } catch {
    return false
  }
  return (
    servidor === 'localhost' ||
    servidor === '::1' ||
    /^127\./.test(servidor) ||
    /^10\./.test(servidor) ||
    /^192\.168\./.test(servidor) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(servidor) ||
    servidor.endsWith('.local')
  )
}

/** O banco fica na internet (e a conexao vai com TLS)? */
export const bancoNaNuvem = Boolean(url) && !semTls(url)

export const pool = new Pool(
  url
    ? {
        connectionString: url,
        ssl: bancoNaNuvem ? { rejectUnauthorized: true } : false,
        max: naVercel ? 4 : 10,
        idleTimeoutMillis: 30_000,
        /* o compute do Neon dorme quando ninguem usa e leva alguns
           segundos para acordar: com os 5s de antes, a primeira
           chamada depois de um tempo parado morria no timeout */
        connectionTimeoutMillis: 15_000,
      }
    : {
        host: process.env.DB_HOST || 'localhost',
        port: Number(process.env.DB_PORT ?? 5432),
        user: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'TrajetoClientes',
        max: 10,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 5_000,
      },
)

pool.on('error', (erro) => {
  logger.error('db', 'erro em conexao ociosa', { message: erro.message })
})

/** Consulta simples; usa sempre parametros ($1, $2...) para evitar SQL injection. */
export function query(text, params) {
  return pool.query(text, params)
}

/** Confere se o banco responde e se a tabela usuario ja existe. */
export async function checarConexao() {
  const { rows } = await pool.query(
    "SELECT to_regclass('public.usuario') IS NOT NULL AS tem_tabela, current_database() AS banco",
  )
  return rows[0]
}

/**
 * Roda `gravar(cliente)` numa transacao: ou entra tudo, ou nada entra.
 * Dentro dela, use `cliente.query` (e nao `query`): so ele esta na
 * transacao.
 */
export async function emTransacao(gravar) {
  const cliente = await pool.connect()
  try {
    await cliente.query('BEGIN')
    const resultado = await gravar(cliente)
    await cliente.query('COMMIT')
    return resultado
  } catch (erro) {
    await cliente.query('ROLLBACK').catch(() => {})
    throw erro
  } finally {
    cliente.release()
  }
}
