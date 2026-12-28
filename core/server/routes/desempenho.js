import { Router } from 'express'
import { emTransacao, query } from '../db.js'
import { cargoPode, exige, exigeSessao, meuCargo } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { avisar, concluir } from '../notificacoes.js'
import { dataBr } from '../avisosSetor.js'
import { Recusa, hojeNoBrasil, idDaRota, lerData, lerTexto, rota } from '../rota.js'
import {
  LIMITES_PROVA,
  acertou,
  corrigir,
  erroParaPublicar,
  limparPerguntas,
  limparRespostas,
  semGabarito,
} from '../../src/domain/desempenho.js'

/* ============================================================
   /api/desempenho — a Avaliação de Desempenho (atualizacao 93)

   Quem responde (so precisa estar no publico da prova):
     GET    /minhas                 as pendentes e as feitas
     GET    /minhas/:id             uma; feita, vem com a correcao
     POST   /minhas/:id/iniciar     comeca (ou continua): as perguntas, sem o
                                    gabarito, e quantos segundos restam
     PUT    /minhas/:id/rascunho    { respostas, saidas }: guarda no caminho
     POST   /minhas/:id/enviar      { respostas, saidas }: corrige e mostra

   A supervisora:
     GET    /                       a lista (`ver_exc_avaliacao_de_desempenho`)
     O resto e `desempenho_editar`, porque mostra o gabarito:
     GET    /:id · POST / · PATCH /:id (so rascunho) · DELETE /:id
     POST   /:id/publicar | /:id/rascunho | /:id/encerrar | /:id/duplicar
     GET    /:id/resultados         quem fez, quem falta, a nota e o acerto
                                    de cada pergunta
     DELETE /:id/respostas/:usuario libera a pessoa para fazer de novo

   O relogio e o do SERVIDOR: `limite_em` nasce no iniciar, e fechar a aba ou
   mexer na hora do computador nao da mais tempo. Passou do limite, vale o que
   estava guardado. A pessoa que montou a prova nao entra no publico dela.
   ============================================================ */

const router = Router()
const VER = 'ver_exc_avaliacao_de_desempenho'
const EDITAR = 'desempenho_editar'
/* a folga da rede entre o relogio zerar na tela e o envio chegar */
const FOLGA_MS = 20_000
const chaveDoAviso = (id) => `avaliacao_desempenho:${id}`

const paraProva = (l) => ({
  id: String(l.id),
  titulo: l.titulo,
  descricao: l.descricao ?? '',
  perguntas: l.perguntas,
  publico: l.publico,
  setores: l.setores,
  pessoas: l.pessoas.map(String),
  tempoMin: l.tempo_min,
  prazo: l.prazo ?? '',
  situacao: l.situacao,
  criadoPor: l.criado_por ? String(l.criado_por) : null,
  publicadaEm: l.publicada_em,
})

async function equipe(usuarioId = null) {
  const { rows } = await query(
    `SELECT u.id, u.name AS nome, c.chave AS setor_chave, c.nome AS setor
       FROM usuario u LEFT JOIN cargo c ON c.id = u.cargo_id
      WHERE u.ativo AND NOT coalesce(c.painel_tv, false) AND ($1::bigint IS NULL OR u.id = $1)
      ORDER BY u.name`,
    [usuarioId],
  )
  return rows.map((l) => ({ ...l, id: String(l.id) }))
}

const quemResponde = (prova, pessoas) =>
  pessoas.filter(
    (p) =>
      p.id !== prova.criadoPor &&
      (prova.publico === 'todos' ||
        (prova.publico === 'setores' ? prova.setores.includes(p.setor_chave) : prova.pessoas.includes(p.id))),
  )

async function lerProva(id, db = { query }, trava = '') {
  const { rows } = await db.query(`SELECT * FROM avaliacao_prova WHERE id = $1 ${trava}`, [id])
  if (!rows[0]) throw new Recusa(404, 'Esta avaliação não existe mais.')
  return paraProva(rows[0])
}

/** Corrige e fecha a resposta `id` com o que foi mandado (ou, atrasada, com o que estava guardado). */
async function finalizar(id, { respostas = null, saidas = 0, encerrando = false } = {}) {
  return emTransacao(async (db) => {
    const { rows } = await db.query('SELECT * FROM avaliacao_resposta WHERE id = $1 FOR UPDATE', [id])
    const r = rows[0]
    if (!r || r.finalizada_em) return false
    const atrasou = Boolean(r.limite_em) && Date.now() > new Date(r.limite_em).getTime() + FOLGA_MS
    const prova = await lerProva(r.prova_id, db)
    const valem = respostas && !atrasou ? limparRespostas(prova.perguntas, respostas) : r.respostas
    const { acertos, nota } = corrigir(prova.perguntas, valem)
    const porTempo = Boolean(r.limite_em) && Date.now() >= new Date(r.limite_em).getTime() - 1000
    await db.query(
      `UPDATE avaliacao_resposta SET respostas = $2, acertos = $3, nota = $4, por_tempo = $5,
              saidas = greatest(saidas, $6), finalizada_em = now() WHERE id = $1`,
      [id, JSON.stringify(valem), acertos, nota, porTempo && !encerrando, saidas],
    )
    await db.query('UPDATE notificacao SET concluida_em = now() WHERE usuario_id = $1 AND chave = $2 AND concluida_em IS NULL', [
      r.usuario_id,
      chaveDoAviso(r.prova_id),
    ])
    return true
  })
}

/** Quem deixou o tempo acabar com a aba fechada: fecha com o que estava guardado. */
async function fecharVencidas() {
  const { rows } = await query(
    `SELECT id FROM avaliacao_resposta
      WHERE finalizada_em IS NULL AND limite_em < now() - make_interval(secs => $1) LIMIT 200`,
    [FOLGA_MS / 1000],
  )
  for (const { id } of rows) await finalizar(id)
}

const lerSaidas = (valor) => Math.min(9999, Math.max(0, Math.round(Number(valor) || 0)))

/** A prova corrigida, pergunta por pergunta. */
const correcao = (prova, r) => ({
  nota: Number(r.nota),
  acertos: r.acertos,
  total: prova.perguntas.length,
  porTempo: r.por_tempo,
  finalizadaEm: r.finalizada_em,
  perguntas: prova.perguntas.map((p) => ({
    ...p,
    marcada: r.respostas[p.id] ?? (p.tipo === 'curta' ? '' : []),
    acertou: acertou(p, r.respostas[p.id]),
  })),
})

/* ---------------- quem responde ---------------- */

/** As provas da pessoa (as publicadas para ela e as que ja fez). Tambem em meuPainel.js. */
export async function provasDe(usuarioId) {
  const [eu] = await equipe(usuarioId)
  if (!eu) return []
  const { rows } = await query(
    `SELECT p.*, r.id AS resposta_id, r.iniciada_em, r.finalizada_em, r.nota, r.acertos
       FROM avaliacao_prova p LEFT JOIN avaliacao_resposta r ON r.prova_id = p.id AND r.usuario_id = $1
      WHERE p.situacao = 'publicada' OR r.id IS NOT NULL
      ORDER BY (r.finalizada_em IS NOT NULL), p.prazo NULLS LAST, p.id DESC`,
    [usuarioId],
  )
  return rows
    .map((l) => ({ prova: paraProva(l), l }))
    .filter(({ prova, l }) => l.finalizada_em || (prova.situacao === 'publicada' && (l.resposta_id || quemResponde(prova, [eu]).length)))
    .map(({ prova, l }) => ({
      id: prova.id,
      titulo: prova.titulo,
      descricao: prova.descricao,
      tempoMin: prova.tempoMin,
      prazo: prova.prazo,
      perguntas: prova.perguntas.length,
      comecou: Boolean(l.resposta_id),
      feitaEm: l.finalizada_em,
      nota: l.finalizada_em ? Number(l.nota) : null,
      acertos: l.acertos,
    }))
}

/** O "!" vermelho do menu: quantas avaliacoes faltam para a pessoa. */
export async function avaliacoesNoMenu(usuarioId) {
  try {
    return { 'minhas-avaliacoes': (await provasDe(usuarioId)).filter((p) => !p.feitaEm).length }
  } catch (erro) {
    if (erro.code === '42P01' || erro.code === '42703') return {}
    throw erro
  }
}

router.get(
  '/minhas',
  exigeSessao,
  rota('desempenho/minhas', async (req, res) => {
    await fecharVencidas()
    return res.json({ hoje: hojeNoBrasil(), avaliacoes: await provasDe(req.dono.sub) })
  }),
)

const respostaDe = async (provaId, usuarioId) =>
  (await query('SELECT * FROM avaliacao_resposta WHERE prova_id = $1 AND usuario_id = $2', [provaId, usuarioId])).rows[0] ?? null

router.get(
  '/minhas/:id',
  exigeSessao,
  rota('desempenho/minha', async (req, res) => {
    const id = idDaRota(req)
    await fecharVencidas()
    const avaliacao = (await provasDe(req.dono.sub)).find((p) => p.id === id)
    if (!avaliacao) throw new Recusa(404, 'Esta avaliação não está disponível para você.')
    if (!avaliacao.feitaEm) return res.json({ avaliacao })
    return res.json({ avaliacao, correcao: correcao(await lerProva(id), await respostaDe(id, req.dono.sub)) })
  }),
)

router.post(
  '/minhas/:id/iniciar',
  exigeSessao,
  rota('desempenho/iniciar', async (req, res) => {
    const id = idDaRota(req)
    await fecharVencidas()
    const [eu] = await equipe(req.dono.sub)
    const { prova, r, nova } = await emTransacao(async (db) => {
      /* a trava segura a supervisora de mudar as perguntas neste instante */
      const lida = await lerProva(id, db, 'FOR SHARE')
      if (lida.situacao !== 'publicada' || !eu) throw new Recusa(409, 'Esta avaliação não está aberta.')
      const { rows: ja } = await db.query('SELECT * FROM avaliacao_resposta WHERE prova_id = $1 AND usuario_id = $2', [id, eu.id])
      if (ja[0]) return { prova: lida, r: ja[0], nova: false }
      if (!quemResponde(lida, [eu]).length) throw new Recusa(403, 'Esta avaliação não é para você.')
      const { rows } = await db.query(
        `INSERT INTO avaliacao_resposta (prova_id, usuario_id, limite_em)
         VALUES ($1, $2, now() + make_interval(mins => $3::int))
         ON CONFLICT (prova_id, usuario_id) DO UPDATE SET prova_id = EXCLUDED.prova_id RETURNING *`,
        [id, eu.id, lida.tempoMin],
      )
      return { prova: lida, r: rows[0], nova: true }
    })
    if (r.finalizada_em) throw new Recusa(409, 'Você já fez esta avaliação.')
    if (nova) {
      await registrarAtividade(req, {
        acao: 'desempenho.iniciada',
        categoria: 'desempenho',
        entidade: ['avaliacao_prova', id],
        descricao: 'Avaliação de desempenho iniciada',
        detalhes: { avaliacao: prova.titulo },
      })
    }
    res.set('Cache-Control', 'no-store')
    return res.json({
      titulo: prova.titulo,
      perguntas: semGabarito(prova.perguntas),
      respostas: r.respostas,
      saidas: r.saidas,
      restanteSeg: r.limite_em ? Math.max(0, Math.floor((new Date(r.limite_em).getTime() - Date.now()) / 1000)) : null,
    })
  }),
)

router.put(
  '/minhas/:id/rascunho',
  exigeSessao,
  rota('desempenho/rascunho', async (req, res) => {
    const id = idDaRota(req)
    const prova = await lerProva(id)
    await query(
      `UPDATE avaliacao_resposta SET respostas = $3, saidas = greatest(saidas, $4)
        WHERE prova_id = $1 AND usuario_id = $2 AND finalizada_em IS NULL
          AND (limite_em IS NULL OR limite_em > now() - make_interval(secs => $5))`,
      [id, req.dono.sub, JSON.stringify(limparRespostas(prova.perguntas, req.body?.respostas)), lerSaidas(req.body?.saidas), FOLGA_MS / 1000],
    )
    return res.json({ ok: true })
  }),
)

router.post(
  '/minhas/:id/enviar',
  exigeSessao,
  rota('desempenho/enviar', async (req, res) => {
    const id = idDaRota(req)
    const r = await respostaDe(id, req.dono.sub)
    if (!r) throw new Recusa(409, 'Comece a avaliação antes de enviar.')
    const fechou = await finalizar(r.id, { respostas: req.body?.respostas ?? {}, saidas: lerSaidas(req.body?.saidas) })
    const prova = await lerProva(id)
    const resultado = correcao(prova, await respostaDe(id, req.dono.sub))
    if (fechou) {
      await registrarAtividade(req, {
        acao: 'desempenho.enviada',
        categoria: 'desempenho',
        entidade: ['avaliacao_prova', id],
        descricao: 'Avaliação de desempenho concluída',
        detalhes: { avaliacao: prova.titulo, nota: resultado.nota },
      })
    }
    return res.json({ correcao: resultado })
  }),
)

/* ---------------- a supervisora ---------------- */

function lerCampos(b = {}) {
  const publico = ['todos', 'setores', 'pessoas'].includes(b.publico) ? b.publico : 'todos'
  const setores = publico === 'setores' ? [...new Set((Array.isArray(b.setores) ? b.setores : []).map(String))].slice(0, 100) : []
  const pessoas =
    publico === 'pessoas' ? [...new Set((Array.isArray(b.pessoas) ? b.pessoas : []).map(String))].filter((p) => /^\d{1,15}$/.test(p)).slice(0, 1000) : []
  const tempo = b.tempoMin ? Number(b.tempoMin) : null
  if (tempo !== null && (!Number.isInteger(tempo) || tempo < 1 || tempo > LIMITES_PROVA.minutos)) {
    throw new Recusa(400, `O tempo vai de 1 a ${LIMITES_PROVA.minutos} minutos.`)
  }
  return [
    lerTexto(b.titulo, 'Título', LIMITES_PROVA.titulo, { obrigatorio: true }),
    lerTexto(b.descricao, 'Descrição', 2000),
    JSON.stringify(limparPerguntas(b.perguntas)),
    publico,
    setores,
    pessoas,
    tempo,
    lerData(b.prazo, 'prazo'),
  ]
}

const anotar = (req, acao, descricao, prova) =>
  registrarAtividade(req, {
    acao: `desempenho.${acao}`,
    categoria: 'desempenho',
    entidade: ['avaliacao_prova', prova.id],
    descricao,
    detalhes: { avaliacao: prova.titulo },
  })

router.get(
  '/',
  exigeSessao,
  exige(VER),
  rota('desempenho/ler', async (req, res) => {
    await fecharVencidas()
    const [provas, feitas, pessoas, meu] = await Promise.all([
      query('SELECT * FROM avaliacao_prova ORDER BY id DESC LIMIT 500'),
      query('SELECT prova_id, usuario_id, nota FROM avaliacao_resposta WHERE finalizada_em IS NOT NULL'),
      equipe(),
      meuCargo(req.dono.sub),
    ])
    const porProva = new Map()
    for (const f of feitas.rows) porProva.set(String(f.prova_id), [...(porProva.get(String(f.prova_id)) ?? []), f])
    return res.json({
      hoje: hojeNoBrasil(),
      pode: { editar: cargoPode(meu, EDITAR) },
      provas: provas.rows.map((l) => {
        const { perguntas, ...prova } = paraProva(l)
        const respostas = porProva.get(prova.id) ?? []
        const ids = new Set([...quemResponde(prova, pessoas).map((p) => p.id), ...respostas.map((r) => String(r.usuario_id))])
        return {
          ...prova,
          perguntas: perguntas.length,
          convidados: ids.size,
          feitas: respostas.length,
          media: respostas.length ? respostas.reduce((s, r) => s + Number(r.nota), 0) / respostas.length : null,
        }
      }),
    })
  }),
)

router.get(
  '/:id',
  exigeSessao,
  exige(VER),
  exige(EDITAR),
  rota('desempenho/uma', async (req, res) => res.json({ prova: await lerProva(idDaRota(req)) })),
)

router.post(
  '/',
  exigeSessao,
  exige(VER),
  exige(EDITAR),
  rota('desempenho/criar', async (req, res) => {
    const { rows } = await query(
      `INSERT INTO avaliacao_prova (titulo, descricao, perguntas, publico, setores, pessoas, tempo_min, prazo, criado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [...lerCampos(req.body), req.dono.sub],
    )
    const prova = paraProva(rows[0])
    await anotar(req, 'criada', 'Avaliação de desempenho criada', prova)
    return res.status(201).json({ prova })
  }),
)

router.patch(
  '/:id',
  exigeSessao,
  exige(VER),
  exige(EDITAR),
  rota('desempenho/mudar', async (req, res) => {
    const { rows } = await query(
      `UPDATE avaliacao_prova SET titulo = $1, descricao = $2, perguntas = $3, publico = $4, setores = $5, pessoas = $6,
              tempo_min = $7, prazo = $8, atualizado_em = now()
        WHERE id = $9 AND situacao = 'rascunho' RETURNING *`,
      [...lerCampos(req.body), idDaRota(req)],
    )
    if (!rows[0]) throw new Recusa(409, 'Só dá para editar enquanto é rascunho.')
    return res.json({ prova: paraProva(rows[0]) })
  }),
)

router.delete(
  '/:id',
  exigeSessao,
  exige(VER),
  exige(EDITAR),
  rota('desempenho/excluir', async (req, res) => {
    const prova = await lerProva(idDaRota(req))
    await query('DELETE FROM avaliacao_prova WHERE id = $1', [prova.id])
    await concluir(chaveDoAviso(prova.id))
    await anotar(req, 'excluida', 'Avaliação de desempenho excluída', prova)
    return res.status(204).end()
  }),
)

router.post(
  '/:id/publicar',
  exigeSessao,
  exige(VER),
  exige(EDITAR),
  rota('desempenho/publicar', async (req, res) => {
    const id = idDaRota(req)
    const pessoas = await equipe()
    const { prova, ids } = await emTransacao(async (db) => {
      const lida = await lerProva(id, db, 'FOR UPDATE')
      if (lida.situacao === 'publicada') throw new Recusa(409, 'Esta avaliação já está publicada.')
      const erro = erroParaPublicar(lida.perguntas)
      if (erro) throw new Recusa(400, erro)
      const { rows: feitas } = await db.query('SELECT usuario_id FROM avaliacao_resposta WHERE prova_id = $1', [id])
      const ja = new Set(feitas.map((f) => String(f.usuario_id)))
      const faltam = quemResponde(lida, pessoas).map((p) => p.id).filter((p) => !ja.has(p))
      if (!faltam.length && !ja.size) throw new Recusa(400, 'Ninguém está no público desta avaliação (quem monta não responde a própria).')
      await db.query("UPDATE avaliacao_prova SET situacao = 'publicada', publicada_em = now(), atualizado_em = now() WHERE id = $1", [id])
      return { prova: { ...lida, situacao: 'publicada' }, ids: faltam }
    })
    await avisar(ids, {
      tipo: 'avaliacao_desempenho',
      chave: chaveDoAviso(id),
      titulo: `Avaliação para responder: ${prova.titulo}`,
      corpo: [prova.prazo && `Responda até ${dataBr(prova.prazo)}.`, prova.tempoMin && `Você terá ${prova.tempoMin} min.`].filter(Boolean).join(' '),
      url: `/core/app/minhas-avaliacoes/${id}`,
    })
    await anotar(req, 'publicada', 'Avaliação de desempenho publicada', prova)
    return res.json({ avisadas: ids.length })
  }),
)

router.post(
  '/:id/rascunho',
  exigeSessao,
  exige(VER),
  exige(EDITAR),
  rota('desempenho/voltar', async (req, res) => {
    const id = idDaRota(req)
    const prova = await emTransacao(async (db) => {
      const lida = await lerProva(id, db, 'FOR UPDATE')
      const { rows } = await db.query('SELECT 1 FROM avaliacao_resposta WHERE prova_id = $1 LIMIT 1', [id])
      if (rows[0]) throw new Recusa(409, 'Alguém já começou esta avaliação. Duplique para mudar as perguntas.')
      await db.query("UPDATE avaliacao_prova SET situacao = 'rascunho', publicada_em = NULL WHERE id = $1", [id])
      return lida
    })
    await concluir(chaveDoAviso(id))
    await anotar(req, 'rascunho', 'Avaliação de desempenho voltou para rascunho', prova)
    return res.json({ ok: true })
  }),
)

router.post(
  '/:id/encerrar',
  exigeSessao,
  exige(VER),
  exige(EDITAR),
  rota('desempenho/encerrar', async (req, res) => {
    const id = idDaRota(req)
    const { rows } = await query("UPDATE avaliacao_prova SET situacao = 'encerrada', atualizado_em = now() WHERE id = $1 AND situacao = 'publicada' RETURNING *", [id])
    if (!rows[0]) throw new Recusa(409, 'Esta avaliação não está publicada.')
    /* quem estava no meio: vale o que ja tinha respondido */
    const { rows: abertas } = await query('SELECT id FROM avaliacao_resposta WHERE prova_id = $1 AND finalizada_em IS NULL', [id])
    for (const a of abertas) await finalizar(a.id, { encerrando: true })
    await concluir(chaveDoAviso(id))
    await anotar(req, 'encerrada', 'Avaliação de desempenho encerrada', paraProva(rows[0]))
    return res.json({ ok: true })
  }),
)

router.post(
  '/:id/duplicar',
  exigeSessao,
  exige(VER),
  exige(EDITAR),
  rota('desempenho/duplicar', async (req, res) => {
    const { rows } = await query(
      `INSERT INTO avaliacao_prova (titulo, descricao, perguntas, publico, setores, pessoas, tempo_min, criado_por)
       SELECT left(titulo, 140) || ' (cópia)', descricao, perguntas, publico, setores, pessoas, tempo_min, $2
         FROM avaliacao_prova WHERE id = $1 RETURNING *`,
      [idDaRota(req), req.dono.sub],
    )
    if (!rows[0]) throw new Recusa(404, 'Esta avaliação não existe mais.')
    const prova = paraProva(rows[0])
    await anotar(req, 'criada', 'Avaliação de desempenho duplicada', prova)
    return res.status(201).json({ prova })
  }),
)

router.get(
  '/:id/resultados',
  exigeSessao,
  exige(VER),
  exige(EDITAR),
  rota('desempenho/resultados', async (req, res) => {
    const id = idDaRota(req)
    await fecharVencidas()
    const prova = await lerProva(id)
    const [{ rows }, pessoas] = await Promise.all([
      query(
        `SELECT r.*, u.name AS nome, c.nome AS setor FROM avaliacao_resposta r
           JOIN usuario u ON u.id = r.usuario_id LEFT JOIN cargo c ON c.id = u.cargo_id
          WHERE r.prova_id = $1 ORDER BY r.nota DESC NULLS LAST, u.name`,
        [id],
      ),
      equipe(),
    ])
    const ja = new Set(rows.map((r) => String(r.usuario_id)))
    const feitas = rows.filter((r) => r.finalizada_em)
    return res.json({
      prova,
      pessoas: rows.map((r) => ({
        id: String(r.usuario_id),
        nome: r.nome,
        setor: r.setor ?? null,
        iniciadaEm: r.iniciada_em,
        minutos: r.finalizada_em ? Math.max(1, Math.round((new Date(r.finalizada_em) - new Date(r.iniciada_em)) / 60_000)) : null,
        saidas: r.saidas,
        correcao: r.finalizada_em ? correcao(prova, r) : null,
      })),
      faltam: prova.situacao === 'publicada' ? quemResponde(prova, pessoas).filter((p) => !ja.has(p.id)).map(({ id: i, nome, setor }) => ({ id: i, nome, setor })) : [],
      porPergunta: prova.perguntas.map((p) => ({
        id: p.id,
        titulo: p.titulo,
        pct: feitas.length ? Math.round((feitas.filter((r) => acertou(p, r.respostas[p.id])).length / feitas.length) * 100) : null,
      })),
    })
  }),
)

router.delete(
  '/:id/respostas/:usuario',
  exigeSessao,
  exige(VER),
  exige(EDITAR),
  rota('desempenho/liberar', async (req, res) => {
    const prova = await lerProva(idDaRota(req))
    const usuario = idDaRota(req, 'usuario')
    if (usuario === String(req.dono.sub)) throw new Recusa(403, 'Outra pessoa precisa liberar a sua avaliação.')
    const { rowCount } = await query('DELETE FROM avaliacao_resposta WHERE prova_id = $1 AND usuario_id = $2', [prova.id, usuario])
    if (!rowCount) throw new Recusa(404, 'Esta pessoa ainda não começou.')
    if (prova.situacao === 'publicada') {
      await avisar([usuario], {
        tipo: 'avaliacao_desempenho',
        chave: chaveDoAviso(prova.id),
        titulo: `Avaliação liberada de novo: ${prova.titulo}`,
        corpo: 'Você pode responder outra vez.',
        url: `/core/app/minhas-avaliacoes/${prova.id}`,
      })
    }
    await anotar(req, 'liberada', 'Avaliação de desempenho liberada para refazer', prova)
    return res.status(204).end()
  }),
)

export default router
