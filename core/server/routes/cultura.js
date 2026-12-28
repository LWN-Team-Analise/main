import { Router } from 'express'
import { query } from '../db.js'
import { cargoPode, exige, exigeSessao, meuCargo } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { avisar } from '../notificacoes.js'
import { nomeDe } from '../avisosSetor.js'
import { Recusa, hojeNoBrasil, idDaRota, lerData, lerId, lerOpcao, lerTexto, rota } from '../rota.js'
import { COMPETENCIAS, VALORES, VALOR_POR_ID } from '../../src/domain/cultura.js'

/* ============================================================
   /api/cultura — Pessoas e Cultura > Desenvolvimento e Cultura
   (atualizacao 93)

     GET    /                    { hoje, planos, reconhecimentos, pode }
     POST   /planos              (`cultura_editar`)
     PATCH  /planos/:id          (`cultura_editar`) o plano inteiro
     DELETE /planos/:id          (`cultura_editar`)
     POST   /reconhecimentos     quem ve a tela reconhece qualquer colega,
                                 menos a si mesmo; a pessoa recebe no sino
     DELETE /reconhecimentos/:id quem escreveu, ou `cultura_editar`
   ============================================================ */

const router = Router()
const VER = 'ver_exc_desenvolvimento_e_cultura'
const EDITAR = 'cultura_editar'

const paraPlano = (l) => ({
  id: String(l.id),
  usuarioId: String(l.usuario_id),
  pessoa: l.pessoa,
  objetivo: l.objetivo,
  competencia: l.competencia,
  prazo: l.prazo ?? '',
  acoes: l.acoes,
  observacao: l.observacao ?? '',
})
const paraReconhecimento = (l) => ({
  id: String(l.id),
  deId: l.de_id ? String(l.de_id) : null,
  de: l.de ?? 'Sem nome',
  paraId: String(l.para_id),
  para: l.para,
  valor: l.valor,
  mensagem: l.mensagem,
  em: l.criado_em,
})
const PLANOS = `SELECT p.*, u.name AS pessoa FROM pdi p JOIN usuario u ON u.id = p.usuario_id AND u.ativo`

function lerPlano(b = {}) {
  const usuario = lerId(b.usuarioId)
  if (!usuario) throw new Recusa(400, 'Escolha a pessoa.')
  const acoes = (Array.isArray(b.acoes) ? b.acoes : [])
    .slice(0, 30)
    .map((a) => ({ texto: String(a?.texto ?? '').trim().slice(0, 300), feita: a?.feita === true }))
    .filter((a) => a.texto)
  if (!acoes.length) throw new Recusa(400, 'Coloque ao menos uma ação no plano.')
  return [
    usuario,
    lerTexto(b.objetivo, 'Objetivo', 500, { obrigatorio: true }),
    lerOpcao(b.competencia, COMPETENCIAS, 'Competência'),
    lerData(b.prazo, 'prazo'),
    JSON.stringify(acoes),
    lerTexto(b.observacao, 'Observações', 2000),
  ]
}

async function lerUm(id) {
  const { rows } = await query(`${PLANOS} WHERE p.id = $1`, [id])
  if (!rows[0]) throw new Recusa(404, 'Este plano não existe mais.')
  return paraPlano(rows[0])
}
const anotar = (req, acao, descricao, plano) =>
  registrarAtividade(req, {
    acao: `cultura.${acao}`,
    categoria: 'cultura',
    entidade: ['pdi', plano.id],
    descricao,
    detalhes: { pessoa: plano.pessoa, objetivo: plano.objetivo.slice(0, 120) },
  })

router.get(
  '/',
  exigeSessao,
  exige(VER),
  rota('cultura/ler', async (req, res) => {
    const [planos, mural, meu] = await Promise.all([
      query(`${PLANOS} ORDER BY p.prazo NULLS LAST, u.name`),
      query(`SELECT r.*, d.name AS de, p.name AS para FROM reconhecimento r
               LEFT JOIN usuario d ON d.id = r.de_id JOIN usuario p ON p.id = r.para_id
              ORDER BY r.id DESC LIMIT 200`),
      meuCargo(req.dono.sub),
    ])
    return res.json({
      hoje: hojeNoBrasil(),
      planos: planos.rows.map(paraPlano),
      reconhecimentos: mural.rows.map(paraReconhecimento),
      pode: { editar: cargoPode(meu, EDITAR) },
    })
  }),
)

router.post(
  '/planos',
  exigeSessao,
  exige(EDITAR),
  rota('cultura/plano-criar', async (req, res) => {
    const { rows } = await query(
      `INSERT INTO pdi (usuario_id, objetivo, competencia, prazo, acoes, observacao, criado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [...lerPlano(req.body), req.dono.sub],
    )
    const plano = await lerUm(rows[0].id)
    await anotar(req, 'plano_criado', 'Plano de desenvolvimento criado', plano)
    return res.status(201).json({ plano })
  }),
)

router.patch(
  '/planos/:id',
  exigeSessao,
  exige(EDITAR),
  rota('cultura/plano-mudar', async (req, res) => {
    const id = idDaRota(req)
    await query(
      `UPDATE pdi SET usuario_id = $1, objetivo = $2, competencia = $3, prazo = $4, acoes = $5, observacao = $6,
              atualizado_em = now() WHERE id = $7`,
      [...lerPlano(req.body), id],
    )
    const plano = await lerUm(id)
    await anotar(req, 'plano_editado', 'Plano de desenvolvimento atualizado', plano)
    return res.json({ plano })
  }),
)

router.delete(
  '/planos/:id',
  exigeSessao,
  exige(EDITAR),
  rota('cultura/plano-excluir', async (req, res) => {
    const plano = await lerUm(idDaRota(req))
    await query('DELETE FROM pdi WHERE id = $1', [plano.id])
    await anotar(req, 'plano_excluido', 'Plano de desenvolvimento excluído', plano)
    return res.status(204).end()
  }),
)

router.post(
  '/reconhecimentos',
  exigeSessao,
  exige(VER),
  rota('cultura/reconhecer', async (req, res) => {
    const para = lerId(req.body?.paraId)
    if (!para) throw new Recusa(400, 'Escolha a pessoa.')
    if (para === String(req.dono.sub)) throw new Recusa(400, 'Escolha um colega: não dá para reconhecer a si mesmo.')
    const valor = lerOpcao(req.body?.valor, VALORES, 'Valor')
    const mensagem = lerTexto(req.body?.mensagem, 'Mensagem', 600, { obrigatorio: true })
    const { rows: alvo } = await query('SELECT name FROM usuario WHERE id = $1 AND ativo', [para])
    if (!alvo[0]) throw new Recusa(400, 'Esta pessoa não está mais na equipe.')
    const { rows } = await query('INSERT INTO reconhecimento (de_id, para_id, valor, mensagem) VALUES ($1, $2, $3, $4) RETURNING *', [
      req.dono.sub,
      para,
      valor,
      mensagem,
    ])
    const de = await nomeDe(req.dono.sub)
    await registrarAtividade(req, {
      acao: 'cultura.reconhecimento',
      categoria: 'cultura',
      entidade: ['reconhecimento', rows[0].id],
      descricao: 'Colega reconhecido',
      detalhes: { pessoa: alvo[0].name, valor: VALOR_POR_ID[valor].rotulo },
    })
    await avisar([para], {
      tipo: 'reconhecimento',
      chave: `reconhecimento:${rows[0].id}`,
      titulo: `${de || 'Um colega'} reconheceu você: ${VALOR_POR_ID[valor].rotulo}`,
      corpo: mensagem,
      url: '/core/app',
      detalhes: { informe: true },
    })
    return res.status(201).json({ reconhecimento: paraReconhecimento({ ...rows[0], de, para: alvo[0].name }) })
  }),
)

router.delete(
  '/reconhecimentos/:id',
  exigeSessao,
  exige(VER),
  rota('cultura/reconhecimento-excluir', async (req, res) => {
    const id = idDaRota(req)
    const tudo = cargoPode(await meuCargo(req.dono.sub), EDITAR)
    const { rowCount } = await query('DELETE FROM reconhecimento WHERE id = $1 AND ($2 OR de_id = $3)', [id, tudo, req.dono.sub])
    if (!rowCount) throw new Recusa(403, 'Só quem escreveu ou quem cuida da tela pode apagar.')
    return res.status(204).end()
  }),
)

export default router
