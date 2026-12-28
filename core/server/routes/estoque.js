import crypto from 'node:crypto'
import { Router } from 'express'
import { emTransacao, query } from '../db.js'
import { exige, exigeSessao } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { concluir } from '../notificacoes.js'
import { Recusa, hojeNoBrasil, idDaRota, lerData, lerOpcao, lerTexto, rota } from '../rota.js'
import { NOME_DA_OBRA, acertarReposicao, lerItens, movimentar } from '../estoque.js'
import { LIMITES_INSUMO, PEDEM_JUSTIFICATIVA, TIPOS_MOVIMENTO } from '../../src/domain/insumos.js'

/* ============================================================
   /api/insumos/estoque — o estoque de insumos (atualizacao 94)

     GET    /catalogo     { itens: [{ id, nome, unidade }] } — para quem pede
                          (`ver_insumos`), sem os numeros
     GET    /             { itens } — o saldo, o consumo e a previsao
     POST   /itens        { nome, unidade, categoria, minimo, reposicaoDias,
                          inicial? } — o estoque inicial entra como ajuste
     PATCH  /itens/:id    os mesmos campos, e `ativo`
     DELETE /itens/:id    so o que nunca teve movimento
     GET    /movimentos   ?de&ate&item&tipo — { movimentos }, os mais novos
     POST   /movimentos   { itemId, tipo, quantidade, dia?, pessoaId?, setor?,
                          obraId?, justificativa? }; no ajuste, `quantidade` e
                          o estoque contado
     GET    /consumo      ?de&ate — { linhas }: as saidas somadas por item,
                          pessoa, setor e obra
     GET    /cron         a tarefa do dia (CRON_SECRET): a previsao anda com
                          os dias, mesmo sem movimento

   Todas, menos o catalogo e o cron, sao de `gerenciar_insumos`. Movimento
   nao se apaga: o erro se corrige com um ajuste, e o historico fica (so a
   entrega desfeita, em routes/insumos.js, leva a saida dela junto).
   ============================================================ */

const router = Router()
const GERENCIAR = 'gerenciar_insumos'
/* o teto de uma leitura do historico */
const LIMITE = 2000

function lerInteiro(valor, rotulo, { minimo = 0, maximo = LIMITES_INSUMO.quantidade, padrao } = {}) {
  if ((valor === '' || valor === null || valor === undefined) && padrao !== undefined) return padrao
  const n = Number(valor)
  if (!Number.isInteger(n) || n < minimo || n > maximo) throw new Recusa(400, `${rotulo}: de ${minimo} a ${maximo.toLocaleString('pt-BR')}.`)
  return n
}

function lerId(valor) {
  const texto = String(valor ?? '').trim()
  if (!texto) return null
  if (!/^\d{1,15}$/.test(texto)) throw new Recusa(400, 'Um dos itens escolhidos não existe mais. Atualize a página.')
  return texto
}

const lerItem = (corpo) => ({
  nome: lerTexto(corpo?.nome, 'nome do item', LIMITES_INSUMO.nome, { obrigatorio: true }),
  unidade: lerTexto(corpo?.unidade, 'unidade', LIMITES_INSUMO.unidade) ?? 'unidade',
  categoria: lerTexto(corpo?.categoria, 'categoria', LIMITES_INSUMO.categoria),
  minimo: lerInteiro(corpo?.minimo, 'Estoque mínimo', { padrao: 0 }),
  reposicao_dias: lerInteiro(corpo?.reposicaoDias, 'Prazo da reposição', { maximo: LIMITES_INSUMO.reposicao, padrao: 7 }),
})

/** O nome repetido vira um recado, e nao um erro. */
const semRepetir = (fazer) =>
  fazer().catch((erro) => {
    if (erro.code === '23505') throw new Recusa(409, 'Já existe um item com esse nome no estoque.')
    throw erro
  })

const periodo = (req) => {
  const ate = lerData(req.query.ate, 'até') ?? hojeNoBrasil()
  const de = lerData(req.query.de, 'de') ?? `${ate.slice(0, 7)}-01`
  if (de > ate) throw new Recusa(400, 'A data inicial vem depois da final.')
  return [de, ate]
}

router.get('/catalogo', exigeSessao, exige('ver_insumos'), rota('estoque/catalogo', async (_req, res) => {
  const { rows } = await query('SELECT id, nome, unidade FROM insumo_item WHERE ativo ORDER BY lower(nome)').catch((erro) => {
    /* sem a tabela ainda: pedir continua como era */
    if (erro.code === '42P01') return { rows: [] }
    throw erro
  })
  return res.json({ itens: rows.map((l) => ({ id: String(l.id), nome: l.nome, unidade: l.unidade })) })
}))

router.get('/', exigeSessao, exige(GERENCIAR), rota('estoque/listar', async (_req, res) => res.json({ itens: await lerItens() })))

router.post('/itens', exigeSessao, exige(GERENCIAR), rota('estoque/criar', async (req, res) => {
  const campos = lerItem(req.body)
  const inicial = lerInteiro(req.body?.inicial, 'Estoque de agora', { padrao: 0 })
  const id = await semRepetir(() =>
    emTransacao(async (db) => {
      const { rows } = await db.query(
        `INSERT INTO insumo_item (nome, unidade, categoria, minimo, reposicao_dias, criado_por)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [...Object.values(campos), req.dono.sub],
      )
      if (inicial > 0) {
        await movimentar(db, { itemId: rows[0].id, tipo: 'ajuste', delta: inicial, justificativa: 'Estoque inicial', quem: req.dono.sub })
      }
      /* os pedidos em aberto escritos com este nome passam a ser dele */
      await db.query(
        `UPDATE insumo_pedido SET item_id = $1
          WHERE item_id IS NULL AND entregue_em IS NULL AND lower(btrim(item)) = lower(btrim($2))`,
        [rows[0].id, campos.nome],
      )
      return rows[0].id
    }),
  )
  await registrarAtividade(req, {
    acao: 'insumos.item_criado',
    categoria: 'insumos',
    entidade: ['insumo_item', id],
    descricao: 'Item cadastrado no estoque',
    detalhes: { item: campos.nome, estoque: inicial },
  })
  await acertarReposicao(id)
  return res.status(201).json({ item: (await lerItens(id))[0] })
}))

router.patch('/itens/:id', exigeSessao, exige(GERENCIAR), rota('estoque/editar', async (req, res) => {
  const id = idDaRota(req)
  const campos = lerItem(req.body)
  const { rowCount } = await semRepetir(() =>
    query(
      `UPDATE insumo_item SET nome = $2, unidade = $3, categoria = $4, minimo = $5, reposicao_dias = $6, ativo = $7, atualizado_em = now()
        WHERE id = $1`,
      [id, ...Object.values(campos), req.body?.ativo !== false],
    ),
  )
  if (!rowCount) throw new Recusa(404, 'Item não encontrado no estoque.')
  await registrarAtividade(req, {
    acao: 'insumos.item_editado',
    categoria: 'insumos',
    entidade: ['insumo_item', id],
    descricao: 'Item do estoque editado',
    detalhes: { item: campos.nome },
  })
  await acertarReposicao(id)
  return res.json({ item: (await lerItens(id))[0] })
}))

router.delete('/itens/:id', exigeSessao, exige(GERENCIAR), rota('estoque/excluir', async (req, res) => {
  const id = idDaRota(req)
  const { rows } = await query(
    `DELETE FROM insumo_item WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM insumo_movimento WHERE item_id = $1) RETURNING nome`,
    [id],
  )
  if (!rows[0]) throw new Recusa(409, 'Este item já teve movimento, e o histórico fica. Desative em vez de excluir.')
  await concluir(`insumo_estoque:${id}`)
  await registrarAtividade(req, {
    acao: 'insumos.item_excluido',
    categoria: 'insumos',
    entidade: ['insumo_item', id],
    descricao: 'Item do estoque excluído',
    detalhes: { item: rows[0].nome },
  })
  return res.json({ ok: true })
}))

router.get('/movimentos', exigeSessao, exige(GERENCIAR), rota('estoque/movimentos', async (req, res) => {
  const [de, ate] = periodo(req)
  const tipo = req.query.tipo ? lerOpcao(req.query.tipo, TIPOS_MOVIMENTO, 'tipo') : null
  const { rows } = await query(
    `SELECT m.id, m.item_id, i.nome AS item, i.unidade, m.tipo, m.delta, to_char(m.dia, 'YYYY-MM-DD') AS dia,
            m.pessoa_id, m.pessoa_nome, m.setor, m.obra_id, ${NOME_DA_OBRA} AS obra, m.pedido_id, m.justificativa,
            m.feito_por_nome, m.criado_em
       FROM insumo_movimento m
       JOIN insumo_item i ON i.id = m.item_id
       LEFT JOIN obra o ON o.id = m.obra_id
       LEFT JOIN cliente cl ON cl.id = o.cliente_id
      WHERE m.dia BETWEEN $1 AND $2 AND ($3::bigint IS NULL OR m.item_id = $3) AND ($4::text IS NULL OR m.tipo = $4)
      ORDER BY m.dia DESC, m.id DESC
      LIMIT ${LIMITE}`,
    [de, ate, lerId(req.query.item), tipo],
  )
  return res.json({
    cortado: rows.length === LIMITE,
    movimentos: rows.map((l) => ({
      id: String(l.id),
      itemId: String(l.item_id),
      item: l.item,
      unidade: l.unidade,
      tipo: l.tipo,
      delta: l.delta,
      dia: l.dia,
      pessoa: l.pessoa_nome ?? '',
      setor: l.setor ?? '',
      obra: l.obra ?? '',
      doPedido: l.pedido_id !== null,
      justificativa: l.justificativa ?? '',
      feitoPor: l.feito_por_nome ?? '',
      criadoEm: l.criado_em,
    })),
  })
}))

router.post('/movimentos', exigeSessao, exige(GERENCIAR), rota('estoque/movimentar', async (req, res) => {
  const tipo = lerOpcao(req.body?.tipo, TIPOS_MOVIMENTO, 'tipo')
  const ajuste = tipo === 'ajuste'
  const saida = tipo === 'saida'
  const itemId = lerId(req.body?.itemId)
  if (!itemId) throw new Recusa(400, 'Escolha o item.')
  const n = lerInteiro(req.body?.quantidade, ajuste ? 'Estoque contado' : 'Quantidade', { minimo: ajuste ? 0 : 1 })
  const dia = lerData(req.body?.dia, 'dia')
  if (dia && dia > hojeNoBrasil()) throw new Recusa(400, 'O dia não pode ser no futuro.')
  const justificativa = lerTexto(req.body?.justificativa, PEDEM_JUSTIFICATIVA.includes(tipo) ? 'justificativa' : 'observação', LIMITES_INSUMO.texto, {
    obrigatorio: PEDEM_JUSTIFICATIVA.includes(tipo),
  })
  const feito = await emTransacao((db) =>
    movimentar(db, {
      itemId,
      tipo,
      delta: ajuste ? null : tipo === 'entrada' ? n : -n,
      contado: ajuste ? n : null,
      /* o ajuste e a contagem de agora */
      dia: ajuste ? null : dia,
      pessoaId: saida ? lerId(req.body?.pessoaId) : null,
      setor: saida ? lerTexto(req.body?.setor, 'setor', 120) : null,
      obraId: saida ? lerId(req.body?.obraId) : null,
      justificativa,
      quem: req.dono.sub,
    }),
  )
  await registrarAtividade(req, {
    acao: `insumos.estoque_${tipo}`,
    categoria: 'insumos',
    entidade: ['insumo_movimento', feito.id],
    descricao: `Estoque: ${TIPOS_MOVIMENTO.find((t) => t.id === tipo).rotulo.toLowerCase()}`,
    detalhes: { item: feito.item, quantidade: feito.delta, estoque: feito.estoque, ...(justificativa ? { justificativa } : {}) },
  })
  await acertarReposicao(itemId)
  return res.status(201).json({ item: (await lerItens(itemId))[0] })
}))

router.get('/consumo', exigeSessao, exige(GERENCIAR), rota('estoque/consumo', async (req, res) => {
  const { rows } = await query(
    `SELECT i.nome AS item, i.unidade, coalesce(m.pessoa_nome, '') AS pessoa, coalesce(m.setor, '') AS setor,
            ${NOME_DA_OBRA} AS obra, -sum(m.delta)::int AS quantidade, count(*)::int AS saidas
       FROM insumo_movimento m
       JOIN insumo_item i ON i.id = m.item_id
       LEFT JOIN obra o ON o.id = m.obra_id
       LEFT JOIN cliente cl ON cl.id = o.cliente_id
      WHERE m.tipo = 'saida' AND m.dia BETWEEN $1 AND $2
      GROUP BY 1, 2, 3, 4, 5
      ORDER BY quantidade DESC`,
    periodo(req),
  )
  return res.json({ linhas: rows })
}))

router.get('/cron', rota('estoque/cron', async (req, res) => {
  const segredo = process.env.CRON_SECRET
  const resumo = (t) => crypto.createHash('sha256').update(String(t ?? '')).digest()
  if (!segredo || !crypto.timingSafeEqual(resumo(req.headers.authorization), resumo(`Bearer ${segredo}`))) {
    throw new Recusa(401, 'Sem permissão.')
  }
  return res.json({ avisos: await acertarReposicao() })
}))

export default router
