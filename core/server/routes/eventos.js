import { Router } from 'express'
import { query } from '../db.js'
import { exige, exigeSessao, tratar } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { logger } from '../logger.js'
import { IMAGEM_INVALIDA, imagemValida } from '../utils/imagem.js'
import { SemCapa, capaDoLink } from '../capaDoLink.js'
import {
  MAXIMO_DE_FOTOS,
  MAXIMO_DE_LINKS,
  ROTULO_DO_TIPO,
  linkValido,
  redeDoLink,
  redeValida,
  tipoValido,
} from '../../src/domain/eventos.js'

/* ============================================================
   /api/eventos — Excelência > Eventos e LWN Cast (atualizacao 87)

     GET    /                  { eventos } — todos, do mais novo ao mais
                               velho (`ver_exc_eventos_e_lwn_cast`)
     POST   /                  { tipo, titulo, descricao, data, hora, local,
                               links, banner } (`editar_eventos`)
     PATCH  /:id               os mesmos campos; `tirarFotos` [ids] apaga
                               essas fotos
     DELETE /:id               o evento e as fotos dele
     POST   /:id/fotos         { imagem } — uma foto por vez (o corpo fica
                               pequeno, por maior que seja o album)
     DELETE /:id/fotos/:foto
     GET    /:id/banner        o banner, com cache: o endereco muda quando
                               ele muda
     GET    /fotos/:foto       a foto, com cache (a foto nunca muda: trocar
                               e apagar uma e subir outra)
     POST   /visto             a pessoa abriu a tela: apaga o numero vermelho
                               da aba no menu (eventosNoMenu.js)
     GET    /capa-do-link?url= a capa que a rede mostra para o link (a
                               miniatura do YouTube, a capa do Spotify, a
                               og:image das outras), para virar o banner
                               (`editar_eventos`; capaDoLink.js)

   `local`: { tipo: 'filial', filialId } (uma filial da LWN, cadastrada em
   Clientes) ou { tipo: 'endereco', endereco }; null = sem local.
   `links`: [{ rede, url }], a rede de domain/eventos.js.

   As imagens (o banner e as fotos, data URL como a thumbnail do
   treinamento) nao vem na lista: ela traz so o endereco de cada uma, e o
   navegador guarda a imagem.
   ============================================================ */

const router = Router()

const VER = 'ver_exc_eventos_e_lwn_cast'
const EDITAR = 'editar_eventos'

const idValido = (valor) => /^\d{1,15}$/.test(String(valor ?? ''))
const texto = (valor) => String(valor ?? '').trim()

/* o banner e a foto chegam reduzidos (~200-500 KB); isto e so o teto */
const IMAGEM_MAXIMA = 4_000_000

function falhou(erro, res, onde) {
  if (erro.code === '42P01' || erro.code === '42703') {
    return res.status(503).json({
      erro: 'O banco ainda não tem os eventos (atualização 87 em core/db). Rode npm run db:atualizar.',
    })
  }
  return tratar(erro, res, onde)
}

const COLUNAS = `e.id, e.tipo, e.titulo, e.descricao, e.data, to_char(e.hora, 'HH24:MI') AS hora,
                 e.local_tipo, e.filial_id, e.local_nome, e.endereco, e.links,
                 (e.banner IS NOT NULL) AS tem_banner, e.banner_em,
                 e.criado_por, e.criado_em, e.atualizado_em,
                 u.name AS criado_por_nome,
                 c.nome AS filial_nome, c.endereco AS filial_endereco, c.bairro AS filial_bairro,
                 c.cidade AS filial_cidade, c.estado AS filial_estado,
                 coalesce((SELECT json_agg(f.id ORDER BY f.ordem, f.id) FROM evento_foto f WHERE f.evento_id = e.id),
                          '[]'::json) AS fotos`

const DE = `FROM evento e
            LEFT JOIN usuario u ON u.id = e.criado_por
            LEFT JOIN cliente c ON c.id = e.filial_id`

function paraLocal(l) {
  if (l.local_tipo === 'filial') {
    return {
      tipo: 'filial',
      filialId: l.filial_id ? String(l.filial_id) : null,
      /* o nome de hoje da filial; saiu de Clientes, o de quando foi escolhida */
      nome: l.filial_nome ?? l.local_nome ?? '',
      endereco: l.filial_id ? (l.filial_endereco ?? '') : '',
      bairro: l.filial_id ? (l.filial_bairro ?? '') : '',
      cidade: l.filial_id ? (l.filial_cidade ?? '') : '',
      estado: l.filial_id ? (l.filial_estado ?? '') : '',
    }
  }
  if (l.local_tipo === 'endereco' && l.endereco) return { tipo: 'endereco', endereco: l.endereco }
  return null
}

const paraEvento = (l) => ({
  id: String(l.id),
  tipo: l.tipo,
  titulo: l.titulo,
  descricao: l.descricao ?? '',
  data: l.data ? String(l.data instanceof Date ? l.data.toISOString() : l.data).slice(0, 10) : null,
  hora: l.hora ?? null,
  local: paraLocal(l),
  links: (Array.isArray(l.links) ? l.links : []).filter((k) => k && linkValido(k.url)),
  banner: l.tem_banner && l.banner_em ? `/api/eventos/${l.id}/banner?v=${new Date(l.banner_em).getTime()}` : null,
  fotos: (l.fotos ?? []).map((id) => ({ id: String(id), url: `/api/eventos/fotos/${id}` })),
  criadoPor: l.criado_por ? String(l.criado_por) : null,
  criadoPorNome: l.criado_por_nome ?? null,
  criadoEm: l.criado_em,
  atualizadoEm: l.atualizado_em,
})

async function lerUm(id) {
  const { rows } = await query(`SELECT ${COLUNAS} ${DE} WHERE e.id = $1`, [id])
  return rows[0] ? paraEvento(rows[0]) : null
}

/** O local conferido: { local_tipo, filial_id, local_nome, endereco } ou { erro }. */
async function lerLocal(local) {
  if (!local || !local.tipo) return { local_tipo: null, filial_id: null, local_nome: null, endereco: null }
  if (local.tipo === 'filial') {
    if (!idValido(local.filialId)) return { erro: 'Escolha a filial da LWN.' }
    const { rows } = await query('SELECT id, nome FROM cliente WHERE id = $1', [local.filialId])
    if (!rows[0]) return { erro: 'Essa filial não está mais em Clientes. Escolha outra.' }
    return { local_tipo: 'filial', filial_id: rows[0].id, local_nome: rows[0].nome, endereco: null }
  }
  if (local.tipo === 'endereco') {
    const endereco = texto(local.endereco)
    if (!endereco) return { erro: 'Escreva o endereço do evento.' }
    if (endereco.length > 300) return { erro: 'O endereço vai até 300 caracteres.' }
    return { local_tipo: 'endereco', filial_id: null, local_nome: null, endereco }
  }
  return { erro: 'Local inválido.' }
}

/** Os links conferidos: { links } ou { erro }. Linha sem endereco e ignorada. */
function lerLinks(lista) {
  if (lista == null) return { links: [] }
  if (!Array.isArray(lista)) return { erro: 'Links inválidos.' }
  const links = []
  for (const item of lista) {
    const url = texto(item?.url)
    if (!url) continue
    if (!linkValido(url) || url.length > 600) return { erro: `O link "${url.slice(0, 60)}" precisa começar com https:// (até 600 caracteres).` }
    const rede = redeValida(item?.rede) ? item.rede : (redeDoLink(url) ?? 'site')
    links.push({ rede, url })
  }
  if (links.length > MAXIMO_DE_LINKS) return { erro: `Um evento tem até ${MAXIMO_DE_LINKS} links.` }
  return { links }
}

/** O corpo conferido: { campos } ou { erro }. `parcial`: so o que veio. */
async function lerCampos(corpo, { parcial = false } = {}) {
  const campos = {}
  if (!parcial || 'tipo' in corpo) {
    if (!tipoValido(corpo.tipo)) return { erro: 'Escolha o tipo: evento interno, evento externo ou LWN Cast.' }
    campos.tipo = corpo.tipo
  }
  if (!parcial || 'titulo' in corpo) {
    const titulo = texto(corpo.titulo)
    if (!titulo || titulo.length > 150) return { erro: 'Dê um título de até 150 caracteres ao evento.' }
    campos.titulo = titulo
  }
  if (!parcial || 'descricao' in corpo) {
    const descricao = texto(corpo.descricao)
    if (descricao.length > 4000) return { erro: 'A descrição vai até 4000 caracteres.' }
    campos.descricao = descricao || null
  }
  if (!parcial || 'data' in corpo) {
    const data = texto(corpo.data).slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(Date.parse(`${data}T12:00:00Z`))) {
      return { erro: 'Escolha a data do evento.' }
    }
    campos.data = data
  }
  if (!parcial || 'hora' in corpo) {
    const hora = texto(corpo.hora)
    if (hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return { erro: 'Confira a hora (HH:MM).' }
    campos.hora = hora || null
  }
  if (!parcial || 'local' in corpo) {
    const local = await lerLocal(corpo.local)
    if (local.erro) return { erro: local.erro }
    Object.assign(campos, local)
  }
  if (!parcial || 'links' in corpo) {
    const { erro, links } = lerLinks(corpo.links)
    if (erro) return { erro }
    campos.links = JSON.stringify(links)
  }
  /* o banner so vai quando muda: null ou '' tira, data URL troca */
  if ('banner' in corpo) {
    const banner = corpo.banner ?? ''
    if (!imagemValida(banner)) return { erro: IMAGEM_INVALIDA }
    if (String(banner).length > IMAGEM_MAXIMA) return { erro: 'O banner ficou grande demais. Use outra imagem.' }
    campos.banner = banner || null
    campos.banner_em = banner ? new Date() : null
  }
  return { campos }
}

/** 'data:image/png;base64,...' -> { tipo, base64 } (ou null). */
function partesDaImagem(dataUrl) {
  const achado = /^data:(image\/[a-z+]+);base64,(.+)$/i.exec(String(dataUrl ?? ''))
  return achado ? { tipo: achado[1], base64: achado[2] } : null
}

function mandarImagem(res, dataUrl) {
  const imagem = partesDaImagem(dataUrl)
  if (!imagem) return res.status(404).end()
  res.set('Content-Type', imagem.tipo)
  res.set('Cache-Control', 'private, max-age=31536000, immutable')
  res.set('X-Content-Type-Options', 'nosniff')
  return res.end(Buffer.from(imagem.base64, 'base64'))
}

const atividade = (req, acao, descricao, evento) =>
  registrarAtividade(req, {
    acao,
    categoria: 'evento',
    entidade: ['evento', evento.id],
    descricao,
    detalhes: { evento: evento.titulo, tipo: ROTULO_DO_TIPO[evento.tipo] ?? evento.tipo },
  })

/* ---------------- a lista ---------------- */

router.get('/', exigeSessao, exige(VER), async (_req, res) => {
  try {
    const { rows } = await query(`SELECT ${COLUNAS} ${DE} ORDER BY e.data DESC, e.hora DESC NULLS LAST, e.id DESC`)
    return res.json({ eventos: rows.map(paraEvento) })
  } catch (erro) {
    return falhou(erro, res, 'eventos/listar')
  }
})

/* a pessoa abriu a tela: o que foi lancado ate agora ja foi visto */
router.post('/visto', exigeSessao, exige(VER), async (req, res) => {
  try {
    await query(
      `INSERT INTO evento_visto (usuario_id, visto_em) VALUES ($1, now())
       ON CONFLICT (usuario_id) DO UPDATE SET visto_em = now()`,
      [req.dono.sub],
    )
    return res.json({ ok: true })
  } catch (erro) {
    return falhou(erro, res, 'eventos/visto')
  }
})

/* ---------------- as imagens ---------------- */

/* quem ve os eventos ve as imagens. O endereco do banner traz ?v= com a
   hora da troca, e a foto nunca muda: o navegador guarda para sempre */
router.get('/:id/banner', exigeSessao, exige(VER), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).end()
  try {
    const { rows } = await query('SELECT banner FROM evento WHERE id = $1', [req.params.id])
    return mandarImagem(res, rows[0]?.banner)
  } catch (erro) {
    if (erro.code === '42703' || erro.code === '42P01') return res.status(404).end()
    return tratar(erro, res, 'eventos/banner')
  }
})

router.get('/fotos/:foto', exigeSessao, exige(VER), async (req, res) => {
  if (!idValido(req.params.foto)) return res.status(404).end()
  try {
    const { rows } = await query('SELECT imagem FROM evento_foto WHERE id = $1', [req.params.foto])
    return mandarImagem(res, rows[0]?.imagem)
  } catch (erro) {
    if (erro.code === '42703' || erro.code === '42P01') return res.status(404).end()
    return tratar(erro, res, 'eventos/foto')
  }
})

/* a capa de um link, para o formulario usar como banner: so endereco
   publico (capaDoLink.js confere cada conexao), so quem edita eventos */
router.get('/capa-do-link', exigeSessao, exige(EDITAR), async (req, res) => {
  const link = String(req.query.url ?? '').trim()
  if (!linkValido(link) || link.length > 600) return res.status(400).json({ erro: 'Link inválido.' })
  try {
    const { corpo, tipo } = await capaDoLink(link)
    res.set({ 'Content-Type': tipo, 'Cache-Control': 'private, max-age=600', 'X-Content-Type-Options': 'nosniff' })
    return res.send(corpo)
  } catch (erro) {
    if (!(erro instanceof SemCapa)) logger.warn('eventos/capa-do-link', erro.message)
    return res.status(404).json({ erro: erro instanceof SemCapa ? erro.message : 'Não deu para buscar a capa desse link.' })
  }
})

/* ---------------- criar, editar e excluir ---------------- */

router.post('/', exigeSessao, exige(EDITAR), async (req, res) => {
  try {
    const { erro, campos } = await lerCampos(req.body ?? {})
    if (erro) return res.status(400).json({ erro })
    const colunas = ['criado_por', ...Object.keys(campos)]
    const valores = [req.dono.sub, ...Object.values(campos)]
    const { rows } = await query(
      `INSERT INTO evento (${colunas.join(', ')})
       VALUES (${colunas.map((c, i) => `$${i + 1}${c === 'links' ? '::jsonb' : ''}`).join(', ')}) RETURNING id`,
      valores,
    )
    const evento = await lerUm(rows[0].id)
    await atividade(req, 'evento.criado', 'Evento cadastrado', evento)
    return res.status(201).json({ evento })
  } catch (e) {
    return falhou(e, res, 'eventos/criar')
  }
})

router.patch('/:id', exigeSessao, exige(EDITAR), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).json({ erro: 'Evento não encontrado.' })
  try {
    const corpo = req.body ?? {}
    const { erro, campos } = await lerCampos(corpo, { parcial: true })
    if (erro) return res.status(400).json({ erro })
    const tirar = (Array.isArray(corpo.tirarFotos) ? corpo.tirarFotos : []).filter(idValido).map(String)
    const colunas = Object.keys(campos)
    if (colunas.length === 0 && tirar.length === 0) return res.status(400).json({ erro: 'Nada para alterar.' })

    const sets = colunas.map((c, i) => `${c} = $${i + 2}${c === 'links' ? '::jsonb' : ''}`)
    const { rowCount } = await query(
      `UPDATE evento SET ${[...sets, 'atualizado_em = now()'].join(', ')} WHERE id = $1`,
      [req.params.id, ...colunas.map((c) => campos[c])],
    )
    if (rowCount === 0) return res.status(404).json({ erro: 'Evento não encontrado.' })
    if (tirar.length) {
      await query('DELETE FROM evento_foto WHERE evento_id = $1 AND id = ANY ($2::bigint[])', [req.params.id, tirar])
    }
    const evento = await lerUm(req.params.id)
    await atividade(req, 'evento.editado', 'Evento editado', evento)
    return res.json({ evento })
  } catch (e) {
    return falhou(e, res, 'eventos/editar')
  }
})

router.delete('/:id', exigeSessao, exige(EDITAR), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).json({ erro: 'Evento não encontrado.' })
  try {
    const evento = await lerUm(req.params.id)
    if (!evento) return res.status(404).json({ erro: 'Evento não encontrado.' })
    /* as fotos saem junto (ON DELETE CASCADE) */
    await query('DELETE FROM evento WHERE id = $1', [req.params.id])
    await atividade(req, 'evento.excluido', 'Evento excluído', evento)
    return res.json({ ok: true })
  } catch (e) {
    return falhou(e, res, 'eventos/excluir')
  }
})

/* ---------------- as fotos ---------------- */

router.post('/:id/fotos', exigeSessao, exige(EDITAR), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).json({ erro: 'Evento não encontrado.' })
  const imagem = req.body?.imagem ?? ''
  if (!imagem || !imagemValida(imagem)) return res.status(400).json({ erro: IMAGEM_INVALIDA })
  if (String(imagem).length > IMAGEM_MAXIMA) return res.status(400).json({ erro: 'A foto ficou grande demais. Use outra imagem.' })
  try {
    const { rows: conta } = await query(
      'SELECT (SELECT count(*) FROM evento_foto WHERE evento_id = $1)::int AS n, EXISTS (SELECT 1 FROM evento WHERE id = $1) AS existe',
      [req.params.id],
    )
    if (!conta[0].existe) return res.status(404).json({ erro: 'Evento não encontrado.' })
    if (conta[0].n >= MAXIMO_DE_FOTOS) return res.status(400).json({ erro: `Um evento tem até ${MAXIMO_DE_FOTOS} fotos.` })
    const { rows } = await query(
      `INSERT INTO evento_foto (evento_id, imagem, ordem)
       VALUES ($1, $2, coalesce((SELECT max(ordem) + 1 FROM evento_foto WHERE evento_id = $1), 0))
       RETURNING id`,
      [req.params.id, imagem],
    )
    await query('UPDATE evento SET atualizado_em = now() WHERE id = $1', [req.params.id]).catch((erro) =>
      logger.warn('eventos/foto', erro.message),
    )
    const id = String(rows[0].id)
    return res.status(201).json({ foto: { id, url: `/api/eventos/fotos/${id}` } })
  } catch (e) {
    return falhou(e, res, 'eventos/foto-nova')
  }
})

router.delete('/:id/fotos/:foto', exigeSessao, exige(EDITAR), async (req, res) => {
  if (!idValido(req.params.id) || !idValido(req.params.foto)) return res.status(404).json({ erro: 'Foto não encontrada.' })
  try {
    const { rowCount } = await query('DELETE FROM evento_foto WHERE id = $1 AND evento_id = $2', [req.params.foto, req.params.id])
    if (rowCount === 0) return res.status(404).json({ erro: 'Foto não encontrada.' })
    return res.json({ ok: true })
  } catch (e) {
    return falhou(e, res, 'eventos/foto-excluir')
  }
})

export default router
