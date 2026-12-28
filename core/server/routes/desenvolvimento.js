import { Router } from 'express'
import { query } from '../db.js'
import { cargoPode, exige, exigeSessao, meuCargo } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { Recusa, hojeNoBrasil, idDaRota, lerData, lerId, lerOpcao, lerTexto, rota } from '../rota.js'
import { PRIORIDADES_TI, SITUACOES_DESENVOLVIMENTO, TIPOS_DESENVOLVIMENTO } from '../../src/domain/chamados.js'
import { enderecoValido } from '../../src/domain/licencas.js'

/* ============================================================
   /api/desenvolvimento — Tecnologia e Segurança > Desenvolvimento
   (atualizacao 93): o quadro do que muda no site

     GET    /       { hoje, itens, pode } (`ver_exc_desenvolvimento`)
     POST   /       (`desenvolvimento_editar`); `chamadoId` liga ao chamado
     PATCH  /:id    so os campos que vierem (mover de coluna manda `situacao`)
     DELETE /:id
   ============================================================ */

const router = Router()
const VER = 'ver_exc_desenvolvimento'
const EDITAR = 'desenvolvimento_editar'

const SELECT = `SELECT d.*, r.name AS responsavel FROM desenvolvimento_item d LEFT JOIN usuario r ON r.id = d.responsavel_id`
const paraItem = (l) => ({
  id: String(l.id),
  titulo: l.titulo,
  descricao: l.descricao ?? '',
  tipo: l.tipo,
  situacao: l.situacao,
  prioridade: l.prioridade,
  tela: l.tela ?? '',
  versao: l.versao ?? '',
  link: l.link ?? '',
  previstoEm: l.previsto_em ?? '',
  responsavelId: l.responsavel_id ? String(l.responsavel_id) : '',
  responsavel: l.responsavel ?? null,
  chamadoId: l.chamado_id ? String(l.chamado_id) : null,
  criadoEm: l.criado_em,
  publicadoEm: l.publicado_em,
})
async function lerUm(id) {
  const { rows } = await query(`${SELECT} WHERE d.id = $1`, [id])
  if (!rows[0]) throw new Recusa(404, 'Este item não existe mais.')
  return paraItem(rows[0])
}

const LER = {
  titulo: (v) => ['titulo', lerTexto(v, 'Título', 150, { obrigatorio: true })],
  descricao: (v) => ['descricao', lerTexto(v, 'Descrição', 4000)],
  tipo: (v) => ['tipo', lerOpcao(v, TIPOS_DESENVOLVIMENTO, 'Tipo')],
  situacao: (v) => ['situacao', lerOpcao(v, SITUACOES_DESENVOLVIMENTO, 'Etapa')],
  prioridade: (v) => ['prioridade', lerOpcao(v, PRIORIDADES_TI, 'Prioridade')],
  tela: (v) => ['tela', lerTexto(v, 'Tela', 120)],
  versao: (v) => ['versao', lerTexto(v, 'Versão', 40)],
  link: (v) => {
    const link = lerTexto(v, 'Link', 1000)
    if (link && !enderecoValido(link)) throw new Recusa(400, 'O link precisa começar com https:// ou http://.')
    return ['link', link]
  },
  previstoEm: (v) => ['previsto_em', lerData(v, 'previsão')],
  responsavelId: (v) => ['responsavel_id', lerId(v)],
}
function lerCampos(corpo = {}) {
  const campos = Object.fromEntries(Object.entries(LER).filter(([c]) => corpo[c] !== undefined).map(([c, ler]) => ler(corpo[c])))
  return campos
}

const anotar = (req, acao, descricao, item) =>
  registrarAtividade(req, {
    acao: `desenvolvimento.${acao}`,
    categoria: 'desenvolvimento',
    entidade: ['desenvolvimento', item.id],
    descricao,
    detalhes: { item: item.titulo, etapa: SITUACOES_DESENVOLVIMENTO.find((s) => s.id === item.situacao)?.rotulo },
  })

router.get(
  '/',
  exigeSessao,
  exige(VER),
  rota('desenvolvimento/ler', async (req, res) => {
    const [{ rows }, meu] = await Promise.all([query(`${SELECT} ORDER BY d.atualizado_em DESC LIMIT 1000`), meuCargo(req.dono.sub)])
    return res.json({ hoje: hojeNoBrasil(), itens: rows.map(paraItem), pode: { editar: cargoPode(meu, EDITAR) } })
  }),
)

router.post(
  '/',
  exigeSessao,
  exige(EDITAR),
  rota('desenvolvimento/criar', async (req, res) => {
    const campos = lerCampos({ ...req.body, titulo: req.body?.titulo ?? '', tipo: req.body?.tipo })
    if (!campos.tipo) throw new Recusa(400, 'Escolha o tipo.')
    campos.chamado_id = lerId(req.body?.chamadoId)
    campos.criado_por = req.dono.sub
    if (campos.situacao === 'publicado') campos.publicado_em = new Date()
    const nomes = Object.keys(campos)
    const { rows } = await query(
      `INSERT INTO desenvolvimento_item (${nomes.join(', ')}) VALUES (${nomes.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
      Object.values(campos),
    )
    const item = await lerUm(rows[0].id)
    await anotar(req, 'criado', 'Item de desenvolvimento criado', item)
    return res.status(201).json({ item })
  }),
)

router.patch(
  '/:id',
  exigeSessao,
  exige(EDITAR),
  rota('desenvolvimento/mudar', async (req, res) => {
    const id = idDaRota(req)
    const antes = await lerUm(id)
    const campos = lerCampos(req.body)
    if (!Object.keys(campos).length) throw new Recusa(400, 'Nada para alterar.')
    if (campos.situacao && campos.situacao !== antes.situacao) {
      campos.publicado_em = campos.situacao === 'publicado' ? new Date() : null
    }
    const nomes = Object.keys(campos)
    await query(
      `UPDATE desenvolvimento_item SET ${nomes.map((n, i) => `${n} = $${i + 2}`).join(', ')}, atualizado_em = now() WHERE id = $1`,
      [id, ...Object.values(campos)],
    )
    const item = await lerUm(id)
    await anotar(req, 'editado', 'Item de desenvolvimento atualizado', item)
    return res.json({ item })
  }),
)

router.delete(
  '/:id',
  exigeSessao,
  exige(EDITAR),
  rota('desenvolvimento/excluir', async (req, res) => {
    const item = await lerUm(idDaRota(req))
    await query('DELETE FROM desenvolvimento_item WHERE id = $1', [item.id])
    await anotar(req, 'excluido', 'Item de desenvolvimento excluído', item)
    return res.status(204).end()
  }),
)

export default router
