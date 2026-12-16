import { Router } from 'express'
import { query } from '../db.js'
import { exige, exigeSessao, tratar } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { avisar } from '../notificacoes.js'
import { logger } from '../logger.js'
import { avisarPessoas, celularDoSino, linkDoSite } from '../avisosSetor.js'
import { IMAGEM_INVALIDA, imagemValida } from '../utils/imagem.js'
import { acompanhado, concluiu, tipoDoVideo } from '../../src/domain/treinamentos.js'

/* ============================================================
   /api/treinamentos — Seu espaco > Treinamentos (atualizacao 67)

     GET    /meus              { treinamentos } — os da pessoa, com o
                               progresso dela (`ver_treinamentos`)
     PUT    /:id/progresso     { assistidoSeg, duracaoSeg, concluir? } — ate
                               onde ela assistiu sem pular. O progresso so
                               anda para a frente; 95% conclui. O
                               `concluir` (o "Concluí") so vale no video que
                               o site nao acompanha (o link solto)
     GET    /                  { treinamentos, pessoas } — todos, com quem
                               deve assistir cada um e a situacao de cada
                               pessoa (`gerenciar_treinamentos`)
     POST   /                  { titulo, descricao, videoUrl, miniatura,
                               publico, setores, pessoas, prazo }
     PATCH  /:id               os mesmos campos, e `ativo`
     DELETE /:id
     GET    /:id/miniatura     a thumbnail (atualizacao 72), com cache: o
                               endereco muda quando ela muda

   Quem deve assistir: `publico` todos (a equipe ativa, menos o Painel
   TV), setores (as chaves de cargo) ou pessoas (os ids). Cadastrar avisa
   essas pessoas no sino (e no celular) e no Teams; concluir tira o aviso
   do sino. O aviso pendente do sino e tambem o que acende o numero
   vermelho na aba Treinamentos do menu.

   A thumbnail (`miniatura`, data URL) nao vem nas listas: elas trazem so
   o endereco dela, e o navegador guarda a imagem.
   ============================================================ */

const router = Router()

const VER = 'ver_treinamentos'
const GERENCIAR = 'gerenciar_treinamentos'

const idValido = (valor) => /^\d{1,15}$/.test(String(valor ?? ''))
const texto = (valor) => String(valor ?? '').trim()

/* a thumbnail chega reduzida (16:9, ~100-200 KB); isto e so o teto */
const MINIATURA_MAXIMA = 1_500_000

/* As colunas do treinamento SEM a imagem da thumbnail (que pode ter
   centenas de KB): so se ela existe e quando mudou. Banco sem a
   atualizacao 72 cai no t.* de antes (ver `consultar`) */
const COLUNAS = `t.id, t.titulo, t.descricao, t.video_url, t.publico, t.setores, t.pessoas, t.prazo,
                 t.ativo, t.criado_por, t.criado_em, t.atualizado_em,
                 (t.miniatura IS NOT NULL) AS tem_miniatura, t.miniatura_em`

/** Roda `sql` com as colunas novas; sem a atualizacao 72, com o t.* de antes. */
async function consultar(sql, parametros) {
  try {
    return await query(sql.replaceAll('{COLUNAS}', COLUNAS), parametros)
  } catch (erro) {
    if (erro.code !== '42703') throw erro
    return query(sql.replaceAll('{COLUNAS}', 't.*'), parametros)
  }
}

function falhou(erro, res, onde) {
  if (erro.code === '42P01' || erro.code === '42703') {
    return res.status(503).json({
      erro: 'O banco ainda não tem os treinamentos (atualização 67 em core/db). Rode npm run db:atualizar.',
    })
  }
  return tratar(erro, res, onde)
}

const paraTreinamento = (l) => ({
  id: String(l.id),
  titulo: l.titulo,
  descricao: l.descricao ?? '',
  videoUrl: l.video_url ?? '',
  publico: l.publico,
  setores: l.setores ?? [],
  pessoas: (l.pessoas ?? []).map(String),
  prazo: l.prazo ? String(l.prazo instanceof Date ? l.prazo.toISOString() : l.prazo).slice(0, 10) : null,
  ativo: l.ativo !== false,
  /* o endereco da thumbnail escolhida (null = a do YouTube, se houver) */
  miniatura:
    l.tem_miniatura && l.miniatura_em
      ? `/api/treinamentos/${l.id}/miniatura?v=${new Date(l.miniatura_em).getTime()}`
      : null,
  criadoPorNome: l.criado_por_nome ?? null,
  criadoEm: l.criado_em,
})

const paraProgresso = (l) =>
  l && l.iniciado_em
    ? {
        assistidoSeg: Number(l.assistido_seg ?? 0),
        duracaoSeg: l.duracao_seg === null || l.duracao_seg === undefined ? null : Number(l.duracao_seg),
        iniciadoEm: l.iniciado_em,
        ultimoEm: l.ultimo_em,
        concluidoEm: l.concluido_em ?? null,
      }
    : null

/** A equipe que pode receber treinamento: ativa, menos o Painel TV. */
async function equipe() {
  const { rows } = await query(
    `SELECT u.id, c.chave AS setor
       FROM usuario u LEFT JOIN cargo c ON c.id = u.cargo_id
      WHERE coalesce(u.ativo, true) AND NOT coalesce(c.painel_tv, false)`,
  )
  return rows.map((l) => ({ id: String(l.id), setor: l.setor ?? null }))
}

/** Os ids de quem deve assistir o treinamento. */
function quemAssiste(treinamento, pessoas) {
  if (treinamento.publico === 'setores') return pessoas.filter((p) => treinamento.setores.includes(p.setor)).map((p) => p.id)
  if (treinamento.publico === 'pessoas') {
    const ids = new Set(treinamento.pessoas.map(String))
    return pessoas.filter((p) => ids.has(p.id)).map((p) => p.id)
  }
  return pessoas.map((p) => p.id)
}

/** O corpo conferido: { campos } ou { erro }. */
function lerCampos(corpo, { parcial = false } = {}) {
  const campos = {}
  if (!parcial || 'titulo' in corpo) {
    const titulo = texto(corpo.titulo)
    if (!titulo || titulo.length > 150) return { erro: 'Dê um título de até 150 caracteres ao treinamento.' }
    campos.titulo = titulo
  }
  if (!parcial || 'descricao' in corpo) {
    const descricao = texto(corpo.descricao)
    if (descricao.length > 2000) return { erro: 'A descrição vai até 2000 caracteres.' }
    campos.descricao = descricao || null
  }
  if (!parcial || 'videoUrl' in corpo) {
    const url = texto(corpo.videoUrl)
    if (url && (!/^https?:\/\//i.test(url) || url.length > 600)) {
      return { erro: 'O link do vídeo precisa começar com https:// (até 600 caracteres).' }
    }
    campos.video_url = url || null
  }
  if (!parcial || 'publico' in corpo) {
    const publico = ['todos', 'setores', 'pessoas'].includes(corpo.publico) ? corpo.publico : 'todos'
    const setores = (Array.isArray(corpo.setores) ? corpo.setores : []).map(texto).filter(Boolean).slice(0, 50)
    const pessoas = (Array.isArray(corpo.pessoas) ? corpo.pessoas : []).filter(idValido).map(String).slice(0, 500)
    if (publico === 'setores' && setores.length === 0) return { erro: 'Escolha ao menos um setor.' }
    if (publico === 'pessoas' && pessoas.length === 0) return { erro: 'Escolha ao menos uma pessoa.' }
    campos.publico = publico
    campos.setores = publico === 'setores' ? setores : []
    campos.pessoas = publico === 'pessoas' ? pessoas : []
  }
  if (!parcial || 'prazo' in corpo) {
    const prazo = texto(corpo.prazo).slice(0, 10)
    if (prazo && !/^\d{4}-\d{2}-\d{2}$/.test(prazo)) return { erro: 'Confira a data do prazo.' }
    campos.prazo = prazo || null
  }
  /* a thumbnail so vai quando muda: null ou '' tira, data URL troca */
  if ('miniatura' in corpo) {
    const miniatura = corpo.miniatura ?? ''
    if (!imagemValida(miniatura)) return { erro: IMAGEM_INVALIDA }
    if (String(miniatura).length > MINIATURA_MAXIMA) return { erro: 'A thumbnail ficou grande demais. Use outra imagem.' }
    campos.miniatura = miniatura || null
    campos.miniatura_em = miniatura ? new Date() : null
  }
  if ('ativo' in corpo) campos.ativo = corpo.ativo !== false
  return { campos }
}

async function lerUm(id) {
  const { rows } = await consultar(
    `SELECT {COLUNAS}, u.name AS criado_por_nome FROM treinamento t
       LEFT JOIN usuario u ON u.id = t.criado_por WHERE t.id = $1`,
    [id],
  )
  return rows[0] ? paraTreinamento(rows[0]) : null
}

/** 'data:image/png;base64,...' -> { tipo, base64 } (ou null). */
function partesDaImagem(dataUrl) {
  const achado = /^data:(image\/[a-z+]+);base64,(.+)$/i.exec(String(dataUrl ?? ''))
  return achado ? { tipo: achado[1], base64: achado[2] } : null
}

/**
 * A imagem que vai dentro do aviso do Teams: a thumbnail escolhida, ou
 * a miniatura do YouTube. Sem nenhuma (ou se a busca falhar), o aviso
 * vai sem imagem.
 */
async function imagemDoAviso(treinamento) {
  try {
    if (treinamento.miniatura) {
      const { rows } = await query('SELECT miniatura FROM treinamento WHERE id = $1', [treinamento.id])
      return partesDaImagem(rows[0]?.miniatura)
    }
    const video = tipoDoVideo(treinamento.videoUrl)
    if (video.tipo !== 'youtube') return null
    const resposta = await fetch(`https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`, { signal: AbortSignal.timeout(4000) })
    if (!resposta.ok) return null
    const bytes = Buffer.from(await resposta.arrayBuffer())
    return bytes.length > 0 && bytes.length < MINIATURA_MAXIMA ? { tipo: 'image/jpeg', base64: bytes.toString('base64') } : null
  } catch {
    return null
  }
}

/**
 * Avisa quem deve assistir (os que ainda nao concluiram). A pendencia no
 * sino e de todos, porque e ela que acende o numero na aba Treinamentos; o
 * celular, o Teams e os outros seguem `aviso_treinamento_novo`. `soNovos`:
 * so quem ainda nao tem a pendencia (a edicao nao avisa de novo). `quem` e
 * quem postou: nao recebe a propria mensagem.
 */
async function avisarQuemAssiste(treinamento, { soNovos = false, quem = null } = {}) {
  try {
    if (!treinamento.ativo) return
    const ids = quemAssiste(treinamento, await equipe())
    const { rows } = await query(
      'SELECT usuario_id FROM treinamento_progresso WHERE treinamento_id = $1 AND concluido_em IS NOT NULL',
      [treinamento.id],
    )
    const feitos = new Set(rows.map((l) => String(l.usuario_id)))
    if (soNovos) {
      const ja = await query('SELECT usuario_id FROM notificacao WHERE chave = $1 AND concluida_em IS NULL', [
        `treinamento:${treinamento.id}`,
      ])
      ja.rows.forEach((l) => feitos.add(String(l.usuario_id)))
    }
    const destinatarios = ids.filter((id) => !feitos.has(id))
    if (destinatarios.length === 0) return
    const pendencia = {
      tipo: 'treinamento',
      chave: `treinamento:${treinamento.id}`,
      titulo: `Treinamento pendente: ${treinamento.titulo}`,
      corpo: treinamento.prazo
        ? `Assista até ${treinamento.prazo.split('-').reverse().join('/')} em Seu espaço > Treinamentos.`
        : 'Assista em Seu espaço > Treinamentos.',
      url: '/core/app/treinamentos',
      detalhes: { treinamentoId: treinamento.id },
    }
    await avisar(destinatarios, pendencia, { celular: false })
    await avisarPessoas('aviso_treinamento_novo', destinatarios, { celular: celularDoSino(pendencia) })
    /* a mensagem: o mesmo aviso, com a capa do video quando ha */
    const descricao = treinamento.descricao.length > 300 ? `${treinamento.descricao.slice(0, 297)}...` : treinamento.descricao
    const imagem = await imagemDoAviso(treinamento)
    await avisarPessoas(
      'aviso_treinamento_novo',
      destinatarios,
      {
        mensagem: {
          titulo: `Novo treinamento: ${treinamento.titulo}`,
          linhas: [descricao, pendencia.corpo].filter(Boolean),
          link: linkDoSite('/core/app/treinamentos'),
          rotuloLink: 'Assistir o treinamento',
          ...(imagem ? { imagem } : {}),
        },
        canais: ['teams', 'email', 'whatsapp'],
      },
      { exceto: quem },
    )
  } catch (erro) {
    logger.error('treinamentos/aviso', erro.message)
  }
}

/* ---------------- a pessoa ---------------- */

/**
 * Os treinamentos de uma pessoa, com o progresso dela: os que faltam
 * primeiro, pelo prazo. Tambem e o que alimenta os lembretes da pagina
 * inicial (server/routes/lembretes.js).
 */
export async function treinamentosDe(usuarioId) {
  const { rows: eu } = await query(
    'SELECT c.chave AS setor FROM usuario u LEFT JOIN cargo c ON c.id = u.cargo_id WHERE u.id = $1',
    [usuarioId],
  )
  const meu = { id: String(usuarioId), setor: eu[0]?.setor ?? null }
  const { rows } = await consultar(
    `SELECT {COLUNAS}, p.assistido_seg, p.duracao_seg, p.iniciado_em, p.ultimo_em, p.concluido_em
       FROM treinamento t
       LEFT JOIN treinamento_progresso p ON p.treinamento_id = t.id AND p.usuario_id = $1
      WHERE t.ativo
      ORDER BY (p.concluido_em IS NOT NULL), t.prazo NULLS LAST, t.criado_em DESC`,
    [usuarioId],
  )
  return rows
    .map((l) => ({ ...paraTreinamento(l), progresso: paraProgresso(l) }))
    .filter((t) => quemAssiste(t, [meu]).length > 0)
}

router.get('/meus', exigeSessao, exige(VER), async (req, res) => {
  try {
    return res.json({ treinamentos: await treinamentosDe(req.dono.sub) })
  } catch (erro) {
    return falhou(erro, res, 'treinamentos/meus')
  }
})

router.put('/:id/progresso', exigeSessao, exige(VER), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).json({ erro: 'Treinamento não encontrado.' })
  try {
    const treinamento = await lerUm(req.params.id)
    if (!treinamento || !treinamento.ativo) return res.status(404).json({ erro: 'Treinamento não encontrado.' })
    const { rows: eu } = await query(
      'SELECT c.chave AS setor FROM usuario u LEFT JOIN cargo c ON c.id = u.cargo_id WHERE u.id = $1',
      [req.dono.sub],
    )
    if (quemAssiste(treinamento, [{ id: String(req.dono.sub), setor: eu[0]?.setor ?? null }]).length === 0) {
      return res.status(403).json({ erro: 'Este treinamento não é seu.' })
    }

    const duracao = Number.isFinite(Number(req.body?.duracaoSeg)) && Number(req.body.duracaoSeg) > 0
      ? Math.min(Math.round(Number(req.body.duracaoSeg)), 86400)
      : null
    let assistido = Math.max(0, Math.round(Number(req.body?.assistidoSeg) || 0))
    if (duracao) assistido = Math.min(assistido, duracao)
    /* o "Concluí" so no video que o site nao tem como acompanhar */
    const naMao = req.body?.concluir === true && !acompanhado(treinamento.videoUrl)

    const { rows } = await query(
      `INSERT INTO treinamento_progresso AS p (treinamento_id, usuario_id, assistido_seg, duracao_seg)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (treinamento_id, usuario_id) DO UPDATE
          SET assistido_seg = greatest(p.assistido_seg, EXCLUDED.assistido_seg),
              duracao_seg   = coalesce(EXCLUDED.duracao_seg, p.duracao_seg),
              ultimo_em     = now()
       RETURNING assistido_seg, duracao_seg, iniciado_em, ultimo_em, concluido_em`,
      [treinamento.id, req.dono.sub, assistido, duracao],
    )
    let progresso = rows[0]
    if (!progresso.concluido_em && (naMao || concluiu(progresso.assistido_seg, progresso.duracao_seg))) {
      const fim = await query(
        `UPDATE treinamento_progresso SET concluido_em = now()
          WHERE treinamento_id = $1 AND usuario_id = $2 AND concluido_em IS NULL
          RETURNING assistido_seg, duracao_seg, iniciado_em, ultimo_em, concluido_em`,
        [treinamento.id, req.dono.sub],
      )
      if (fim.rows[0]) {
        progresso = fim.rows[0]
        await query(
          `UPDATE notificacao SET concluida_em = now()
            WHERE usuario_id = $1 AND chave = $2 AND concluida_em IS NULL`,
          [req.dono.sub, `treinamento:${treinamento.id}`],
        ).catch((erro) => logger.warn('treinamentos', erro.message))
        await registrarAtividade(req, {
          acao: 'treinamento.concluido',
          categoria: 'treinamento',
          entidade: ['treinamento', treinamento.id],
          descricao: 'Treinamento concluído',
          detalhes: { treinamento: treinamento.titulo },
        })
      }
    }
    return res.json({ progresso: paraProgresso(progresso) })
  } catch (erro) {
    return falhou(erro, res, 'treinamentos/progresso')
  }
})

/* ---------------- o acompanhamento ---------------- */

router.get('/', exigeSessao, exige(GERENCIAR), async (_req, res) => {
  try {
    const [lista, progressos, pessoas] = await Promise.all([
      consultar(
        `SELECT {COLUNAS}, u.name AS criado_por_nome FROM treinamento t
           LEFT JOIN usuario u ON u.id = t.criado_por
          ORDER BY t.ativo DESC, t.criado_em DESC`,
      ),
      query('SELECT * FROM treinamento_progresso'),
      equipe(),
    ])
    const porTreinamento = new Map()
    progressos.rows.forEach((l) => {
      const chave = String(l.treinamento_id)
      if (!porTreinamento.has(chave)) porTreinamento.set(chave, new Map())
      porTreinamento.get(chave).set(String(l.usuario_id), paraProgresso(l))
    })
    const treinamentos = lista.rows.map((l) => {
      const t = paraTreinamento(l)
      const deles = porTreinamento.get(t.id) ?? new Map()
      return {
        ...t,
        participantes: quemAssiste(t, pessoas).map((id) => ({ usuarioId: id, progresso: deles.get(id) ?? null })),
      }
    })
    return res.json({ treinamentos })
  } catch (erro) {
    return falhou(erro, res, 'treinamentos/listar')
  }
})

router.post('/', exigeSessao, exige(GERENCIAR), async (req, res) => {
  const { erro, campos } = lerCampos(req.body ?? {})
  if (erro) return res.status(400).json({ erro })
  try {
    const { rows } = campos.miniatura
      ? await query(
          `INSERT INTO treinamento (titulo, descricao, video_url, publico, setores, pessoas, prazo, criado_por,
                                    miniatura, miniatura_em)
           VALUES ($1, $2, $3, $4, $5, $6::bigint[], $7, $8, $9, $10) RETURNING id`,
          [campos.titulo, campos.descricao, campos.video_url, campos.publico, campos.setores, campos.pessoas, campos.prazo,
            req.dono.sub, campos.miniatura, campos.miniatura_em],
        )
      : await query(
          `INSERT INTO treinamento (titulo, descricao, video_url, publico, setores, pessoas, prazo, criado_por)
           VALUES ($1, $2, $3, $4, $5, $6::bigint[], $7, $8) RETURNING id`,
          [campos.titulo, campos.descricao, campos.video_url, campos.publico, campos.setores, campos.pessoas, campos.prazo, req.dono.sub],
        )
    const treinamento = await lerUm(rows[0].id)
    await registrarAtividade(req, {
      acao: 'treinamento.criado',
      categoria: 'treinamento',
      entidade: ['treinamento', treinamento.id],
      descricao: 'Treinamento cadastrado',
      detalhes: { treinamento: treinamento.titulo },
    })
    await avisarQuemAssiste(treinamento, { quem: String(req.dono.sub) })
    return res.status(201).json({ treinamento })
  } catch (e) {
    return falhou(e, res, 'treinamentos/criar')
  }
})

router.patch('/:id', exigeSessao, exige(GERENCIAR), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).json({ erro: 'Treinamento não encontrado.' })
  const { erro, campos } = lerCampos(req.body ?? {}, { parcial: true })
  if (erro) return res.status(400).json({ erro })
  const colunas = Object.keys(campos)
  if (colunas.length === 0) return res.status(400).json({ erro: 'Nada para alterar.' })
  try {
    const sets = colunas.map((c, i) => `${c} = $${i + 2}${c === 'pessoas' ? '::bigint[]' : ''}`).join(', ')
    const { rowCount } = await query(
      `UPDATE treinamento SET ${sets}, atualizado_em = now() WHERE id = $1`,
      [req.params.id, ...colunas.map((c) => campos[c])],
    )
    if (rowCount === 0) return res.status(404).json({ erro: 'Treinamento não encontrado.' })
    const treinamento = await lerUm(req.params.id)
    /* quem passou a dever o treinamento (ou ele voltou a valer) e avisado; o
       aviso de quem ja tinha e so atualizado */
    await avisarQuemAssiste(treinamento, { soNovos: true, quem: String(req.dono.sub) })
    if (!treinamento.ativo) {
      await query("UPDATE notificacao SET concluida_em = now() WHERE chave = $1 AND concluida_em IS NULL", [
        `treinamento:${treinamento.id}`,
      ]).catch(() => null)
    } else {
      /* quem saiu do publico perde o aviso — senao o numero vermelho da
         aba Treinamentos ficava aceso para sempre */
      const continuam = quemAssiste(treinamento, await equipe())
      await query(
        `UPDATE notificacao SET concluida_em = now()
          WHERE chave = $1 AND concluida_em IS NULL AND NOT (usuario_id = ANY($2::bigint[]))`,
        [`treinamento:${treinamento.id}`, continuam],
      ).catch(() => null)
    }
    await registrarAtividade(req, {
      acao: 'treinamento.editado',
      categoria: 'treinamento',
      entidade: ['treinamento', treinamento.id],
      descricao: 'Treinamento editado',
      detalhes: { treinamento: treinamento.titulo },
    })
    return res.json({ treinamento })
  } catch (e) {
    return falhou(e, res, 'treinamentos/editar')
  }
})

/* a thumbnail: quem ve treinamento ve a capa. O endereco traz ?v= com a
   hora da troca, entao o navegador pode guardar a imagem para sempre */
router.get('/:id/miniatura', exigeSessao, async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).end()
  try {
    const { rows } = await query('SELECT miniatura FROM treinamento WHERE id = $1', [req.params.id])
    const imagem = partesDaImagem(rows[0]?.miniatura)
    if (!imagem) return res.status(404).end()
    res.set('Content-Type', imagem.tipo)
    res.set('Cache-Control', 'private, max-age=31536000, immutable')
    res.set('X-Content-Type-Options', 'nosniff')
    return res.end(Buffer.from(imagem.base64, 'base64'))
  } catch (erro) {
    if (erro.code === '42703' || erro.code === '42P01') return res.status(404).end()
    return tratar(erro, res, 'treinamentos/miniatura')
  }
})

router.delete('/:id', exigeSessao, exige(GERENCIAR), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).json({ erro: 'Treinamento não encontrado.' })
  try {
    const treinamento = await lerUm(req.params.id)
    if (!treinamento) return res.status(404).json({ erro: 'Treinamento não encontrado.' })
    await query('DELETE FROM treinamento WHERE id = $1', [req.params.id])
    await query("UPDATE notificacao SET concluida_em = now() WHERE chave = $1 AND concluida_em IS NULL", [
      `treinamento:${treinamento.id}`,
    ]).catch(() => null)
    await registrarAtividade(req, {
      acao: 'treinamento.excluido',
      categoria: 'treinamento',
      entidade: ['treinamento', treinamento.id],
      descricao: 'Treinamento excluído',
      detalhes: { treinamento: treinamento.titulo },
    })
    return res.json({ ok: true })
  } catch (e) {
    return falhou(e, res, 'treinamentos/excluir')
  }
})

export default router
