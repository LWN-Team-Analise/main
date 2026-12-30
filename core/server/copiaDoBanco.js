/**
 * O BANCO INTEIRO ESCRITO EM SQL — o miolo do backup (server/backup.js).
 *
 * E o que o `pg_dump` faria, sem precisar dele: o container do NAS so tem o
 * Node. O texto que sai daqui recria o banco num banco VAZIO, na ordem em que
 * uma coisa depende da outra: esquemas, tipos, funcoes, tabelas, dados, chaves,
 * indices, visoes e gatilhos. Vale para o `psql` e para o
 * `npm run db:restaurar` (scripts/restaurar-banco.js).
 *
 * Os valores vao como o proprio Postgres os escreve (o texto cru da resposta),
 * e nao como o JavaScript os entende: data, numero grande, bytes e json voltam
 * iguais.
 *
 * Tudo sai de UMA transacao REPEATABLE READ: quem salva algo no meio do backup
 * nao deixa uma tabela de antes e outra de depois.
 */

/* o que o Postgres respondeu, sem virar Date nem Number */
const CRU = { getTypeParser: () => (valor) => valor }
/* o tanto de texto de cada INSERT, e de linhas de cada ida ao banco */
const TEXTO_POR_COMANDO = 512 * 1024
const BYTES_POR_LEITURA = 8 * 1024 * 1024

const literal = (valor) => (valor === null ? 'NULL' : `'${String(valor).replaceAll("'", "''")}'`)

/* o que e do sistema ou veio dentro de uma extensao nao entra */
const DE_FORA = (classe, oid) =>
  `NOT EXISTS (SELECT 1 FROM pg_depend x WHERE x.classid = '${classe}'::regclass AND x.objid = ${oid} AND x.deptype = 'e')`
const ESQUEMA = (n) => `${n}.nspname !~ '^pg_' AND ${n}.nspname <> 'information_schema'`

const CONSULTAS = {
  esquemas: `SELECT quote_ident(n.nspname) AS nome FROM pg_namespace n
              WHERE ${ESQUEMA('n')} AND n.nspname <> 'public' AND ${DE_FORA('pg_namespace', 'n.oid')} ORDER BY 1`,
  extensoes: `SELECT quote_ident(e.extname) AS nome, quote_ident(n.nspname) AS esquema
                FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname <> 'plpgsql' ORDER BY 1`,
  enums: `SELECT format('%I.%I', n.nspname, t.typname) AS nome,
                 (SELECT string_agg(quote_literal(e.enumlabel), ', ' ORDER BY e.enumsortorder) FROM pg_enum e WHERE e.enumtypid = t.oid) AS valores
            FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
           WHERE t.typtype = 'e' AND ${ESQUEMA('n')} AND ${DE_FORA('pg_type', 't.oid')} ORDER BY 1`,
  /* as que usam a linha de uma tabela como tipo so podem nascer depois dela */
  funcoes: `SELECT pg_get_functiondef(p.oid) AS sql,
                   EXISTS (SELECT 1 FROM pg_type t JOIN pg_class c ON c.oid = t.typrelid AND c.relkind IN ('r', 'v')
                            WHERE t.oid = ANY (p.proargtypes::oid[] || p.prorettype)
                               OR t.typarray = ANY (p.proargtypes::oid[] || p.prorettype)) AS depois
              FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE p.prokind IN ('f', 'p') AND ${ESQUEMA('n')} AND ${DE_FORA('pg_proc', 'p.oid')} ORDER BY p.oid`,
  /* `dona`: a coluna a que a sequencia pertence; a da coluna IDENTITY nasce com ela.
     Os limites em texto: o maior bigint nao cabe num Number */
  sequencias: `SELECT c.oid, format('%I.%I', n.nspname, c.relname) AS nome, format_type(s.seqtypid, NULL) AS tipo,
                      s.seqstart::text, s.seqincrement::text, s.seqmin::text, s.seqmax::text, s.seqcache::text, s.seqcycle,
                      d.deptype AS dono, format('%I.%I.%I', dn.nspname, dc.relname, da.attname) AS dona
                 FROM pg_sequence s JOIN pg_class c ON c.oid = s.seqrelid JOIN pg_namespace n ON n.oid = c.relnamespace
                 LEFT JOIN pg_depend d ON d.classid = 'pg_class'::regclass AND d.objid = c.oid
                                      AND d.refclassid = 'pg_class'::regclass AND d.refobjsubid > 0 AND d.deptype IN ('a', 'i')
                 LEFT JOIN pg_class dc ON dc.oid = d.refobjid LEFT JOIN pg_namespace dn ON dn.oid = dc.relnamespace
                 LEFT JOIN pg_attribute da ON da.attrelid = d.refobjid AND da.attnum = d.refobjsubid
                WHERE ${ESQUEMA('n')} AND ${DE_FORA('pg_class', 'c.oid')} ORDER BY 2`,
  tabelas: `SELECT c.oid, format('%I.%I', n.nspname, c.relname) AS nome, array_to_string(c.reloptions, ', ') AS opcoes,
                   pg_total_relation_size(c.oid)::float8 AS bytes, greatest(c.reltuples, 0)::float8 AS linhas
              FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
             WHERE c.relkind = 'r' AND c.relpersistence <> 't' AND ${ESQUEMA('n')} AND ${DE_FORA('pg_class', 'c.oid')} ORDER BY 2`,
  colunas: `SELECT a.attrelid, quote_ident(a.attname) AS nome, format_type(a.atttypid, a.atttypmod) AS tipo, a.attnotnull AS obrigatoria,
                   a.attidentity AS identidade, a.attgenerated AS gerada, pg_get_expr(d.adbin, d.adrelid) AS padrao,
                   CASE WHEN a.attcollation <> t.typcollation AND a.attcollation <> 0
                        THEN (SELECT format('%I.%I', cn.nspname, co.collname) FROM pg_collation co JOIN pg_namespace cn ON cn.oid = co.collnamespace
                               WHERE co.oid = a.attcollation) END AS ordenacao,
                   (SELECT s.objid FROM pg_depend s WHERE s.classid = 'pg_class'::regclass AND s.refclassid = 'pg_class'::regclass
                       AND s.refobjid = a.attrelid AND s.refobjsubid = a.attnum AND s.deptype = 'i' LIMIT 1) AS sequencia
              FROM pg_attribute a JOIN pg_type t ON t.oid = a.atttypid JOIN pg_class c ON c.oid = a.attrelid
              JOIN pg_namespace n ON n.oid = c.relnamespace
              LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
             WHERE c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped AND ${ESQUEMA('n')} ORDER BY a.attrelid, a.attnum`,
  /* a chave estrangeira por ultimo: ela precisa da chave da outra tabela */
  regras: `SELECT format('ALTER TABLE ONLY %s ADD CONSTRAINT %I %s', k.conrelid::regclass, k.conname, pg_get_constraintdef(k.oid)) AS sql
             FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid AND c.relkind = 'r' JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE k.contype IN ('p', 'u', 'x', 'c', 'f') AND ${ESQUEMA('n')} AND ${DE_FORA('pg_class', 'c.oid')}
            ORDER BY array_position(ARRAY['p', 'u', 'x', 'c', 'f'], k.contype::text), 1`,
  indices: `SELECT pg_get_indexdef(i.indexrelid) AS sql
              FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid AND c.relkind = 'r' JOIN pg_namespace n ON n.oid = c.relnamespace
             WHERE ${ESQUEMA('n')} AND ${DE_FORA('pg_class', 'c.oid')}
               AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conindid = i.indexrelid AND k.contype IN ('p', 'u', 'x')) ORDER BY 1`,
  visoes: `SELECT format('%I.%I', n.nspname, c.relname) AS nome, pg_get_viewdef(c.oid) AS sql, array_to_string(c.reloptions, ', ') AS opcoes
             FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE c.relkind = 'v' AND ${ESQUEMA('n')} AND ${DE_FORA('pg_class', 'c.oid')} ORDER BY c.oid`,
  gatilhos: `SELECT pg_get_triggerdef(t.oid) AS sql, t.tgenabled AS ligado, t.tgrelid::regclass::text AS tabela, quote_ident(t.tgname) AS nome
               FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE NOT t.tgisinternal AND ${ESQUEMA('n')} AND ${DE_FORA('pg_class', 'c.oid')} ORDER BY 1`,
  comentarios: `SELECT CASE WHEN d.objsubid > 0
                            THEN format('COLUMN %s.%I', c.oid::regclass, a.attname)
                            ELSE format('%s %s', CASE c.relkind WHEN 'v' THEN 'VIEW' ELSE 'TABLE' END, c.oid::regclass) END AS alvo, d.description AS texto
                  FROM pg_description d JOIN pg_class c ON c.oid = d.objoid AND d.classoid = 'pg_class'::regclass
                  JOIN pg_namespace n ON n.oid = c.relnamespace
                  LEFT JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = d.objsubid AND d.objsubid > 0
                 WHERE c.relkind IN ('r', 'v') AND ${ESQUEMA('n')} AND ${DE_FORA('pg_class', 'c.oid')} ORDER BY 1`,
  /* o que este arquivo nao sabe escrever: em vez de sumir calado, vira aviso */
  desconhecidos: `SELECT 'tabela especial: ' || c.oid::regclass AS o FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                   WHERE c.relkind IN ('p', 'm', 'f') AND ${ESQUEMA('n')}
                  UNION ALL SELECT 'tipo: ' || t.oid::regtype FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
                   WHERE (t.typtype IN ('d', 'r') OR (t.typtype = 'c' AND EXISTS (SELECT 1 FROM pg_class c WHERE c.oid = t.typrelid AND c.relkind = 'c')))
                     AND ${ESQUEMA('n')} AND ${DE_FORA('pg_type', 't.oid')}
                  UNION ALL SELECT 'agregacao: ' || p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                   WHERE p.prokind IN ('a', 'w') AND ${ESQUEMA('n')} AND ${DE_FORA('pg_proc', 'p.oid')}
                  UNION ALL SELECT 'regra de acesso: ' || polname FROM pg_policy`,
}

function criarTabela(tabela, colunas, sequencias) {
  const linhas = colunas.map((c) => {
    let sql = `    ${c.nome} ${c.tipo}`
    if (c.ordenacao) sql += ` COLLATE ${c.ordenacao}`
    if (c.gerada) sql += ` GENERATED ALWAYS AS (${c.padrao}) ${c.gerada === 's' ? 'STORED' : 'VIRTUAL'}`
    else if (c.identidade) {
      const s = sequencias.get(String(c.sequencia))
      sql += ` GENERATED ${c.identidade === 'a' ? 'ALWAYS' : 'BY DEFAULT'} AS IDENTITY`
      if (s) sql += ` (SEQUENCE NAME ${s.nome} ${limites(s)})`
    } else if (c.padrao !== null) sql += ` DEFAULT ${c.padrao}`
    if (c.obrigatoria) sql += ' NOT NULL'
    return sql
  })
  return `CREATE TABLE ${tabela.nome} (\n${linhas.join(',\n')}\n)${tabela.opcoes ? ` WITH (${tabela.opcoes})` : ''}`
}

const limites = (s) =>
  `START WITH ${s.seqstart} INCREMENT BY ${s.seqincrement} MINVALUE ${s.seqmin} MAXVALUE ${s.seqmax} CACHE ${s.seqcache}${s.seqcycle ? ' CYCLE' : ''}`

/** Os INSERTs de uma tabela, lida aos poucos por um cursor. Soma em `conta.linhas`. */
async function* dadosDaTabela(db, tabela, colunas, conta) {
  const gravaveis = colunas.filter((c) => !c.gerada)
  if (gravaveis.length === 0) return
  const nomes = gravaveis.map((c) => c.nome).join(', ')
  /* tabela com foto ou arquivo dentro: poucas linhas por vez, para a memoria do NAS */
  const porLinha = tabela.linhas > 0 ? tabela.bytes / tabela.linhas : 64 * 1024
  const porVez = Math.max(1, Math.min(2000, Math.floor(BYTES_POR_LEITURA / Math.max(porLinha, 1))))
  const inicio = `INSERT INTO ${tabela.nome} (${nomes}) OVERRIDING SYSTEM VALUE VALUES\n`

  await db.query(`DECLARE copia NO SCROLL CURSOR FOR SELECT ${nomes} FROM ONLY ${tabela.nome}`)
  let linhas = []
  let tamanho = 0
  for (;;) {
    const { rows } = await db.query({ text: `FETCH ${porVez} FROM copia`, rowMode: 'array', types: CRU })
    if (rows.length === 0) break
    for (const linha of rows) {
      const texto = `(${linha.map(literal).join(', ')})`
      linhas.push(texto)
      tamanho += texto.length
      conta.linhas += 1
      if (tamanho >= TEXTO_POR_COMANDO) {
        yield inicio + linhas.join(',\n')
        linhas = []
        tamanho = 0
      }
    }
  }
  await db.query('CLOSE copia')
  if (linhas.length) yield inicio + linhas.join(',\n')
}

/**
 * Escreve o banco, comando a comando (cada um sem o ";" do fim). `db` e uma
 * conexao so para isto. No fim, `conta` tem { tabelas, linhas, avisos }.
 */
export async function* comandosDoBanco(db, conta) {
  Object.assign(conta, { tabelas: 0, linhas: 0, avisos: [] })
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
  try {
    /* com o caminho vazio, o Postgres escreve o nome inteiro de tudo */
    await db.query("SET LOCAL search_path = ''")
    await db.query('SET LOCAL statement_timeout = 0')
    await db.query("SET LOCAL bytea_output = 'hex'")
    await db.query("SET LOCAL intervalstyle = 'postgres'")
    await db.query("SET LOCAL datestyle = 'ISO, YMD'")
    await db.query('SET LOCAL extra_float_digits = 3')
    const ler = async (nome) => (await db.query(CONSULTAS[nome])).rows

    yield "SET client_encoding = 'UTF8'"
    yield 'SET standard_conforming_strings = on'
    yield 'SET check_function_bodies = false'
    yield "SET datestyle = 'ISO, YMD'"
    yield "SET search_path = ''"

    conta.avisos = (await ler('desconhecidos')).map((l) => l.o)
    for (const e of await ler('esquemas')) yield `CREATE SCHEMA IF NOT EXISTS ${e.nome}`
    for (const e of await ler('extensoes')) yield `CREATE EXTENSION IF NOT EXISTS ${e.nome} WITH SCHEMA ${e.esquema}`
    for (const t of await ler('enums')) yield `CREATE TYPE ${t.nome} AS ENUM (${t.valores ?? ''})`

    const sequencias = new Map((await ler('sequencias')).map((s) => [String(s.oid), s]))
    for (const s of sequencias.values()) {
      if (s.dono !== 'i') yield `CREATE SEQUENCE ${s.nome} AS ${s.tipo} ${limites(s)}`
    }

    const funcoes = await ler('funcoes')
    for (const f of funcoes) if (!f.depois) yield f.sql

    const tabelas = await ler('tabelas')
    const colunas = Map.groupBy(await ler('colunas'), (c) => String(c.attrelid))
    for (const t of tabelas) yield criarTabela(t, colunas.get(String(t.oid)) ?? [], sequencias)
    for (const s of sequencias.values()) if (s.dono === 'a') yield `ALTER SEQUENCE ${s.nome} OWNED BY ${s.dona}`
    for (const f of funcoes) if (f.depois) yield f.sql

    for (const t of tabelas) {
      conta.tabelas += 1
      yield* dadosDaTabela(db, t, colunas.get(String(t.oid)) ?? [], conta)
    }
    for (const s of sequencias.values()) {
      const { rows } = await db.query(`SELECT last_value::text AS valor, is_called AS usado FROM ${s.nome}`)
      yield `SELECT pg_catalog.setval(${literal(s.nome)}, ${rows[0].valor}, ${rows[0].usado})`
    }

    for (const r of await ler('regras')) yield r.sql
    for (const i of await ler('indices')) yield i.sql
    for (const v of await ler('visoes')) {
      yield `CREATE VIEW ${v.nome}${v.opcoes ? ` WITH (${v.opcoes})` : ''} AS\n${v.sql.replace(/;\s*$/, '')}`
    }
    for (const g of await ler('gatilhos')) {
      yield g.sql
      if (g.ligado === 'D') yield `ALTER TABLE ${g.tabela} DISABLE TRIGGER ${g.nome}`
    }
    for (const c of await ler('comentarios')) yield `COMMENT ON ${c.alvo} IS ${literal(c.texto)}`
  } finally {
    await db.query('ROLLBACK').catch(() => {})
  }
}
