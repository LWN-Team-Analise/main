import { Router } from 'express'
import { emTransacao, query } from '../db.js'
import { cargoPode, exigeSessao, meuCargo, tratar } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { numeroDaDemanda } from '../../src/domain/demandas.js'
import { LIMITES_PROJETO as LIMITES, avancoValido, projetoAtrasado, situacaoDoProjeto } from '../../src/domain/projetos.js'

/* ============================================================
   /api/projetos — OS PROJETOS DA EXCELENCIA (db/atualizacao-88.sql.txt)

   Quem ve a aba (`ver_exc_projetos`):
     GET    /                         { projetos, tipos, hoje, pode }
     GET    /:id                      o projeto, o acompanhamento, os
                                      arquivos e as demandas dele
     GET    /:id/anexos/:anexo        o conteudo de um arquivo
     POST   /:id/observacoes          escreve uma observacao
     DELETE /:id/observacoes/:reg     apaga a propria (quem edita, qualquer uma)

   Quem edita (`projetos_editar`):
     POST   /tipos  PATCH|DELETE /tipos/:id      { tipos }
     POST   /                         cria o projeto
     PUT    /:id                      os dados (tipo, nome, descricao,
                                      responsavel, inicio e previsao)
     POST   /:id/avanco               { avanco, texto? }: o % de agora
     DELETE /:id                      apaga o projeto
     POST   /:id/anexos  DELETE /:id/anexos/:anexo

   O PROJETO e o mesmo da Central de Demandas (demanda_projeto): a demanda
   convertida em projeto ja aparece aqui, e o projeto mostra as demandas
   dele. Toda acao num projeto devolve o detalhe inteiro, ja atualizado.

   A situacao sai do % (domain/projetos.js): ninguem a escolhe. Cada mudanca
   do % fica no acompanhamento com quem mudou, quando, de quanto para quanto
   e o porque (se escrito).
   ============================================================ */

const router = Router()

const VER = 'ver_exc_projetos'
const EDITAR = 'projetos_editar'

const FUSO = 'America/Sao_Paulo'
const hojeNoBrasil = () => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(new Date())

const texto = (valor) => String(valor ?? '').trim()
const idValido = (valor) => /^\d{1,15}$/.test(String(valor ?? ''))
const idOuNull = (valor) => (idValido(valor) ? String(valor) : null)
const idTexto = (valor) => (valor === null || valor === undefined ? null : String(valor))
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
      erro: 'O banco ainda não tem os Projetos (atualização 88 em core/db). Rode npm run db:atualizar e suba a API de novo.',
    })
  }
  if (erro.code === '23505' && String(erro.constraint ?? '').includes('projeto_tipo')) {
    return res.status(409).json({ erro: 'Já existe um tipo com esse nome.', campo: 'nome' })
  }
  if (erro.code === '23503' && String(erro.constraint ?? '').includes('responsavel')) {
    return res.status(400).json({ erro: 'O responsável escolhido não existe mais.', campo: 'responsavelId' })
  }
  if (erro.code === '23503' && String(erro.constraint ?? '').includes('tipo')) {
    return res.status(400).json({ erro: 'O tipo escolhido não existe mais.', campo: 'tipoId' })
  }
  return tratar(erro, res, onde)
}

/** A rota com o erro tratado. */
const rota = (onde, fazer) => async (req, res) => {
  try {
    await fazer(req, res)
  } catch (erro) {
    falhou(erro, res, `projetos/${onde}`)
  }
}

/** So entra quem tem a chave; o cargo fica em req.cargo. */
const com = (chave) => async (req, res, next) => {
  try {
    req.cargo = await meuCargo(req.dono.sub)
    if (cargoPode(req.cargo, chave)) return next()
    return res.status(403).json({ erro: 'Seu setor não tem permissão para esta ação.' })
  } catch (erro) {
    return tratar(erro, res, 'projetos/permissao')
  }
}

const podeDe = (req) => ({ editar: cargoPode(req.cargo, EDITAR) })

router.use(exigeSessao)

/* ---------------- os tipos ---------------- */

async function listarTipos() {
  const { rows } = await query(
    `SELECT t.id, t.nome, (SELECT count(*) FROM demanda_projeto p WHERE p.tipo_id = t.id)::int AS projetos
       FROM projeto_tipo t ORDER BY lower(t.nome)`,
  )
  return rows.map((l) => ({ id: String(l.id), nome: l.nome, projetos: l.projetos }))
}

function nomeDoTipo(corpo) {
  const nome = texto(corpo?.nome).replace(/\s+/g, ' ')
  if (!nome) throw new Recusa(400, 'Dê um nome ao tipo.', 'nome')
  if (nome.length > LIMITES.tipo) throw new Recusa(400, `O nome vai até ${LIMITES.tipo} caracteres.`, 'nome')
  return nome
}

router.post('/tipos', com(EDITAR), rota('tipo-criar', async (req, res) => {
  const nome = nomeDoTipo(req.body)
  const { rows } = await query('INSERT INTO projeto_tipo (nome) VALUES ($1) RETURNING id', [nome])
  await registrarAtividade(req, {
    acao: 'projeto.tipo_criado',
    categoria: 'projeto',
    entidade: ['projeto_tipo', rows[0].id],
    descricao: 'Tipo de projeto cadastrado',
    detalhes: { tipo: nome },
  })
  res.status(201).json({ tipos: await listarTipos(), id: String(rows[0].id) })
}))

router.patch('/tipos/:tipo', com(EDITAR), rota('tipo-renomear', async (req, res) => {
  const nome = nomeDoTipo(req.body)
  const { rows } = await query(
    `UPDATE projeto_tipo t SET nome = $2 FROM projeto_tipo antes
      WHERE t.id = $1 AND antes.id = t.id RETURNING antes.nome AS antes`,
    [idOuNull(req.params.tipo), nome],
  )
  if (!rows[0]) throw new Recusa(404, 'Tipo não encontrado.')
  await registrarAtividade(req, {
    acao: 'projeto.tipo_renomeado',
    categoria: 'projeto',
    entidade: ['projeto_tipo', req.params.tipo],
    descricao: 'Tipo de projeto renomeado',
    detalhes: { de: rows[0].antes, para: nome },
  })
  res.json({ tipos: await listarTipos() })
}))

/* os projetos do tipo apagado ficam "Sem tipo" (ON DELETE SET NULL) */
router.delete('/tipos/:tipo', com(EDITAR), rota('tipo-apagar', async (req, res) => {
  const { rows } = await query('DELETE FROM projeto_tipo WHERE id = $1 RETURNING nome', [idOuNull(req.params.tipo)])
  if (!rows[0]) throw new Recusa(404, 'Tipo não encontrado.')
  await registrarAtividade(req, {
    acao: 'projeto.tipo_apagado',
    categoria: 'projeto',
    entidade: ['projeto_tipo', req.params.tipo],
    descricao: 'Tipo de projeto excluído',
    detalhes: { tipo: rows[0].nome },
  })
  res.json({ tipos: await listarTipos() })
}))

/* ---------------- os projetos ---------------- */

const CONSULTA = `
  SELECT p.id, p.nome, p.descricao, p.tipo_id, t.nome AS tipo, p.responsavel_id, r.name AS responsavel,
         to_char(p.inicio, 'YYYY-MM-DD') AS inicio, to_char(p.previsao, 'YYYY-MM-DD') AS previsao,
         p.avanco, p.avanco_em, ap.name AS avanco_por, p.criado_em, c.name AS criado_por, p.atualizado_em,
         (SELECT count(*) FROM demanda d WHERE d.projeto_id = p.id)::int AS demandas,
         (SELECT count(*) FROM projeto_anexo a WHERE a.projeto_id = p.id)::int AS anexos
    FROM demanda_projeto p
    LEFT JOIN projeto_tipo t ON t.id = p.tipo_id
    LEFT JOIN usuario r ON r.id = p.responsavel_id
    LEFT JOIN usuario ap ON ap.id = p.avanco_por
    LEFT JOIN usuario c ON c.id = p.criado_por`

function paraProjeto(l, hoje) {
  const p = {
    id: String(l.id),
    nome: l.nome,
    descricao: l.descricao ?? '',
    tipoId: idTexto(l.tipo_id),
    tipo: l.tipo ?? '',
    responsavelId: idTexto(l.responsavel_id),
    responsavel: l.responsavel ?? '',
    inicio: l.inicio ?? null,
    previsao: l.previsao ?? null,
    avanco: Number(l.avanco) || 0,
    avancoEm: l.avanco_em ?? null,
    avancoPor: l.avanco_por ?? '',
    criadoEm: l.criado_em,
    criadoPor: l.criado_por ?? '',
    atualizadoEm: l.atualizado_em,
    demandas: l.demandas ?? 0,
    anexos: l.anexos ?? 0,
  }
  p.situacao = situacaoDoProjeto(p.avanco)
  p.atrasado = projetoAtrasado(p, hoje)
  return p
}

router.get('/', com(VER), rota('listar', async (req, res) => {
  const hoje = hojeNoBrasil()
  const [{ rows }, tipos] = await Promise.all([
    query(`${CONSULTA} ORDER BY p.avanco >= 100, p.previsao NULLS LAST, lower(p.nome)`),
    listarTipos(),
  ])
  res.json({ projetos: rows.map((l) => paraProjeto(l, hoje)), tipos, hoje, pode: podeDe(req) })
}))

/** O projeto inteiro: os dados, o acompanhamento, os arquivos e as demandas. */
async function detalhar(req, id) {
  const hoje = hojeNoBrasil()
  const { rows } = await query(`${CONSULTA} WHERE p.id = $1`, [id])
  if (!rows[0]) throw new Recusa(404, 'Projeto não encontrado.')
  const eu = String(req.dono.sub)
  const [registros, anexos, demandas, tipos] = await Promise.all([
    query(
      `SELECT g.id, g.tipo, g.avanco_de, g.avanco_para, g.texto, g.criado_em, g.usuario_id, u.name AS nome
         FROM projeto_registro g LEFT JOIN usuario u ON u.id = g.usuario_id
        WHERE g.projeto_id = $1 ORDER BY g.id DESC LIMIT 500`,
      [id],
    ),
    query(
      `SELECT a.id, a.nome, a.tipo, a.tamanho, a.criado_em, a.usuario_id, u.name AS autor
         FROM projeto_anexo a LEFT JOIN usuario u ON u.id = a.usuario_id WHERE a.projeto_id = $1 ORDER BY a.id`,
      [id],
    ),
    query('SELECT id, assunto, status FROM demanda WHERE projeto_id = $1 ORDER BY id', [id]),
    listarTipos(),
  ])
  return {
    projeto: paraProjeto(rows[0], hoje),
    registros: registros.rows.map((l) => ({
      id: String(l.id),
      tipo: l.tipo,
      de: l.avanco_de,
      para: l.avanco_para,
      texto: l.texto ?? '',
      nome: l.nome ?? 'Alguém que saiu da equipe',
      criadoEm: l.criado_em,
      meu: idTexto(l.usuario_id) === eu,
    })),
    anexos: anexos.rows.map((l) => ({
      id: String(l.id),
      nome: l.nome,
      tipo: l.tipo ?? '',
      tamanho: l.tamanho ?? 0,
      autor: l.autor ?? '',
      criadoEm: l.criado_em,
    })),
    demandas: demandas.rows.map((l) => ({ id: String(l.id), numero: numeroDaDemanda(l.id), assunto: l.assunto, status: l.status })),
    tipos,
    hoje,
    pode: podeDe(req),
  }
}

/** O corpo do cadastro, conferido. */
function lerProjeto(corpo) {
  const nome = texto(corpo?.nome).replace(/\s+/g, ' ')
  if (!nome) throw new Recusa(400, 'Dê um nome ao projeto.', 'nome')
  if (nome.length > LIMITES.nome) throw new Recusa(400, `O nome vai até ${LIMITES.nome} caracteres.`, 'nome')
  const descricao = texto(corpo?.descricao)
  if (descricao.length > LIMITES.descricao) throw new Recusa(400, `A descrição vai até ${LIMITES.descricao} caracteres.`, 'descricao')
  const inicio = diaValido(corpo?.inicio) ? corpo.inicio : null
  const previsao = diaValido(corpo?.previsao) ? corpo.previsao : null
  if (inicio && previsao && previsao < inicio) throw new Recusa(400, 'A previsão não pode ser antes do início.', 'previsao')
  return {
    nome,
    descricao: descricao || null,
    tipoId: idOuNull(corpo?.tipoId),
    responsavelId: idOuNull(corpo?.responsavelId),
    inicio,
    previsao,
  }
}

/** Grava uma linha do acompanhamento. */
const registrar = (db, projetoId, usuarioId, tipo, { texto: t = null, de = null, para = null } = {}) =>
  db.query(
    'INSERT INTO projeto_registro (projeto_id, usuario_id, tipo, texto, avanco_de, avanco_para) VALUES ($1, $2, $3, $4, $5, $6)',
    [projetoId, usuarioId, tipo, t ? String(t).slice(0, LIMITES.texto) : null, de, para],
  )

router.post('/', com(EDITAR), rota('criar', async (req, res) => {
  const p = lerProjeto(req.body)
  const avanco = avancoValido(req.body?.avanco) ?? 0
  const eu = req.dono.sub
  const id = await emTransacao(async (db) => {
    const { rows } = await db.query(
      `INSERT INTO demanda_projeto
         (nome, descricao, tipo_id, responsavel_id, inicio, previsao, avanco, avanco_em, avanco_por, criado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $8::bigint IS NOT NULL THEN now() END, $8, $9)
       RETURNING id`,
      /* o projeto que ja nasce com algum % tem quem mudou e quando */
      [p.nome, p.descricao, p.tipoId, p.responsavelId, p.inicio, p.previsao, avanco, avanco > 0 ? eu : null, eu],
    )
    await registrar(db, rows[0].id, eu, 'criado', { para: avanco })
    return rows[0].id
  })
  const detalhe = await detalhar(req, id)
  await registrarAtividade(req, {
    acao: 'projeto.criado',
    categoria: 'projeto',
    entidade: ['projeto', id],
    descricao: 'Projeto criado',
    detalhes: { projeto: p.nome, tipo: detalhe.projeto.tipo, responsavel: detalhe.projeto.responsavel },
  })
  res.status(201).json(detalhe)
}))

/* ---------------- um projeto ---------------- */

router.param('id', (req, res, next, id) => (idValido(id) ? next() : res.status(404).json({ erro: 'Projeto não encontrado.' })))

router.get('/:id', com(VER), rota('abrir', async (req, res) => {
  res.json(await detalhar(req, req.params.id))
}))

/* os nomes dos campos no acompanhamento ("Mudou: nome, previsão") */
const ROTULO = { nome: 'nome', descricao: 'descrição', tipoId: 'tipo', responsavelId: 'responsável', inicio: 'início', previsao: 'previsão' }

router.put('/:id', com(EDITAR), rota('editar', async (req, res) => {
  const p = lerProjeto(req.body)
  const eu = req.dono.sub
  const mudou = await emTransacao(async (db) => {
    const { rows } = await db.query(
      `SELECT nome, descricao, tipo_id, responsavel_id, to_char(inicio, 'YYYY-MM-DD') AS inicio,
              to_char(previsao, 'YYYY-MM-DD') AS previsao
         FROM demanda_projeto WHERE id = $1 FOR UPDATE`,
      [req.params.id],
    )
    const antes = rows[0]
    if (!antes) throw new Recusa(404, 'Projeto não encontrado.')
    const eraAssim = {
      nome: antes.nome,
      descricao: antes.descricao ?? null,
      tipoId: idTexto(antes.tipo_id),
      responsavelId: idTexto(antes.responsavel_id),
      inicio: antes.inicio ?? null,
      previsao: antes.previsao ?? null,
    }
    const campos = Object.keys(ROTULO).filter((c) => (eraAssim[c] ?? null) !== (p[c] ?? null))
    if (!campos.length) return []
    await db.query(
      `UPDATE demanda_projeto
          SET nome = $2, descricao = $3, tipo_id = $4, responsavel_id = $5, inicio = $6, previsao = $7, atualizado_em = now()
        WHERE id = $1`,
      [req.params.id, p.nome, p.descricao, p.tipoId, p.responsavelId, p.inicio, p.previsao],
    )
    await registrar(db, req.params.id, eu, 'dados', { texto: `Mudou: ${campos.map((c) => ROTULO[c]).join(', ')}` })
    return campos
  })
  const detalhe = await detalhar(req, req.params.id)
  if (mudou.length) {
    await registrarAtividade(req, {
      acao: 'projeto.editado',
      categoria: 'projeto',
      entidade: ['projeto', req.params.id],
      descricao: 'Projeto editado',
      detalhes: { projeto: p.nome, mudou: mudou.map((c) => ROTULO[c]).join(', ') },
    })
  }
  res.json(detalhe)
}))

router.post('/:id/avanco', com(EDITAR), rota('avanco', async (req, res) => {
  const avanco = avancoValido(req.body?.avanco)
  if (avanco === null) throw new Recusa(400, 'Informe o avanço, de 0 a 100%.', 'avanco')
  const porque = texto(req.body?.texto)
  if (porque.length > LIMITES.texto) throw new Recusa(400, `O texto vai até ${LIMITES.texto} caracteres.`, 'texto')
  const eu = req.dono.sub
  const antes = await emTransacao(async (db) => {
    const { rows } = await db.query('SELECT nome, avanco FROM demanda_projeto WHERE id = $1 FOR UPDATE', [req.params.id])
    if (!rows[0]) throw new Recusa(404, 'Projeto não encontrado.')
    const de = Number(rows[0].avanco) || 0
    if (de === avanco && !porque) throw new Recusa(400, `O projeto já está em ${avanco}%.`, 'avanco')
    if (de !== avanco) {
      await db.query(
        'UPDATE demanda_projeto SET avanco = $2, avanco_em = now(), avanco_por = $3, atualizado_em = now() WHERE id = $1',
        [req.params.id, avanco, eu],
      )
    }
    /* o mesmo % com um texto vira so a observacao */
    await registrar(db, req.params.id, eu, de === avanco ? 'observacao' : 'avanco', { de, para: de === avanco ? null : avanco, texto: porque })
    return { nome: rows[0].nome, de }
  })
  if (antes.de !== avanco) {
    await registrarAtividade(req, {
      acao: 'projeto.avanco',
      categoria: 'projeto',
      entidade: ['projeto', req.params.id],
      descricao: 'Avanço do projeto atualizado',
      detalhes: { projeto: antes.nome, de: `${antes.de}%`, para: `${avanco}%` },
    })
  }
  res.json(await detalhar(req, req.params.id))
}))

/* as demandas convertidas nele ficam sem projeto (ON DELETE SET NULL) */
router.delete('/:id', com(EDITAR), rota('apagar', async (req, res) => {
  const { rows } = await query('DELETE FROM demanda_projeto WHERE id = $1 RETURNING nome', [req.params.id])
  if (!rows[0]) throw new Recusa(404, 'Projeto não encontrado.')
  await registrarAtividade(req, {
    acao: 'projeto.apagado',
    categoria: 'projeto',
    entidade: ['projeto', req.params.id],
    descricao: 'Projeto excluído',
    detalhes: { projeto: rows[0].nome },
  })
  res.status(204).end()
}))

/* ---------------- as observacoes ---------------- */

router.post('/:id/observacoes', com(VER), rota('observacao', async (req, res) => {
  const t = texto(req.body?.texto)
  if (!t) throw new Recusa(400, 'Escreva a observação.', 'texto')
  if (t.length > LIMITES.texto) throw new Recusa(400, `A observação vai até ${LIMITES.texto} caracteres.`, 'texto')
  const { rowCount } = await query(
    `INSERT INTO projeto_registro (projeto_id, usuario_id, tipo, texto)
     SELECT id, $2, 'observacao', $3 FROM demanda_projeto WHERE id = $1`,
    [req.params.id, req.dono.sub, t],
  )
  if (!rowCount) throw new Recusa(404, 'Projeto não encontrado.')
  res.json(await detalhar(req, req.params.id))
}))

/* so a observacao sai; o resto do acompanhamento e o historico do projeto */
router.delete('/:id/observacoes/:reg', com(VER), rota('observacao-apagar', async (req, res) => {
  const { rowCount } = await query(
    `DELETE FROM projeto_registro
      WHERE id = $1 AND projeto_id = $2 AND tipo = 'observacao' AND (usuario_id = $3 OR $4)`,
    [idOuNull(req.params.reg), req.params.id, req.dono.sub, cargoPode(req.cargo, EDITAR)],
  )
  if (!rowCount) throw new Recusa(404, 'Só quem escreveu (ou quem edita os projetos) apaga a observação.')
  res.json(await detalhar(req, req.params.id))
}))

/* ---------------- os arquivos ---------------- */

router.post('/:id/anexos', com(EDITAR), rota('anexo', async (req, res) => {
  const nome = texto(req.body?.nome).slice(0, 200)
  const conteudo = String(req.body?.conteudo ?? '')
  if (!nome) throw new Recusa(400, 'O arquivo precisa de um nome.')
  if (!/^data:[^,]*;base64,/.test(conteudo)) throw new Recusa(400, 'Arquivo inválido.')
  const tamanho = Math.floor(((conteudo.length - conteudo.indexOf(',') - 1) * 3) / 4)
  if (tamanho > LIMITES.bytesDoAnexo) throw new Recusa(413, 'O arquivo vai até 5 MB.')
  const eu = req.dono.sub
  await emTransacao(async (db) => {
    const { rows } = await db.query('SELECT id FROM demanda_projeto WHERE id = $1 FOR UPDATE', [req.params.id])
    if (!rows[0]) throw new Recusa(404, 'Projeto não encontrado.')
    const { rowCount } = await db.query(
      `INSERT INTO projeto_anexo (projeto_id, nome, tipo, tamanho, conteudo, usuario_id)
       SELECT $1, $2, $3, $4, $5, $6 WHERE (SELECT count(*) FROM projeto_anexo WHERE projeto_id = $1) < ${LIMITES.anexos}`,
      [req.params.id, nome, texto(req.body?.tipo).slice(0, 120) || null, tamanho, conteudo, eu],
    )
    if (!rowCount) throw new Recusa(409, `São até ${LIMITES.anexos} arquivos por projeto.`)
    await registrar(db, req.params.id, eu, 'anexo', { texto: `Arquivo anexado: ${nome}` })
  })
  res.json(await detalhar(req, req.params.id))
}))

router.get('/:id/anexos/:anexo', com(VER), rota('anexo-ler', async (req, res) => {
  const { rows } = await query('SELECT nome, tipo, conteudo FROM projeto_anexo WHERE id = $1 AND projeto_id = $2', [
    idOuNull(req.params.anexo),
    req.params.id,
  ])
  if (!rows[0]) throw new Recusa(404, 'Arquivo não encontrado.')
  res.json({ nome: rows[0].nome, tipo: rows[0].tipo ?? '', conteudo: rows[0].conteudo })
}))

router.delete('/:id/anexos/:anexo', com(EDITAR), rota('anexo-apagar', async (req, res) => {
  const eu = req.dono.sub
  await emTransacao(async (db) => {
    const { rows } = await db.query('DELETE FROM projeto_anexo WHERE id = $1 AND projeto_id = $2 RETURNING nome', [
      idOuNull(req.params.anexo),
      req.params.id,
    ])
    if (!rows[0]) throw new Recusa(404, 'Arquivo não encontrado.')
    await registrar(db, req.params.id, eu, 'anexo', { texto: `Arquivo retirado: ${rows[0].nome}` })
  })
  res.json(await detalhar(req, req.params.id))
}))

export default router
