import crypto from 'node:crypto'
import { query } from './db.js'
import { hojeNoBrasil } from './rota.js'
import { avisar } from './notificacoes.js'
import { avisarPessoas, celularDoSino, dataBr, linkDoSite } from './avisosSetor.js'
import { logger } from './logger.js'
import { situarTrilha } from '../src/domain/treinamentos.js'

/* ============================================================
   AS TRILHAS DE APRENDIZAGEM (atualizacao 94) — quem faz qual, como cada
   um esta nela, a conclusao e os avisos. As rotas ficam em
   routes/trilhas.js (montar e acompanhar) e em routes/treinamentos.js (o
   que e de cada pessoa).

   Banco sem a atualizacao 94: nenhuma trilha, e os treinamentos seguem
   como eram.
   ============================================================ */

const semTabela = (erro) => erro.code === '42P01' || erro.code === '42703'
const emData = (valor) => (valor ? String(valor instanceof Date ? valor.toISOString() : valor).slice(0, 10) : null)

/** 'AAAA-MM-DD' mais n dias. */
export const somarDias = (dia, n) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10)

/* quem ja estava chegando quando a trilha nasceu tambem faz */
const DIAS_ANTES = 30

/**
 * A equipe que recebe treinamento: ativa, menos o Painel TV, com o setor e
 * o primeiro dia de quem esta na integracao. `id`: so essa pessoa.
 */
export async function equipe(id = null) {
  const ler = (inicio, junta) =>
    query(
      `SELECT u.id, c.chave AS setor, ${inicio} AS inicio
         FROM usuario u LEFT JOIN cargo c ON c.id = u.cargo_id ${junta}
        WHERE ${id === null ? 'coalesce(u.ativo, true) AND NOT coalesce(c.painel_tv, false)' : 'u.id = $1'}`,
      id === null ? [] : [id],
    )
  const { rows } = await ler("to_char(i.inicio, 'YYYY-MM-DD')", 'LEFT JOIN integracao i ON i.usuario_id = u.id').catch((erro) => {
    if (!semTabela(erro)) throw erro
    return ler('NULL::text', '')
  })
  return rows.map((l) => ({ id: String(l.id), setor: l.setor ?? null, inicio: l.inicio ?? null }))
}

/** O publico de um treinamento ou de uma trilha inclui a pessoa? */
export function noPublico(alvo, pessoa) {
  if (alvo.publico === 'setores') return alvo.setores.includes(pessoa.setor)
  if (alvo.publico === 'pessoas') return alvo.pessoas.includes(pessoa.id)
  if (alvo.publico === 'novos') return Boolean(pessoa.inicio) && pessoa.inicio >= alvo.desde
  /* 'trilha': o treinamento so chega por uma trilha */
  return alvo.publico === 'todos'
}

const prazoDa = (trilha, pessoa) =>
  trilha.publico === 'novos'
    ? trilha.prazoDias && pessoa.inicio
      ? somarDias(pessoa.inicio, trilha.prazoDias)
      : null
    : trilha.prazo

/** As trilhas com os treinamentos ativos de cada uma, na ordem. */
export async function lerTrilhas({ id = null, soAtivas = true } = {}) {
  try {
    const { rows } = await query(
      `SELECT r.id, r.titulo, r.descricao, r.assunto, r.sequencial, r.publico, r.setores, r.pessoas,
              to_char(r.prazo, 'YYYY-MM-DD') AS prazo, r.prazo_dias, r.certificado, r.ativo, r.criado_em,
              to_char((r.criado_em AT TIME ZONE 'America/Sao_Paulo')::date, 'YYYY-MM-DD') AS nasceu,
              coalesce((SELECT json_agg(json_build_object(
                          'treinamentoId', i.treinamento_id::text, 'obrigatorio', i.obrigatorio,
                          'prazo', to_char(i.prazo, 'YYYY-MM-DD')) ORDER BY i.ordem, i.treinamento_id)
                          FROM treinamento_trilha_item i JOIN treinamento t ON t.id = i.treinamento_id
                         WHERE i.trilha_id = r.id AND t.ativo), '[]'::json) AS itens
         FROM treinamento_trilha r
        WHERE ($1::bigint IS NULL OR r.id = $1) AND ($2::boolean IS FALSE OR r.ativo)
        ORDER BY r.ativo DESC, r.criado_em DESC, r.id DESC`,
      [id, soAtivas],
    )
    return rows.map((l) => ({
      id: String(l.id),
      titulo: l.titulo,
      descricao: l.descricao ?? '',
      assunto: l.assunto ?? '',
      sequencial: l.sequencial,
      publico: l.publico,
      setores: l.setores ?? [],
      pessoas: (l.pessoas ?? []).map(String),
      prazo: emData(l.prazo),
      prazoDias: l.prazo_dias ?? null,
      certificado: l.certificado,
      ativo: l.ativo,
      criadoEm: l.criado_em,
      desde: somarDias(l.nasceu, -DIAS_ANTES),
      itens: l.itens,
    }))
  } catch (erro) {
    if (semTabela(erro)) return []
    throw erro
  }
}

/** Quem deve fazer a trilha. */
export const quemFaz = (trilha, pessoas) => pessoas.filter((p) => noPublico(trilha, p))

/** A trilha para uma pessoa: ela inteira, mais o que `situarTrilha` diz. */
export const situar = (trilha, pessoa, progressoDe, hoje = hojeNoBrasil()) => {
  const prazo = prazoDa(trilha, pessoa)
  return { ...trilha, prazo, ...situarTrilha({ ...trilha, prazo }, progressoDe, hoje) }
}

/** Map 'treinamento' -> { concluidoEm } de cada pessoa: { [pessoa]: Map }. */
export async function progressosDeTodos() {
  const { rows } = await query('SELECT treinamento_id, usuario_id, concluido_em FROM treinamento_progresso')
  const de = new Map()
  rows.forEach((l) => {
    const pessoa = String(l.usuario_id)
    if (!de.has(pessoa)) de.set(pessoa, new Map())
    de.get(pessoa).set(String(l.treinamento_id), { concluidoEm: l.concluido_em })
  })
  return de
}

/** Map 'trilha:pessoa' -> { em, codigo }. */
export async function conclusoes(usuarioId = null) {
  try {
    const { rows } = await query(
      'SELECT trilha_id, usuario_id, concluida_em, codigo FROM treinamento_trilha_conclusao WHERE $1::bigint IS NULL OR usuario_id = $1',
      [usuarioId],
    )
    return new Map(rows.map((l) => [`${l.trilha_id}:${l.usuario_id}`, { em: l.concluida_em, codigo: l.codigo }]))
  } catch (erro) {
    if (semTabela(erro)) return new Map()
    throw erro
  }
}

/** O numero vermelho e o sino da trilha apagam para essa pessoa. */
const apagarAviso = (trilhaId, usuarioId) =>
  query('UPDATE notificacao SET concluida_em = now() WHERE usuario_id = $1 AND chave = $2 AND concluida_em IS NULL', [
    usuarioId,
    `trilha:${trilhaId}`,
  ]).catch((erro) => logger.warn('trilhas', erro.message))

/**
 * Guarda a conclusao de uma trilha terminada (uma vez so) e devolve
 * { em, codigo, nova }. O dia e o do ultimo treinamento concluido: quem ja
 * tinha assistido tudo quando a trilha nasceu terminou la atras.
 */
export async function guardarConclusao(trilha, usuarioId) {
  const ids = trilha.itens.filter((i) => i.situacao === 'concluido').map((i) => i.treinamentoId)
  const codigo = `LWN-${crypto.randomBytes(5).toString('hex').toUpperCase()}`
  const { rows } = await query(
    `INSERT INTO treinamento_trilha_conclusao (trilha_id, usuario_id, concluida_em, codigo, nome, titulo, treinamentos)
     SELECT $1, u.id,
            coalesce((SELECT max(p.concluido_em) FROM treinamento_progresso p
                       WHERE p.usuario_id = u.id AND p.treinamento_id = ANY ($4::bigint[])), now()),
            $3, u.name, $5,
            ARRAY(SELECT t.titulo FROM unnest($4::bigint[]) WITH ORDINALITY x(id, n) JOIN treinamento t ON t.id = x.id ORDER BY x.n)
       FROM usuario u WHERE u.id = $2
     ON CONFLICT (trilha_id, usuario_id) DO NOTHING
     RETURNING concluida_em, codigo`,
    [trilha.id, usuarioId, codigo, ids, trilha.titulo],
  )
  await apagarAviso(trilha.id, usuarioId)
  if (rows[0]) return { em: rows[0].concluida_em, codigo: rows[0].codigo, nova: true }
  const { rows: ja } = await query(
    'SELECT concluida_em, codigo FROM treinamento_trilha_conclusao WHERE trilha_id = $1 AND usuario_id = $2',
    [trilha.id, usuarioId],
  )
  return { em: ja[0]?.concluida_em ?? null, codigo: ja[0]?.codigo ?? null, nova: false }
}

/**
 * As trilhas de uma pessoa, situadas. `progressoDe(treinamentoId)` e dela.
 * Cada uma traz `conclusao` ({ em, codigo } ou null): a que ficou guardada,
 * mesmo que a trilha tenha ganhado treinamento novo depois.
 */
export async function trilhasDaPessoa(pessoa, progressoDe) {
  const todas = (await lerTrilhas()).filter((r) => r.itens.length > 0 && noPublico(r, pessoa))
  if (todas.length === 0) return []
  const feitas = await conclusoes(pessoa.id)
  return todas.map((r) => ({ ...situar(r, pessoa, progressoDe), conclusao: feitas.get(`${r.id}:${pessoa.id}`) ?? null }))
}

/**
 * Avisa quem deve fazer a trilha e ainda nao terminou: a pendencia no sino
 * (que acende o numero da aba Treinamentos) e a mensagem de
 * `aviso_treinamento_novo`. `soNovos`: so quem ainda nao tem a pendencia.
 */
export async function avisarTrilha(trilha, { soNovos = false, quem = null, pessoas = null, progressos = null } = {}) {
  try {
    if (!trilha.ativo || trilha.itens.length === 0) return 0
    const todos = progressos ?? (await progressosDeTodos())
    const devem = quemFaz(trilha, pessoas ?? (await equipe())).filter(
      (p) => !situar(trilha, p, (id) => todos.get(p.id)?.get(id)).concluida,
    )
    const { rows } = soNovos
      ? await query('SELECT usuario_id FROM notificacao WHERE chave = $1 AND concluida_em IS NULL', [`trilha:${trilha.id}`])
      : { rows: [] }
    const ja = new Set(rows.map((l) => String(l.usuario_id)))
    const ids = devem.map((p) => p.id).filter((id) => !ja.has(id))
    if (ids.length === 0) return 0
    const n = trilha.itens.length
    const prazo =
      trilha.publico === 'novos'
        ? trilha.prazoDias
          ? ` nos seus primeiros ${trilha.prazoDias} dias`
          : ''
        : trilha.prazo
          ? ` até ${dataBr(trilha.prazo)}`
          : ''
    const pendencia = {
      tipo: 'treinamento',
      chave: `trilha:${trilha.id}`,
      titulo: `Trilha de treinamentos: ${trilha.titulo}`,
      corpo: `${n} ${n === 1 ? 'treinamento' : 'treinamentos'} para concluir${prazo}, em Seu espaço > Treinamentos.`,
      url: '/core/app/treinamentos',
      detalhes: { trilhaId: trilha.id },
    }
    await avisar(ids, pendencia, { celular: false })
    await avisarPessoas('aviso_treinamento_novo', ids, { celular: celularDoSino(pendencia) })
    await avisarPessoas(
      'aviso_treinamento_novo',
      ids,
      {
        mensagem: {
          titulo: `Nova trilha: ${trilha.titulo}`,
          linhas: [trilha.descricao.slice(0, 300), pendencia.corpo].filter(Boolean),
          link: linkDoSite('/core/app/treinamentos'),
          rotuloLink: 'Abrir a trilha',
        },
        canais: ['teams', 'email', 'whatsapp'],
      },
      { exceto: quem },
    )
    return ids.length
  } catch (erro) {
    logger.error('trilhas/aviso', erro.message)
    return 0
  }
}

/** A trilha mudou: quem nao a deve mais (ou ja terminou) perde o aviso. */
export async function acertarAvisos(trilha) {
  try {
    const todos = await progressosDeTodos()
    const continuam = trilha.ativo
      ? quemFaz(trilha, await equipe())
          .filter((p) => !situar(trilha, p, (id) => todos.get(p.id)?.get(id)).concluida)
          .map((p) => p.id)
      : []
    await query(
      'UPDATE notificacao SET concluida_em = now() WHERE chave = $1 AND concluida_em IS NULL AND NOT (usuario_id = ANY ($2::bigint[]))',
      [`trilha:${trilha.id}`, continuam],
    )
  } catch (erro) {
    logger.error('trilhas/avisos', erro.message)
  }
}
