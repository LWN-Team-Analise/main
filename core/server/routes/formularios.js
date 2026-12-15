import { Router } from 'express'
import { emTransacao, query } from '../db.js'
import { exige, exigeSessao, tratar } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { nomeDe } from '../avisosSetor.js'
import { concluir } from '../notificacoes.js'
import {
  ENCERRADO,
  canaisDoEnvio,
  chaveDasRespostas,
  chaveDoConvite,
  criarLinks,
  enviosAbertos,
  formularioPorId,
  mandarLinks,
  obraNaoServe,
  pessoasParaEnviar,
  respostasDoFormulario,
  resultadoDoLink,
} from '../formularioEquipe.js'
import { LIMITES, copiarPergunta, lerFormulario, lerPerguntas, problemasDoFormulario } from '../../src/domain/formularioEquipe.js'

/* ============================================================
   /api/formularios — os questionarios para a equipe (atualizacao 75,
   server/formularioEquipe.js). Tudo aqui pede `formularios_equipe`.

     GET    /                    { formularios } — a lista, sem as perguntas
     POST   /                    o formulario novo (o corpo e opcional)
     GET    /:id                 { formulario }
     PATCH  /:id                 { base, formulario } — grava o formulario
                                 inteiro. `base` e o atualizadoEm que a tela
                                 tinha: se outra pessoa gravou no meio, 409.
                                 A imagem que nao mudou vem como `true`
     POST   /:id/duplicar        uma copia, sem envios nem respostas
     POST   /:id/encerrar        { encerrado } — para de receber (ou volta)
     DELETE /:id                 apaga com os envios e as respostas
     GET    /:id/pessoas?obra=   { pessoas, canais } — para quem pode ir, e o
                                 que ja houve com cada um (naquela obra)
     POST   /:id/enviar          { pessoas, meios, recado, soLinks, obraId } —
                                 com a obra, a nota aparece nela
     POST   /:id/lembrar         { meios, recado } — quem ainda nao respondeu
     GET    /:id/respostas       { envios, respostas, enviados, respondidos }
     DELETE /:id/envios/:envio   cancela o link de quem nao respondeu
     DELETE /:id/respostas/:resposta
   ============================================================ */

const router = Router()
router.use(exigeSessao, exige('formularios_equipe'))

const MEIOS = ['teams', 'email', 'whatsapp']
const NAO_EXISTE = 'Este formulário não existe mais.'
const idValido = (valor) => /^\d{1,15}$/.test(String(valor ?? ''))
const uuidValido = (valor) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(valor ?? ''))

/** O motivo que a tela mostra, com o status; `extra` vai junto no corpo. */
const parar = (status, mensagem, extra) => Object.assign(new Error(mensagem), { status, extra })

/** A rota, com o erro tratado num lugar so. */
const rota = (onde, fazer) => async (req, res) => {
  try {
    return await fazer(req, res)
  } catch (erro) {
    if (erro.code === '42P01' || erro.code === '42703') {
      const falta =
        erro.code === '42P01' ? 'os formulários da equipe (atualização 75' : 'a obra nos formulários da equipe (atualização 77'
      return res.status(503).json({ erro: `O banco ainda não tem ${falta} em core/db). Rode npm run db:atualizar.` })
    }
    if (erro.status >= 400 && erro.status < 500) return res.status(erro.status).json({ erro: erro.message, ...erro.extra })
    return tratar(erro, res, `formularios/${onde}`)
  }
}

/** A rota de UM formulario: o do endereco chega lido, como terceiro. */
const comFormulario = (onde, fazer) =>
  rota(onde, async (req, res) => {
    const formulario = idValido(req.params.id) ? await formularioPorId(req.params.id) : null
    if (!formulario) throw parar(404, NAO_EXISTE)
    return fazer(req, res, formulario)
  })

const registrar = (req, formulario, acao, descricao) =>
  registrarAtividade(req, {
    acao: `formulario.${acao}`,
    categoria: 'avaliacao',
    entidade: ['formulario', formulario.id],
    descricao,
    detalhes: { formulario: formulario.titulo },
  })

router.get(
  '/',
  rota('lista', async (_req, res) => {
    const { rows } = await query(
      `SELECT f.id, f.titulo, f.cor, f.anonimo, f.encerrado_em, f.criado_em, f.atualizado_em, u.name AS criador,
              (SELECT count(*)::int FROM jsonb_array_elements(f.perguntas) p WHERE p ->> 'tipo' <> 'secao') AS perguntas,
              count(e.id)::int AS enviados, count(e.respondido_em)::int AS respondidos
         FROM formulario f
         LEFT JOIN usuario u ON u.id = f.criado_por
         LEFT JOIN formulario_envio e ON e.formulario_id = f.id
        GROUP BY f.id, u.name
        ORDER BY f.atualizado_em DESC`,
    )
    return res.json({
      formularios: rows.map((l) => ({
        id: String(l.id),
        titulo: l.titulo,
        cor: l.cor,
        anonimo: l.anonimo,
        perguntas: l.perguntas,
        encerradoEm: l.encerrado_em,
        criadoEm: l.criado_em,
        atualizadoEm: l.atualizado_em,
        criadoPorNome: l.criador ?? null,
        enviados: l.enviados,
        respondidos: l.respondidos,
      })),
    })
  }),
)

/* ---------------- montar ---------------- */

/* o banco guarda microssegundos e o navegador milissegundos: cortado na
   gravacao, o `base` que volta compara igual */
const AGORA = "date_trunc('milliseconds', clock_timestamp())"

async function criar(f, porId) {
  const { rows } = await query(
    `INSERT INTO formulario (titulo, descricao, imagem, cor, agradecimento, anonimo, perguntas,
                             criado_por, atualizado_por, criado_em, atualizado_em)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, ${AGORA}, ${AGORA}) RETURNING id`,
    [f.titulo, f.descricao, f.imagem, f.cor, f.agradecimento, f.anonimo, JSON.stringify(f.perguntas), porId],
  )
  return formularioPorId(rows[0].id)
}

router.post(
  '/',
  rota('criar', async (req, res) => {
    const formulario = await criar(lerFormulario(req.body), req.dono.sub)
    await registrar(req, formulario, 'criado', 'Formulário da equipe criado')
    return res.status(201).json({ formulario })
  }),
)

router.get(
  '/:id',
  comFormulario('ler', (_req, res, formulario) => res.json({ formulario })),
)

/* a imagem que nao mudou vem como `true`: sem isso, cada tecla gravada
   mandaria de volta todas as fotos do formulario */
function comAsImagens(corpo, atual) {
  const daPergunta = new Map(atual.perguntas.map((p) => [p.id, p.imagem]))
  return {
    ...corpo,
    imagem: corpo?.imagem === true ? atual.imagem : corpo?.imagem,
    perguntas: (Array.isArray(corpo?.perguntas) ? corpo.perguntas : []).map((p) =>
      p?.imagem === true ? { ...p, imagem: daPergunta.get(String(p.id)) ?? null } : p,
    ),
  }
}

router.patch(
  '/:id',
  rota('gravar', async (req, res) => {
    const { id } = req.params
    if (!idValido(id)) throw parar(404, NAO_EXISTE)
    const atualizadoEm = await emTransacao(async (db) => {
      const atual = await formularioPorId(id, { db, travar: true })
      if (!atual) throw parar(404, NAO_EXISTE)
      if (new Date(atual.atualizadoEm).getTime() !== new Date(req.body?.base ?? 0).getTime()) {
        throw parar(409, `${atual.atualizadoPorNome ?? 'Outra pessoa'} alterou este formulário em outra tela.`, { conflito: true })
      }
      const f = lerFormulario(comAsImagens(req.body?.formulario, atual))
      /* quem ja recebeu leu que era (ou que nao era) anonimo */
      if (f.anonimo !== atual.anonimo && atual.enviados > 0) {
        throw parar(400, 'Depois de enviado, o formulário não muda entre anônimo e identificado. Duplique para mudar.')
      }
      const perguntas = JSON.stringify(f.perguntas)
      if (perguntas.length + (f.imagem?.length ?? 0) > LIMITES.bytesDoFormulario) {
        throw parar(413, 'As imagens deste formulário passam do limite. Tire alguma ou use imagens menores.')
      }
      const { rows } = await db.query(
        `UPDATE formulario SET titulo = $2, descricao = $3, imagem = $4, cor = $5, agradecimento = $6, anonimo = $7,
                perguntas = $8, atualizado_por = $9, atualizado_em = ${AGORA}
          WHERE id = $1 RETURNING atualizado_em`,
        [id, f.titulo, f.descricao, f.imagem, f.cor, f.agradecimento, f.anonimo, perguntas, req.dono.sub],
      )
      return rows[0].atualizado_em
    })
    return res.json({ atualizadoEm })
  }),
)

/* a copia tem ids novos, e a ramificacao acompanha */
function perguntasCopiadas(perguntas) {
  const copias = perguntas.map(copiarPergunta)
  const novo = new Map(perguntas.map((p, i) => [p.id, copias[i].id]))
  copias.forEach((copia, i) => {
    copia.opcoes?.forEach((opcao, j) => {
      const { irPara } = perguntas[i].opcoes[j]
      if (irPara) opcao.irPara = novo.get(irPara) ?? irPara
    })
  })
  return lerPerguntas(copias)
}

router.post(
  '/:id/duplicar',
  comFormulario('duplicar', async (req, res, f) => {
    const titulo = `${f.titulo || 'Formulário sem título'} (cópia)`.slice(0, LIMITES.titulo)
    const formulario = await criar({ ...f, titulo, perguntas: perguntasCopiadas(f.perguntas) }, req.dono.sub)
    await registrar(req, formulario, 'criado', 'Formulário da equipe duplicado')
    return res.status(201).json({ formulario })
  }),
)

router.post(
  '/:id/encerrar',
  comFormulario('encerrar', async (req, res, f) => {
    const encerrado = req.body?.encerrado !== false
    await query(`UPDATE formulario SET encerrado_em = ${encerrado ? 'coalesce(encerrado_em, now())' : 'NULL'} WHERE id = $1`, [f.id])
    if (encerrado) await concluir(chaveDoConvite(f.id))
    await registrar(req, f, encerrado ? 'encerrado' : 'reaberto', `Formulário da equipe ${encerrado ? 'encerrado' : 'reaberto'}`)
    const { encerradoEm } = await formularioPorId(f.id)
    return res.json({ encerradoEm })
  }),
)

router.delete(
  '/:id',
  comFormulario('apagar', async (req, res, f) => {
    await query('DELETE FROM formulario WHERE id = $1', [f.id])
    await Promise.all([concluir(chaveDoConvite(f.id)), concluir(chaveDasRespostas(f.id))])
    await registrar(req, f, 'apagado', 'Formulário da equipe excluído')
    return res.json({ ok: true })
  }),
)

/* ---------------- enviar ---------------- */

/** A obra pedida (ou null). Estoura com o motivo quando ela nao serve. */
async function obraDoPedido(f, valor) {
  if (valor === undefined || valor === null || valor === '') return null
  if (!idValido(valor)) throw parar(400, 'Escolha a obra de novo.')
  const porque = await obraNaoServe(f, String(valor))
  if (porque) throw parar(409, porque)
  return String(valor)
}

router.get(
  '/:id/pessoas',
  comFormulario('pessoas', async (req, res, f) => {
    const obraId = await obraDoPedido(f, req.query.obra)
    const [pessoas, canais] = await Promise.all([pessoasParaEnviar(f, obraId), canaisDoEnvio()])
    return res.json({ pessoas, canais })
  }),
)

/** Da para mandar este formulario? Estoura com o motivo. */
function confereEnvio(f) {
  if (f.encerradoEm) throw parar(409, `${ENCERRADO} Reabra para enviar.`)
  const faltas = problemasDoFormulario(f)
  if (faltas.length > 0) throw parar(400, faltas[0].texto, { faltas })
}

/** Por onde, quem e o recado: igual no envio e no lembrete. */
const comoMandar = async (req) => ({
  meios: MEIOS.filter((m) => Array.isArray(req.body?.meios) && req.body.meios.includes(m)),
  quem: (await nomeDe(req.dono.sub)) || 'A LWN',
  recado: String(req.body?.recado ?? '').trim().slice(0, 600),
})

router.post(
  '/:id/enviar',
  comFormulario('enviar', async (req, res, f) => {
    confereEnvio(f)
    const pedidos = Array.isArray(req.body?.pessoas) ? req.body.pessoas.map(String) : []
    const ids = [...new Set(pedidos)].filter(idValido).slice(0, 1000)
    if (ids.length === 0) throw parar(400, 'Escolha quem vai receber.')

    const obraId = await obraDoPedido(f, req.body?.obraId)
    const envios = await criarLinks(f, ids, req.dono.sub, obraId)
    /* o manual: so os links, e quem pediu leva cada um */
    const resultados =
      req.body?.soLinks === true ? envios.map(resultadoDoLink) : await mandarLinks(f, envios, await comoMandar(req))
    const n = resultados.length
    if (n > 0) {
      const daObra = envios[0].obra ? ` (obra ${envios[0].obra})` : ''
      await registrar(req, f, 'enviado', `Formulário da equipe enviado para ${n} pessoa${n === 1 ? '' : 's'}${daObra}`)
    }
    return res.json({ resultados, foraDoEnvio: ids.length - n })
  }),
)

router.post(
  '/:id/lembrar',
  comFormulario('lembrar', async (req, res, f) => {
    confereEnvio(f)
    const resultados = await mandarLinks(f, await enviosAbertos(f.id), { ...(await comoMandar(req)), lembrete: true })
    /* no anonimo, dizer quem recebeu o lembrete diria quem nao respondeu */
    return res.json({ lembrados: resultados.length, resultados: f.anonimo ? [] : resultados })
  }),
)

/* ---------------- as respostas ---------------- */

router.get(
  '/:id/respostas',
  comFormulario('respostas', async (_req, res, f) => {
    const lidas = await respostasDoFormulario(f)
    await concluir(chaveDasRespostas(f.id))
    return res.json(lidas)
  }),
)

router.delete(
  '/:id/envios/:envio',
  comFormulario('cancelar', async (req, res, f) => {
    if (!idValido(req.params.envio)) throw parar(404, 'Este envio não existe mais.')
    /* no anonimo nao da para cancelar: a recusa diria quem ja respondeu */
    if (f.anonimo) throw parar(409, 'Num formulário anônimo, os links não são cancelados um a um. Encerre o formulário.')
    const { rowCount } = await query(
      'DELETE FROM formulario_envio WHERE id = $1 AND formulario_id = $2 AND respondido_em IS NULL',
      [req.params.envio, f.id],
    )
    if (rowCount === 0) throw parar(409, 'Esta pessoa já respondeu: o link não abre mais.')
    await concluir(chaveDoConvite(f.id, req.params.envio))
    return res.json({ ok: true })
  }),
)

router.delete(
  '/:id/respostas/:resposta',
  comFormulario('apagar-resposta', async (req, res, f) => {
    if (!uuidValido(req.params.resposta)) throw parar(404, 'Esta resposta não existe mais.')
    const { rows } = await query('DELETE FROM formulario_resposta WHERE id = $1 AND formulario_id = $2 RETURNING envio_id', [
      req.params.resposta,
      f.id,
    ])
    if (rows.length === 0) throw parar(404, 'Esta resposta não existe mais.')
    /* o envio sai junto: a pessoa pode receber o formulario de novo */
    if (rows[0].envio_id) await query('DELETE FROM formulario_envio WHERE id = $1', [rows[0].envio_id])
    await registrar(req, f, 'resposta_apagada', 'Resposta de formulário da equipe excluída')
    return res.json({ ok: true })
  }),
)

export default router
