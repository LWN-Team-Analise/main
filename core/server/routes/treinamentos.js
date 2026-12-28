import { Router } from 'express'
import { query } from '../db.js'
import { exige, exigeSessao, tratar } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { avisar } from '../notificacoes.js'
import { logger } from '../logger.js'
import { avisarPessoas, celularDoSino, linkDoSite } from '../avisosSetor.js'
import { equipe, guardarConclusao, lerTrilhas, noPublico, quemFaz, trilhasDaPessoa } from '../trilhas.js'
import { IMAGEM_INVALIDA, imagemValida } from '../utils/imagem.js'
import { acompanhado, concluiu, tipoDoVideo } from '../../src/domain/treinamentos.js'
import { acertou, corrigir, erroParaPublicar, limparPerguntas, limparRespostas, semGabarito } from '../../src/domain/desempenho.js'

/* ============================================================
   /api/treinamentos — Seu espaco > Treinamentos (atualizacao 67)

     GET    /meus              { treinamentos, trilhas } — os da pessoa, com
                               o progresso dela (`ver_treinamentos`)
     PUT    /:id/progresso     { assistidoSeg, duracaoSeg, concluir? } — ate
                               onde ela assistiu sem pular. O progresso so
                               anda para a frente; 95% conclui. O
                               `concluir` (o "Concluí") so vale no video que
                               o site nao acompanha (o link solto). Com
                               questionario, o fim do video so o libera
     GET    /:id/prova         o questionario, sem o gabarito, para quem ja
                               assistiu o video
     POST   /:id/prova         { respostas } — a nota; com a minima, conclui.
                               Pode refazer. A correcao so vem na aprovacao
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

   As TRILHAS (server/trilhas.js, atualizacao 94) tambem dao treinamento a
   quem as faz. Na trilha com ordem obrigatoria, o proximo so abre depois
   do anterior — e quem confere e daqui, nao so a tela.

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
                 (t.miniatura IS NOT NULL) AS tem_miniatura, t.miniatura_em, t.perguntas, t.nota_minima`

/* a 72 trouxe a thumbnail, e a 94 o questionario: sem uma, o t.* de antes */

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
      erro: 'Esta tela ainda está sendo ativada no banco. Tente de novo em alguns minutos.',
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
  /* quantas perguntas tem o questionario de depois do video (0 = nenhum) */
  questionario: Array.isArray(l.perguntas) ? l.perguntas.length : 0,
  notaMinima: Number(l.nota_minima ?? 7),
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
        /* o video acabou; com questionario, falta passar nele */
        assistidoEm: l.assistido_em ?? null,
        nota: l.nota === null || l.nota === undefined ? null : Number(l.nota),
        tentativas: Number(l.tentativas ?? 0),
      }
    : null

/** Os ids de quem deve assistir o treinamento por ele mesmo (sem as trilhas). */
const quemAssiste = (treinamento, pessoas) => pessoas.filter((p) => noPublico(treinamento, p)).map((p) => p.id)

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
    const publico = ['todos', 'setores', 'pessoas', 'trilha'].includes(corpo.publico) ? corpo.publico : 'todos'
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
  /* o questionario: vazio tira; com perguntas, precisa estar pronto */
  if ('perguntas' in corpo) {
    const perguntas = limparPerguntas(corpo.perguntas)
    if (perguntas.length > 0) {
      const falta = erroParaPublicar(perguntas)
      if (falta) return { erro: `Questionário — ${falta}` }
    }
    campos.perguntas = perguntas.length > 0 ? JSON.stringify(perguntas) : null
    const nota = Number(corpo.notaMinima ?? 7)
    if (!Number.isFinite(nota) || nota < 0 || nota > 10) return { erro: 'A nota mínima vai de 0 a 10.' }
    campos.nota_minima = Math.round(nota * 10) / 10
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
 * primeiro, pelo prazo. Entram os dela e os das trilhas que ela faz, e cada
 * um diz em quais esta (`trilhas`). `bloqueado`: toda trilha dela com esse
 * treinamento ainda pede um anterior.
 */
async function carregarDe(usuarioId) {
  const [eu] = await equipe(usuarioId)
  if (!eu) return { treinamentos: [], trilhas: [] }
  /* p.*: o progresso com as colunas que o banco tiver (a 94 trouxe a nota) */
  const { rows } = await consultar(
    `SELECT p.*, {COLUNAS}
       FROM treinamento t
       LEFT JOIN treinamento_progresso p ON p.treinamento_id = t.id AND p.usuario_id = $1
      WHERE t.ativo
      ORDER BY (p.concluido_em IS NOT NULL), t.prazo NULLS LAST, t.criado_em DESC`,
    [usuarioId],
  )
  const todos = new Map(rows.map((l) => [String(l.id), { ...paraTreinamento(l), progresso: paraProgresso(l) }]))
  const trilhas = await trilhasDaPessoa(eu, (id) => todos.get(id)?.progresso)

  const nas = new Map()
  trilhas.forEach((r) =>
    r.itens.forEach((i) => nas.set(i.treinamentoId, [...(nas.get(i.treinamentoId) ?? []), { id: r.id, titulo: r.titulo, prazo: i.prazo, situacao: i.situacao }])),
  )
  const treinamentos = [...todos.values()]
    .map((t) => {
      const dele = nas.get(t.id) ?? []
      const proprio = noPublico(t, eu)
      if (!proprio && dele.length === 0) return null
      /* o prazo que vale e o mais perto */
      const prazo = [proprio ? t.prazo : null, ...dele.map((d) => d.prazo)].filter(Boolean).sort()[0] ?? null
      return {
        ...t,
        prazo,
        trilhas: dele.map(({ id, titulo }) => ({ id, titulo })),
        bloqueado: dele.length > 0 && dele.every((d) => d.situacao === 'bloqueado'),
      }
    })
    .filter(Boolean)
  return { treinamentos, trilhas }
}

/** So os treinamentos (os lembretes e o painel da pagina inicial). */
export const treinamentosDe = async (usuarioId) => (await carregarDe(usuarioId)).treinamentos

const paraMinhaTrilha = (r) => ({
  id: r.id,
  titulo: r.titulo,
  descricao: r.descricao,
  assunto: r.assunto,
  sequencial: r.sequencial,
  prazo: r.prazo,
  itens: r.itens,
  feitos: r.feitos,
  total: r.total,
  percentual: r.percentual,
  concluida: r.concluida,
  atrasada: r.atrasada,
  certificado: r.certificado && Boolean(r.conclusao),
  concluidaEm: r.conclusao?.em ?? null,
})

/** Guarda a conclusao das trilhas que terminaram agora; devolve as novas. */
async function fecharTrilhas(req, trilhas) {
  const novas = []
  for (const r of trilhas.filter((x) => x.concluida && !x.conclusao)) {
    r.conclusao = await guardarConclusao(r, req.dono.sub)
    if (!r.conclusao.nova) continue
    novas.push({ id: r.id, titulo: r.titulo, certificado: r.certificado })
    await registrarAtividade(req, {
      acao: 'trilha.concluida',
      categoria: 'treinamento',
      entidade: ['treinamento_trilha', r.id],
      descricao: 'Trilha de treinamentos concluída',
      detalhes: { trilha: r.titulo },
    })
  }
  return novas
}

router.get('/meus', exigeSessao, exige(VER), async (req, res) => {
  try {
    const { treinamentos, trilhas } = await carregarDe(req.dono.sub)
    /* a trilha que ja nasceu terminada (tudo assistido antes) fecha aqui */
    await fecharTrilhas(req, trilhas)
    return res.json({ treinamentos, trilhas: trilhas.map(paraMinhaTrilha) })
  } catch (erro) {
    return falhou(erro, res, 'treinamentos/meus')
  }
})

/** O treinamento da pessoa, liberado para ela, ou null com a recusa ja dada. */
async function oMeu(req, res) {
  const recusar = (status, erro) => {
    res.status(status).json({ erro })
    return null
  }
  if (!idValido(req.params.id)) return recusar(404, 'Treinamento não encontrado.')
  const { treinamentos } = await carregarDe(req.dono.sub)
  const meu = treinamentos.find((t) => t.id === String(req.params.id))
  if (!meu) {
    const existe = await lerUm(req.params.id)
    return existe?.ativo ? recusar(403, 'Este treinamento não é seu.') : recusar(404, 'Treinamento não encontrado.')
  }
  if (meu.bloqueado && !meu.progresso?.concluidoEm) {
    return recusar(403, 'Este treinamento abre depois que você concluir o anterior da trilha.')
  }
  return meu
}

/** Terminou o treinamento: a hora, o sino, o historico e as trilhas dele. */
async function concluirTreinamento(req, treinamento) {
  const { rows } = await query(
    `UPDATE treinamento_progresso SET concluido_em = now()
      WHERE treinamento_id = $1 AND usuario_id = $2 AND concluido_em IS NULL
      RETURNING *`,
    [treinamento.id, req.dono.sub],
  )
  if (!rows[0]) return { progresso: null, trilhas: [] }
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
  const { trilhas } = await carregarDe(req.dono.sub)
  return { progresso: rows[0], trilhas: await fecharTrilhas(req, trilhas) }
}

router.put('/:id/progresso', exigeSessao, exige(VER), async (req, res) => {
  try {
    const treinamento = await oMeu(req, res)
    if (!treinamento) return undefined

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
       RETURNING *`,
      [treinamento.id, req.dono.sub, assistido, duracao],
    )
    let progresso = rows[0]
    let trilhas = []
    const acabou = naMao || concluiu(progresso.assistido_seg, progresso.duracao_seg)
    if (!progresso.concluido_em && acabou) {
      if (treinamento.questionario) {
        /* o video acabou: agora e o questionario que conclui */
        if (!progresso.assistido_em) {
          const visto = await query(
            `UPDATE treinamento_progresso SET assistido_em = now()
              WHERE treinamento_id = $1 AND usuario_id = $2 RETURNING *`,
            [treinamento.id, req.dono.sub],
          )
          progresso = visto.rows[0]
        }
      } else {
        const fim = await concluirTreinamento(req, treinamento)
        progresso = fim.progresso ?? progresso
        trilhas = fim.trilhas
      }
    }
    return res.json({ progresso: paraProgresso(progresso), trilhas })
  } catch (erro) {
    return falhou(erro, res, 'treinamentos/progresso')
  }
})

/* ---------------- o questionario ---------------- */

/** As perguntas, com o gabarito, de um treinamento cujo video a pessoa ja viu. */
async function perguntasPara(req, res) {
  const treinamento = await oMeu(req, res)
  if (!treinamento) return null
  if (!treinamento.questionario) {
    res.status(404).json({ erro: 'Este treinamento não tem questionário.' })
    return null
  }
  if (!treinamento.progresso?.assistidoEm && !treinamento.progresso?.concluidoEm) {
    res.status(403).json({ erro: 'Assista o vídeo até o fim para abrir o questionário.' })
    return null
  }
  const { rows } = await query('SELECT perguntas FROM treinamento WHERE id = $1', [treinamento.id])
  return { treinamento, perguntas: rows[0].perguntas }
}

router.get('/:id/prova', exigeSessao, exige(VER), async (req, res) => {
  try {
    const achado = await perguntasPara(req, res)
    if (!achado) return undefined
    return res.json({ perguntas: semGabarito(achado.perguntas), notaMinima: achado.treinamento.notaMinima })
  } catch (erro) {
    return falhou(erro, res, 'treinamentos/questionario')
  }
})

router.post('/:id/prova', exigeSessao, exige(VER), async (req, res) => {
  try {
    const achado = await perguntasPara(req, res)
    if (!achado) return undefined
    const { treinamento, perguntas } = achado
    const respostas = limparRespostas(perguntas, req.body?.respostas)
    const resultado = corrigir(perguntas, respostas)
    const aprovado = resultado.nota >= treinamento.notaMinima
    const { rows } = await query(
      `UPDATE treinamento_progresso
          SET nota = greatest(coalesce(nota, 0), $3::numeric), tentativas = tentativas + 1, ultimo_em = now()
        WHERE treinamento_id = $1 AND usuario_id = $2 RETURNING *`,
      [treinamento.id, req.dono.sub, resultado.nota],
    )
    let progresso = rows[0]
    let trilhas = []
    if (aprovado && !progresso.concluido_em) {
      const fim = await concluirTreinamento(req, treinamento)
      progresso = fim.progresso ?? progresso
      trilhas = fim.trilhas
    }
    return res.json({
      ...resultado,
      aprovado,
      progresso: paraProgresso(progresso),
      trilhas,
      /* reprovado, so quais errou: com o gabarito na mao, refazer nao diria
         nada */
      erradas: perguntas.filter((p) => !acertou(p, respostas[p.id])).map((p) => p.id),
      perguntas: aprovado
        ? perguntas.map((p) => ({
            ...p,
            marcada: respostas[p.id] ?? (p.tipo === 'curta' ? '' : []),
            acertou: acertou(p, respostas[p.id]),
          }))
        : null,
    })
  } catch (erro) {
    return falhou(erro, res, 'treinamentos/responder')
  }
})

/* ---------------- o acompanhamento ---------------- */

router.get('/', exigeSessao, exige(GERENCIAR), async (_req, res) => {
  try {
    const [lista, progressos, pessoas, trilhas] = await Promise.all([
      consultar(
        `SELECT {COLUNAS}, u.name AS criado_por_nome FROM treinamento t
           LEFT JOIN usuario u ON u.id = t.criado_por
          ORDER BY t.ativo DESC, t.criado_em DESC`,
      ),
      query('SELECT * FROM treinamento_progresso'),
      equipe(),
      lerTrilhas(),
    ])
    /* quem deve por uma trilha entra nas estatisticas do treinamento */
    const pelasTrilhas = new Map()
    trilhas.forEach((r) => {
      const ids = quemFaz(r, pessoas).map((p) => p.id)
      r.itens.forEach((i) => pelasTrilhas.set(i.treinamentoId, [...(pelasTrilhas.get(i.treinamentoId) ?? []), ...ids]))
    })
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
        /* com o gabarito: quem chega aqui e quem monta */
        perguntas: l.perguntas ?? [],
        participantes: [...new Set([...quemAssiste(t, pessoas), ...(pelasTrilhas.get(t.id) ?? [])])].map((id) => ({ usuarioId: id, progresso: deles.get(id) ?? null })),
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
    /* so as colunas que vieram: sem thumbnail nem questionario, o cadastro
       continua valendo num banco de antes deles */
    const colunas = Object.entries(campos).filter(([c, v]) => v !== null || !['miniatura', 'miniatura_em', 'perguntas'].includes(c))
      .filter(([c]) => c !== 'nota_minima' || campos.perguntas)
    const { rows } = await query(
      `INSERT INTO treinamento (${colunas.map(([c]) => c).join(', ')}, criado_por)
       VALUES (${colunas.map(([c], i) => `$${i + 1}${c === 'pessoas' ? '::bigint[]' : ''}`).join(', ')}, $${colunas.length + 1})
       RETURNING id`,
      [...colunas.map(([, v]) => v), req.dono.sub],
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
    /* o questionario saiu: quem so esperava por ele terminou */
    if ('perguntas' in campos && !campos.perguntas) {
      await query(
        'UPDATE treinamento_progresso SET concluido_em = assistido_em WHERE treinamento_id = $1 AND concluido_em IS NULL AND assistido_em IS NOT NULL',
        [req.params.id],
      )
    }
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
