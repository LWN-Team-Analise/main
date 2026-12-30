import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { pool } from './db.js'

/* ============================================================
   AS ATUALIZACOES DO BANCO (db/atualizacoes.sql.txt)

   Todas moram num arquivo so, uma depois da outra; cada uma comeca na linha
   "-- @@@ db/atualizacao-N.sql.txt @@@" (o nome que ela tinha quando era um
   arquivo separado). Um arquivo separado com esse nome, se existir, tambem
   vale.

   Quem aplica:
     - o servidor do NAS, ao ligar (server/servidor.js): `aplicarPendentes`.
       O banco so aceita conexao de dentro da empresa, e assim o merge no main
       leva o codigo E o banco, de onde a pessoa estiver;
     - `npm run db:atualizar`, a mao (server/scripts/atualizar-banco.js).
   ============================================================ */

const naPasta = (arquivo) => fileURLToPath(new URL(`../${arquivo}`, import.meta.url))

const PARTES = new Map()
const TODAS = naPasta('db/atualizacoes.sql.txt')
if (fs.existsSync(TODAS)) {
  const texto = fs.readFileSync(TODAS, 'utf8')
  const marcas = [...texto.matchAll(/^-- @@@ (\S+) @@@[ \t]*\r?$/gm)]
  marcas.forEach((marca, i) => {
    const fim = i + 1 < marcas.length ? marcas[i + 1].index : texto.length
    PARTES.set(marca[1], texto.slice(marca.index + marca[0].length, fim))
  })
}

/** Os nomes de todas, na ordem em que rodam. */
export const ATUALIZACOES = [...PARTES.keys()]

/** O SQL de uma atualizacao, pelo nome; null se ela nao existe. */
export const sqlDe = (arquivo) =>
  PARTES.get(arquivo) ?? (fs.existsSync(naPasta(arquivo)) ? fs.readFileSync(naPasta(arquivo), 'utf8') : null)

/** O numero dentro do nome ('db/atualizacao-93.sql.txt' -> '93'). */
export const numeroDe = (arquivo) => (arquivo.match(/atualizacao-(\d+)\.sql\.txt$/) || [])[1]

/* As de antes foram aplicadas a mao e nao rodam sozinhas: algumas repoem o
   que a tela ja mudou. Desta em diante, toda atualizacao nova TEM de poder
   rodar de novo sem estragar nada (BEGIN/COMMIT, IF NOT EXISTS...). */
const PRIMEIRA_SOZINHA = 91

/* a mesma chave em todo processo: dois ligando juntos nao aplicam em dobro */
const TRAVA = 930_091

/**
 * Aplica, na ordem, as atualizacoes que este banco ainda nao tem, e anota
 * cada uma em `atualizacao_aplicada`. Para na primeira que falhar: a seguinte
 * pode depender dela. Devolve { aplicadas: [93], erro: { numero, message } | null };
 * so estoura quando nao consegue falar com o banco.
 */
export async function aplicarPendentes() {
  const db = await pool.connect()
  const aplicadas = []
  try {
    /* banco vazio: a instalacao vem antes, pelos arquivos dela */
    const { rows } = await db.query("SELECT to_regclass('public.usuario') IS NOT NULL AS ok")
    if (!rows[0].ok) return { aplicadas, erro: null }

    /* uma tabela presa por outra conexao nao pode segurar o site fora do ar */
    await db.query("SET lock_timeout = '20s'")
    await db.query('SELECT pg_advisory_lock($1)', [TRAVA])
    await db.query(
      `CREATE TABLE IF NOT EXISTS public.atualizacao_aplicada (
         numero      integer PRIMARY KEY,
         aplicada_em timestamptz NOT NULL DEFAULT now()
       )`,
    )
    const { rows: feitas } = await db.query('SELECT numero FROM public.atualizacao_aplicada')
    const jaTem = new Set(feitas.map((l) => l.numero))
    const pendentes = ATUALIZACOES
      .map((arquivo) => ({ arquivo, numero: Number(numeroDe(arquivo)) }))
      .filter((a) => a.numero >= PRIMEIRA_SOZINHA && !jaTem.has(a.numero))
      .sort((a, b) => a.numero - b.numero)

    for (const { arquivo, numero } of pendentes) {
      try {
        await db.query(sqlDe(arquivo))
        await db.query('INSERT INTO public.atualizacao_aplicada (numero) VALUES ($1) ON CONFLICT DO NOTHING', [numero])
        aplicadas.push(numero)
      } catch (erro) {
        await db.query('ROLLBACK').catch(() => {})
        return { aplicadas, erro: { numero, message: erro.message } }
      }
    }
    return { aplicadas, erro: null }
  } finally {
    /* fecha a conexao de verdade: solta a trava e o lock_timeout junto */
    db.release(true)
  }
}
