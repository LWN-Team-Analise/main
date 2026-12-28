import { query } from './db.js'
import { Recusa, hojeNoBrasil } from './rota.js'
import { concluir, pessoasComPermissao } from './notificacoes.js'
import { avisarPessoas, linkDoSite } from './avisosSetor.js'
import { logger } from './logger.js'
import { JANELA_DIAS, comUnidade, preverEstoque, situacaoDoEstoque } from '../src/domain/insumos.js'

/* ============================================================
   O ESTOQUE DE INSUMOS (atualizacao 94) — ler os itens com o saldo e a
   previsao, gravar um movimento e avisar a reposicao. As rotas ficam em
   routes/estoque.js; a entrega de um pedido, em routes/insumos.js.
   ============================================================ */

/** O nome de uma obra `o` (com o cliente `cl`), como as telas a chamam. */
export const NOME_DA_OBRA = "concat_ws(' - ', cl.nome, nullif(o.proposta, ''))"

export const TELA_DO_ESTOQUE = '/app/insumos/pedidos?ver=estoque'

const dias = (de, ate) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000)

/** Os itens do catalogo com os numeros de cada um. `id`: so ele. */
export async function lerItens(id = null) {
  const hoje = hojeNoBrasil()
  const { rows } = await query(
    `SELECT i.id, i.nome, i.unidade, i.categoria, i.minimo, i.reposicao_dias, i.ativo,
            coalesce(m.estoque, 0)::int AS estoque, coalesce(m.adquirido, 0)::int AS adquirido,
            coalesce(m.consumido, 0)::int AS consumido, coalesce(m.perdido, 0)::int AS perdido,
            coalesce(m.na_janela, 0)::int AS na_janela, coalesce(m.saidas, 0)::int AS saidas,
            to_char(m.primeiro, 'YYYY-MM-DD') AS primeiro, to_char(m.ultima_entrada, 'YYYY-MM-DD') AS ultima_entrada,
            coalesce(p.a_entregar, 0)::int AS a_entregar
       FROM insumo_item i
       LEFT JOIN LATERAL (
         SELECT sum(delta) AS estoque,
                sum(delta) FILTER (WHERE tipo = 'entrada') AS adquirido,
                -sum(delta) FILTER (WHERE tipo = 'saida') AS consumido,
                -sum(delta) FILTER (WHERE tipo IN ('perda', 'descarte')) AS perdido,
                -sum(delta) FILTER (WHERE tipo = 'saida' AND dia > $2::date - ${JANELA_DIAS}) AS na_janela,
                count(*) FILTER (WHERE tipo = 'saida' AND dia > $2::date - ${JANELA_DIAS}) AS saidas,
                min(dia) AS primeiro,
                max(dia) FILTER (WHERE tipo = 'entrada') AS ultima_entrada
           FROM insumo_movimento WHERE item_id = i.id) m ON true
       LEFT JOIN LATERAL (
         SELECT sum(quantidade) AS a_entregar FROM insumo_pedido
          WHERE item_id = i.id AND entregue_em IS NULL AND situacao <> 'recusado') p ON true
      WHERE $1::bigint IS NULL OR i.id = $1
      ORDER BY i.ativo DESC, lower(i.nome)`,
    [id, hoje],
  )
  return rows.map((l) => {
    const base = {
      id: String(l.id),
      nome: l.nome,
      unidade: l.unidade,
      categoria: l.categoria ?? '',
      minimo: l.minimo,
      reposicaoDias: l.reposicao_dias,
      ativo: l.ativo,
      estoque: l.estoque,
      adquirido: l.adquirido,
      consumido: l.consumido,
      perdido: l.perdido,
      aEntregar: l.a_entregar,
      ultimaEntrada: l.ultima_entrada,
    }
    const previsao = preverEstoque({
      ...base,
      consumido: l.na_janela,
      saidas: l.saidas,
      diasDeHistorico: l.primeiro ? dias(l.primeiro, hoje) : 0,
    })
    const acaba =
      previsao.diasRestantes === null
        ? null
        : new Date(Date.parse(`${hoje}T12:00:00Z`) + previsao.diasRestantes * 86400000).toISOString().slice(0, 10)
    return { ...base, ...previsao, acabaEm: acaba }
  })
}

/**
 * Grava um movimento dentro da transacao `db`. `delta` ja vem com o sinal;
 * em `contado` (o ajuste), a conta e com o estoque desta hora. O item fica
 * travado ate o fim: duas saidas juntas nao tiram o que nao ha.
 * `pessoaId` traz o nome e o setor dela como sao hoje.
 */
export async function movimentar(db, { itemId, tipo, delta = null, contado = null, dia = null, pedidoId = null, pessoaId = null, setor = null, obraId = null, justificativa = null, quem }) {
  const { rows: itens } = await db.query('SELECT nome, unidade, ativo FROM insumo_item WHERE id = $1 FOR UPDATE', [itemId])
  const item = itens[0]
  if (!item) throw new Recusa(404, 'Item não encontrado no estoque.')
  if (!item.ativo) throw new Recusa(400, `${item.nome} está desativado no estoque.`)
  const { rows: soma } = await db.query('SELECT coalesce(sum(delta), 0)::int AS n FROM insumo_movimento WHERE item_id = $1', [itemId])
  const mudanca = contado === null ? delta : contado - soma[0].n
  if (mudanca === 0) throw new Recusa(400, `O estoque já é ${comUnidade(soma[0].n, item.unidade)}: não há o que ajustar.`)
  if (soma[0].n + mudanca < 0) {
    throw new Recusa(
      409,
      soma[0].n === 0
        ? `Não há ${item.nome} em estoque. Lance a entrada antes.`
        : `Só há ${comUnidade(soma[0].n, item.unidade)} de ${item.nome} em estoque. Confira a quantidade ou lance a entrada antes.`,
    )
  }
  const { rows } = await db.query(
    `INSERT INTO insumo_movimento (item_id, tipo, delta, dia, pedido_id, pessoa_id, pessoa_nome, setor, obra_id, justificativa, feito_por, feito_por_nome)
     SELECT $1, $2, $3, coalesce($4::date, $11::date), $5, p.id, p.name, coalesce(c.nome, $7), $8, $9, q.id, q.name
       FROM (SELECT 1) x
       LEFT JOIN usuario p ON p.id = $6
       LEFT JOIN cargo c ON c.id = p.cargo_id
       LEFT JOIN usuario q ON q.id = $10
     RETURNING id`,
    [itemId, tipo, mudanca, dia, pedidoId, pessoaId, setor, obraId, justificativa, quem, hojeNoBrasil()],
  )
  return { id: String(rows[0].id), item: item.nome, unidade: item.unidade, delta: mudanca, estoque: soma[0].n + mudanca }
}

/**
 * O aviso de reposicao do item acompanha a situacao: nasce quando ela sai do
 * normal, renasce quando piora ou melhora, e se conclui quando volta ao
 * normal. Chamar de novo sem nada ter mudado nao avisa ninguem.
 */
export async function acertarReposicao(itemId = null) {
  try {
    const itens = await lerItens(itemId)
    const { rows } = await query(
      `SELECT DISTINCT ON (chave) chave, detalhes ->> 'situacao' AS situacao
         FROM notificacao WHERE chave LIKE 'insumo_estoque:%' AND concluida_em IS NULL ORDER BY chave, criada_em DESC`,
    )
    const avisada = new Map(rows.map((l) => [l.chave, l.situacao]))
    let alvos = null
    let avisos = 0
    for (const item of itens) {
      const chave = `insumo_estoque:${item.id}`
      if (!item.ativo || item.situacao === 'normal') {
        if (avisada.has(chave)) await concluir(chave)
        continue
      }
      if (avisada.get(chave) === item.situacao) continue
      alvos ??= await pessoasComPermissao('gerenciar_insumos')
      const titulo = `${item.nome}: ${situacaoDoEstoque(item.situacao).rotulo.toLowerCase()} no estoque`
      const corpo = [
        `${comUnidade(item.estoque, item.unidade)} em estoque, mínimo de ${item.minimo}`,
        item.diasRestantes !== null && item.estoque > 0 ? `deve acabar em ${item.diasRestantes} dias` : null,
        item.sugestao ? `repor ${comUnidade(item.sugestao, item.unidade)}` : null,
      ]
        .filter(Boolean)
        .join('; ')
      await avisarPessoas('aviso_insumo_estoque', alvos, {
        sino: { tipo: 'insumo_estoque', chave, titulo, corpo: `${corpo}.`, url: TELA_DO_ESTOQUE, detalhes: { itemId: item.id, situacao: item.situacao } },
        mensagem: { titulo, linhas: [`${corpo}.`], link: linkDoSite(`/core${TELA_DO_ESTOQUE}`), rotuloLink: 'Abrir o estoque' },
      })
      avisos += 1
    }
    return avisos
  } catch (erro) {
    logger.error('estoque/reposicao', erro.message)
    return 0
  }
}
