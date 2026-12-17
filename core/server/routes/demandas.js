import { Router } from 'express'
import { emTransacao, query } from '../db.js'
import { cargoPode, exigeSessao, meuCargo, tratar } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { concluir, pessoasComPermissao } from '../notificacoes.js'
import { avisarPessoas, avisarSetores, dataBr, linkDoSite, nomeDe } from '../avisosSetor.js'
import {
  EM_ATENDIMENTO,
  ENCERRADAS,
  LIMITES_DEMANDA as LIMITES,
  PRIORIDADES,
  PRIORIDADE_POR_ID,
  classificar,
  diasDoPrazo,
  diasUteisEntre,
  duracao,
  numeroDaDemanda,
  prazoCorrendo,
  situacaoDoPrazo,
  somarDiasUteis,
} from '../../src/domain/demandas.js'

/* ============================================================
   /api/demandas — a Central de Demandas (db/atualizacao-82.sql.txt e 83)

   Quem pede (`ver_solicitacoes`):
     GET    /opcoes              as categorias e o proprio nome e setor
     GET    /minhas              as solicitacoes da pessoa
     POST   /                    abre uma; ela ja sai classificada
     GET    /:id?como=solicitante
     POST   /:id/mensagens       responde ou manda recado
     POST   /:id/cancelar        enquanto nao foi aprovada
     POST   /:id/avaliacao       depois de concluida

   Quem atende (`ver_exc_demandas`):
     GET    /                    { demandas, hoje }: as da pessoa, ou todas
                                 com `demandas_todas`
     GET    /:id                 o detalhe, com horas, tarefas e historico
     POST   /:id/aprovar|rejeitar|informacoes|iniciar|terceiros|concluir|
                cancelar|reabrir|projeto
     PATCH  /:id                 categoria, prioridade, responsavel e prazo
     e as horas, o cronometro, as tarefas e os vinculos, embaixo

   A supervisao e `demandas_gerenciar`. Quem recebeu a demanda executa,
   registra as horas e conclui; falar com quem pediu precisa de
   `demandas_conversar` (a supervisao ja fala). Observacao interna, horas,
   tarefas e justificativas nunca saem para quem pediu.
   ============================================================ */

const router = Router()

const PEDIR = 'ver_solicitacoes'
const CENTRAL = 'ver_exc_demandas'
const TODAS = 'demandas_todas'
const GERENCIAR = 'demandas_gerenciar'
const CONVERSAR = 'demandas_conversar'
const CONFIGURAR = 'demandas_configurar'
const INDICADORES = 'demandas_indicadores'

/* o teto de uma lista, para ela nao crescer sem fim */
const LIMITE = 1000
/* o cronometro esquecido ligado: daqui para cima ele e cortado */
const CRONOMETRO_MAXIMO = 12 * 60

const FUSO = 'America/Sao_Paulo'
const hojeNoBrasil = () => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(new Date())

const texto = (valor) => String(valor ?? '').trim()
const idValido = (valor) => /^\d{1,15}$/.test(String(valor ?? ''))
const idOuNull = (valor) => (idValido(valor) ? String(valor) : null)
const diaValido = (valor) =>
  /^\d{4}-\d{2}-\d{2}$/.test(String(valor ?? '')) && !Number.isNaN(Date.parse(`${valor}T00:00:00Z`))

/** O erro que vai para a tela: { status, erro, campo }. */
class Recusa extends Error {
  constructor(status, mensagem, campo) {
    super(mensagem)
    this.status = status
    this.campo = campo
  }
}

function falhou(erro, res, onde) {
  if (erro instanceof Recusa) return res.status(erro.status).json({ erro: erro.message, campo: erro.campo })
  if (erro.code === '42P01' || erro.code === '42703') {
    return res.status(503).json({
      erro: 'O banco ainda não tem a Central de Demandas (atualizações 82 e 83 em core/db). Rode npm run db:atualizar e suba a API de novo.',
    })
  }
  return tratar(erro, res, onde)
}

/** A rota com o erro tratado. */
const rota = (onde, fazer) => async (req, res) => {
  try {
    await fazer(req, res)
  } catch (erro) {
    falhou(erro, res, `demandas/${onde}`)
  }
}

/** So entra quem tem ao menos uma das chaves; a lista do cargo fica em req.cargo. */
const com = (...chaves) => async (req, res, next) => {
  try {
    req.cargo = await meuCargo(req.dono.sub)
    if (chaves.some((c) => cargoPode(req.cargo, c))) return next()
    return res.status(403).json({ erro: 'Seu setor não tem permissão para esta ação.' })
  } catch (erro) {
    return tratar(erro, res, 'demandas/permissao')
  }
}

router.use(exigeSessao)
router.param('id', (req, res, next, id) =>
  idValido(id) ? next() : res.status(404).json({ erro: 'Solicitação não encontrada.' }),
)

/* ---------------- as leituras ---------------- */

/* os feriados que a empresa marcou na agenda; os nacionais o dominio sabe */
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

const CAMPOS = `d.*, to_char(d.prazo, 'YYYY-MM-DD') AS prazo_dia, to_char(d.prazo_retorno, 'YYYY-MM-DD') AS retorno_dia,
                to_char(d.encerrada_em AT TIME ZONE '${FUSO}', 'YYYY-MM-DD') AS encerrada_dia,
                cat.nome AS categoria, sub.nome AS subcategoria, resp.name AS responsavel, pj.nome AS projeto,
                coalesce((SELECT sum(h.minutos) FROM demanda_hora h WHERE h.demanda_id = d.id), 0)::int AS minutos,
                CASE WHEN d.status = 'aguardando_terceiros'
                     THEN (SELECT h.justificativa FROM demanda_historico h
                            WHERE h.demanda_id = d.id AND h.tipo = 'terceiros' ORDER BY h.id DESC LIMIT 1) END AS aguardando`
const DE = `FROM demanda d
            LEFT JOIN demanda_categoria cat ON cat.id = d.categoria_id
            LEFT JOIN demanda_categoria sub ON sub.id = d.subcategoria_id
            LEFT JOIN demanda_projeto pj ON pj.id = d.projeto_id
            LEFT JOIN usuario resp ON resp.id = d.responsavel_id`

const idTexto = (v) => (v === null || v === undefined ? null : String(v))

/** A linha do banco no formato da tela. `equipe`: com o que quem pediu nao ve. */
function paraDemanda(l, { hoje, dias, equipe }) {
  const d = {
    id: String(l.id),
    numero: numeroDaDemanda(l.id),
    solicitanteId: idTexto(l.solicitante_id),
    solicitante: l.solicitante_nome,
    departamento: l.departamento ?? '',
    categoriaId: idTexto(l.categoria_id),
    categoria: l.categoria ?? '',
    subcategoriaId: idTexto(l.subcategoria_id),
    subcategoria: l.subcategoria ?? '',
    assunto: l.assunto,
    descricao: l.descricao,
    status: l.status,
    prioridade: l.prioridade ?? null,
    responsavel: l.responsavel ?? '',
    prazoRetorno: l.retorno_dia ?? null,
    primeiroRetornoEm: l.primeiro_retorno_em ?? null,
    prazo: l.prazo_dia ?? null,
    aprovada: Boolean(l.aprovada_em),
    encerradaEm: l.encerrada_em ?? null,
    resposta: l.resposta ?? '',
    nota: l.nota ?? null,
    notaComentario: l.nota_comentario ?? '',
    criadoEm: l.criado_em,
    atualizadoEm: l.atualizado_em,
  }
  const prazo = prazoCorrendo(d)
  d.prazoDia = prazo?.dia ?? null
  d.prazoTipo = prazo?.tipo ?? null
  d.situacaoPrazo = situacaoDoPrazo(d, hoje, dias)
  if (equipe) {
    d.setorId = idTexto(l.cargo_id)
    d.responsavelId = idTexto(l.responsavel_id)
    d.projetoId = idTexto(l.projeto_id)
    d.projeto = l.projeto ?? ''
    d.minutos = l.minutos
    d.automatica = Boolean(l.regra_id)
    /* de quem ou do que ela depende, quando aguarda terceiros */
    d.aguardando = l.aguardando ?? ''
    d.noPrazo = l.status === 'concluida' && d.prazo ? l.encerrada_dia <= d.prazo : null
  }
  return d
}

const contexto = async (equipe) => ({ hoje: hojeNoBrasil(), dias: await feriados(), equipe })

async function lerUma(id, equipe) {
  const { rows } = await query(`SELECT ${CAMPOS} ${DE} WHERE d.id = $1`, [id])
  return rows[0] ? paraDemanda(rows[0], await contexto(equipe)) : null
}

const paraRegra = (l) => ({
  id: String(l.id),
  nome: l.nome,
  categoriaId: idTexto(l.categoria_id),
  subcategoriaId: idTexto(l.subcategoria_id),
  setorId: idTexto(l.cargo_id),
  palavras: l.palavras ?? [],
  prioridade: l.prioridade,
  prazoDias: l.prazo_dias ?? null,
  ativa: l.ativa,
})
const paraPrazo = (l) => ({
  id: String(l.id),
  tipo: l.tipo,
  categoriaId: idTexto(l.categoria_id),
  prioridade: l.prioridade ?? null,
  dias: l.dias,
})

const lerRegras = async () => (await query('SELECT * FROM demanda_regra ORDER BY prioridade, lower(nome)')).rows.map(paraRegra)
const lerPrazos = async () =>
  (await query('SELECT * FROM demanda_prazo ORDER BY tipo DESC, categoria_id NULLS FIRST, prioridade NULLS FIRST')).rows.map(paraPrazo)

/** As categorias com as subcategorias dentro. */
async function lerCategorias() {
  const { rows } = await query('SELECT id, nome, pai_id, ativa FROM demanda_categoria ORDER BY ordem, lower(nome)')
  const para = (l) => ({ id: String(l.id), nome: l.nome, ativa: l.ativa })
  return rows
    .filter((l) => !l.pai_id)
    .map((l) => ({ ...para(l), subcategorias: rows.filter((s) => String(s.pai_id) === String(l.id)).map(para) }))
}

/** A categoria e a subcategoria pedidas, conferidas: a subcategoria tem de ser dela. */
function conferirCategoria(categorias, categoriaId, subcategoriaId, { exigeSub = false, soAtivas = false } = {}) {
  const cat = categorias.find((c) => c.id === String(categoriaId ?? '') && (!soAtivas || c.ativa))
  if (!cat) throw new Recusa(400, 'Escolha a categoria.', 'categoriaId')
  const abertas = cat.subcategorias.filter((s) => !soAtivas || s.ativa)
  const sub = subcategoriaId ? abertas.find((s) => s.id === String(subcategoriaId)) : null
  if (subcategoriaId && !sub) throw new Recusa(400, 'Escolha uma subcategoria desta categoria.', 'subcategoriaId')
  if (exigeSub && abertas.length > 0 && !sub) throw new Recusa(400, 'Escolha a subcategoria.', 'subcategoriaId')
  return { categoriaId: cat.id, categoria: cat.nome, subcategoriaId: sub?.id ?? null, subcategoria: sub?.nome ?? '' }
}

/** Quem pode receber uma demanda: quem abre a Central. */
async function lerResponsaveis() {
  const ids = await pessoasComPermissao(CENTRAL)
  const { rows } = await query(
    `SELECT u.id, u.name FROM usuario u WHERE u.id = ANY ($1::bigint[]) AND coalesce(u.ativo, true) ORDER BY lower(u.name)`,
    [ids],
  )
  return rows.map((l) => ({ id: String(l.id), nome: l.name }))
}

/** A equipe toda, para dizer de quem a demanda depende (as telas de TV ficam de fora). */
async function lerColaboradores() {
  const { rows } = await query(
    `SELECT u.id, u.name, c.nome AS setor FROM usuario u LEFT JOIN cargo c ON c.id = u.cargo_id
      WHERE coalesce(u.ativo, true) AND NOT coalesce(c.painel_tv, false) ORDER BY lower(u.name)`,
  )
  return rows.map((l) => ({ id: String(l.id), nome: l.name, setor: l.setor ?? '' }))
}

async function conferirResponsavel(id) {
  const pessoa = (await lerResponsaveis()).find((p) => p.id === String(id ?? ''))
  if (!pessoa) throw new Recusa(400, 'Escolha quem vai atender, entre as pessoas que abrem a Central.', 'responsavelId')
  return pessoa
}

/* ---------------- os avisos ---------------- */

const linkDoPedido = (id) => `/app/solicitacoes/${id}`
const linkDaDemanda = (id) => `/app/excelencia/demandas/${id}`
/* a primeira linha do aviso; com ponto, porque no sino as linhas se juntam */
const assuntoEm = (d) => `**${d.assunto}**${/[.!?]$/.test(d.assunto) ? '' : '.'}`
const nomeDaDemanda = (d) => `${d.numero} ${d.assunto}`

/** A quem pediu. `sino`: a pendencia que fica ate a pessoa agir (responder, avaliar). */
function avisarQuemPediu(d, exceto, { titulo, linhas, sino = null, rotuloLink = 'Abrir a solicitação' }) {
  if (!d.solicitanteId) return null
  return avisarPessoas(
    'aviso_solicitacao',
    [d.solicitanteId],
    {
      mensagem: { titulo, linhas, link: linkDoSite(`/core${linkDoPedido(d.id)}`), rotuloLink },
      sino: sino && { tipo: 'solicitacao', titulo, url: linkDoPedido(d.id), detalhes: { demandaId: d.id }, ...sino },
    },
    { exceto },
  )
}

/** A quem atende; sem responsavel ainda, a quem recebe as solicitacoes novas. */
function avisarQuemAtende(d, exceto, { titulo, linhas, para = d.responsavelId }) {
  const mensagem = {
    titulo,
    linhas,
    link: linkDoSite(`/core${linkDaDemanda(d.id)}`),
    rotuloLink: 'Abrir a demanda',
  }
  return para
    ? avisarPessoas('aviso_demanda_responsavel', [para], { mensagem }, { exceto })
    : avisarSetores('aviso_demanda_nova', mensagem, { exceto })
}

/* a solicitacao nova fica no sino da Excelencia ate a decisao */
const CHAVE_NOVA = (id) => `demanda_nova:${id}`
const CHAVE_INFO = (id) => `demanda_informacoes:${id}`
const CHAVE_AVALIAR = (id) => `demanda_avaliar:${id}`
/* a do colaborador de quem a demanda depende: sai quando o atendimento anda */
const CHAVE_TERCEIRO = (id) => `demanda_terceiro:${id}`

/**
 * Ao colaborador escolhido em "Aguardar terceiros". Em geral ele nao abre a
 * Central: a mensagem diz tudo, e o link so vai para quem consegue abrir. Vale
 * ate para quem escolheu a si mesmo.
 */
async function avisarTerceiro(d, pessoa, detalhe, eu) {
  const caminho =
    d.solicitanteId === pessoa.id
      ? linkDoPedido(d.id)
      : (await abreNaCentral(await meuCargo(pessoa.id), d, pessoa.id))
        ? linkDaDemanda(d.id)
        : null
  const titulo = `A Excelência aguarda você (${d.numero})`
  const falta = detalhe && `O que falta: ${detalhe.slice(0, 400)}`
  const com = pessoa.id === eu ? null : `Fale com ${(await nomeDe(eu)) || 'a Excelência'}.`
  return avisarPessoas('aviso_solicitacao', [pessoa.id], {
    mensagem: {
      titulo,
      linhas: [assuntoEm(d), falta, com],
      ...(caminho ? { link: linkDoSite(`/core${caminho}`), rotuloLink: 'Abrir' } : {}),
    },
    sino: {
      tipo: 'demanda_terceiro',
      chave: CHAVE_TERCEIRO(d.id),
      titulo,
      corpo: [d.assunto, falta, com].filter(Boolean).join(' — '),
      url: caminho,
      detalhes: { demandaId: d.id },
    },
  })
}

const recadoNova = (d, quem) => ({
  mensagem: {
    titulo: `Nova solicitação ${d.numero}`,
    linhas: [
      `**${quem}**${d.departamento ? ` (${d.departamento})` : ''} pediu: **${d.assunto}**`,
      `Categoria: ${[d.categoria, d.subcategoria].filter(Boolean).join(' › ') || 'sem categoria'}`,
      `Prioridade: ${d.prioridade ? `${d.prioridade} ${PRIORIDADE_POR_ID[d.prioridade].rotulo}` : 'sem classificação'}`,
      d.prazoRetorno ? `Primeiro retorno até ${dataBr(d.prazoRetorno)}` : null,
    ],
    link: linkDoSite(`/core${linkDaDemanda(d.id)}`),
    rotuloLink: 'Abrir a demanda',
  },
  sino: {
    tipo: 'demanda_nova',
    chave: CHAVE_NOVA(d.id),
    titulo: `Nova solicitação ${d.numero}`,
    corpo: `${quem}: ${d.assunto} — esperando aprovação.`,
    url: linkDaDemanda(d.id),
    detalhes: { demandaId: d.id },
  },
})

const historiar = (db, id, usuarioId, tipo, frase, { justificativa = null, publico = false } = {}) =>
  db.query(
    `INSERT INTO demanda_historico (demanda_id, usuario_id, tipo, texto, justificativa, publico)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [id, usuarioId, tipo, frase, justificativa || null, publico],
  )

const atividade = (req, d, acao, descricao, detalhes = {}) =>
  registrarAtividade(req, {
    acao: `demanda.${acao}`,
    categoria: 'demanda',
    entidade: ['demanda', d.id],
    descricao,
    detalhes: { demanda: nomeDaDemanda(d), ...detalhes },
  })

/* ============================================================
   QUEM PEDE
   ============================================================ */

router.get('/opcoes', com(PEDIR, CENTRAL), rota('opcoes', async (req, res) => {
  const { rows } = await query(
    `SELECT u.name, c.nome AS setor FROM usuario u LEFT JOIN cargo c ON c.id = u.cargo_id WHERE u.id = $1`,
    [req.dono.sub],
  )
  const categorias = await lerCategorias()
  const daCentral = cargoPode(req.cargo, CENTRAL)
  res.json({
    eu: { nome: rows[0]?.name ?? '', departamento: rows[0]?.setor ?? '' },
    categorias,
    ...(daCentral
      ? {
          responsaveis: await lerResponsaveis(),
          colaboradores: await lerColaboradores(),
          projetos: (await query('SELECT id, nome FROM demanda_projeto ORDER BY lower(nome)')).rows.map((l) => ({
            id: String(l.id),
            nome: l.nome,
          })),
        }
      : {}),
  })
}))

router.get('/minhas', com(PEDIR), rota('minhas', async (req, res) => {
  const { rows } = await query(
    `SELECT ${CAMPOS} ${DE} WHERE d.solicitante_id = $1 ORDER BY d.criado_em DESC, d.id DESC LIMIT ${LIMITE}`,
    [req.dono.sub],
  )
  const ctx = await contexto(false)
  res.json({ demandas: rows.map((l) => paraDemanda(l, ctx)) })
}))

router.post('/', com(PEDIR), rota('criar', async (req, res) => {
  const assunto = texto(req.body?.assunto)
  const descricao = texto(req.body?.descricao)
  const categoria = conferirCategoria(await lerCategorias(), req.body?.categoriaId, req.body?.subcategoriaId, {
    exigeSub: true,
    soAtivas: true,
  })
  if (!assunto) throw new Recusa(400, 'Diga o assunto da solicitação.', 'assunto')
  if (assunto.length > LIMITES.assunto) throw new Recusa(400, `O assunto vai até ${LIMITES.assunto} caracteres.`, 'assunto')
  if (!descricao) throw new Recusa(400, 'Descreva a solicitação.', 'descricao')
  if (descricao.length > LIMITES.descricao) {
    throw new Recusa(400, `A descrição vai até ${LIMITES.descricao} caracteres.`, 'descricao')
  }

  const { rows: eu } = await query(
    'SELECT u.name, u.cargo_id, c.nome AS setor FROM usuario u LEFT JOIN cargo c ON c.id = u.cargo_id WHERE u.id = $1',
    [req.dono.sub],
  )
  const quem = eu[0]?.name ?? 'Colaborador'
  const [regras, prazos, dias] = await Promise.all([lerRegras(), lerPrazos(), feriados()])
  const regra = classificar({ ...categoria, setorId: eu[0]?.cargo_id, assunto, descricao }, regras)
  const prioridade = regra?.prioridade ?? null
  const retorno = somarDiasUteis(hojeNoBrasil(), diasDoPrazo(prazos, 'retorno', { ...categoria, prioridade }), dias)

  const id = await emTransacao(async (db) => {
    const { rows } = await db.query(
      `INSERT INTO demanda (solicitante_id, solicitante_nome, cargo_id, departamento, categoria_id, subcategoria_id,
                            assunto, descricao, prioridade, regra_id, prazo_retorno)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [
        req.dono.sub, quem, eu[0]?.cargo_id ?? null, eu[0]?.setor ?? null, categoria.categoriaId, categoria.subcategoriaId,
        assunto, descricao, prioridade, regra?.id ?? null, retorno,
      ],
    )
    await historiar(db, rows[0].id, req.dono.sub, 'criada', 'Solicitação enviada', { publico: true })
    await historiar(
      db,
      rows[0].id,
      null,
      'classificacao',
      regra
        ? `Classificada como ${prioridade} ${PRIORIDADE_POR_ID[prioridade].rotulo} pela regra "${regra.nome}"`
        : 'Nenhuma regra serviu: sem classificação até a aprovação',
    )
    return String(rows[0].id)
  })

  const d = await lerUma(id, true)
  await atividade(req, d, 'criada', 'Solicitação enviada à Excelência')
  const recado = recadoNova(d, quem)
  await avisarSetores('aviso_demanda_nova', recado.mensagem, { sino: recado.sino, exceto: req.dono.sub })
  res.status(201).json({ demanda: await lerUma(id, false) })
}))

/* ============================================================
   A CENTRAL: a lista, os indicadores e as configuracoes
   (antes de /:id, que pegaria estes caminhos)
   ============================================================ */

/* a demanda e minha: sou quem atende, ou tenho uma tarefa dentro dela */
const MINHA = `(d.responsavel_id = $1 OR EXISTS (SELECT 1 FROM demanda_tarefa t WHERE t.demanda_id = d.id AND t.responsavel_id = $1))`
const veTodas = (cargo) => cargoPode(cargo, TODAS) || cargoPode(cargo, GERENCIAR)

/** A pessoa abre esta demanda na Central? So as dela, ou todas. */
async function abreNaCentral(cargo, d, usuarioId) {
  if (!cargoPode(cargo, CENTRAL)) return false
  if (veTodas(cargo) || d.responsavelId === usuarioId) return true
  const { rows } = await query('SELECT 1 FROM demanda_tarefa WHERE demanda_id = $1 AND responsavel_id = $2 LIMIT 1', [
    d.id, usuarioId,
  ])
  return rows.length > 0
}

router.get('/', com(CENTRAL), rota('listar', async (req, res) => {
  const todas = veTodas(req.cargo)
  const { rows } = await query(
    `SELECT ${CAMPOS}, ${MINHA} AS minha ${DE} ${todas ? '' : `WHERE ${MINHA}`}
      ORDER BY d.criado_em DESC, d.id DESC LIMIT ${LIMITE}`,
    [req.dono.sub],
  )
  const ctx = await contexto(true)
  res.json({ demandas: rows.map((l) => ({ ...paraDemanda(l, ctx), minha: l.minha })), hoje: ctx.hoje, todas })
}))

const media = (lista) => (lista.length ? lista.reduce((s, n) => s + n, 0) / lista.length : null)
const porcento = (lista) => (lista.length ? Math.round((lista.filter(Boolean).length / lista.length) * 100) : null)

/** Os numeros de um grupo de demandas (o periodo inteiro, uma categoria, uma pessoa...). */
function numeros(lista) {
  const concluidas = lista.filter((d) => d.status === 'concluida')
  return {
    total: lista.length,
    concluidas: concluidas.length,
    minutos: lista.reduce((s, d) => s + d.minutos, 0),
    noPrazo: porcento(concluidas.filter((d) => d.noPrazo !== null).map((d) => d.noPrazo)),
    nota: media(concluidas.filter((d) => d.nota).map((d) => d.nota)),
  }
}

router.get('/indicadores', com(INDICADORES), rota('indicadores', async (req, res) => {
  const { de, ate } = req.query
  if (!diaValido(de) || !diaValido(ate) || de > ate) throw new Recusa(400, 'Escolha um período válido.')
  const { rows } = await query(
    `SELECT ${CAMPOS}, to_char(d.criado_em AT TIME ZONE '${FUSO}', 'YYYY-MM-DD') AS criado_dia,
            to_char(d.primeiro_retorno_em AT TIME ZONE '${FUSO}', 'YYYY-MM-DD') AS retornou_dia
       ${DE} WHERE (d.criado_em AT TIME ZONE '${FUSO}')::date BETWEEN $1 AND $2 ORDER BY d.criado_em`,
    [de, ate],
  )
  const ctx = await contexto(true)
  const lista = rows.map((l) => ({
    ...paraDemanda(l, ctx),
    criadoDia: l.criado_dia,
    /* dias uteis do pedido ate a conclusao */
    levou: l.status === 'concluida' ? diasUteisEntre(l.criado_dia, l.encerrada_dia, ctx.dias) : null,
    retornouNoPrazo: l.retornou_dia && l.retorno_dia ? l.retornou_dia <= l.retorno_dia : null,
  }))
  /* as horas por quem trabalhou, que nem sempre e o responsavel */
  const { rows: horas } = await query(
    `SELECT u.id, u.name, sum(h.minutos)::int AS minutos
       FROM demanda_hora h JOIN demanda d ON d.id = h.demanda_id JOIN usuario u ON u.id = h.usuario_id
      WHERE h.minutos IS NOT NULL AND (d.criado_em AT TIME ZONE '${FUSO}')::date BETWEEN $1 AND $2
      GROUP BY u.id, u.name ORDER BY 3 DESC`,
    [de, ate],
  )
  const por = (chave, nome) => {
    const grupos = new Map()
    for (const d of lista) {
      const rotulo = chave(d) || nome
      grupos.set(rotulo, [...(grupos.get(rotulo) ?? []), d])
    }
    return [...grupos].map(([rotulo, g]) => ({ rotulo, ...numeros(g) })).sort((a, b) => b.total - a.total)
  }
  const meses = [...new Set(lista.map((d) => d.criadoDia.slice(0, 7)))].sort()
  res.json({
    geral: {
      ...numeros(lista),
      abertas: lista.filter((d) => !ENCERRADAS.includes(d.status)).length,
      vencidas: lista.filter((d) => d.situacaoPrazo === 'vencido').length,
      rejeitadas: lista.filter((d) => d.status === 'rejeitada').length,
      retornoNoPrazo: porcento(lista.filter((d) => d.retornouNoPrazo !== null).map((d) => d.retornouNoPrazo)),
      diasParaConcluir: media(lista.filter((d) => d.levou !== null).map((d) => d.levou)),
      avaliadas: lista.filter((d) => d.nota).length,
    },
    porCategoria: por((d) => d.categoria, 'Sem categoria'),
    porDepartamento: por((d) => d.departamento, 'Sem departamento'),
    porResponsavel: por((d) => d.responsavel, 'Sem responsável'),
    porPrioridade: [...PRIORIDADES.map((p) => [p.id, `${p.id} ${p.rotulo}`]), [null, 'Sem classificação']]
      .map(([id, rotulo]) => ({ id, rotulo, ...numeros(lista.filter((d) => d.prioridade === id)) }))
      .filter((p) => p.id || p.total > 0),
    porMes: meses.map((mes) => ({ mes, ...numeros(lista.filter((d) => d.criadoDia.startsWith(mes))) })),
    horas: horas.map((l) => ({ rotulo: l.name, minutos: l.minutos })),
  })
}))

/* ---------------- as configuracoes ---------------- */

router.get('/config', com(CONFIGURAR), rota('config', async (_req, res) => {
  const [categorias, regras, prazos, setores] = await Promise.all([
    lerCategorias(),
    lerRegras(),
    lerPrazos(),
    query(`SELECT id, nome FROM cargo c WHERE NOT coalesce((to_jsonb(c) ->> 'painel_tv')::boolean, false) ORDER BY lower(nome)`),
  ])
  res.json({ categorias, regras, prazos, setores: setores.rows.map((l) => ({ id: String(l.id), nome: l.nome })) })
}))

const repetida = (frase) => (erro) => {
  if (erro.code === '23505') throw new Recusa(409, frase, 'nome')
  throw erro
}

router.post('/categorias', com(CONFIGURAR), rota('categoria-criar', async (req, res) => {
  const nome = texto(req.body?.nome).slice(0, 80)
  const paiId = idOuNull(req.body?.paiId)
  if (!nome) throw new Recusa(400, 'Diga o nome.', 'nome')
  if (paiId && !(await lerCategorias()).some((c) => c.id === paiId)) throw new Recusa(404, 'Categoria não encontrada.')
  await query(
    `INSERT INTO demanda_categoria (nome, pai_id, ordem)
     SELECT $1, $2::bigint, coalesce(max(ordem), 0) + 1 FROM demanda_categoria WHERE pai_id IS NOT DISTINCT FROM $2::bigint`,
    [nome, paiId],
  ).catch(repetida('Já existe uma com esse nome.'))
  res.status(201).json({ categorias: await lerCategorias() })
}))

router.patch('/categorias/:id', com(CONFIGURAR), rota('categoria-editar', async (req, res) => {
  const nome = req.body?.nome === undefined ? null : texto(req.body.nome).slice(0, 80)
  if (nome === '') throw new Recusa(400, 'Diga o nome.', 'nome')
  await query('UPDATE demanda_categoria SET nome = coalesce($2, nome), ativa = coalesce($3, ativa) WHERE id = $1', [
    req.params.id,
    nome,
    typeof req.body?.ativa === 'boolean' ? req.body.ativa : null,
  ]).catch(repetida('Já existe uma com esse nome.'))
  res.json({ categorias: await lerCategorias() })
}))

router.delete('/categorias/:id', com(CONFIGURAR), rota('categoria-excluir', async (req, res) => {
  /* a que ja foi usada some das demandas antigas se for apagada: so desativa */
  const { rows } = await query(
    `SELECT 1 FROM demanda d JOIN demanda_categoria c ON c.id = $1
      WHERE d.categoria_id = c.id OR d.subcategoria_id = c.id LIMIT 1`,
    [req.params.id],
  )
  if (rows.length) throw new Recusa(409, 'Já há solicitações nela. Desative: ela sai da lista de quem pede e o histórico fica.')
  await query('DELETE FROM demanda_categoria WHERE id = $1', [req.params.id])
  res.json({ categorias: await lerCategorias() })
}))

/** A regra do formulario, conferida. */
async function lerCorpoDaRegra(corpo) {
  const nome = texto(corpo?.nome)
  if (!nome || nome.length > 120) throw new Recusa(400, 'Dê um nome à regra, de até 120 caracteres.', 'nome')
  const prioridade = texto(corpo?.prioridade)
  if (!PRIORIDADE_POR_ID[prioridade]) throw new Recusa(400, 'Escolha a prioridade que a regra dá.', 'prioridade')
  const { categoriaId, subcategoriaId } = corpo?.categoriaId
    ? conferirCategoria(await lerCategorias(), corpo.categoriaId, corpo.subcategoriaId)
    : { categoriaId: null, subcategoriaId: null }
  const setorId = idOuNull(corpo?.setorId)
  const palavras = [...new Set((Array.isArray(corpo?.palavras) ? corpo.palavras : []).map(texto).filter(Boolean))]
  if (palavras.length > LIMITES.palavras || palavras.some((p) => p.length > 60)) {
    throw new Recusa(400, `São até ${LIMITES.palavras} palavras-chave, de até 60 caracteres.`, 'palavras')
  }
  if (!categoriaId && !setorId && palavras.length === 0) {
    throw new Recusa(400, 'A regra precisa de ao menos uma condição: categoria, departamento ou palavra-chave.', 'categoriaId')
  }
  const vazio = corpo?.prazoDias === null || corpo?.prazoDias === undefined || corpo?.prazoDias === ''
  const prazoDias = vazio ? null : Number(corpo.prazoDias)
  if (prazoDias !== null && (!Number.isInteger(prazoDias) || prazoDias < 0 || prazoDias > 365)) {
    throw new Recusa(400, 'O prazo vai de 0 a 365 dias úteis.', 'prazoDias')
  }
  return [nome, categoriaId, subcategoriaId, setorId, palavras, prioridade, prazoDias, corpo?.ativa !== false]
}

router.post('/regras', com(CONFIGURAR), rota('regra-criar', async (req, res) => {
  await query(
    `INSERT INTO demanda_regra (nome, categoria_id, subcategoria_id, cargo_id, palavras, prioridade, prazo_dias, ativa)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    await lerCorpoDaRegra(req.body),
  )
  res.status(201).json({ regras: await lerRegras() })
}))

router.put('/regras/:id', com(CONFIGURAR), rota('regra-editar', async (req, res) => {
  const { rowCount } = await query(
    `UPDATE demanda_regra SET nome = $2, categoria_id = $3, subcategoria_id = $4, cargo_id = $5, palavras = $6,
            prioridade = $7, prazo_dias = $8, ativa = $9 WHERE id = $1`,
    [req.params.id, ...(await lerCorpoDaRegra(req.body))],
  )
  if (!rowCount) throw new Recusa(404, 'Regra não encontrada.')
  res.json({ regras: await lerRegras() })
}))

router.delete('/regras/:id', com(CONFIGURAR), rota('regra-excluir', async (req, res) => {
  await query('DELETE FROM demanda_regra WHERE id = $1', [req.params.id])
  res.json({ regras: await lerRegras() })
}))

router.post('/prazos', com(CONFIGURAR), rota('prazo-gravar', async (req, res) => {
  const { tipo, prioridade } = req.body ?? {}
  const dias = Number(req.body?.dias)
  const categoriaId = idOuNull(req.body?.categoriaId)
  if (!['retorno', 'atendimento'].includes(tipo)) throw new Recusa(400, 'Escolha o tipo do prazo.', 'tipo')
  if (prioridade && !PRIORIDADE_POR_ID[prioridade]) throw new Recusa(400, 'Prioridade inválida.', 'prioridade')
  if (!Number.isInteger(dias) || dias < 0 || dias > 365 || req.body?.dias === '') {
    throw new Recusa(400, 'O prazo vai de 0 a 365 dias úteis.', 'dias')
  }
  if (categoriaId) conferirCategoria(await lerCategorias(), categoriaId)
  /* a mesma combinacao de categoria e prioridade so muda o numero */
  await query(
    `INSERT INTO demanda_prazo (tipo, categoria_id, prioridade, dias) VALUES ($1, $2, $3, $4)
     ON CONFLICT (tipo, coalesce(categoria_id, 0), coalesce(prioridade, '')) DO UPDATE SET dias = EXCLUDED.dias`,
    [tipo, categoriaId, prioridade || null, dias],
  )
  res.status(201).json({ prazos: await lerPrazos() })
}))

router.delete('/prazos/:id', com(CONFIGURAR), rota('prazo-excluir', async (req, res) => {
  await query('DELETE FROM demanda_prazo WHERE id = $1', [req.params.id])
  res.json({ prazos: await lerPrazos() })
}))

/* ============================================================
   UMA DEMANDA
   ============================================================ */

/**
 * A demanda e o que a pessoa pode nela. `como` 'solicitante' vale para quem
 * pediu; sem ele, e a visao da Central. 404, e nao 403: o numero nao serve
 * de sonda para saber o que existe.
 */
async function abrir(req, { como = null } = {}) {
  const d = await lerUma(req.params.id, true)
  const eu = String(req.dono.sub)
  const naoTem = () => new Recusa(404, 'Solicitação não encontrada.')
  if (!d) throw naoTem()
  if (como === 'solicitante') {
    if (d.solicitanteId !== eu || !cargoPode(req.cargo, PEDIR)) throw naoTem()
    return { d, pode: { solicitante: true } }
  }
  if (!(await abreNaCentral(req.cargo, d, eu))) throw naoTem()
  const gerenciar = cargoPode(req.cargo, GERENCIAR)
  return {
    d,
    pode: {
      gerenciar,
      /* executar, registrar a conclusao e mexer nas tarefas */
      atender: gerenciar || d.responsavelId === eu,
      conversar: gerenciar || cargoPode(req.cargo, CONVERSAR),
    },
  }
}

const exigirPoder = (tem) => {
  if (!tem) throw new Recusa(403, 'Você não tem permissão para esta ação nesta demanda.')
}
const textoObrigatorio = (valor, frase, campo = 'texto') => {
  const t = texto(valor)
  if (!t) throw new Recusa(400, frase, campo)
  if (t.length > LIMITES.texto) throw new Recusa(400, `O texto vai até ${LIMITES.texto} caracteres.`, campo)
  return t
}

/** O detalhe inteiro, do jeito de quem esta olhando. */
async function detalhar(req, como) {
  const { d, pode } = await abrir(req, { como })
  const equipe = como !== 'solicitante'
  const [mensagens, historico, anexos] = await Promise.all([
    query(
      `SELECT m.id, m.usuario_id, u.name AS nome, m.texto, m.interna, m.de_quem_pediu, m.criado_em
         FROM demanda_mensagem m LEFT JOIN usuario u ON u.id = m.usuario_id
        WHERE m.demanda_id = $1 ${equipe ? '' : 'AND NOT m.interna'} ORDER BY m.id`,
      [d.id],
    ),
    query(
      `SELECT h.id, u.name AS nome, h.tipo, h.texto, h.justificativa, h.criado_em
         FROM demanda_historico h LEFT JOIN usuario u ON u.id = h.usuario_id
        WHERE h.demanda_id = $1 ${equipe ? '' : 'AND h.publico'} ORDER BY h.id DESC`,
      [d.id],
    ),
    query(
      `SELECT a.id, a.nome, a.tipo, a.tamanho, a.usuario_id, u.name AS autor, a.criado_em
         FROM demanda_anexo a LEFT JOIN usuario u ON u.id = a.usuario_id WHERE a.demanda_id = $1 ORDER BY a.id`,
      [d.id],
    ),
  ])
  /* minha = escrita por mim e DESTE lado da conversa: quem e da Excelencia e
     pede algo a ela mesma ve cada mensagem do lado de onde ela saiu. A antiga
     nao tem o lado: vale quem escreveu */
  const doPedido = (l) => l.de_quem_pediu ?? (!l.interna && String(l.usuario_id) === d.solicitanteId)
  const corpo = {
    demanda: equipe ? d : await lerUma(d.id, false),
    pode,
    mensagens: mensagens.rows.map((l) => ({
      id: String(l.id),
      nome: l.nome ?? 'Quem saiu da equipe',
      minha: String(l.usuario_id) === String(req.dono.sub) && doPedido(l) === !equipe,
      texto: l.texto,
      interna: l.interna,
      criadoEm: l.criado_em,
    })),
    historico: historico.rows.map((l) => ({
      id: String(l.id),
      nome: l.nome ?? 'Sistema',
      tipo: l.tipo,
      texto: l.texto,
      ...(equipe ? { justificativa: l.justificativa ?? '' } : {}),
      criadoEm: l.criado_em,
    })),
    anexos: anexos.rows.map((l) => ({
      id: String(l.id),
      nome: l.nome,
      tipo: l.tipo ?? '',
      tamanho: l.tamanho,
      autor: l.autor ?? '',
      meu: String(l.usuario_id) === String(req.dono.sub),
      criadoEm: l.criado_em,
    })),
  }
  if (!equipe) return corpo

  const [horas, tarefas, vinculos, doProjeto, prazos] = await Promise.all([
    query(
      `SELECT h.id, h.usuario_id, u.name AS nome, to_char(h.dia, 'YYYY-MM-DD') AS dia, h.minutos, h.descricao, h.automatico, h.inicio
         FROM demanda_hora h LEFT JOIN usuario u ON u.id = h.usuario_id
        WHERE h.demanda_id = $1 ORDER BY (h.minutos IS NULL) DESC, h.dia DESC, h.id DESC`,
      [d.id],
    ),
    query(
      `SELECT t.id, t.titulo, t.responsavel_id, u.name AS responsavel, to_char(t.prazo, 'YYYY-MM-DD') AS prazo, t.feita_em
         FROM demanda_tarefa t LEFT JOIN usuario u ON u.id = t.responsavel_id WHERE t.demanda_id = $1 ORDER BY t.id`,
      [d.id],
    ),
    query(
      `SELECT d.id, d.assunto, d.status, d.responsavel_id FROM demanda d
        WHERE d.id IN (SELECT maior_id FROM demanda_vinculo WHERE menor_id = $1
                       UNION SELECT menor_id FROM demanda_vinculo WHERE maior_id = $1) ORDER BY d.id`,
      [d.id],
    ),
    d.projetoId
      ? query('SELECT d.id, d.assunto, d.status, d.responsavel_id FROM demanda d WHERE d.projeto_id = $1 AND d.id <> $2 ORDER BY d.id', [d.projetoId, d.id])
      : { rows: [] },
    lerPrazos(),
  ])
  /* so as que a pessoa tambem abre */
  const abre = (l) => veTodas(req.cargo) || String(l.responsavel_id) === String(req.dono.sub)
  const curta = (l) => ({ id: String(l.id), numero: numeroDaDemanda(l.id), assunto: l.assunto, status: l.status })
  corpo.horas = horas.rows.map((l) => ({
    id: String(l.id),
    usuarioId: idTexto(l.usuario_id),
    nome: l.nome ?? 'Quem saiu da equipe',
    minha: String(l.usuario_id) === String(req.dono.sub),
    dia: l.dia,
    minutos: l.minutos,
    descricao: l.descricao ?? '',
    automatico: l.automatico,
    correndo: l.minutos === null,
    inicio: l.inicio,
  }))
  corpo.tarefas = tarefas.rows.map((l) => ({
    id: String(l.id),
    titulo: l.titulo,
    responsavelId: idTexto(l.responsavel_id),
    responsavel: l.responsavel ?? '',
    minha: String(l.responsavel_id) === String(req.dono.sub),
    prazo: l.prazo,
    feita: Boolean(l.feita_em),
  }))
  corpo.vinculos = vinculos.rows.filter(abre).map(curta)
  corpo.doProjeto = doProjeto.rows.filter(abre).map(curta)
  /* o prazo que a configuracao da para cada prioridade, para a aprovacao ja
     abrir preenchida */
  if (pode.gerenciar && !ENCERRADAS.includes(d.status)) {
    const [dias, regra] = await Promise.all([feriados(), regraDaDemanda(d.id)])
    corpo.sugestaoDePrazo = Object.fromEntries(
      PRIORIDADES.map((p) => {
        const n =
          regra?.prioridade === p.id && regra.prazoDias !== null
            ? regra.prazoDias
            : diasDoPrazo(prazos, 'atendimento', { categoriaId: d.categoriaId, prioridade: p.id })
        return [p.id, n === null ? null : somarDiasUteis(hojeNoBrasil(), n, dias)]
      }),
    )
  }
  return corpo
}

async function regraDaDemanda(id) {
  const { rows } = await query('SELECT r.* FROM demanda d JOIN demanda_regra r ON r.id = d.regra_id WHERE d.id = $1', [id])
  return rows[0] ? paraRegra(rows[0]) : null
}

const comoDe = (req) => ((req.query.como ?? req.body?.como) === 'solicitante' ? 'solicitante' : null)

router.get('/:id', com(PEDIR, CENTRAL), rota('ler', async (req, res) => res.json(await detalhar(req, comoDe(req)))))

/* ---------------- as decisoes e o andamento ----------------

   Cada acao: quem pode, de quais status ela parte e o que grava. A linha
   da demanda fica presa (FOR UPDATE) ate o fim, entao duas pessoas
   aprovando juntas nao passam uma por cima da outra. */

/** Para os cronometros abertos de uma demanda (ou de uma pessoa). */
async function pararCronometros(db, { demandaId = null, usuarioId = null, descricao = null }) {
  const { rows } = await db.query(
    `UPDATE demanda_hora
        SET minutos = least(${CRONOMETRO_MAXIMO}, greatest(1, round(extract(epoch FROM now() - inicio) / 60)))::int,
            descricao = coalesce($3, descricao, 'Atendimento')
      WHERE minutos IS NULL AND ($1::bigint IS NULL OR demanda_id = $1) AND ($2::bigint IS NULL OR usuario_id = $2)
      RETURNING id, minutos`,
    [demandaId, usuarioId, descricao],
  )
  return rows
}

async function iniciarCronometro(db, demandaId, usuarioId) {
  /* um por pessoa: o que estava correndo em outra demanda para aqui */
  await pararCronometros(db, { usuarioId })
  await db.query(
    'INSERT INTO demanda_hora (demanda_id, usuario_id, dia, automatico, inicio) VALUES ($1, $2, $3, true, now())',
    [demandaId, usuarioId, hojeNoBrasil()],
  )
}

const MARCA_RETORNO = 'primeiro_retorno_em = coalesce(primeiro_retorno_em, now())'

/** Prende a demanda e confere de novo o status, ja dentro da transacao. */
async function prender(db, id, serve, frase) {
  const { rows } = await db.query('SELECT status, status_anterior, aprovada_em FROM demanda WHERE id = $1 FOR UPDATE', [id])
  if (!rows[0] || !serve({ status: rows[0].status, aprovada: Boolean(rows[0].aprovada_em) })) throw new Recusa(409, frase)
  return rows[0]
}

const aberta = (d) => !ENCERRADAS.includes(d.status)
const emAtendimento = (d) => d.aprovada && EM_ATENDIMENTO.includes(d.status)
const JA_MUDOU = 'Esta demanda já mudou de situação. Atualize a página.'

/** Uma acao da Central: abre, confere, grava e devolve o detalhe novo. */
const acao = (nome, fazer) =>
  router.post(`/:id/${nome}`, com(PEDIR, CENTRAL), rota(nome, async (req, res) => {
    const como = comoDe(req)
    const aberto = await abrir(req, { como })
    await fazer({ req, como, eu: String(req.dono.sub), ...aberto })
    res.json(await detalhar(req, como))
  }))

acao('aprovar', async ({ req, d, pode, eu }) => {
  exigirPoder(pode.gerenciar)
  const { prioridade, prazo } = req.body ?? {}
  if (!PRIORIDADE_POR_ID[prioridade]) throw new Recusa(400, 'Escolha a prioridade.', 'prioridade')
  const mudou = d.prioridade && d.prioridade !== prioridade
  const justificativa = texto(req.body?.justificativa).slice(0, LIMITES.texto)
  if (mudou && !justificativa) throw new Recusa(400, 'Diga por que a prioridade mudou.', 'justificativa')
  const pessoa = await conferirResponsavel(req.body?.responsavelId)
  if (!diaValido(prazo)) throw new Recusa(400, 'Escolha o prazo do atendimento.', 'prazo')
  if (prazo < hojeNoBrasil()) throw new Recusa(400, 'O prazo não pode ser um dia que já passou.', 'prazo')

  await emTransacao(async (db) => {
    await prender(db, d.id, (x) => aberta(x) && !x.aprovada, JA_MUDOU)
    await db.query(
      `UPDATE demanda SET status = 'aprovada', status_anterior = NULL, prioridade = $2, responsavel_id = $3, prazo = $4,
              aprovada_em = now(), ${MARCA_RETORNO}, atualizado_em = now() WHERE id = $1`,
      [d.id, prioridade, pessoa.id, prazo],
    )
    await historiar(db, d.id, eu, 'aprovada', 'Solicitação aprovada', { publico: true })
    if (d.prioridade !== prioridade) {
      await historiar(
        db, d.id, eu, 'prioridade',
        `Prioridade: ${d.prioridade ?? 'sem classificação'} → ${prioridade} ${PRIORIDADE_POR_ID[prioridade].rotulo}`,
        { justificativa },
      )
    }
    await historiar(db, d.id, eu, 'responsavel', `Responsável: ${pessoa.nome}. Prazo: ${dataBr(prazo)}`)
  })
  await concluir(CHAVE_NOVA(d.id))
  await concluir(CHAVE_INFO(d.id))
  await atividade(req, d, 'aprovada', 'Solicitação aprovada', { responsavel: pessoa.nome, prazo: dataBr(prazo) })
  await avisarQuemPediu(d, eu, {
    titulo: `Sua solicitação ${d.numero} foi aprovada`,
    linhas: [assuntoEm(d), `Atendimento com ${pessoa.nome}, previsto até ${dataBr(prazo)}.`],
  })
  await avisarQuemAtende(d, eu, {
    para: pessoa.id,
    titulo: `Demanda ${d.numero} é sua`,
    linhas: [`**${d.assunto}**, de ${d.solicitante}.`, `Prioridade ${prioridade}, prazo ${dataBr(prazo)}.`],
  })
})

acao('rejeitar', async ({ req, d, pode, eu }) => {
  exigirPoder(pode.gerenciar)
  const motivo = textoObrigatorio(req.body?.texto, 'Diga o motivo da rejeição.')
  await emTransacao(async (db) => {
    await prender(db, d.id, (x) => aberta(x) && !x.aprovada, JA_MUDOU)
    await db.query(
      `UPDATE demanda SET status = 'rejeitada', status_anterior = NULL, resposta = $2, encerrada_em = now(),
              ${MARCA_RETORNO}, atualizado_em = now() WHERE id = $1`,
      [d.id, motivo],
    )
    await historiar(db, d.id, eu, 'rejeitada', 'Solicitação rejeitada', { justificativa: motivo, publico: true })
  })
  await concluir(CHAVE_NOVA(d.id))
  await concluir(CHAVE_INFO(d.id))
  await atividade(req, d, 'rejeitada', 'Solicitação rejeitada')
  await avisarQuemPediu(d, eu, {
    titulo: `Sua solicitação ${d.numero} não foi aprovada`,
    linhas: [assuntoEm(d), `Motivo: ${motivo}`],
  })
})

acao('informacoes', async ({ req, d, pode, eu }) => {
  exigirPoder(pode.gerenciar || (pode.atender && pode.conversar))
  const pergunta = textoObrigatorio(req.body?.texto, 'Diga o que falta saber.')
  await emTransacao(async (db) => {
    const antes = await prender(db, d.id, (x) => aberta(x) && x.status !== 'aguardando_informacoes', JA_MUDOU)
    await pararCronometros(db, { demandaId: d.id })
    await db.query(
      `UPDATE demanda SET status = 'aguardando_informacoes', status_anterior = $2, ${MARCA_RETORNO}, atualizado_em = now()
        WHERE id = $1`,
      [d.id, antes.status],
    )
    await db.query('INSERT INTO demanda_mensagem (demanda_id, usuario_id, texto, de_quem_pediu) VALUES ($1, $2, $3, false)', [
      d.id, eu, pergunta,
    ])
    await historiar(db, d.id, eu, 'informacoes', 'Informações pedidas a quem solicitou', { publico: true })
  })
  await atividade(req, d, 'informacoes', 'Informações pedidas a quem solicitou')
  await avisarQuemPediu(d, eu, {
    titulo: `A Excelência precisa de uma informação (${d.numero})`,
    linhas: [assuntoEm(d), pergunta],
    rotuloLink: 'Responder',
    sino: { chave: CHAVE_INFO(d.id), corpo: `${d.assunto}: ${pergunta}`.slice(0, 300) },
  })
})

acao('iniciar', async ({ req, d, pode, eu }) => {
  exigirPoder(pode.atender)
  await emTransacao(async (db) => {
    await prender(db, d.id, (x) => emAtendimento(x) && x.status !== 'em_andamento', JA_MUDOU)
    await db.query(
      `UPDATE demanda SET status = 'em_andamento', status_anterior = NULL, iniciada_em = coalesce(iniciada_em, now()),
              atualizado_em = now() WHERE id = $1`,
      [d.id],
    )
    await historiar(db, d.id, eu, 'iniciada', d.status === 'aprovada' ? 'Atendimento iniciado' : 'Atendimento retomado', { publico: true })
    /* as horas contam sozinhas a partir daqui */
    await iniciarCronometro(db, d.id, eu)
  })
  await concluir(CHAVE_INFO(d.id))
  await concluir(CHAVE_TERCEIRO(d.id))
  await atividade(req, d, 'iniciada', 'Atendimento de demanda iniciado')
})

acao('terceiros', async ({ req, d, pode, eu }) => {
  exigirPoder(pode.atender)
  /* um colaborador, um texto (o fornecedor, uma peca) ou os dois */
  const pessoa = req.body?.usuarioId
    ? (await lerColaboradores()).find((p) => p.id === String(req.body.usuarioId))
    : null
  if (req.body?.usuarioId && !pessoa) throw new Recusa(400, 'Escolha alguém da equipe.', 'usuarioId')
  const detalhe = pessoa && !texto(req.body?.texto)
    ? ''
    : textoObrigatorio(req.body?.texto, 'Escolha o colaborador ou escreva de quem ou do que a demanda depende.')
  const motivo = [pessoa?.nome, detalhe].filter(Boolean).join(': ')
  await emTransacao(async (db) => {
    await prender(db, d.id, (x) => emAtendimento(x) && x.status !== 'aguardando_terceiros', JA_MUDOU)
    await pararCronometros(db, { demandaId: d.id })
    await db.query(
      `UPDATE demanda SET status = 'aguardando_terceiros', status_anterior = NULL, atualizado_em = now() WHERE id = $1`,
      [d.id],
    )
    await historiar(db, d.id, eu, 'terceiros', 'Aguardando terceiros', { justificativa: motivo, publico: true })
  })
  await atividade(req, d, 'terceiros', 'Demanda aguardando terceiros', { aguardando: motivo.slice(0, 200) })
  if (pessoa) await avisarTerceiro(d, pessoa, detalhe, eu)
})

acao('concluir', async ({ req, d, pode, eu }) => {
  exigirPoder(pode.atender)
  const resposta = textoObrigatorio(req.body?.texto, 'Escreva a resposta de conclusão: é o que quem pediu vai ler.')
  await emTransacao(async (db) => {
    await prender(db, d.id, emAtendimento, JA_MUDOU)
    await pararCronometros(db, { demandaId: d.id })
    await db.query(
      `UPDATE demanda SET status = 'concluida', status_anterior = NULL, resposta = $2, encerrada_em = now(),
              iniciada_em = coalesce(iniciada_em, now()), atualizado_em = now() WHERE id = $1`,
      [d.id, resposta],
    )
    await historiar(db, d.id, eu, 'concluida', 'Atendimento concluído', { publico: true })
  })
  await concluir(CHAVE_INFO(d.id))
  await concluir(CHAVE_TERCEIRO(d.id))
  await atividade(req, d, 'concluida', 'Demanda concluída')
  await avisarQuemPediu(d, eu, {
    titulo: `Sua solicitação ${d.numero} foi concluída`,
    linhas: [assuntoEm(d), resposta, 'Como foi o atendimento? Dê a sua nota.'],
    rotuloLink: 'Ver e avaliar',
    sino: { chave: CHAVE_AVALIAR(d.id), corpo: `${d.assunto} — como foi o atendimento? Dê a sua nota.` },
  })
})

acao('cancelar', async ({ req, d, pode, eu }) => {
  const dono = pode.solicitante === true
  exigirPoder(dono || pode.gerenciar)
  const motivo = dono
    ? texto(req.body?.texto).slice(0, LIMITES.texto)
    : textoObrigatorio(req.body?.texto, 'Diga o motivo do cancelamento.')
  await emTransacao(async (db) => {
    await prender(
      db, d.id, (x) => aberta(x) && (!dono || !x.aprovada),
      dono ? 'A solicitação já foi aprovada: peça o cancelamento à Excelência por mensagem.' : JA_MUDOU,
    )
    await pararCronometros(db, { demandaId: d.id })
    await db.query(
      `UPDATE demanda SET status = 'cancelada', status_anterior = NULL, resposta = $2, encerrada_em = now(), atualizado_em = now()
        WHERE id = $1`,
      [d.id, motivo || null],
    )
    await historiar(db, d.id, eu, 'cancelada', dono ? 'Cancelada por quem pediu' : 'Solicitação cancelada', {
      justificativa: motivo,
      publico: true,
    })
  })
  await concluir(CHAVE_NOVA(d.id))
  await concluir(CHAVE_INFO(d.id))
  await concluir(CHAVE_TERCEIRO(d.id))
  await atividade(req, d, 'cancelada', 'Solicitação cancelada')
  if (!dono) {
    await avisarQuemPediu(d, eu, {
      titulo: `Sua solicitação ${d.numero} foi cancelada`,
      linhas: [assuntoEm(d), `Motivo: ${motivo}`],
    })
  }
})

acao('reabrir', async ({ req, d, pode, eu }) => {
  exigirPoder(pode.gerenciar)
  const motivo = textoObrigatorio(req.body?.texto, 'Diga por que a demanda está sendo reaberta.')
  await emTransacao(async (db) => {
    await prender(db, d.id, (x) => !aberta(x), JA_MUDOU)
    await db.query(
      `UPDATE demanda SET status = CASE WHEN aprovada_em IS NULL THEN 'aguardando_aprovacao' ELSE 'aprovada' END,
              encerrada_em = NULL, resposta = NULL, nota = NULL, nota_comentario = NULL, avaliada_em = NULL,
              atualizado_em = now() WHERE id = $1`,
      [d.id],
    )
    await historiar(db, d.id, eu, 'reaberta', 'Solicitação reaberta', { justificativa: motivo, publico: true })
  })
  await concluir(CHAVE_AVALIAR(d.id))
  await atividade(req, d, 'reaberta', 'Solicitação reaberta')
  await avisarQuemPediu(d, eu, { titulo: `Sua solicitação ${d.numero} foi reaberta`, linhas: [assuntoEm(d)] })
})

acao('projeto', async ({ req, d, pode, eu }) => {
  exigirPoder(pode.gerenciar)
  const nome = texto(req.body?.nome).slice(0, 120)
  const projetoId = idOuNull(req.body?.projetoId)
  if (!nome && !projetoId) throw new Recusa(400, 'Escolha um projeto ou dê um nome ao novo.', 'nome')
  let projeto = null
  await emTransacao(async (db) => {
    await prender(db, d.id, emAtendimento, 'Só a demanda aprovada e ainda aberta vira projeto.')
    projeto = (
      projetoId
        ? await db.query('SELECT id, nome FROM demanda_projeto WHERE id = $1', [projetoId])
        : await db.query('INSERT INTO demanda_projeto (nome, criado_por) VALUES ($1, $2) RETURNING id, nome', [nome, eu])
    ).rows[0]
    if (!projeto) throw new Recusa(404, 'Projeto não encontrado.', 'projetoId')
    await pararCronometros(db, { demandaId: d.id })
    await db.query(
      `UPDATE demanda SET status = 'convertida_projeto', status_anterior = NULL, projeto_id = $2, atualizado_em = now() WHERE id = $1`,
      [d.id, projeto.id],
    )
    await historiar(db, d.id, eu, 'projeto', `Convertida em projeto: ${projeto.nome}`, { publico: true })
  })
  await concluir(CHAVE_TERCEIRO(d.id))
  await atividade(req, d, 'projeto', 'Demanda convertida em projeto', { projeto: projeto.nome })
  await avisarQuemPediu(d, eu, {
    titulo: `Sua solicitação ${d.numero} virou projeto`,
    linhas: [assuntoEm(d), `Agora ela faz parte do projeto "${projeto.nome}".`],
  })
})

/* categoria, prioridade, responsavel e prazo de uma demanda aberta */
router.patch('/:id', com(CENTRAL), rota('editar', async (req, res) => {
  const { d, pode } = await abrir(req)
  exigirPoder(pode.gerenciar)
  if (!aberta(d)) throw new Recusa(409, 'A demanda está encerrada. Reabra para mudar.')
  const b = req.body ?? {}
  const eu = String(req.dono.sub)
  const justificativa = texto(b.justificativa).slice(0, LIMITES.texto)
  const campos = []
  const valores = [d.id]
  const por = (coluna, valor) => {
    valores.push(valor)
    campos.push(`${coluna} = $${valores.length}`)
  }
  const frases = []
  let novo = null

  if (b.categoriaId !== undefined && (String(b.categoriaId) !== d.categoriaId || (b.subcategoriaId || null) !== d.subcategoriaId)) {
    const c = conferirCategoria(await lerCategorias(), b.categoriaId, b.subcategoriaId)
    por('categoria_id', c.categoriaId)
    por('subcategoria_id', c.subcategoriaId)
    frases.push(['categoria', `Categoria: ${[c.categoria, c.subcategoria].filter(Boolean).join(' › ')}`])
  }
  if (b.prioridade !== undefined && b.prioridade !== d.prioridade) {
    if (!PRIORIDADE_POR_ID[b.prioridade]) throw new Recusa(400, 'Escolha a prioridade.', 'prioridade')
    if (d.prioridade && !justificativa) throw new Recusa(400, 'Diga por que a prioridade mudou.', 'justificativa')
    por('prioridade', b.prioridade)
    frases.push([
      'prioridade',
      `Prioridade: ${d.prioridade ?? 'sem classificação'} → ${b.prioridade} ${PRIORIDADE_POR_ID[b.prioridade].rotulo}`,
      true,
    ])
  }
  if (b.responsavelId !== undefined && String(b.responsavelId) !== d.responsavelId) {
    novo = await conferirResponsavel(b.responsavelId)
    por('responsavel_id', novo.id)
    frases.push(['responsavel', `Responsável: ${d.responsavel ? `${d.responsavel} → ` : ''}${novo.nome}`])
  }
  if (b.prazo !== undefined && b.prazo !== d.prazo) {
    if (!d.aprovada) throw new Recusa(409, 'O prazo do atendimento é dado na aprovação.', 'prazo')
    if (!diaValido(b.prazo)) throw new Recusa(400, 'Escolha o prazo.', 'prazo')
    if (!justificativa) throw new Recusa(400, 'Diga por que o prazo mudou.', 'justificativa')
    por('prazo', b.prazo)
    frases.push(['prazo', `Prazo: ${d.prazo ? `${dataBr(d.prazo)} → ` : ''}${dataBr(b.prazo)}`, true])
  }
  if (campos.length > 0) {
    await emTransacao(async (db) => {
      await prender(db, d.id, aberta, JA_MUDOU)
      await db.query(`UPDATE demanda SET ${campos.join(', ')}, atualizado_em = now() WHERE id = $1`, valores)
      for (const [tipo, frase, comMotivo] of frases) {
        await historiar(db, d.id, eu, tipo, frase, {
          justificativa: comMotivo ? justificativa : null,
          /* quem pediu acompanha o prazo, sem a justificativa interna */
          publico: tipo === 'prazo',
        })
      }
    })
    await atividade(req, d, 'editada', 'Demanda alterada', { mudou: frases.map((f) => f[1]).join('; ') })
    if (novo) {
      await avisarQuemAtende(d, eu, {
        para: novo.id,
        titulo: `Demanda ${d.numero} é sua`,
        linhas: [`**${d.assunto}**, de ${d.solicitante}.`, b.prazo || d.prazo ? `Prazo ${dataBr(b.prazo || d.prazo)}.` : null],
      })
    }
    if (frases.some((f) => f[0] === 'prazo')) {
      await avisarQuemPediu(d, eu, {
        titulo: `O prazo da sua solicitação ${d.numero} mudou`,
        linhas: [assuntoEm(d), `Novo prazo: ${dataBr(b.prazo)}.`],
      })
    }
  }
  res.json(await detalhar(req, null))
}))

/* ---------------- a conversa, a avaliacao e os anexos ---------------- */

acao('mensagens', async ({ req, d, pode, eu }) => {
  const doPedido = pode.solicitante === true
  const interna = !doPedido && req.body?.interna === true
  if (!doPedido && !interna) exigirPoder(pode.conversar)
  const recado = textoObrigatorio(req.body?.texto, 'Escreva a mensagem.')
  /* a observacao interna cabe tambem na demanda encerrada */
  if (!interna && !aberta(d)) throw new Recusa(409, 'A solicitação está encerrada. Para continuar, abra uma nova.')
  const respondeu = doPedido && d.status === 'aguardando_informacoes'
  await emTransacao(async (db) => {
    await db.query(
      'INSERT INTO demanda_mensagem (demanda_id, usuario_id, texto, interna, de_quem_pediu) VALUES ($1, $2, $3, $4, $5)',
      [d.id, eu, recado, interna, doPedido],
    )
    if (interna) return
    /* a resposta devolve a demanda para onde ela estava */
    await db.query(
      `UPDATE demanda SET atualizado_em = now() ${doPedido ? '' : `, ${MARCA_RETORNO}`}
              ${respondeu ? ", status = coalesce(status_anterior, 'aguardando_aprovacao'), status_anterior = NULL" : ''}
        WHERE id = $1 ${respondeu ? "AND status = 'aguardando_informacoes'" : ''}`,
      [d.id],
    )
    if (respondeu) await historiar(db, d.id, eu, 'respondida', 'Informações enviadas por quem pediu', { publico: true })
  })
  if (interna) return
  if (doPedido) {
    await concluir(CHAVE_INFO(d.id))
    await avisarQuemAtende(d, eu, {
      titulo: `${d.solicitante} respondeu na ${d.numero}`,
      linhas: [assuntoEm(d), recado.slice(0, 400)],
    })
  } else {
    await avisarQuemPediu(d, eu, {
      titulo: `Mensagem da Excelência na ${d.numero}`,
      linhas: [assuntoEm(d), recado.slice(0, 400)],
    })
  }
})

acao('avaliacao', async ({ req, d, pode, eu }) => {
  exigirPoder(pode.solicitante)
  const nota = Number(req.body?.nota)
  if (!Number.isInteger(nota) || nota < 1 || nota > 5) throw new Recusa(400, 'Dê de 1 a 5 estrelas.', 'nota')
  const comentario = texto(req.body?.comentario).slice(0, LIMITES.texto)
  const { rowCount } = await query(
    `UPDATE demanda SET nota = $2, nota_comentario = $3, avaliada_em = now(), atualizado_em = now()
      WHERE id = $1 AND status = 'concluida' AND nota IS NULL`,
    [d.id, nota, comentario || null],
  )
  if (!rowCount) throw new Recusa(409, 'Esta solicitação já foi avaliada, ou ainda não foi concluída.')
  await historiar({ query }, d.id, eu, 'avaliada', `Atendimento avaliado: ${nota} de 5`, { publico: true })
  await concluir(CHAVE_AVALIAR(d.id))
  await avisarQuemAtende(d, eu, {
    titulo: `A ${d.numero} recebeu nota ${nota} de 5`,
    linhas: [assuntoEm(d), comentario || null],
  })
})

acao('anexos', async ({ req, d, eu }) => {
  const nome = texto(req.body?.nome).slice(0, 200)
  const conteudo = String(req.body?.conteudo ?? '')
  if (!nome) throw new Recusa(400, 'O arquivo precisa de um nome.')
  if (!/^data:[^,]*;base64,/.test(conteudo)) throw new Recusa(400, 'Arquivo inválido.')
  const tamanho = Math.floor(((conteudo.length - conteudo.indexOf(',') - 1) * 3) / 4)
  if (tamanho > LIMITES.bytesDoAnexo) throw new Recusa(413, 'O arquivo vai até 5 MB.')
  if (!aberta(d)) throw new Recusa(409, 'A solicitação está encerrada.')
  const { rowCount } = await query(
    `INSERT INTO demanda_anexo (demanda_id, nome, tipo, tamanho, conteudo, usuario_id)
     SELECT $1, $2, $3, $4, $5, $6 WHERE (SELECT count(*) FROM demanda_anexo WHERE demanda_id = $1) < ${LIMITES.anexos}`,
    [d.id, nome, texto(req.body?.tipo).slice(0, 120) || null, tamanho, conteudo, eu],
  )
  if (!rowCount) throw new Recusa(409, `São até ${LIMITES.anexos} arquivos por solicitação.`)
  await historiar({ query }, d.id, eu, 'anexo', `Arquivo anexado: ${nome}`, { publico: true })
})

router.get('/:id/anexos/:anexo', com(PEDIR, CENTRAL), rota('anexo-ler', async (req, res) => {
  const { d } = await abrir(req, { como: comoDe(req) })
  const { rows } = await query('SELECT nome, tipo, conteudo FROM demanda_anexo WHERE id = $1 AND demanda_id = $2', [
    idOuNull(req.params.anexo), d.id,
  ])
  if (!rows[0]) throw new Recusa(404, 'Arquivo não encontrado.')
  res.json({ nome: rows[0].nome, tipo: rows[0].tipo ?? '', conteudo: rows[0].conteudo })
}))

router.delete('/:id/anexos/:anexo', com(PEDIR, CENTRAL), rota('anexo-excluir', async (req, res) => {
  const como = comoDe(req)
  const { d, pode } = await abrir(req, { como })
  if (!aberta(d)) throw new Recusa(409, 'A solicitação está encerrada.')
  const { rows } = await query(
    'DELETE FROM demanda_anexo WHERE id = $1 AND demanda_id = $2 AND (usuario_id = $3 OR $4) RETURNING nome',
    [idOuNull(req.params.anexo), d.id, req.dono.sub, pode.gerenciar === true],
  )
  if (!rows[0]) throw new Recusa(404, 'Só quem anexou (ou a supervisão) tira o arquivo.')
  await historiar({ query }, d.id, req.dono.sub, 'anexo', `Arquivo retirado: ${rows[0].nome}`, { publico: true })
  res.json(await detalhar(req, como))
}))

/* ---------------- as horas ---------------- */

/** O registro manual: { dia, minutos, descricao }, conferido. */
function lerHora(b) {
  const minutos = Number(b?.minutos)
  if (!diaValido(b?.dia) || b.dia > hojeNoBrasil()) throw new Recusa(400, 'Escolha o dia do trabalho (até hoje).', 'dia')
  if (!Number.isInteger(minutos) || minutos < 1 || minutos > LIMITES.minutosPorRegistro) {
    throw new Recusa(400, 'Informe o tempo, de 1 minuto a 24 horas.', 'minutos')
  }
  return [b.dia, minutos, textoObrigatorio(b?.descricao, 'Descreva o que foi feito.', 'descricao')]
}

acao('horas', async ({ req, d, pode, eu }) => {
  exigirPoder(!pode.solicitante)
  const hora = lerHora(req.body)
  /* a supervisao lanca tambem a hora de outra pessoa */
  const de = pode.gerenciar && req.body?.usuarioId ? await conferirResponsavel(req.body.usuarioId) : null
  await query('INSERT INTO demanda_hora (demanda_id, usuario_id, dia, minutos, descricao) VALUES ($1, $2, $3, $4, $5)', [
    d.id, de?.id ?? eu, ...hora,
  ])
  await historiar({ query }, d.id, eu, 'horas', `Horas registradas: ${duracao(hora[1])}${de && de.id !== eu ? ` de ${de.nome}` : ''}`)
})

acao('cronometro', async ({ req, d, pode, eu }) => {
  exigirPoder(!pode.solicitante)
  if (req.body?.ligar === true) {
    if (!aberta(d) || !d.aprovada) throw new Recusa(409, 'O cronômetro conta só na demanda aprovada e aberta.')
    await emTransacao((db) => iniciarCronometro(db, d.id, eu))
    return
  }
  const descricao = texto(req.body?.descricao).slice(0, LIMITES.texto) || null
  const parados = await pararCronometros({ query }, { demandaId: d.id, usuarioId: eu, descricao })
  if (!parados.length) throw new Recusa(409, 'O cronômetro já estava parado.')
  await historiar({ query }, d.id, eu, 'horas', `Horas registradas: ${duracao(parados[0].minutos)}`)
})

const HORA_DE = `id = $1 AND demanda_id = $2 AND minutos IS NOT NULL AND (usuario_id = $3 OR $4)`
router.put('/:id/horas/:hora', com(CENTRAL), rota('hora-editar', async (req, res) => {
  const { d, pode } = await abrir(req)
  const { rowCount } = await query(`UPDATE demanda_hora SET dia = $5, minutos = $6, descricao = $7 WHERE ${HORA_DE}`, [
    idOuNull(req.params.hora), d.id, req.dono.sub, pode.gerenciar, ...lerHora(req.body),
  ])
  if (!rowCount) throw new Recusa(404, 'Registro não encontrado.')
  await historiar({ query }, d.id, req.dono.sub, 'horas', `Registro de horas corrigido: ${duracao(req.body.minutos)}`)
  res.json(await detalhar(req, null))
}))

router.delete('/:id/horas/:hora', com(CENTRAL), rota('hora-excluir', async (req, res) => {
  const { d, pode } = await abrir(req)
  const { rows } = await query(`DELETE FROM demanda_hora WHERE ${HORA_DE} RETURNING minutos`, [
    idOuNull(req.params.hora), d.id, req.dono.sub, pode.gerenciar,
  ])
  if (!rows[0]) throw new Recusa(404, 'Registro não encontrado.')
  await historiar({ query }, d.id, req.dono.sub, 'horas', `Registro de horas apagado: ${duracao(rows[0].minutos)}`)
  res.json(await detalhar(req, null))
}))

/* ---------------- as tarefas e as demandas relacionadas ---------------- */

acao('tarefas', async ({ req, d, pode, eu }) => {
  exigirPoder(pode.atender)
  if (!emAtendimento(d)) throw new Recusa(409, 'As tarefas são da demanda aprovada e aberta.')
  const titulo = texto(req.body?.titulo)
  if (!titulo || titulo.length > 200) throw new Recusa(400, 'Diga a tarefa, em até 200 caracteres.', 'titulo')
  const pessoa = req.body?.responsavelId ? await conferirResponsavel(req.body.responsavelId) : null
  const prazo = req.body?.prazo || null
  if (prazo && !diaValido(prazo)) throw new Recusa(400, 'Prazo inválido.', 'prazo')
  await query('INSERT INTO demanda_tarefa (demanda_id, titulo, responsavel_id, prazo) VALUES ($1, $2, $3, $4)', [
    d.id, titulo, pessoa?.id ?? null, prazo,
  ])
  await historiar({ query }, d.id, eu, 'tarefa', `Tarefa criada: ${titulo}${pessoa ? ` (${pessoa.nome})` : ''}`)
  if (pessoa) {
    await avisarQuemAtende(d, eu, {
      para: pessoa.id,
      titulo: `Tarefa nova na demanda ${d.numero}`,
      linhas: [`**${titulo}**`, d.assunto, prazo ? `Prazo ${dataBr(prazo)}.` : null],
    })
  }
})

/* feita ou a fazer: quem atende a demanda e quem recebeu a tarefa */
router.patch('/:id/tarefas/:tarefa', com(CENTRAL), rota('tarefa-editar', async (req, res) => {
  const { d, pode } = await abrir(req)
  const feita = req.body?.feita === true
  const { rows } = await query(
    `UPDATE demanda_tarefa SET feita_em = CASE WHEN $5 THEN now() END
      WHERE id = $1 AND demanda_id = $2 AND (responsavel_id = $3 OR $4) RETURNING titulo`,
    [idOuNull(req.params.tarefa), d.id, req.dono.sub, pode.atender, feita],
  )
  if (!rows[0]) throw new Recusa(404, 'Tarefa não encontrada.')
  await historiar({ query }, d.id, req.dono.sub, 'tarefa', `Tarefa ${feita ? 'feita' : 'reaberta'}: ${rows[0].titulo}`)
  res.json(await detalhar(req, null))
}))

router.delete('/:id/tarefas/:tarefa', com(CENTRAL), rota('tarefa-excluir', async (req, res) => {
  const { d, pode } = await abrir(req)
  exigirPoder(pode.atender)
  const { rows } = await query('DELETE FROM demanda_tarefa WHERE id = $1 AND demanda_id = $2 RETURNING titulo', [
    idOuNull(req.params.tarefa), d.id,
  ])
  if (!rows[0]) throw new Recusa(404, 'Tarefa não encontrada.')
  await historiar({ query }, d.id, req.dono.sub, 'tarefa', `Tarefa apagada: ${rows[0].titulo}`)
  res.json(await detalhar(req, null))
}))

const par = (a, b) => (Number(a) < Number(b) ? [a, b] : [b, a])

acao('vinculos', async ({ req, d, pode, eu }) => {
  exigirPoder(pode.atender)
  const outra = idOuNull(texto(req.body?.demandaId).replace(/^#0*/, '') || null)
  if (!outra || outra === d.id) throw new Recusa(400, 'Diga o número da outra demanda.', 'demandaId')
  const alvo = await lerUma(outra, true)
  /* so relaciona o que a pessoa enxerga */
  if (!alvo || (!veTodas(req.cargo) && alvo.responsavelId !== eu)) {
    throw new Recusa(404, `Não encontrei a demanda ${numeroDaDemanda(outra)}.`, 'demandaId')
  }
  await query('INSERT INTO demanda_vinculo (menor_id, maior_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', par(d.id, outra))
  await historiar({ query }, d.id, eu, 'vinculo', `Relacionada com a ${nomeDaDemanda(alvo)}`)
  await historiar({ query }, outra, eu, 'vinculo', `Relacionada com a ${nomeDaDemanda(d)}`)
})

router.delete('/:id/vinculos/:outra', com(CENTRAL), rota('vinculo-excluir', async (req, res) => {
  const { d, pode } = await abrir(req)
  exigirPoder(pode.atender)
  const outra = idOuNull(req.params.outra)
  if (outra) {
    const { rowCount } = await query('DELETE FROM demanda_vinculo WHERE menor_id = $1 AND maior_id = $2', par(d.id, outra))
    if (rowCount) {
      await historiar({ query }, d.id, req.dono.sub, 'vinculo', `Deixou de ser relacionada com a ${numeroDaDemanda(outra)}`)
      await historiar({ query }, outra, req.dono.sub, 'vinculo', `Deixou de ser relacionada com a ${d.numero}`)
    }
  }
  res.json(await detalhar(req, null))
}))

export default router
