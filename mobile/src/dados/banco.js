/* ============================================================
   O BANCO DO APARELHO (SQLite, na area privada do app)

     guardado   os dados que a tela sem internet mostra (JSON por chave)
     imagem     logos e fotos, pela versao que o servidor informa
     fila       o que a pessoa mudou sem internet e ainda nao subiu

   A fila so perde uma linha em dois casos: o servidor confirmou, ou a
   pessoa mandou descartar.
   ============================================================ */
import * as SQLite from 'expo-sqlite'

let aberto = null

function banco() {
  aberto ??= (async () => {
    const db = await SQLite.openDatabaseAsync('atmosfera.db')
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS guardado (chave TEXT PRIMARY KEY NOT NULL, valor TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS imagem (chave TEXT PRIMARY KEY NOT NULL, dado TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS fila (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        usuario TEXT NOT NULL,
        situacao TEXT NOT NULL,
        corpo TEXT NOT NULL
      );
    `)
    return db
  })()
  /* se abrir falhar, a proxima chamada tenta de novo */
  aberto.catch(() => {
    aberto = null
  })
  return aberto
}

export async function ler(chave) {
  const linha = await (await banco()).getFirstAsync('SELECT valor FROM guardado WHERE chave = ?', chave)
  return linha ? JSON.parse(linha.valor) : null
}

export async function guardar(chave, valor) {
  await (await banco()).runAsync(
    'INSERT INTO guardado (chave, valor) VALUES (?, ?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor',
    chave,
    JSON.stringify(valor),
  )
}

/** Sair da conta: os dados da empresa saem do aparelho. A fila fica. */
export async function esvaziar() {
  await (await banco()).execAsync('DELETE FROM guardado; DELETE FROM imagem;')
}

export async function lerImagens() {
  const linhas = await (await banco()).getAllAsync('SELECT chave, dado FROM imagem')
  return Object.fromEntries(linhas.map((l) => [l.chave, l.dado]))
}

/** Grava as novas e apaga as que nenhuma obra guardada usa mais. */
export async function guardarImagens(novas, usadas) {
  const db = await banco()
  await db.withTransactionAsync(async () => {
    for (const [chave, dado] of Object.entries(novas)) {
      await db.runAsync('INSERT OR REPLACE INTO imagem (chave, dado) VALUES (?, ?)', chave, dado)
    }
    const guardadas = await db.getAllAsync('SELECT chave FROM imagem')
    for (const { chave } of guardadas) {
      if (!usadas.has(chave)) await db.runAsync('DELETE FROM imagem WHERE chave = ?', chave)
    }
  })
}

const daLinha = (l) => ({ ...JSON.parse(l.corpo), id: l.id, usuario: l.usuario, situacao: l.situacao })

export async function lerFila() {
  return (await (await banco()).getAllAsync('SELECT * FROM fila ORDER BY id')).map(daLinha)
}

export async function porNaFila(op) {
  const { usuario, situacao = 'espera', id: _id, ...corpo } = op
  const r = await (await banco()).runAsync(
    'INSERT INTO fila (usuario, situacao, corpo) VALUES (?, ?, ?)',
    usuario,
    situacao,
    JSON.stringify(corpo),
  )
  return { ...corpo, usuario, situacao, id: r.lastInsertRowId }
}

export async function mudarNaFila(op) {
  const { id, usuario: _u, situacao, ...corpo } = op
  await (await banco()).runAsync('UPDATE fila SET situacao = ?, corpo = ? WHERE id = ?', situacao, JSON.stringify(corpo), id)
}

export async function tirarDaFila(id) {
  await (await banco()).runAsync('DELETE FROM fila WHERE id = ?', id)
}
