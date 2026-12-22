import express, { Router } from 'express'
import { emTransacao, query } from '../db.js'
import { exige, exigeSessao, tratar } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { nomeDe } from '../avisosSetor.js'
import { logger } from '../logger.js'
import { apagarDoLink, baixarDoLink, bytesDoDataUrl, guardarArquivo, nomeLimpo, sharepointConfigurado } from '../sharepoint.js'
import { CONCLUIDA, ETAPAS, ETAPA_POR_ID, LIMITE_POP, etapaAtual, prazoDaEtapa } from '../../src/domain/integracao.js'

/* ============================================================
   /api/integracao — Excelencia > Integracao e Desligamento
   (db/atualizacao-90.sql.txt, src/domain/integracao.js)

   Ver a aba (`ver_exc_integracao_e_desligamento`):
     GET    /                     { hoje, pessoas, pop }: quem esta (ou
                                  passou) pela integracao, com as etapas
     GET    /pop                  o PDF do POP, para abrir no navegador
     GET    /desligamentos        quem saiu do Atmosfera no ultimo ano

   Mudar a etapa (`integracao_etapas`):
     PUT    /:usuario/etapa       { etapa }: a etapa em que a pessoa esta
                                  agora ('concluida' = passou por todas)
     PATCH  /:usuario             { inicio }: o primeiro dia
     POST   /                     { usuarioId }: inclui quem nao entrou
                                  sozinho (cadastrado antes da 90)
     DELETE /:usuario             tira da lista

   Trocar o POP (`integracao_pop`):
     POST   /pop                  o PDF cru (Content-Type application/pdf,
                                  o nome em X-Nome-Arquivo); troca o atual
     DELETE /pop                  exclui o atual

   A pessoa entra sozinha quando e cadastrada: quem poe e o gatilho do
   banco, e nao esta rota.
   ============================================================ */

const router = Router()

const VER = 'ver_exc_integracao_e_desligamento'
const ETAPAS_PODE = 'integracao_etapas'
const POP_PODE = 'integracao_pop'
/* a pasta do POP no SharePoint, dentro da do Atmosfera */
const PASTA_INTEGRACAO = 'Integração'
const FUSO = 'America/Sao_Paulo'

const hojeNoBrasil = () => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(new Date())
const idDe = (valor) => (/^\d{1,15}$/.test(String(valor ?? '')) ? String(valor) : null)
const DIA = /^\d{4}-\d{2}-\d{2}$/

/** Recusa com status e recado para a tela. */
class Recusa extends Error {
  constructor(status, recado) {
    super(recado)
    this.status = status
  }
}

/** O handler com a Recusa virando resposta, e o resto indo ao log. */
const rota = (onde, fazer) => async (req, res) => {
  try {
    return await fazer(req, res)
  } catch (erro) {
    if (erro instanceof Recusa) return res.status(erro.status).json({ erro: erro.message })
    if (erro.code === '42P01') {
      return res.status(503).json({ erro: 'A integração ainda não foi ativada no banco (falta a atualização 90).' })
    }
    return tratar(erro, res, `integracao/${onde}`)
  }
}

/* os feriados que a empresa marcou na agenda; os nacionais e os de Sao Paulo
   o dominio sabe (domain/demandas.js) */
let feriadosLidos = { em: 0, dias: new Set() }
async function feriados() {
  if (Date.now() - feriadosLidos.em < 10 * 60 * 1000) return feriadosLidos.dias
  try {
    const { rows } = await query(
      `SELECT DISTINCT to_char(dia, 'YYYY-MM-DD') AS dia FROM agenda_evento WHERE to_jsonb(agenda_evento) ->> 'tipo' LIKE 'feriado%'`,
    )
    feriadosLidos = { em: Date.now(), dias: new Set(rows.map((l) => l.dia)) }
  } catch {
    feriadosLidos = { em: Date.now(), dias: new Set() }
  }
  return feriadosLidos.dias
}

/* ---------------- a leitura ---------------- */

/** As pessoas da integracao (todas, ou so `ids`), prontas para a tela. */
async function lerPessoas(ids = null) {
  const { rows } = await query(
    `SELECT i.usuario_id, to_char(i.inicio, 'YYYY-MM-DD') AS inicio, i.entrou_em,
            to_char(i.entrou_em AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD') AS entrou_dia,
            u.name, u.cargo_titulo, c.nome AS setor, c.cor AS setor_cor
       FROM integracao i
       JOIN usuario u ON u.id = i.usuario_id
       LEFT JOIN cargo c ON c.id = u.cargo_id
      WHERE u.ativo AND ($1::bigint[] IS NULL OR i.usuario_id = ANY ($1::bigint[]))
      ORDER BY i.inicio DESC, u.name`,
    [ids],
  )
  if (!rows.length) return []
  const { rows: marcadas } = await query(
    `SELECT e.usuario_id, e.etapa, e.feita_em, coalesce(p.name, e.feita_por_nome) AS feita_por
       FROM integracao_etapa e
       LEFT JOIN usuario p ON p.id = e.feita_por
      WHERE e.usuario_id = ANY ($1::bigint[])`,
    [rows.map((l) => l.usuario_id)],
  )
  const porPessoa = new Map()
  for (const m of marcadas) {
    const chave = String(m.usuario_id)
    if (!porPessoa.has(chave)) porPessoa.set(chave, new Map())
    porPessoa.get(chave).set(m.etapa, m)
  }
  const dias = await feriados()

  return rows.map((l) => {
    const id = String(l.usuario_id)
    const feitas = porPessoa.get(id) ?? new Map()
    const atual = etapaAtual(new Set([...feitas.keys()].filter((e) => ETAPA_POR_ID.has(e))))
    const etapas = ETAPAS.map((e) => {
      const m = feitas.get(e.id)
      /* a programacao vence antes do primeiro dia: quem so foi cadastrado
         depois desse prazo (no proprio dia, por exemplo) nao entra na lista
         ja atrasado; o prazo passa a ser o dia em que entrou */
      const prazo = prazoDaEtapa(e, l.inicio, dias)
      return {
        id: e.id,
        prazo: e.antes && l.entrou_dia && prazo < l.entrou_dia ? l.entrou_dia : prazo,
        feita: m ? { em: m.feita_em, por: m.feita_por ?? null } : null,
      }
    })
    const concluidaEm =
      atual === CONCLUIDA ? etapas.reduce((ultima, e) => (!ultima || e.feita.em > ultima ? e.feita.em : ultima), null) : null
    return {
      id,
      nome: l.name,
      setor: l.setor ?? null,
      setorCor: l.setor_cor ?? null,
      cargo: l.cargo_titulo ?? null,
      inicio: l.inicio,
      entrouEm: l.entrou_em,
      atual,
      concluidaEm,
      etapas,
    }
  })
}

async function lerPop() {
  const { rows } = await query(
    `SELECT p.nome, p.tamanho, p.url IS NOT NULL AS no_sharepoint, p.enviado_em,
            coalesce(u.name, p.enviado_por_nome) AS enviado_por
       FROM integracao_pop p LEFT JOIN usuario u ON u.id = p.enviado_por
      WHERE p.id = 1`,
  )
  const p = rows[0]
  return p
    ? { nome: p.nome, tamanho: Number(p.tamanho), noSharePoint: p.no_sharepoint, enviadoEm: p.enviado_em, enviadoPor: p.enviado_por ?? null }
    : null
}

/** A pessoa de :usuario, ja relida; 404 quando ela nao esta na integracao. */
async function umaPessoa(usuario) {
  const [pessoa] = await lerPessoas([usuario])
  if (!pessoa) throw new Recusa(404, 'Esta pessoa não está na integração.')
  return pessoa
}

const pessoaDaRota = (req) => {
  const id = idDe(req.params.usuario)
  if (!id) throw new Recusa(404, 'Esta pessoa não está na integração.')
  return id
}

router.get(
  '/',
  exigeSessao,
  exige(VER),
  rota('ler', async (_req, res) => {
    const [pessoas, pop] = await Promise.all([lerPessoas(), lerPop()])
    return res.json({ hoje: hojeNoBrasil(), pessoas, pop })
  }),
)

/* quem saiu: o "Excluir" da aba Usuarios (routes/equipe.js) fica no
   historico, com o nome de quem saiu e de quem excluiu */
router.get(
  '/desligamentos',
  exigeSessao,
  exige(VER),
  rota('desligamentos', async (_req, res) => {
    const { rows } = await query(
      `SELECT a.id, a.criado_em, a.entidade_id,
              coalesce(a.detalhes ->> 'pessoa', p.name) AS pessoa,
              c.nome AS setor, q.name AS quem,
              a.usuario_id::text = a.entidade_id AS proprio,
              i.usuario_id IS NOT NULL AS na_integracao
         FROM atividade a
         LEFT JOIN usuario p ON p.id::text = a.entidade_id
         LEFT JOIN cargo c ON c.id = p.cargo_id
         LEFT JOIN usuario q ON q.id = a.usuario_id
         LEFT JOIN integracao i ON i.usuario_id = p.id
        WHERE a.acao = 'usuario.excluido' AND a.criado_em >= now() - interval '1 year'
        ORDER BY a.criado_em DESC
        LIMIT 200`,
    )
    return res.json({
      desligamentos: rows.map((l) => ({
        id: String(l.id),
        em: l.criado_em,
        pessoa: l.pessoa ?? 'Sem nome',
        setor: l.setor ?? null,
        quem: l.quem ?? null,
        /* a pessoa que excluiu o proprio cadastro */
        proprio: l.proprio === true,
        naIntegracao: l.na_integracao,
      })),
    })
  }),
)

/* ---------------- o POP ---------------- */

/* O recado de erro do PDF: ele abre numa aba nova, entao vai em texto. */
const recadoDoPdf = (res, status, recado) => res.status(status).type('text/plain; charset=utf-8').send(recado)

/**
 * O PDF do POP. Do SharePoint, quem baixa e o aplicativo: quem tem a aba
 * abre, mesmo sem acesso a pasta la. No app do celular o link (target
 * _blank, /api/...) e baixado com a sessao e abre no leitor de PDF.
 */
router.get('/pop', exigeSessao, exige(VER), async (_req, res) => {
  try {
    const { rows } = await query('SELECT nome, url, conteudo FROM integracao_pop WHERE id = 1')
    const pop = rows[0]
    if (!pop) return recadoDoPdf(res, 404, 'O POP da integração ainda não foi enviado.')
    let bytes
    let nome = pop.nome
    if (pop.url) {
      let arquivo
      try {
        arquivo = await baixarDoLink(pop.url)
      } catch (erro) {
        logger.error('integracao/pop', erro.message)
        return recadoDoPdf(res, 502, 'Não foi possível abrir o POP no SharePoint agora. Tente de novo em instantes.')
      }
      if (!arquivo) return recadoDoPdf(res, 404, 'O POP não está mais no SharePoint (foi movido ou apagado de lá). Envie de novo pela tela.')
      bytes = arquivo.bytes
      nome = arquivo.nome || nome
    } else {
      bytes = bytesDoDataUrl(pop.conteudo)?.bytes
      if (!bytes) return recadoDoPdf(res, 404, 'O arquivo do POP está vazio. Envie de novo pela tela.')
    }
    res.set('Content-Type', 'application/pdf')
    res.set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(nome)}`)
    res.set('Cache-Control', 'private, no-store')
    res.set('X-Content-Type-Options', 'nosniff')
    return res.send(bytes)
  } catch (erro) {
    if (erro.code === '42P01') return recadoDoPdf(res, 503, 'A integração ainda não foi ativada no banco (falta a atualização 90).')
    logger.error('integracao/pop', erro.message)
    return recadoDoPdf(res, 500, 'Não foi possível abrir o POP.')
  }
})

function nomeDoPop(req) {
  let nome = ''
  try {
    nome = decodeURIComponent(String(req.headers['x-nome-arquivo'] ?? ''))
  } catch {
    nome = ''
  }
  nome = nomeLimpo(nome.split(/[\\/]/).pop() || 'POP da integração.pdf', 150)
  return /\.pdf$/i.test(nome) ? nome : `${nome}.pdf`
}

/** Manda o POP antigo para a lixeira do SharePoint; erro so vai ao log. */
async function tirarDoSharePoint(url) {
  if (!url) return
  await apagarDoLink(url).catch((erro) => logger.warn('integracao/pop', `o POP antigo nao saiu do SharePoint: ${erro.message}`))
}

router.post(
  '/pop',
  exigeSessao,
  exige(POP_PODE),
  express.raw({ type: () => true, limit: LIMITE_POP }),
  rota('pop-enviar', async (req, res) => {
    const bytes = req.body
    if (!Buffer.isBuffer(bytes) || bytes.length === 0) throw new Recusa(400, 'O arquivo veio vazio.')
    if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') throw new Recusa(400, 'O POP precisa ser um arquivo PDF.')
    const nome = nomeDoPop(req)
    const quem = await nomeDe(req.dono.sub)

    let url = null
    let conteudo = null
    if (sharepointConfigurado()) {
      try {
        url = (await guardarArquivo([PASTA_INTEGRACAO], nome, bytes, 'application/pdf')).webUrl
      } catch (erro) {
        logger.error('integracao/pop-sharepoint', erro.message)
        throw new Recusa(502, `Não foi possível guardar o POP no SharePoint (${erro.message}). Tente de novo.`)
      }
    } else {
      conteudo = `data:application/pdf;base64,${bytes.toString('base64')}`
    }

    const { rows: antes } = await query('SELECT url FROM integracao_pop WHERE id = 1')
    await query(
      `INSERT INTO integracao_pop (id, nome, tamanho, url, conteudo, enviado_por, enviado_por_nome, enviado_em)
       VALUES (1, $1, $2, $3, $4, $5, $6, now())
       ON CONFLICT (id) DO UPDATE
          SET nome = EXCLUDED.nome, tamanho = EXCLUDED.tamanho, url = EXCLUDED.url, conteudo = EXCLUDED.conteudo,
              enviado_por = EXCLUDED.enviado_por, enviado_por_nome = EXCLUDED.enviado_por_nome, enviado_em = now()`,
      [nome, bytes.length, url, conteudo, req.dono.sub, quem || null],
    )
    if (antes[0]?.url && antes[0].url !== url) await tirarDoSharePoint(antes[0].url)

    await registrarAtividade(req, {
      acao: 'integracao.pop',
      categoria: 'equipe',
      entidade: ['integracao_pop', 1],
      descricao: antes[0] ? 'POP da integração trocado' : 'POP da integração enviado',
      detalhes: { arquivo: nome },
    })
    return res.status(201).json({ pop: await lerPop() })
  }),
)

router.delete(
  '/pop',
  exigeSessao,
  exige(POP_PODE),
  rota('pop-excluir', async (req, res) => {
    const { rows } = await query('DELETE FROM integracao_pop WHERE id = 1 RETURNING nome, url')
    if (!rows[0]) throw new Recusa(404, 'Não há POP para excluir.')
    await tirarDoSharePoint(rows[0].url)
    await registrarAtividade(req, {
      acao: 'integracao.pop_excluido',
      categoria: 'equipe',
      entidade: ['integracao_pop', 1],
      descricao: 'POP da integração excluído',
      detalhes: { arquivo: rows[0].nome },
    })
    return res.status(204).end()
  }),
)

/* ---------------- as pessoas ---------------- */

router.post(
  '/',
  exigeSessao,
  exige(ETAPAS_PODE),
  rota('incluir', async (req, res) => {
    const usuario = idDe(req.body?.usuarioId)
    if (!usuario) throw new Recusa(400, 'Escolha a pessoa.')
    const { rows: u } = await query('SELECT name FROM usuario WHERE id = $1 AND ativo', [usuario])
    if (!u[0]) throw new Recusa(404, 'Usuário não encontrado.')
    const { rowCount } = await query('INSERT INTO integracao (usuario_id) VALUES ($1) ON CONFLICT (usuario_id) DO NOTHING', [usuario])
    if (!rowCount) throw new Recusa(409, `${u[0].name} já está na integração.`)
    await registrarAtividade(req, {
      acao: 'integracao.incluida',
      categoria: 'equipe',
      entidade: ['usuario', usuario],
      descricao: 'Pessoa incluída na integração',
      detalhes: { pessoa: u[0].name },
    })
    return res.status(201).json({ pessoa: await umaPessoa(usuario) })
  }),
)

router.delete(
  '/:usuario',
  exigeSessao,
  exige(ETAPAS_PODE),
  rota('tirar', async (req, res) => {
    const usuario = pessoaDaRota(req)
    const { rows } = await query(
      `DELETE FROM integracao i USING usuario u
        WHERE i.usuario_id = $1 AND u.id = i.usuario_id
        RETURNING u.name`,
      [usuario],
    )
    if (!rows[0]) throw new Recusa(404, 'Esta pessoa não está na integração.')
    await registrarAtividade(req, {
      acao: 'integracao.retirada',
      categoria: 'equipe',
      entidade: ['usuario', usuario],
      descricao: 'Pessoa tirada da integração',
      detalhes: { pessoa: rows[0].name },
    })
    return res.status(204).end()
  }),
)

/* o primeiro dia: os prazos das etapas contam dele */
router.patch(
  '/:usuario',
  exigeSessao,
  exige(ETAPAS_PODE),
  rota('inicio', async (req, res) => {
    const usuario = pessoaDaRota(req)
    const inicio = String(req.body?.inicio ?? '')
    if (!DIA.test(inicio) || Number.isNaN(Date.parse(`${inicio}T12:00:00Z`))) throw new Recusa(400, 'Escolha o primeiro dia.')
    const { rowCount } = await query('UPDATE integracao SET inicio = $2 WHERE usuario_id = $1', [usuario, inicio])
    if (!rowCount) throw new Recusa(404, 'Esta pessoa não está na integração.')
    return res.json({ pessoa: await umaPessoa(usuario) })
  }),
)

/**
 * A etapa em que a pessoa esta. As de antes ficam marcadas (a que ja estava
 * marcada guarda a data e quem marcou); ela e as de depois, desmarcadas.
 * 'concluida' marca todas.
 */
router.put(
  '/:usuario/etapa',
  exigeSessao,
  exige(ETAPAS_PODE),
  rota('etapa', async (req, res) => {
    const usuario = pessoaDaRota(req)
    const etapa = String(req.body?.etapa ?? '')
    const posicao = etapa === CONCLUIDA ? ETAPAS.length : ETAPAS.findIndex((e) => e.id === etapa)
    if (posicao < 0) throw new Recusa(400, 'Escolha a etapa.')
    const antes = (await umaPessoa(usuario)).atual
    const quem = await nomeDe(req.dono.sub)
    const feitas = ETAPAS.slice(0, posicao).map((e) => e.id)
    const desfeitas = ETAPAS.slice(posicao).map((e) => e.id)

    await emTransacao(async (db) => {
      await db.query('DELETE FROM integracao_etapa WHERE usuario_id = $1 AND etapa = ANY ($2::text[])', [usuario, desfeitas])
      if (feitas.length) {
        await db.query(
          `INSERT INTO integracao_etapa (usuario_id, etapa, feita_por, feita_por_nome)
           SELECT $1, e, $3, $4 FROM unnest($2::text[]) AS e
           ON CONFLICT (usuario_id, etapa) DO NOTHING`,
          [usuario, feitas, req.dono.sub, quem || null],
        )
      }
    })

    const pessoa = await umaPessoa(usuario)
    if (pessoa.atual !== antes) {
      await registrarAtividade(req, {
        acao: 'integracao.etapa',
        categoria: 'equipe',
        entidade: ['usuario', usuario],
        descricao: pessoa.atual === CONCLUIDA ? 'Integração concluída' : 'Etapa da integração alterada',
        detalhes: {
          pessoa: pessoa.nome,
          etapa: pessoa.atual === CONCLUIDA ? 'Concluída' : ETAPA_POR_ID.get(pessoa.atual)?.rotulo,
        },
      })
    }
    return res.json({ pessoa })
  }),
)

export default router
