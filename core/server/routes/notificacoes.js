import { Router } from 'express'
import { query } from '../db.js'
import { exigeSessao, tratar } from '../sessao.js'
import { demandasNoMenu } from '../demandasNoMenu.js'
import { eventosNoMenu } from '../eventosNoMenu.js'
import { chamadosNoMenu } from '../chamadosNoMenu.js'
import { avaliacoesNoMenu } from './desempenho.js'

/* ============================================================
   /api/notificacoes — o sino do menu lateral e o pop-up do
   primeiro login do dia (atualizacao 60)

     GET    /          { total, porTipo, abas, notificacoes } — as
                        pendentes (concluida_em NULL), da mais nova a
                        mais velha; `total` e o numero do selo, e
                        `abas`, os numeros do menu que nao saem das
                        notificacoes (demandasNoMenu.js,
                        eventosNoMenu.js, chamadosNoMenu.js e
                        desempenho.js). Os pontos de
                        encontro cuja data ja passou sao concluidos
                        aqui, na leitura.
     GET    /novas     { itens, vistoEm } — o que chegou desde o
                        ultimo pop-up (usuario.notificacoes_vistas_em)
     POST   /visto     marca a hora do pop-up (agora)
     POST   /:id/lida  marca uma como lida
     POST   /lidas     marca todas como lidas
     POST   /informes  tira do sino os informes (a pessoa abriu o
                        painel e os viu)

   A notificacao continua no selo ate a situacao se resolver —
   lida e so o "ja vi", nao tira do selo. A excecao e o INFORME
   (detalhes.informe, atualizacao 79): nao ha o que resolver, entao
   ver e o que o conclui.
   ============================================================ */

const router = Router()

const LIMITE = 50

/* o informe sai do sino ao ser visto; a pendencia, so quando se resolve */
const CONCLUIR_INFORME = "concluida_em = CASE WHEN detalhes ->> 'informe' = 'true' THEN coalesce(concluida_em, now()) ELSE concluida_em END"

const CAMPOS = `id, tipo, titulo, corpo, url, detalhes, criada_em,
                lida_em IS NOT NULL AS lida,
                concluida_em IS NOT NULL AS concluida`

function paraNotificacao(l) {
  return {
    id: String(l.id),
    tipo: l.tipo,
    titulo: l.titulo,
    corpo: l.corpo ?? '',
    url: l.url ?? null,
    detalhes: l.detalhes ?? null,
    criadaEm: l.criada_em,
    lida: l.lida === true,
    concluida: l.concluida === true,
  }
}

/* o encontro cuja data ja passou nao pede mais atencao: conclui na
   leitura, para o selo nao ficar com o que ja aconteceu */
async function concluirEncontrosPassados() {
  await query(
    `UPDATE notificacao n
        SET concluida_em = now()
       FROM (SELECT id, (detalhes ->> 'dia')::date AS dia
               FROM notificacao
              WHERE tipo = 'ponto_encontro' AND concluida_em IS NULL
                AND detalhes ->> 'dia' ~ '^\\d{4}-\\d{2}-\\d{2}$') v
      WHERE n.id = v.id AND v.dia < CURRENT_DATE`,
  ).catch((erro) => {
    if (erro.code !== '42P01' && erro.code !== '42703' && erro.code !== '22007') throw erro
  })
}

router.get('/', exigeSessao, async (req, res) => {
  try {
    await concluirEncontrosPassados()
    const { rows } = await query(
      `SELECT ${CAMPOS}
         FROM notificacao
        WHERE usuario_id = $1 AND concluida_em IS NULL
        ORDER BY criada_em DESC, id DESC
        LIMIT ${LIMITE}`,
      [req.dono.sub],
    )
    /* quantas pendentes de cada tipo: o total vai no sino, e a dos
       treinamentos acende o numero vermelho na aba Treinamentos do menu */
    const [{ rows: conta }, demandas, eventos, chamados, avaliacoes] = await Promise.all([
      query(
        'SELECT tipo, count(*)::int AS n FROM notificacao WHERE usuario_id = $1 AND concluida_em IS NULL GROUP BY tipo',
        [req.dono.sub],
      ),
      demandasNoMenu(req.dono.sub),
      eventosNoMenu(req.dono.sub),
      chamadosNoMenu(req.dono.sub),
      avaliacoesNoMenu(req.dono.sub),
    ])
    const abas = { ...demandas, ...eventos, ...chamados, ...avaliacoes }
    const porTipo = Object.fromEntries(conta.map((l) => [l.tipo ?? 'outro', l.n]))
    const total = conta.reduce((soma, l) => soma + l.n, 0)
    return res.json({ total, porTipo, abas, notificacoes: rows.map(paraNotificacao) })
  } catch (erro) {
    if (erro.code === '42P01' || erro.code === '42703') return res.json({ total: 0, notificacoes: [] })
    return tratar(erro, res, 'notificacoes/listar')
  }
})

router.get('/novas', exigeSessao, async (req, res) => {
  try {
    const { rows: eu } = await query('SELECT notificacoes_vistas_em FROM usuario WHERE id = $1', [req.dono.sub])
    const vistoEm = eu[0]?.notificacoes_vistas_em ?? null
    /* sem pop-up anterior (a primeira vez), "novas" sao as que ainda
       pedem atencao — o historico inteiro nao cabe nem faz sentido */
    const { rows } = await query(
      `SELECT ${CAMPOS}
         FROM notificacao
        WHERE usuario_id = $1
          AND ($2::timestamptz IS NULL AND concluida_em IS NULL
               OR $2::timestamptz IS NOT NULL AND criada_em > $2)
        ORDER BY criada_em DESC, id DESC
        LIMIT 30`,
      [req.dono.sub, vistoEm],
    )
    return res.json({ itens: rows.map(paraNotificacao), vistoEm })
  } catch (erro) {
    if (erro.code === '42P01' || erro.code === '42703') return res.json({ itens: [], vistoEm: null })
    return tratar(erro, res, 'notificacoes/novas')
  }
})

router.post('/visto', exigeSessao, async (req, res) => {
  try {
    await query('UPDATE usuario SET notificacoes_vistas_em = now() WHERE id = $1', [req.dono.sub])
    return res.json({ ok: true })
  } catch (erro) {
    if (erro.code === '42P01' || erro.code === '42703') return res.json({ ok: true })
    return tratar(erro, res, 'notificacoes/visto')
  }
})

router.post('/lidas', exigeSessao, async (req, res) => {
  try {
    await query(
      `UPDATE notificacao SET lida_em = now(), ${CONCLUIR_INFORME} WHERE usuario_id = $1 AND lida_em IS NULL`,
      [req.dono.sub],
    )
    return res.json({ ok: true })
  } catch (erro) {
    if (erro.code === '42P01' || erro.code === '42703') return res.json({ ok: true })
    return tratar(erro, res, 'notificacoes/lidas')
  }
})

router.post('/informes', exigeSessao, async (req, res) => {
  try {
    await query(
      `UPDATE notificacao SET lida_em = coalesce(lida_em, now()), concluida_em = now()
        WHERE usuario_id = $1 AND concluida_em IS NULL AND detalhes ->> 'informe' = 'true'`,
      [req.dono.sub],
    )
    return res.json({ ok: true })
  } catch (erro) {
    if (erro.code === '42P01' || erro.code === '42703') return res.json({ ok: true })
    return tratar(erro, res, 'notificacoes/informes')
  }
})

router.post('/:id/lida', exigeSessao, async (req, res) => {
  const id = String(req.params.id ?? '')
  if (!/^\d{1,15}$/.test(id)) return res.status(404).json({ erro: 'Notificação não encontrada.' })
  try {
    await query(`UPDATE notificacao SET lida_em = now(), ${CONCLUIR_INFORME} WHERE id = $1 AND usuario_id = $2`, [
      id,
      req.dono.sub,
    ])
    return res.json({ ok: true })
  } catch (erro) {
    if (erro.code === '42P01' || erro.code === '42703') return res.json({ ok: true })
    return tratar(erro, res, 'notificacoes/lida')
  }
})

export default router
