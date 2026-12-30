import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pool, query } from './db.js'
import { cifrar, decifrar } from './cifra.js'
import { logger } from './logger.js'
import { avisarSetores, linkDoSite } from './avisosSetor.js'
import { concluir } from './notificacoes.js'
import { apagarDoLink, guardarArquivoGrande, sharepointConfigurado } from './sharepoint.js'
import { EXTENSAO, chaveLimpa, conferirBackup, escreverBackup, novaChave } from './arquivoDoBackup.js'
import { ultimaSexta } from '../src/domain/saudeDoSite.js'

/* ============================================================
   O BACKUP DO BANCO (atualizacao 96)

   Quem faz:
     - sozinho, toda sexta as 17:00 (server/tarefas.json);
     - o "Fazer backup agora" da Saúde do Site;
     - o servidor, ao ligar, se a ultima sexta passou sem backup (o NAS
       estava desligado, ou o site reiniciava bem naquela hora).

   Cada copia fica em dois lugares: na pasta backups/ do servidor (as
   ultimas, para voltar rapido) e na pasta Backups do SharePoint, para o caso
   de o NAS se perder. O arquivo e cifrado (server/arquivoDoBackup.js): sem a
   chave de recuperacao ele nao abre, nem para quem tem o SharePoint.

   A chave mora no banco, cifrada com o JWT_SECRET — e por isso precisa ser
   guardada FORA daqui tambem: sem o NAS, os dois somem juntos. A tela cobra.
   ============================================================ */

const PASTA = fileURLToPath(new URL('../../backups/', import.meta.url))
export const PASTA_BACKUPS = 'Backups'
const USO = 'backup'
const NO_SERVIDOR = 5
const NO_SHAREPOINT = 30
const AVISO = 'saude:backup'
const TELA = '/app/excelencia/saude-do-site'

/** O comeco do resumo da chave: diz qual abre o arquivo, sem mostrar a chave. */
const impressaoDe = (chave) => crypto.createHash('sha256').update(chaveLimpa(chave)).digest('hex').slice(0, 6).toUpperCase()

/**
 * A chave de recuperacao em uso; a primeira nasce aqui. Se o JWT_SECRET mudou,
 * a antiga nao se le mais: nasce outra, e a tela volta a cobrar que guardem.
 */
export const chaveDeRecuperacao = () => (lendoChave ??= lerOuCriarChave().finally(() => (lendoChave = null)))
/* um pedido por vez: dois juntos, na primeira vez, criariam duas chaves */
let lendoChave = null

async function lerOuCriarChave() {
  const { rows } = await query('SELECT id, cifrada, impressao, guardada_em FROM backup_chave ORDER BY id DESC LIMIT 1')
  const chave = rows[0] && decifrar(rows[0].cifrada, USO)
  if (chave) return { id: String(rows[0].id), chave, impressao: rows[0].impressao, guardadaEm: rows[0].guardada_em }
  const nova = novaChave()
  const { rows: criada } = await query('INSERT INTO backup_chave (cifrada, impressao) VALUES ($1, $2) RETURNING id', [
    cifrar(nova, USO),
    impressaoDe(nova),
  ])
  return { id: String(criada[0].id), chave: nova, impressao: impressaoDe(nova), guardadaEm: null }
}

/** "Atmosfera 2026-12-30 17h00 (12).atmosfera" — o numero separa dois do mesmo minuto. */
function nomeDoArquivo(id) {
  const agora = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date())
  return `Atmosfera ${agora.replace(':', 'h')} (${id})${EXTENSAO}`
}

/* o aviso no sino de quem cuida do site; o proximo que der certo tira */
const avisarFalha = (titulo, corpo) =>
  avisarSetores(
    'aviso_saude_do_site',
    { titulo, linhas: [corpo], link: linkDoSite(`/core${TELA}`), rotuloLink: 'Abrir a Saúde do Site' },
    { sino: { tipo: 'saude_do_site', chave: AVISO, titulo, corpo, url: TELA } },
  )

/* as copias que passaram da conta: no servidor somem, no SharePoint vao para a lixeira dele */
async function faxina() {
  const { rows } = await query("SELECT id, arquivo, no_servidor, url FROM backup_site WHERE situacao = 'pronto' ORDER BY id DESC")
  for (const b of rows.filter((l) => l.no_servidor).slice(NO_SERVIDOR)) {
    fs.rmSync(path.join(PASTA, b.arquivo), { force: true })
    await query('UPDATE backup_site SET no_servidor = false WHERE id = $1', [b.id])
  }
  for (const b of rows.filter((l) => l.url).slice(NO_SHAREPOINT)) {
    await apagarDoLink(b.url)
    await query('UPDATE backup_site SET url = NULL WHERE id = $1', [b.id])
  }
}

let fazendo = false

/** Um backup esta sendo feito agora? */
export const emAndamento = () => fazendo

/**
 * Comeca um backup. Devolve { id, pronto }: `pronto` e a promessa do fim, que
 * nunca estoura — o que deu errado fica na linha do backup e no sino. null
 * quando ja ha um sendo feito.
 */
export async function comecarBackup({ origem, usuarioId = null, nome = null }) {
  if (fazendo) return null
  fazendo = true
  try {
    const { rows } = await query(
      'INSERT INTO backup_site (origem, feito_por, feito_por_nome) VALUES ($1, $2, $3) RETURNING id',
      [origem, usuarioId, nome],
    )
    const id = String(rows[0].id)
    return { id, pronto: fazer(id).finally(() => (fazendo = false)) }
  } catch (erro) {
    fazendo = false
    throw erro
  }
}

async function fazer(id) {
  const arquivo = nomeDoArquivo(id)
  const caminho = path.join(PASTA, arquivo)
  try {
    fs.mkdirSync(PASTA, { recursive: true, mode: 0o700 })
    const { chave, impressao } = await chaveDeRecuperacao()
    const db = await pool.connect()
    let conta
    try {
      conta = await escreverBackup(db, caminho, chave, { chave: impressao })
    } finally {
      db.release(true)
    }
    /* o backup so esta pronto depois de relido inteiro com a propria chave */
    await conferirBackup(caminho, chave)

    let url = null
    let erro = conta.avisos.length ? `Não entrou no backup: ${conta.avisos.join('; ')}` : null
    if (sharepointConfigurado()) {
      try {
        url = (await guardarArquivoGrande([PASTA_BACKUPS], arquivo, caminho)).webUrl
      } catch (falha) {
        logger.error('backup/sharepoint', falha.message)
        erro = 'A cópia ficou só no servidor: o SharePoint não recebeu o arquivo.'
      }
    } else {
      erro = 'A cópia ficou só no servidor: o SharePoint não está configurado.'
    }
    await query(
      `UPDATE backup_site SET situacao = 'pronto', fim = now(), arquivo = $2, tamanho = $3, tabelas = $4, linhas = $5,
              chave = $6, no_servidor = true, url = $7, erro = $8 WHERE id = $1`,
      [id, arquivo, conta.tamanho, conta.tabelas, conta.linhas, impressao, url, erro],
    )
    await faxina().catch((falha) => logger.warn('backup/faxina', falha.message))
    if (erro) await avisarFalha('O backup do site precisa de atenção', erro)
    else await concluir(AVISO)
    return true
  } catch (falha) {
    logger.error('backup', falha.message)
    fs.rmSync(caminho, { force: true })
    await query("UPDATE backup_site SET situacao = 'falhou', fim = now(), erro = $2 WHERE id = $1", [
      id,
      String(falha.message).slice(0, 500),
    ]).catch(() => {})
    await avisarFalha('O backup do site falhou', 'A cópia do banco não foi feita. Abra a Saúde do Site e tente de novo.')
    return false
  }
}

/**
 * Ao ligar o servidor: o backup que ficou no meio quando ele desligou falhou,
 * e a sexta que passou sem backup e feita agora.
 */
export async function conferirAoLigar() {
  await query("UPDATE backup_site SET situacao = 'falhou', fim = now(), erro = 'O servidor desligou no meio.' WHERE situacao = 'fazendo'")
  const { rows } = await query("SELECT max(inicio) AS ultimo FROM backup_site WHERE situacao = 'pronto'")
  if (rows[0].ultimo && rows[0].ultimo >= ultimaSexta()) return false
  const backup = await comecarBackup({ origem: 'automatico' })
  return backup ? backup.pronto : false
}
