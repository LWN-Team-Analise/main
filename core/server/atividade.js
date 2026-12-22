/**
 * O HISTORICO — um registro so para o sistema inteiro.
 *
 * Toda rota que muda alguma coisa chama `registrarAtividade` depois de
 * dar certo. E um lugar so, com um formato so: o Historico da pagina
 * inicial nao precisa saber de onde cada linha veio.
 *
 *   await registrarAtividade(req, {
 *     acao: 'obra.criada',          // o que aconteceu (chave)
 *     categoria: 'obra',            // o assunto: cor e agrupamento na tela
 *     entidade: ['obra', id],       // o que foi mexido
 *     descricao: 'Nova obra criada',
 *     detalhes: { obra: 'PT-2026-031', cliente: 'Hospital ABC' },
 *   })
 *
 * QUEM fez sai do token (req.dono), nunca do corpo do pedido.
 *
 * Ele NUNCA derruba a acao: se gravar o historico falhar (banco sem a
 * tabela, por exemplo), a obra continua criada e o erro vai so para o
 * log. Perder uma linha de historico e ruim; recusar a acao por causa
 * dela seria pior.
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import { query } from './db.js'
import { logger } from './logger.js'
import { descreverPedido } from '../src/domain/historico.js'

/* ------------------------------------------------------------
   O PEDIDO EM ANDAMENTO

   Cada pedido a API corre dentro de um "contexto" (historicoDoPedido,
   logo na entrada de server/app.js). Quando a rota registra a propria
   atividade, o contexto fica sabendo; no fim, a alteracao que ninguem
   registrou ganha uma linha generica (o nome sai de
   src/domain/historico.js). Assim o historico de cada pessoa tem TUDO o
   que ela mudou no site, sem a mesma acao aparecer duas vezes.

   O que foi feito sem internet (o app guarda e manda depois, com o OK da
   pessoa) chega com o cabecalho X-Feito-Sem-Internet: a hora em que foi
   feito. Ela vai junto nos detalhes, nas duas linhas.
   ------------------------------------------------------------ */
const contexto = new AsyncLocalStorage()

const MUDAM = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/** A hora em que foi feito sem internet, se veio e e de verdade (ate 60 dias). */
function feitoSemInternet(req) {
  const valor = String(req.headers['x-feito-sem-internet'] ?? '').trim()
  if (!valor) return null
  const quando = new Date(valor)
  const agora = Date.now()
  if (Number.isNaN(quando.getTime()) || quando.getTime() > agora + 5 * 60_000 || quando.getTime() < agora - 60 * 86_400_000) return null
  return quando.toISOString()
}

/** O middleware: abre o contexto e, no fim, registra o que ficou sem registro. */
export function historicoDoPedido(req, res, next) {
  if (!MUDAM.has(req.method)) return next()
  const estado = { req, registrou: false, semInternet: feitoSemInternet(req) }
  res.on('finish', () => {
    if (estado.registrou || res.statusCode < 200 || res.statusCode >= 300) return
    const usuarioId = req.dono?.sub
    if (!usuarioId) return
    const pedido = descreverPedido(req.method, req.originalUrl)
    if (!pedido || pedido.soLeitura) return
    gravar(usuarioId, {
      acao: `site.${req.method.toLowerCase()}`,
      categoria: pedido.categoria,
      entidade: pedido.entidade,
      descricao: pedido.descricao,
      detalhes: { feito_sem_internet: estado.semInternet },
    })
  })
  return contexto.run(estado, next)
}

/** Tira os vazios: detalhe sem valor nao vira "undefined" na tela. */
function limpar(detalhes) {
  return Object.fromEntries(
    Object.entries(detalhes ?? {}).filter(
      ([, valor]) => valor !== undefined && valor !== null && valor !== '',
    ),
  )
}

export async function registrarAtividade(reqOuUsuarioId, { acao, categoria, entidade, descricao, detalhes }) {
  const usuarioId =
    typeof reqOuUsuarioId === 'object' ? reqOuUsuarioId?.dono?.sub : reqOuUsuarioId
  if (!usuarioId || !acao || !descricao) return

  /* a rota contou o que a pessoa fez: o fim do pedido nao repete */
  const estado = contexto.getStore()
  let extra = null
  if (estado && String(estado.req.dono?.sub ?? '') === String(usuarioId)) {
    estado.registrou = true
    if (estado.semInternet) extra = { feito_sem_internet: estado.semInternet }
  }
  await gravar(usuarioId, { acao, categoria, entidade, descricao, detalhes: extra ? { ...detalhes, ...extra } : detalhes })
}

async function gravar(usuarioId, { acao, categoria, entidade, descricao, detalhes }) {
  const [entidadeTipo, entidadeId] = entidade ?? []
  try {
    await query(
      `INSERT INTO atividade (usuario_id, acao, categoria, entidade_tipo, entidade_id, descricao, detalhes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        usuarioId,
        String(acao).slice(0, 60),
        categoria ?? String(acao).split('.')[0],
        entidadeTipo ?? null,
        entidadeId === undefined || entidadeId === null ? null : String(entidadeId),
        String(descricao).slice(0, 300),
        JSON.stringify(limpar(detalhes)),
      ],
    )
  } catch (erro) {
    /* 42P01 = a tabela ainda nao existe (falta db/atualizacao-9.sql.txt) */
    logger.warn('atividade', `historico nao gravado (${acao}): ${erro.message}`)
  }
}

/**
 * "Obra PT-2026-031 — Hospital ABC": o nome da obra do jeito que o
 * sistema escreve em todo lugar. Uma consulta so, que o historico usa
 * para gravar a foto do momento.
 */
export async function descreverObra(obraId) {
  try {
    const { rows } = await query(
      `SELECT o.proposta, c.nome AS cliente
         FROM obra o LEFT JOIN cliente c ON c.id = o.cliente_id
        WHERE o.id = $1`,
      [obraId],
    )
    return { obra: rows[0]?.proposta || null, cliente: rows[0]?.cliente || null }
  } catch {
    return { obra: null, cliente: null }
  }
}
