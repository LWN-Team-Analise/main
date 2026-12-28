import { Router } from 'express'
import { emTransacao, query } from '../db.js'
import { cargoPode, exige, exigeSessao, tratar } from '../sessao.js'
import { Recusa, idDaRota, rota } from '../rota.js'
import { NOME_DA_OBRA, acertarReposicao, movimentar } from '../estoque.js'
import { registrarAtividade } from '../atividade.js'
import { concluir, pessoasComPermissao } from '../notificacoes.js'
import { avisarPessoas, avisarSetores, linkDoSite } from '../avisosSetor.js'

/* ============================================================
   /api/insumos — os pedidos de insumos (db/atualizacao-57.sql.txt)

     GET    /?todos=1    { pedidos } — os proprios; com `todos`, os de
                         todo mundo (`gerenciar_insumos`). Os pendentes
                         primeiro, depois os mais novos
     POST   /            { itens: [{ item, quantidade? }], observacao?, obraId? } — um
                         envio com varios itens: cada item vira um pedido
                         (aprovado ou reprovado a parte), todos com a mesma
                         observacao. O formato antigo, { item, quantidade? },
                         continua valendo. Devolve { pedidos, pedido }
     PATCH  /:id         { situacao, resposta? } — atendido, recusado (com
                         o motivo) ou de volta a pendente
                         (`gerenciar_insumos`)
     POST   /:id/entrega { itemId, quantidade } — entregou: so aqui o
                         estoque baixa (atualizacao 94). `itemId` nulo e o
                         que nao se controla no estoque
     DELETE /:id/entrega desfaz: a saida sai do estoque e o pedido volta a
                         "Falta entregar" (as duas: `gerenciar_insumos`)
     DELETE /:id         cancela o PROPRIO pedido enquanto esta pendente;
                         com `gerenciar_insumos`, exclui qualquer pedido,
                         em qualquer situacao

   Pedir e acompanhar e `ver_insumos` (Seu espaco > Pedir insumos);
   aprovar e reprovar e `gerenciar_insumos` (Area admin > Insumos). No
   banco a situacao continua 'atendido' e 'recusado'; a tela diz
   "Aprovado" e "Reprovado". O item escrito com o nome de um do estoque
   (routes/estoque.js) ja nasce ligado a ele.
   ============================================================ */

const router = Router()

const VER = 'ver_insumos'
const GERENCIAR = 'gerenciar_insumos'

const ITEM_MAXIMO = 120
const TEXTO_MAXIMO = 500
const QUANTIDADE_MAXIMA = 9999
/* quantos itens cabem num envio */
const ITENS_POR_ENVIO = 30
/* o teto de uma resposta, para a lista nao crescer sem fim */
const LIMITE = 500
const SITUACOES = ['pendente', 'atendido', 'recusado']
/* como a tela chama cada resposta (o historico usa a mesma palavra) */
const PALAVRA = { atendido: 'aprovado', recusado: 'reprovado' }

const texto = (valor) => String(valor ?? '').trim()
const idValido = (valor) => /^\d{1,15}$/.test(String(valor ?? ''))

const CAMPOS = `p.id, p.usuario_id, quem.name AS usuario_nome, p.item, p.quantidade, p.observacao,
                p.situacao, p.resposta, resp.name AS respondido_por_nome, p.respondido_em, p.criado_em,
                p.item_id, p.obra_id, ${NOME_DA_OBRA} AS obra, p.entregue_em, ent.name AS entregue_por_nome,
                -(SELECT m.delta FROM insumo_movimento m WHERE m.pedido_id = p.id) AS entregue`

const DE = `FROM insumo_pedido p
            JOIN usuario quem      ON quem.id = p.usuario_id
            LEFT JOIN usuario resp ON resp.id = p.respondido_por
            LEFT JOIN usuario ent  ON ent.id = p.entregue_por
            LEFT JOIN obra o       ON o.id = p.obra_id
            LEFT JOIN cliente cl   ON cl.id = o.cliente_id`

function paraPedido(l) {
  return {
    id: String(l.id),
    usuarioId: String(l.usuario_id),
    usuarioNome: l.usuario_nome ?? '',
    item: l.item,
    quantidade: l.quantidade,
    observacao: l.observacao ?? '',
    situacao: l.situacao,
    resposta: l.resposta ?? '',
    respondidoPorNome: l.respondido_por_nome ?? null,
    respondidoEm: l.respondido_em ?? null,
    criadoEm: l.criado_em,
    itemId: l.item_id === null ? null : String(l.item_id),
    obraId: l.obra_id === null ? null : String(l.obra_id),
    obra: l.obra ?? '',
    entregueEm: l.entregue_em ?? null,
    entreguePorNome: l.entregue_por_nome ?? null,
    /* quanto saiu do estoque; null no que nao se controla */
    entregue: l.entregue ?? null,
  }
}

/** O pedido no sino de quem aprova e reprova: fica ate a decisao. */
const sinoDoPedido = (pedido) => ({
  tipo: 'insumo_pedido',
  chave: `insumo_pedido:${pedido.id}`,
  titulo: `Pedido de insumo de ${pedido.usuarioNome}`,
  corpo: `${itemComQuantidade(pedido)} — esperando aprovação.`,
  url: '/app/insumos/pedidos',
  detalhes: { pedidoId: pedido.id, situacao: 'pendente' },
})

/**
 * O envio, ja conferido: { itens: [{ item, quantidade }], observacao } — ou
 * { erro, campo, indice } (o indice diz qual linha do formulario errou).
 */
function lerEnvio(corpo) {
  const observacao = texto(corpo?.observacao)
  const brutos = Array.isArray(corpo?.itens) ? corpo.itens : [{ item: corpo?.item, quantidade: corpo?.quantidade }]
  /* a linha deixada em branco no formulario nao conta (o indice continua o
     da linha na tela, para o erro cair no lugar certo) */
  const linhas = brutos.map((linha, indice) => ({ linha, indice })).filter(({ linha }) => texto(linha?.item))

  if (linhas.length === 0) return { erro: 'Diga o que você precisa.', campo: 'item', indice: 0 }
  if (linhas.length > ITENS_POR_ENVIO) {
    return { erro: `Um envio vai até ${ITENS_POR_ENVIO} itens.`, campo: 'item' }
  }
  const itens = []
  for (const { linha, indice } of linhas) {
    const item = texto(linha?.item)
    const quantidade = Number(linha?.quantidade ?? 1)
    if (item.length > ITEM_MAXIMO) return { erro: `O item vai até ${ITEM_MAXIMO} caracteres.`, campo: 'item', indice }
    if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > QUANTIDADE_MAXIMA) {
      return { erro: `A quantidade vai de 1 a ${QUANTIDADE_MAXIMA}.`, campo: 'quantidade', indice }
    }
    itens.push({ item, quantidade })
  }
  if (observacao.length > TEXTO_MAXIMO) {
    return { erro: `A observação vai até ${TEXTO_MAXIMO} caracteres.`, campo: 'observacao' }
  }
  const obraId = texto(corpo?.obraId)
  if (obraId && !idValido(obraId)) return { erro: 'Escolha a obra de novo.' }
  return { itens, observacao: observacao || null, obraId: obraId || null }
}

/** "Luvas (2 un.)" */
const itemComQuantidade = (p) => `${p.item}${p.quantidade > 1 ? ` (${p.quantidade} un.)` : ''}`

function falhou(erro, res, onde) {
  if (erro.code === '42P01' || erro.code === '42703') {
    return res.status(503).json({
      erro: 'Esta tela ainda está sendo ativada no banco. Tente de novo em alguns minutos.',
    })
  }
  return tratar(erro, res, onde)
}

async function lerUm(id) {
  const { rows } = await query(`SELECT ${CAMPOS} ${DE} WHERE p.id = $1`, [id])
  return rows[0] ? paraPedido(rows[0]) : null
}

router.get('/', exigeSessao, exige(VER), async (req, res) => {
  const todos = req.query.todos === '1'
  if (todos && !cargoPode(req.cargo, GERENCIAR)) {
    return res.status(403).json({ erro: 'Seu setor não tem permissão para ver os pedidos de todos.' })
  }
  try {
    const { rows } = await query(
      `SELECT ${CAMPOS} ${DE}
        ${todos ? '' : 'WHERE p.usuario_id = $1'}
        ORDER BY (p.situacao = 'pendente') DESC, p.criado_em DESC, p.id DESC
        LIMIT ${LIMITE}`,
      todos ? [] : [req.dono.sub],
    )
    return res.json({ pedidos: rows.map(paraPedido) })
  } catch (erro) {
    return falhou(erro, res, 'insumos/listar')
  }
})

router.post('/', exigeSessao, exige(VER), async (req, res) => {
  const envio = lerEnvio(req.body)
  if (envio.erro) return res.status(400).json(envio)
  try {
    /* os itens do envio entram juntos: ou todos, ou nenhum */
    const ids = await emTransacao(async (db) => {
      const { rows } = await db.query(
        `INSERT INTO insumo_pedido (usuario_id, item, quantidade, observacao, obra_id, item_id)
         SELECT $1, i.item, i.quantidade, $4, $5, e.id
           FROM unnest($2::text[], $3::int[]) WITH ORDINALITY AS i(item, quantidade, ordem)
           LEFT JOIN insumo_item e ON e.ativo AND lower(btrim(e.nome)) = lower(btrim(i.item))
          ORDER BY i.ordem
         RETURNING id`,
        [req.dono.sub, envio.itens.map((i) => i.item), envio.itens.map((i) => i.quantidade), envio.observacao, envio.obraId],
      )
      return rows.map((l) => l.id)
    })
    const { rows: lidos } = await query(`SELECT ${CAMPOS} ${DE} WHERE p.id = ANY($1::bigint[]) ORDER BY p.id`, [ids])
    const pedidos = lidos.map(paraPedido)

    for (const pedido of pedidos) {
      await registrarAtividade(req, {
        acao: 'insumos.pedido_criado',
        categoria: 'insumos',
        entidade: ['insumo_pedido', pedido.id],
        descricao: 'Pedido de insumo enviado',
        detalhes: { item: pedido.item, quantidade: pedido.quantidade, ...(pedidos.length > 1 ? { envio: `${pedidos.length} itens` } : {}) },
      })
    }

    /* o selo de quem aprova e reprova acende ate a decisao: um por item,
       porque cada item e aprovado (ou reprovado) a parte */
    const alvos = await pessoasComPermissao(GERENCIAR)
    const exceto = req.dono.sub
    let noSino = []
    for (const pedido of pedidos) {
      noSino = (await avisarPessoas('aviso_insumo_decidir', alvos, { sino: sinoDoPedido(pedido) }, { exceto })).site
    }

    /* e uma mensagem so, com todos os itens do envio: a quem decide e a quem
       tem aviso_insumo_pedido (sem repetir no canal em que ja recebeu) */
    const quem = pedidos[0]?.usuarioNome || 'Alguém'
    const mensagem = {
      titulo: pedidos.length > 1 ? `Pedido de insumos (${pedidos.length} itens)` : 'Pedido de insumo',
      linhas: [
        `**${quem}** pediu ${pedidos.length > 1 ? 'estes insumos' : 'este insumo'}:`,
        pedidos.map((p) => `- ${p.item} — **${p.quantidade} ${p.quantidade === 1 ? 'unidade' : 'unidades'}**`).join('\n'),
        envio.observacao ? `Observação: ${envio.observacao}` : null,
      ],
      link: linkDoSite('/core/app/insumos/pedidos'),
      rotuloLink: 'Abrir os pedidos de insumos',
    }
    const decidem = await avisarPessoas(
      'aviso_insumo_decidir',
      alvos,
      { mensagem, canais: ['teams', 'email', 'whatsapp'] },
      { exceto },
    )
    await avisarSetores('aviso_insumo_pedido', mensagem, { exceto, tambemFora: { ...decidem, site: noSino } })

    return res.status(201).json({ pedidos, pedido: pedidos[0] ?? null })
  } catch (erro) {
    return falhou(erro, res, 'insumos/criar')
  }
})

router.patch('/:id', exigeSessao, exige(GERENCIAR), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).json({ erro: 'Pedido não encontrado.' })
  const situacao = texto(req.body?.situacao)
  const resposta = texto(req.body?.resposta)
  if (!SITUACOES.includes(situacao)) return res.status(400).json({ erro: 'Situação inválida.', campo: 'situacao' })
  if (resposta.length > TEXTO_MAXIMO) {
    return res.status(400).json({ erro: `A resposta vai até ${TEXTO_MAXIMO} caracteres.`, campo: 'resposta' })
  }
  if (situacao === 'recusado' && !resposta) {
    return res.status(400).json({ erro: 'Diga o motivo da reprovação.', campo: 'resposta' })
  }
  try {
    /* de volta a pendente, o pedido perde a resposta e quem respondeu */
    const pendente = situacao === 'pendente'
    const { rowCount } = await query(
      `UPDATE insumo_pedido
          SET situacao = $2,
              resposta = $3,
              respondido_por = $4,
              respondido_em = ${pendente ? 'NULL' : 'now()'}
        WHERE id = $1 AND entregue_em IS NULL`,
      [req.params.id, situacao, pendente ? null : resposta || null, pendente ? null : req.dono.sub],
    )
    const pedido = await lerUm(req.params.id)
    if (!pedido) return res.status(404).json({ erro: 'Pedido não encontrado.' })
    if (!rowCount) return res.status(409).json({ erro: 'Este pedido já foi entregue. Desfaça a entrega antes de mudar a resposta.' })
    await registrarAtividade(req, {
      acao: `insumos.pedido_${situacao}`,
      categoria: 'insumos',
      entidade: ['insumo_pedido', req.params.id],
      descricao: pendente ? 'Pedido de insumo reaberto' : `Pedido de insumo ${PALAVRA[situacao]}`,
      detalhes: { item: pedido.item, de: pedido.usuarioNome },
    })

    if (pendente) {
      /* reaberto: o selo de quem aprova acende de novo */
      const alvos = await pessoasComPermissao(GERENCIAR)
      await avisarPessoas('aviso_insumo_decidir', alvos, { sino: sinoDoPedido(pedido) }, { exceto: req.dono.sub })
    } else {
      /* decidido: o pedido sai do selo de quem aprova e vira recado
         para quem pediu — este e so informe */
      await concluir(`insumo_pedido:${pedido.id}`)
      const palavra = PALAVRA[situacao]
      const titulo = `Seu pedido de insumo foi ${palavra}`
      const corpo = `${pedido.item}${pedido.resposta ? ` — ${pedido.resposta}` : ''}`
      await avisarPessoas(
        'aviso_insumo_resposta',
        [pedido.usuarioId],
        {
          sino: {
            tipo: 'insumo_resposta',
            chave: `insumo_resposta:${pedido.id}:${situacao}`,
            titulo,
            corpo,
            url: '/app/insumos',
            detalhes: { pedidoId: pedido.id, situacao, informe: true },
          },
          mensagem: { titulo, linhas: [corpo], link: linkDoSite('/core/app/insumos'), rotuloLink: 'Abrir os meus pedidos' },
        },
        { exceto: req.dono.sub },
      )
    }
    return res.json({ pedido })
  } catch (erro) {
    return falhou(erro, res, 'insumos/responder')
  }
})

/* ---------------- a entrega (atualizacao 94) ---------------- */

router.post('/:id/entrega', exigeSessao, exige(GERENCIAR), rota('insumos/entregar', async (req, res) => {
  const id = idDaRota(req)
  const itemId = texto(req.body?.itemId) || null
  if (itemId && !idValido(itemId)) throw new Recusa(400, 'Escolha o item do estoque de novo.')
  await emTransacao(async (db) => {
    const { rows } = await db.query('SELECT * FROM insumo_pedido WHERE id = $1 FOR UPDATE', [id])
    const p = rows[0]
    if (!p) throw new Recusa(404, 'Pedido não encontrado.')
    if (p.entregue_em) throw new Recusa(409, 'Este pedido já foi entregue.')
    if (p.situacao !== 'atendido') throw new Recusa(409, 'Só o pedido aprovado pode ser entregue.')
    if (itemId) {
      const quantidade = Number(req.body?.quantidade ?? p.quantidade)
      if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > QUANTIDADE_MAXIMA) {
        throw new Recusa(400, `A quantidade vai de 1 a ${QUANTIDADE_MAXIMA}.`)
      }
      await movimentar(db, {
        itemId,
        tipo: 'saida',
        delta: -quantidade,
        pedidoId: id,
        pessoaId: p.usuario_id,
        obraId: p.obra_id,
        quem: req.dono.sub,
      })
    }
    await db.query('UPDATE insumo_pedido SET entregue_em = now(), entregue_por = $2, item_id = $3 WHERE id = $1', [id, req.dono.sub, itemId])
  })
  const pedido = await lerUm(id)
  await registrarAtividade(req, {
    acao: 'insumos.pedido_entregue',
    categoria: 'insumos',
    entidade: ['insumo_pedido', id],
    descricao: 'Pedido de insumo entregue',
    detalhes: { item: pedido.item, de: pedido.usuarioNome, quantidade: pedido.entregue ?? pedido.quantidade },
  })
  if (itemId) await acertarReposicao(itemId)
  return res.json({ pedido })
}))

router.delete('/:id/entrega', exigeSessao, exige(GERENCIAR), rota('insumos/desfazer', async (req, res) => {
  const id = idDaRota(req)
  const { rows } = await emTransacao(async (db) => {
    const feito = await db.query('UPDATE insumo_pedido SET entregue_em = NULL, entregue_por = NULL WHERE id = $1 AND entregue_em IS NOT NULL RETURNING item_id', [id])
    await db.query('DELETE FROM insumo_movimento WHERE pedido_id = $1', [id])
    return feito
  })
  if (!rows[0]) throw new Recusa(409, 'Este pedido não está entregue.')
  const pedido = await lerUm(id)
  await registrarAtividade(req, {
    acao: 'insumos.entrega_desfeita',
    categoria: 'insumos',
    entidade: ['insumo_pedido', id],
    descricao: 'Entrega de insumo desfeita',
    detalhes: { item: pedido.item, de: pedido.usuarioNome },
  })
  if (rows[0].item_id) await acertarReposicao(rows[0].item_id)
  return res.json({ pedido })
}))

router.delete('/:id', exigeSessao, exige(VER), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).json({ erro: 'Pedido não encontrado.' })
  try {
    const { rows } = await query(
      `SELECT p.usuario_id, p.situacao, p.item, quem.name AS usuario_nome
         FROM insumo_pedido p JOIN usuario quem ON quem.id = p.usuario_id
        WHERE p.id = $1`,
      [req.params.id],
    )
    const pedido = rows[0]
    /* quem aprova e reprova exclui qualquer um; os outros, so o proprio */
    const gerencia = cargoPode(req.cargo, GERENCIAR)
    const proprio = String(pedido?.usuario_id) === String(req.dono.sub)
    if (!pedido || (!gerencia && !proprio)) {
      return res.status(404).json({ erro: 'Pedido não encontrado.' })
    }
    if (!gerencia && pedido.situacao !== 'pendente') {
      return res.status(409).json({ erro: 'Este pedido já foi respondido e não pode mais ser cancelado.' })
    }
    await query('DELETE FROM insumo_pedido WHERE id = $1', [req.params.id])
    await concluir(`insumo_pedido:${req.params.id}`)
    const cancelou = proprio && pedido.situacao === 'pendente'
    await registrarAtividade(req, {
      acao: cancelou ? 'insumos.pedido_cancelado' : 'insumos.pedido_excluido',
      categoria: 'insumos',
      entidade: ['insumo_pedido', req.params.id],
      descricao: cancelou ? 'Pedido de insumo cancelado' : 'Pedido de insumo excluído',
      detalhes: { item: pedido.item, de: pedido.usuario_nome },
    })
    return res.status(204).end()
  } catch (erro) {
    return falhou(erro, res, 'insumos/cancelar')
  }
})

export default router
