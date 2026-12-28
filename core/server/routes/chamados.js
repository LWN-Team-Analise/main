import { Router } from 'express'
import { emTransacao, query } from '../db.js'
import { cargoPode, exigeSessao, meuCargo } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { avisar, concluir, pessoasComPermissao } from '../notificacoes.js'
import { nomeDe } from '../avisosSetor.js'
import { Recusa, idDaRota, lerId, lerOpcao, lerTexto, rota } from '../rota.js'
import {
  CATEGORIAS_CHAMADO,
  CHAMADO_ENCERRADO,
  PRIORIDADES_TI,
  SITUACOES_CHAMADO,
  numeroDoChamado,
} from '../../src/domain/chamados.js'

/* ============================================================
   /api/chamados — os chamados de TI (atualizacao 93)

     GET    /               { chamados, pode }: todos, para quem ve
                            Tecnologia > Chamados (`ver_exc_chamados`)
     GET    /meus           os da pessoa (`ver_suporte`)
     GET    /:id            um, com a conversa: quem abriu ou quem ve todos.
                            A nota interna so aparece para quem ve todos
     POST   /               { titulo, descricao, categoria, prioridade }
     POST   /:id/mensagens  { texto, interna }
     PATCH  /:id            quem atende (`chamados_atender`): situacao,
                            prioridade, categoria, responsavelId, solucao
     POST   /:id/cancelar   quem abriu desiste do pedido

   Chamado novo acende o sino de quem atende ate alguem assumir; resposta e
   mudanca de situacao avisam quem abriu.
   ============================================================ */

const router = Router()

async function acesso(req) {
  const cargo = await meuCargo(req.dono.sub)
  const ver = cargoPode(cargo, 'ver_exc_chamados')
  return { ver, atender: ver && cargoPode(cargo, 'chamados_atender'), abrir: ver || cargoPode(cargo, 'ver_suporte') }
}

const SELECT = `SELECT c.*, coalesce(s.name, c.solicitante_nome) AS solicitante, r.name AS responsavel,
         (SELECT count(*)::int FROM chamado_mensagem m WHERE m.chamado_id = c.id AND NOT m.interna) AS mensagens
    FROM chamado c
    LEFT JOIN usuario s ON s.id = c.solicitante_id
    LEFT JOIN usuario r ON r.id = c.responsavel_id`

const paraChamado = (l) => ({
  id: String(l.id),
  titulo: l.titulo,
  descricao: l.descricao,
  categoria: l.categoria,
  prioridade: l.prioridade,
  situacao: l.situacao,
  solicitanteId: l.solicitante_id ? String(l.solicitante_id) : null,
  solicitante: l.solicitante ?? 'Sem nome',
  responsavelId: l.responsavel_id ? String(l.responsavel_id) : '',
  responsavel: l.responsavel ?? null,
  solucao: l.solucao ?? '',
  mensagens: l.mensagens,
  criadoEm: l.criado_em,
  encerradoEm: l.encerrado_em,
})

async function lerUm(req, pode) {
  const { rows } = await query(`${SELECT} WHERE c.id = $1`, [idDaRota(req)])
  const meu = rows[0] && String(rows[0].solicitante_id) === String(req.dono.sub)
  if (!rows[0] || (!pode.ver && !meu)) throw new Recusa(404, 'Este chamado não existe mais.')
  return { ...paraChamado(rows[0]), meu }
}

async function comConversa(req, pode) {
  const chamado = await lerUm(req, pode)
  const { rows } = await query(
    `SELECT m.id, m.autor_id, coalesce(u.name, m.autor_nome) AS autor, m.texto, m.interna, m.criado_em
       FROM chamado_mensagem m LEFT JOIN usuario u ON u.id = m.autor_id
      WHERE m.chamado_id = $1 AND ($2 OR NOT m.interna) ORDER BY m.id`,
    [chamado.id, pode.ver],
  )
  return {
    ...chamado,
    conversa: rows.map((m) => ({
      id: String(m.id),
      autorId: m.autor_id ? String(m.autor_id) : null,
      autor: m.autor ?? 'Sem nome',
      texto: m.texto,
      interna: m.interna,
      em: m.criado_em,
    })),
  }
}

const enderecoDeQuemAtende = (id) => `/core/app/excelencia/chamados?chamado=${id}`
const enderecoDeQuemAbriu = (id) => `/core/app/suporte?chamado=${id}`

/* o recado so informa: sai do sino quando a pessoa o ve */
const informar = (req, pessoa, chamado, titulo, corpo, url) =>
  pessoa &&
  avisar(
    [pessoa],
    { tipo: 'chamado', chave: `chamado_recado:${chamado.id}`, titulo, corpo, url, detalhes: { informe: true } },
    { exceto: req.dono.sub },
  )

router.get(
  '/',
  exigeSessao,
  rota('chamados/ler', async (req, res) => {
    const pode = await acesso(req)
    if (!pode.ver) throw new Recusa(403, 'Seu setor não pode ver todos os chamados.')
    const { rows } = await query(`${SELECT} ORDER BY c.id DESC LIMIT 1000`)
    return res.json({ chamados: rows.map(paraChamado), pode })
  }),
)

router.get(
  '/meus',
  exigeSessao,
  rota('chamados/meus', async (req, res) => {
    const { rows } = await query(`${SELECT} WHERE c.solicitante_id = $1 ORDER BY c.id DESC LIMIT 200`, [req.dono.sub])
    return res.json({ chamados: rows.map(paraChamado), pode: { ver: false, atender: false, abrir: true } })
  }),
)

router.get(
  '/:id',
  exigeSessao,
  rota('chamados/um', async (req, res) => res.json({ chamado: await comConversa(req, await acesso(req)) })),
)

router.post(
  '/',
  exigeSessao,
  rota('chamados/abrir', async (req, res) => {
    const pode = await acesso(req)
    if (!pode.abrir) throw new Recusa(403, 'Seu setor não pode abrir chamados.')
    const titulo = lerTexto(req.body?.titulo, 'Assunto', 120, { obrigatorio: true })
    const descricao = lerTexto(req.body?.descricao, 'O que está acontecendo', 4000, { obrigatorio: true })
    const categoria = lerOpcao(req.body?.categoria, CATEGORIAS_CHAMADO, 'Categoria')
    const prioridade = lerOpcao(req.body?.prioridade ?? 'media', PRIORIDADES_TI, 'Urgência')
    const nome = await nomeDe(req.dono.sub)
    const { rows } = await query(
      `INSERT INTO chamado (titulo, descricao, categoria, prioridade, solicitante_id, solicitante_nome)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [titulo, descricao, categoria, prioridade, req.dono.sub, nome || null],
    )
    const id = rows[0].id
    await registrarAtividade(req, {
      acao: 'chamado.aberto',
      categoria: 'chamados',
      entidade: ['chamado', id],
      descricao: `Chamado ${numeroDoChamado(id)} aberto`,
      detalhes: { assunto: titulo },
    })
    await avisar(
      await pessoasComPermissao('chamados_atender'),
      {
        tipo: 'chamado',
        chave: `chamado:${id}`,
        titulo: `Chamado novo: ${titulo}`,
        corpo: `${numeroDoChamado(id)}, aberto por ${nome || 'alguém da equipe'}.`,
        url: enderecoDeQuemAtende(id),
      },
      { exceto: req.dono.sub },
    )
    const { rows: novo } = await query(`${SELECT} WHERE c.id = $1`, [id])
    return res.status(201).json({ chamado: paraChamado(novo[0]) })
  }),
)

router.post(
  '/:id/mensagens',
  exigeSessao,
  rota('chamados/mensagem', async (req, res) => {
    const pode = await acesso(req)
    const chamado = await lerUm(req, pode)
    if (!chamado.meu && !pode.atender) throw new Recusa(403, 'Só quem abriu e quem atende escrevem aqui.')
    if (CHAMADO_ENCERRADO.includes(chamado.situacao)) throw new Recusa(409, 'Este chamado já foi encerrado.')
    const texto = lerTexto(req.body?.texto, 'Mensagem', 4000, { obrigatorio: true })
    const interna = pode.atender && req.body?.interna === true
    const nome = await nomeDe(req.dono.sub)
    await emTransacao(async (db) => {
      await db.query('INSERT INTO chamado_mensagem (chamado_id, autor_id, autor_nome, texto, interna) VALUES ($1, $2, $3, $4, $5)', [
        chamado.id,
        req.dono.sub,
        nome || null,
        texto,
        interna,
      ])
      /* quem abriu respondeu o que faltava: volta para quem atende */
      await db.query(
        `UPDATE chamado SET atualizado_em = now(),
                situacao = CASE WHEN $2 AND situacao = 'aguardando' THEN 'em_atendimento' ELSE situacao END
          WHERE id = $1`,
        [chamado.id, chamado.meu && !interna],
      )
    })
    if (!interna) {
      const titulo = `${numeroDoChamado(chamado.id)}: resposta de ${nome || 'alguém da equipe'}`
      if (chamado.meu) await informar(req, chamado.responsavelId, chamado, titulo, texto.slice(0, 200), enderecoDeQuemAtende(chamado.id))
      else await informar(req, chamado.solicitanteId, chamado, titulo, texto.slice(0, 200), enderecoDeQuemAbriu(chamado.id))
    }
    return res.status(201).json({ chamado: await comConversa(req, pode) })
  }),
)

router.patch(
  '/:id',
  exigeSessao,
  rota('chamados/mudar', async (req, res) => {
    const pode = await acesso(req)
    if (!pode.atender) throw new Recusa(403, 'Seu setor não pode atender chamados.')
    const antes = await lerUm(req, pode)
    const b = req.body ?? {}
    const campos = {}
    if (b.situacao !== undefined) campos.situacao = lerOpcao(b.situacao, SITUACOES_CHAMADO, 'Situação')
    if (b.prioridade !== undefined) campos.prioridade = lerOpcao(b.prioridade, PRIORIDADES_TI, 'Prioridade')
    if (b.categoria !== undefined) campos.categoria = lerOpcao(b.categoria, CATEGORIAS_CHAMADO, 'Categoria')
    if (b.responsavelId !== undefined) campos.responsavel_id = lerId(b.responsavelId)
    if (b.solucao !== undefined) campos.solucao = lerTexto(b.solucao, 'Solução', 4000)
    if (!Object.keys(campos).length) throw new Recusa(400, 'Nada para alterar.')
    if (campos.situacao === 'resolvido' && !(campos.solucao ?? antes.solucao)) {
      throw new Recusa(400, 'Conte como foi resolvido antes de encerrar.')
    }
    if (campos.situacao) campos.encerrado_em = CHAMADO_ENCERRADO.includes(campos.situacao) ? (antes.encerradoEm ?? new Date()) : null
    /* quem comeca a atender sem ninguem ainda vira o responsavel */
    if (campos.situacao === 'em_atendimento' && !antes.responsavelId && campos.responsavel_id === undefined) {
      campos.responsavel_id = req.dono.sub
    }
    const nomes = Object.keys(campos)
    await query(`UPDATE chamado SET ${nomes.map((n, i) => `${n} = $${i + 2}`).join(', ')}, atualizado_em = now() WHERE id = $1`, [
      antes.id,
      ...Object.values(campos),
    ])
    const chamado = await comConversa(req, pode)
    if (chamado.situacao !== 'aberto' || chamado.responsavelId) await concluir(`chamado:${chamado.id}`)
    await registrarAtividade(req, {
      acao: 'chamado.editado',
      categoria: 'chamados',
      entidade: ['chamado', chamado.id],
      descricao: `Chamado ${numeroDoChamado(chamado.id)} atualizado`,
      detalhes: { assunto: chamado.titulo, situacao: SITUACOES_CHAMADO.find((s) => s.id === chamado.situacao)?.rotulo },
    })
    if (campos.situacao && campos.situacao !== antes.situacao) {
      const rotulo = SITUACOES_CHAMADO.find((s) => s.id === campos.situacao).rotulo
      await informar(
        req,
        chamado.solicitanteId,
        chamado,
        `${numeroDoChamado(chamado.id)}: ${rotulo.toLowerCase()}`,
        campos.situacao === 'resolvido' ? chamado.solucao.slice(0, 300) : chamado.titulo,
        enderecoDeQuemAbriu(chamado.id),
      )
    }
    if (campos.responsavel_id && String(campos.responsavel_id) !== antes.responsavelId) {
      await informar(req, campos.responsavel_id, chamado, `Chamado com você: ${chamado.titulo}`, numeroDoChamado(chamado.id), enderecoDeQuemAtende(chamado.id))
    }
    return res.json({ chamado })
  }),
)

router.post(
  '/:id/cancelar',
  exigeSessao,
  rota('chamados/cancelar', async (req, res) => {
    const { rowCount } = await query(
      `UPDATE chamado SET situacao = 'cancelado', encerrado_em = now(), atualizado_em = now()
        WHERE id = $1 AND solicitante_id = $2 AND situacao <> ALL ($3)`,
      [idDaRota(req), req.dono.sub, CHAMADO_ENCERRADO],
    )
    if (!rowCount) throw new Recusa(409, 'Este chamado já foi encerrado.')
    await concluir(`chamado:${req.params.id}`)
    return res.json({ chamado: await comConversa(req, await acesso(req)) })
  }),
)

export default router
