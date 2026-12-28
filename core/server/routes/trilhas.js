import crypto from 'node:crypto'
import { Router } from 'express'
import { emTransacao, query } from '../db.js'
import { exige, exigeSessao } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { concluir } from '../notificacoes.js'
import { avisarPessoas, linkDoSite } from '../avisosSetor.js'
import { Recusa, hojeNoBrasil, idDaRota, lerData, lerTexto, rota } from '../rota.js'
import {
  acertarAvisos,
  avisarTrilha,
  conclusoes,
  equipe,
  lerTrilhas,
  progressosDeTodos,
  quemFaz,
  situar,
  somarDias,
} from '../trilhas.js'
import { treinamentosDe } from './treinamentos.js'
import { LIMITES_TRILHA } from '../../src/domain/treinamentos.js'

/* ============================================================
   /api/treinamentos/trilhas — montar e acompanhar as trilhas
   (atualizacao 94, server/trilhas.js)

     GET    /                  { trilhas } — todas, com quem deve fazer e
                               como cada pessoa esta em cada treinamento
     POST   /                  { titulo, descricao, assunto, sequencial,
                               publico, setores, pessoas, prazo, prazoDias,
                               certificado, itens: [{ treinamentoId,
                               obrigatorio, prazo }] } — a ordem e a da lista
     PATCH  /:id               o mesmo corpo inteiro, e `ativo`
     DELETE /:id               a trilha sai; os treinamentos e o progresso
                               ficam. Os certificados dela saem junto
                               (as cinco acima: `gerenciar_treinamentos`)
     GET    /:id/certificado   o certificado da propria pessoa
                               (`ver_treinamentos`)
     GET    /cron              a tarefa do dia (CRON_SECRET): da a trilha a
                               quem passou a dever (o colaborador novo, quem
                               mudou de setor) e lembra dos prazos

   As trilhas de cada um vem em GET /api/treinamentos/meus.
   ============================================================ */

const router = Router()
const VER = 'ver_treinamentos'
const GERENCIAR = 'gerenciar_treinamentos'

function lerIds(valor) {
  return (Array.isArray(valor) ? valor : []).map(String).filter((v) => /^\d{1,15}$/.test(v))
}

/** O corpo conferido; quem falta vira a frase que a tela mostra. */
function lerCorpo(corpo) {
  const publico = ['todos', 'setores', 'pessoas', 'novos'].includes(corpo?.publico) ? corpo.publico : 'todos'
  const setores = (Array.isArray(corpo?.setores) ? corpo.setores : []).map((s) => String(s).trim()).filter(Boolean).slice(0, 50)
  const pessoas = lerIds(corpo?.pessoas).slice(0, 500)
  if (publico === 'setores' && setores.length === 0) throw new Recusa(400, 'Escolha ao menos um setor.')
  if (publico === 'pessoas' && pessoas.length === 0) throw new Recusa(400, 'Escolha ao menos uma pessoa.')

  const usados = new Set()
  const itens = (Array.isArray(corpo?.itens) ? corpo.itens : [])
    .filter((i) => /^\d{1,15}$/.test(String(i?.treinamentoId ?? '')) && !usados.has(String(i.treinamentoId)) && usados.add(String(i.treinamentoId)))
    .map((i) => ({ id: String(i.treinamentoId), obrigatorio: i.obrigatorio !== false, prazo: lerData(i.prazo, 'prazo do treinamento') }))
  if (itens.length === 0) throw new Recusa(400, 'Coloque ao menos um treinamento na trilha.')
  if (itens.length > LIMITES_TRILHA.itens) throw new Recusa(400, `Uma trilha vai até ${LIMITES_TRILHA.itens} treinamentos.`)

  const dias = corpo?.prazoDias === null || corpo?.prazoDias === '' || corpo?.prazoDias === undefined ? null : Number(corpo.prazoDias)
  if (publico === 'novos' && dias !== null && (!Number.isInteger(dias) || dias < 1 || dias > LIMITES_TRILHA.dias)) {
    throw new Recusa(400, `O prazo vai de 1 a ${LIMITES_TRILHA.dias} dias.`)
  }
  return {
    campos: {
      titulo: lerTexto(corpo?.titulo, 'nome da trilha', LIMITES_TRILHA.titulo, { obrigatorio: true }),
      descricao: lerTexto(corpo?.descricao, 'descrição', LIMITES_TRILHA.descricao),
      assunto: lerTexto(corpo?.assunto, 'assunto', LIMITES_TRILHA.assunto),
      sequencial: corpo?.sequencial !== false,
      publico,
      setores: publico === 'setores' ? setores : [],
      pessoas: publico === 'pessoas' ? pessoas : [],
      prazo: publico === 'novos' ? null : lerData(corpo?.prazo, 'prazo da trilha'),
      prazo_dias: publico === 'novos' ? dias : null,
      certificado: corpo?.certificado !== false,
      ativo: corpo?.ativo !== false,
    },
    itens,
  }
}

const COLUNAS = ['titulo', 'descricao', 'assunto', 'sequencial', 'publico', 'setores', 'pessoas', 'prazo', 'prazo_dias', 'certificado', 'ativo']
const TIPO = { pessoas: '::bigint[]', setores: '::text[]' }

async function gravarItens(db, id, itens) {
  await db.query('DELETE FROM treinamento_trilha_item WHERE trilha_id = $1', [id])
  await db.query(
    `INSERT INTO treinamento_trilha_item (trilha_id, treinamento_id, ordem, obrigatorio, prazo)
     SELECT $1, x.t, x.ordem, x.obrigatorio, x.prazo
       FROM unnest($2::bigint[], $3::boolean[], $4::date[]) WITH ORDINALITY AS x(t, obrigatorio, prazo, ordem)`,
    [id, itens.map((i) => i.id), itens.map((i) => i.obrigatorio), itens.map((i) => i.prazo)],
  )
}

const umaSo = async (id) => (await lerTrilhas({ id, soAtivas: false }))[0] ?? null

router.get('/', exigeSessao, exige(GERENCIAR), rota('trilhas/listar', async (_req, res) => {
  const [trilhas, pessoas, progressos, feitas] = await Promise.all([
    lerTrilhas({ soAtivas: false }),
    equipe(),
    progressosDeTodos(),
    conclusoes(),
  ])
  const hoje = hojeNoBrasil()
  return res.json({
    trilhas: trilhas.map((r) => ({
      ...r,
      participantes: quemFaz(r, pessoas).map((p) => {
        const s = situar(r, p, (id) => progressos.get(p.id)?.get(id), hoje)
        return {
          usuarioId: p.id,
          feitos: s.feitos,
          total: s.total,
          percentual: s.percentual,
          concluida: s.concluida,
          atrasada: s.atrasada,
          prazo: s.prazo,
          situacoes: Object.fromEntries(s.itens.map((i) => [i.treinamentoId, i.situacao])),
          concluidaEm: feitas.get(`${r.id}:${p.id}`)?.em ?? null,
        }
      }),
    })),
  })
}))

router.post('/', exigeSessao, exige(GERENCIAR), rota('trilhas/criar', async (req, res) => {
  const { campos, itens } = lerCorpo(req.body)
  const id = await emTransacao(async (db) => {
    const { rows } = await db.query(
      `INSERT INTO treinamento_trilha (${COLUNAS.join(', ')}, criado_por)
       VALUES (${COLUNAS.map((c, i) => `$${i + 1}${TIPO[c] ?? ''}`).join(', ')}, $${COLUNAS.length + 1}) RETURNING id`,
      [...COLUNAS.map((c) => campos[c]), req.dono.sub],
    )
    await gravarItens(db, rows[0].id, itens)
    return rows[0].id
  })
  const trilha = await umaSo(id)
  await registrarAtividade(req, {
    acao: 'trilha.criada',
    categoria: 'treinamento',
    entidade: ['treinamento_trilha', id],
    descricao: 'Trilha de treinamentos criada',
    detalhes: { trilha: trilha.titulo, treinamentos: trilha.itens.length },
  })
  await avisarTrilha(trilha, { quem: String(req.dono.sub) })
  return res.status(201).json({ trilha })
}))

router.patch('/:id', exigeSessao, exige(GERENCIAR), rota('trilhas/editar', async (req, res) => {
  const id = idDaRota(req)
  const { campos, itens } = lerCorpo(req.body)
  await emTransacao(async (db) => {
    const { rowCount } = await db.query(
      `UPDATE treinamento_trilha
          SET ${COLUNAS.map((c, i) => `${c} = $${i + 2}${TIPO[c] ?? ''}`).join(', ')}, atualizado_em = now()
        WHERE id = $1`,
      [id, ...COLUNAS.map((c) => campos[c])],
    )
    if (rowCount === 0) throw new Recusa(404, 'Trilha não encontrada.')
    await gravarItens(db, id, itens)
  })
  const trilha = await umaSo(id)
  await acertarAvisos(trilha)
  await avisarTrilha(trilha, { soNovos: true, quem: String(req.dono.sub) })
  await registrarAtividade(req, {
    acao: 'trilha.editada',
    categoria: 'treinamento',
    entidade: ['treinamento_trilha', id],
    descricao: 'Trilha de treinamentos editada',
    detalhes: { trilha: trilha.titulo },
  })
  return res.json({ trilha })
}))

router.delete('/:id', exigeSessao, exige(GERENCIAR), rota('trilhas/excluir', async (req, res) => {
  const id = idDaRota(req)
  const { rows } = await query('DELETE FROM treinamento_trilha WHERE id = $1 RETURNING titulo', [id])
  if (!rows[0]) throw new Recusa(404, 'Trilha não encontrada.')
  await concluir(`trilha:${id}`)
  await registrarAtividade(req, {
    acao: 'trilha.excluida',
    categoria: 'treinamento',
    entidade: ['treinamento_trilha', id],
    descricao: 'Trilha de treinamentos excluída',
    detalhes: { trilha: rows[0].titulo },
  })
  return res.json({ ok: true })
}))

router.get('/:id/certificado', exigeSessao, exige(VER), rota('trilhas/certificado', async (req, res) => {
  const id = idDaRota(req)
  const { rows } = await query(
    `SELECT c.nome, c.titulo, c.treinamentos, c.codigo, c.concluida_em, r.certificado
       FROM treinamento_trilha_conclusao c JOIN treinamento_trilha r ON r.id = c.trilha_id
      WHERE c.trilha_id = $1 AND c.usuario_id = $2`,
    [id, req.dono.sub],
  )
  const c = rows[0]
  if (!c) throw new Recusa(404, 'Conclua a trilha para receber o certificado.')
  if (!c.certificado) throw new Recusa(404, 'Esta trilha não emite certificado.')
  return res.json({
    certificado: { nome: c.nome, trilha: c.titulo, treinamentos: c.treinamentos, codigo: c.codigo, concluidaEm: c.concluida_em },
  })
}))

/* ---------------- a tarefa do dia ---------------- */

function ehDoRelogio(cabecalho) {
  const segredo = process.env.CRON_SECRET
  if (!segredo) return false
  const resumo = (t) => crypto.createHash('sha256').update(String(t ?? '')).digest()
  return crypto.timingSafeEqual(resumo(cabecalho), resumo(`Bearer ${segredo}`))
}

/* avisa faltando 3 dias, no dia, e no dia seguinte ao vencimento */
const QUANDO = { 3: 'vence em 3 dias', 0: 'vence hoje', '-1': 'venceu ontem' }

/** Um recado por pessoa, com os treinamentos liberados cujo prazo aperta. */
async function lembrarPrazos(hoje) {
  const dias = new Map(Object.entries(QUANDO).map(([n, frase]) => [somarDias(hoje, Number(n)), frase]))
  let avisados = 0
  for (const pessoa of await equipe()) {
    const perto = (await treinamentosDe(pessoa.id)).filter(
      (t) => !t.bloqueado && !t.progresso?.concluidoEm && dias.has(t.prazo),
    )
    if (perto.length === 0) continue
    const linhas = perto.map((t) => `${t.titulo} — ${dias.get(t.prazo)}`)
    const titulo = perto.length === 1 ? `Treinamento: ${dias.get(perto[0].prazo)}` : `${perto.length} treinamentos com o prazo chegando`
    await avisarPessoas('aviso_treinamento_novo', [pessoa.id], {
      sino: {
        tipo: 'treinamento_prazo',
        chave: `treinamento_prazo:${pessoa.id}:${hoje}`,
        titulo,
        corpo: linhas.join('; '),
        url: '/core/app/treinamentos',
        detalhes: { informe: true },
      },
      mensagem: {
        titulo,
        linhas: [linhas.map((l) => `- ${l}`).join('\n')],
        link: linkDoSite('/core/app/treinamentos'),
        rotuloLink: 'Abrir os treinamentos',
      },
    })
    avisados += 1
  }
  return avisados
}

router.get('/cron', rota('trilhas/cron', async (req, res) => {
  if (!ehDoRelogio(req.headers.authorization)) throw new Recusa(401, 'Sem permissão.')
  const [trilhas, pessoas, progressos] = await Promise.all([lerTrilhas(), equipe(), progressosDeTodos()])
  let novos = 0
  for (const trilha of trilhas) novos += await avisarTrilha(trilha, { soNovos: true, pessoas, progressos })
  return res.json({ novos, avisados: await lembrarPrazos(hojeNoBrasil()) })
}))

export default router
