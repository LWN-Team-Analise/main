import { Router } from 'express'
import { query } from '../db.js'
import { cargoPode, exige, exigeSessao, tratar } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { avisar, concluir, pessoasComPermissao } from '../notificacoes.js'

/* ============================================================
   /api/insumos — os pedidos de insumos (db/atualizacao-57.sql.txt)

     GET    /?todos=1    { pedidos } — os proprios; com `todos`, os de
                         todo mundo (`gerenciar_insumos`). Os pendentes
                         primeiro, depois os mais novos
     POST   /            { item, quantidade?, observacao? } — o pedido
     PATCH  /:id         { situacao, resposta? } — atendido, recusado (com
                         o motivo) ou de volta a pendente
                         (`gerenciar_insumos`)
     DELETE /:id         cancela o PROPRIO pedido enquanto esta pendente;
                         com `gerenciar_insumos`, exclui qualquer pedido,
                         em qualquer situacao

   Pedir e acompanhar e `ver_insumos` (Seu espaco > Pedir insumos);
   aprovar e reprovar e `gerenciar_insumos` (Area admin > Insumos). No
   banco a situacao continua 'atendido' e 'recusado'; a tela diz
   "Aprovado" e "Reprovado".
   ============================================================ */

const router = Router()

const VER = 'ver_insumos'
const GERENCIAR = 'gerenciar_insumos'

const ITEM_MAXIMO = 120
const TEXTO_MAXIMO = 500
const QUANTIDADE_MAXIMA = 9999
/* o teto de uma resposta, para a lista nao crescer sem fim */
const LIMITE = 500
const SITUACOES = ['pendente', 'atendido', 'recusado']
/* como a tela chama cada resposta (o historico usa a mesma palavra) */
const PALAVRA = { atendido: 'aprovado', recusado: 'reprovado' }

const texto = (valor) => String(valor ?? '').trim()
const idValido = (valor) => /^\d{1,15}$/.test(String(valor ?? ''))

const CAMPOS = `p.id, p.usuario_id, quem.name AS usuario_nome, p.item, p.quantidade, p.observacao,
                p.situacao, p.resposta, resp.name AS respondido_por_nome, p.respondido_em, p.criado_em`

const DE = `FROM insumo_pedido p
            JOIN usuario quem      ON quem.id = p.usuario_id
            LEFT JOIN usuario resp ON resp.id = p.respondido_por`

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
  }
}

/** Os campos do pedido, ja conferidos — ou { erro, campo }. */
function lerPedido(corpo) {
  const item = texto(corpo?.item)
  const observacao = texto(corpo?.observacao)
  const bruta = corpo?.quantidade ?? 1
  const quantidade = Number(bruta)

  if (!item) return { erro: 'Diga o que você precisa.', campo: 'item' }
  if (item.length > ITEM_MAXIMO) return { erro: `O item vai até ${ITEM_MAXIMO} caracteres.`, campo: 'item' }
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > QUANTIDADE_MAXIMA) {
    return { erro: `A quantidade vai de 1 a ${QUANTIDADE_MAXIMA}.`, campo: 'quantidade' }
  }
  if (observacao.length > TEXTO_MAXIMO) {
    return { erro: `A observação vai até ${TEXTO_MAXIMO} caracteres.`, campo: 'observacao' }
  }
  return { item, quantidade, observacao: observacao || null }
}

function falhou(erro, res, onde) {
  if (erro.code === '42P01' || erro.code === '42703') {
    return res.status(503).json({
      erro: 'O banco ainda não tem os insumos (atualização 57 em core/db). Rode npm run db:atualizar e suba a API de novo.',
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
  const campos = lerPedido(req.body)
  if (campos.erro) return res.status(400).json(campos)
  try {
    const { rows } = await query(
      `INSERT INTO insumo_pedido (usuario_id, item, quantidade, observacao)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [req.dono.sub, campos.item, campos.quantidade, campos.observacao],
    )
    const pedido = await lerUm(rows[0].id)
    await registrarAtividade(req, {
      acao: 'insumos.pedido_criado',
      categoria: 'insumos',
      entidade: ['insumo_pedido', rows[0].id],
      descricao: 'Pedido de insumo enviado',
      detalhes: { item: campos.item, quantidade: campos.quantidade },
    })
    /* o selo de quem aprova e reprova acende ate a decisao */
    const alvos = await pessoasComPermissao(GERENCIAR)
    await avisar(
      alvos,
      {
        tipo: 'insumo_pedido',
        chave: `insumo_pedido:${pedido.id}`,
        titulo: `Pedido de insumo de ${pedido.usuarioNome}`,
        corpo: `${pedido.item}${pedido.quantidade > 1 ? ` (${pedido.quantidade} un.)` : ''} — esperando aprovação.`,
        url: '/app/insumos/pedidos',
        detalhes: { pedidoId: pedido.id, situacao: 'pendente' },
      },
      { exceto: req.dono.sub },
    )
    return res.status(201).json({ pedido })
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
        WHERE id = $1`,
      [req.params.id, situacao, pendente ? null : resposta || null, pendente ? null : req.dono.sub],
    )
    if (!rowCount) return res.status(404).json({ erro: 'Pedido não encontrado.' })
    const pedido = await lerUm(req.params.id)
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
      await avisar(
        alvos,
        {
          tipo: 'insumo_pedido',
          chave: `insumo_pedido:${pedido.id}`,
          titulo: `Pedido de insumo de ${pedido.usuarioNome}`,
          corpo: `${pedido.item}${pedido.quantidade > 1 ? ` (${pedido.quantidade} un.)` : ''} — esperando aprovação.`,
          url: '/app/insumos/pedidos',
          detalhes: { pedidoId: pedido.id, situacao: 'pendente' },
        },
        { exceto: req.dono.sub },
      )
    } else {
      /* decidido: o pedido sai do selo de quem aprova e vira recado
         para quem pediu — este nasce concluido, e so aviso */
      await concluir(`insumo_pedido:${pedido.id}`)
      const palavra = PALAVRA[situacao]
      await avisar(
        [pedido.usuarioId],
        {
          tipo: 'insumo_resposta',
          chave: `insumo_resposta:${pedido.id}:${situacao}`,
          titulo: `Seu pedido de insumo foi ${palavra}`,
          corpo: `${pedido.item}${pedido.resposta ? ` — ${pedido.resposta}` : ''}`,
          url: '/app/insumos',
          detalhes: { pedidoId: pedido.id, situacao },
          concluida: true,
        },
        { exceto: req.dono.sub },
      )
    }
    return res.json({ pedido })
  } catch (erro) {
    return falhou(erro, res, 'insumos/responder')
  }
})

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
