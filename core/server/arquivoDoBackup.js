/**
 * O ARQUIVO DO BACKUP: o SQL do banco (server/copiaDoBanco.js) comprimido e
 * cifrado. Quem pega so o arquivo nao le nada; quem tem o arquivo E a chave de
 * recuperacao recria o banco, mesmo sem o NAS e sem o .env dele.
 *
 *   linha 1   ATMOSFERA-BACKUP-1
 *   linha 2   { criadoEm, sal, iv, separador, ... } em JSON, sem segredo
 *   o resto   gzip cifrado com AES-256-GCM; os 16 ultimos bytes sao a etiqueta
 *             que denuncia arquivo cortado, trocado ou chave errada
 *
 * A chave do AES sai da chave de recuperacao e do sal (scrypt).
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import { Readable, Transform, Writable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGunzip, createGzip } from 'node:zlib'
import { comandosDoBanco } from './copiaDoBanco.js'

const MARCA = 'ATMOSFERA-BACKUP-1'
const ETIQUETA = 16
export const EXTENSAO = '.atmosfera'

/* sem 0/O e 1/I/L: a chave pode ter de ser digitada a mao */
const LETRAS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'

/** Uma chave de recuperacao nova: 8 grupos de 4 ("7KQM-..."), uns 158 bits. */
export const novaChave = () =>
  Array.from({ length: 8 }, () => Array.from({ length: 4 }, () => LETRAS[crypto.randomInt(LETRAS.length)]).join('')).join('-')

/** Como foi digitada, com ou sem os tracos. */
export const chaveLimpa = (chave) => String(chave ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '')

const chaveDoAes = (chave, sal) => crypto.scryptSync(chaveLimpa(chave), Buffer.from(sal, 'base64url'), 32)

/** Escreve o backup do banco em `caminho`. Devolve { tabelas, linhas, avisos, tamanho }. */
export async function escreverBackup(db, caminho, chave, dados = {}) {
  const sal = crypto.randomBytes(16).toString('base64url')
  const iv = crypto.randomBytes(12)
  /* o fim de cada comando: sorteado, para nenhum texto do banco se passar por ele */
  const separador = `--${crypto.randomBytes(12).toString('hex')}`
  const cabecalho = Buffer.from(
    `${MARCA}\n${JSON.stringify({ criadoEm: new Date().toISOString(), sal, iv: iv.toString('base64url'), separador, ...dados })}\n`,
  )
  const cifra = crypto.createCipheriv('aes-256-gcm', chaveDoAes(chave, sal), iv)
  cifra.setAAD(cabecalho)

  const conta = {}
  async function* sql() {
    for await (const comando of comandosDoBanco(db, conta)) yield `${comando}\n;\n${separador}\n`
    yield `-- fim: ${conta.tabelas} tabelas, ${conta.linhas} linhas\n${separador}\n`
  }
  let comecou = false
  const cifrar = new Transform({
    transform(pedaco, _codificacao, pronto) {
      if (!comecou) this.push(cabecalho)
      comecou = true
      pronto(null, cifra.update(pedaco))
    },
    flush(pronto) {
      this.push(cifra.final())
      pronto(null, cifra.getAuthTag())
    },
  })
  await pipeline(Readable.from(sql(), { objectMode: false }), createGzip(), cifrar, fs.createWriteStream(caminho, { mode: 0o600 }))
  return { ...conta, tamanho: fs.statSync(caminho).size }
}

/** O cabecalho do arquivo (as duas primeiras linhas); recusa o que nao e backup nosso. */
export function lerCabecalho(caminho) {
  const aberto = fs.openSync(caminho, 'r')
  try {
    const inicio = Buffer.alloc(8192)
    const lidos = fs.readSync(aberto, inicio, 0, inicio.length, 0)
    const texto = inicio.subarray(0, lidos)
    const linha1 = texto.indexOf(10)
    const linha2 = texto.indexOf(10, linha1 + 1)
    if (texto.subarray(0, Math.max(linha1, 0)).toString() !== MARCA || linha2 < 0) throw new Error('Este arquivo não é um backup do Atmosfera.')
    const bytes = Buffer.from(texto.subarray(0, linha2 + 1))
    return { bytes, dados: JSON.parse(texto.subarray(linha1 + 1, linha2).toString()) }
  } finally {
    fs.closeSync(aberto)
  }
}

/** Le o arquivo cifrado de ponta a ponta, mandando o texto decifrado para `destino`. */
async function decifrarPara(caminho, chave, ...destino) {
  const { bytes, dados } = lerCabecalho(caminho)
  const tamanho = fs.statSync(caminho).size
  const etiqueta = Buffer.alloc(ETIQUETA)
  const aberto = fs.openSync(caminho, 'r')
  fs.readSync(aberto, etiqueta, 0, ETIQUETA, tamanho - ETIQUETA)
  fs.closeSync(aberto)
  const decifra = crypto.createDecipheriv('aes-256-gcm', chaveDoAes(chave, dados.sal), Buffer.from(dados.iv, 'base64url'), {
    authTagLength: ETIQUETA,
  })
  decifra.setAAD(bytes)
  decifra.setAuthTag(etiqueta)
  await pipeline(fs.createReadStream(caminho, { start: bytes.length, end: tamanho - ETIQUETA - 1 }), decifra, ...destino)
  return dados
}

/**
 * Confere o arquivo inteiro com a chave ANTES de qualquer uso: so o fim do
 * arquivo diz se ele esta inteiro. Estoura com um recado que da para mostrar.
 */
export async function conferirBackup(caminho, chave) {
  const nada = new Writable({ write: (_pedaco, _codificacao, pronto) => pronto() })
  lerCabecalho(caminho)
  try {
    return await decifrarPara(caminho, chave, nada)
  } catch {
    throw new Error('A chave de recuperação não confere, ou o arquivo está incompleto.')
  }
}

/** Os comandos SQL do backup, um a um. O arquivo e conferido antes. */
export async function* comandosDoBackup(caminho, chave) {
  const { separador } = await conferirBackup(caminho, chave)
  const fim = `\n${separador}\n`
  const sql = createGunzip()
  const lendo = decifrarPara(caminho, chave, sql)
  lendo.catch((erro) => sql.destroy(erro))
  let resto = ''
  sql.setEncoding('utf8')
  for await (const pedaco of sql) {
    /* so o que chegou agora (e a beirada do anterior) pode trazer um separador */
    let procura = Math.max(0, resto.length - fim.length)
    resto += pedaco
    for (let i = resto.indexOf(fim, procura); i >= 0; i = resto.indexOf(fim, procura)) {
      yield resto.slice(0, i)
      resto = resto.slice(i + fim.length)
      procura = 0
    }
  }
  await lendo
}
