/**
 * O HISTORICO DE CADA ITEM DO INVENTARIO (atualizacao 89).
 *
 * Quem grava e o banco: o gatilho de equipamento_ti poe numa linha de
 * equipamento_historico TODA mudanca do item — o cadastro, a edicao, a
 * exclusao, a pessoa, o lugar na planta, a situacao —, venha de qual
 * rota vier (ate de uma que ainda nao existe). A API so diz QUEM fez, DE
 * ONDE (o cadastro, a planta, a manutencao, a conta automatica da
 * situacao) e o MOTIVO, no comeco da transacao que mexe no item:
 *
 *   await emTransacao(async (db) => {
 *     await marcarAutor(db, { por: req.dono.sub, origem: 'cadastro' })
 *     await db.query('UPDATE equipamento_ti ...')
 *   })
 *
 * A marca e local da transacao (set_config): fora de uma ela nao vale, e
 * por isso toda gravacao em equipamento_ti vai dentro de uma. Banco sem a
 * 89: a marca nao faz nada, e as leituras daqui respondem 503.
 *
 * As leituras (as telas Movimentacoes e Manutencoes e o pop-up do item):
 *
 *   historicoDoItem(id)       { item, eventos } — o historico todo do item
 *   movimentacoes(cursor)     { eventos, proximo } — de todos, do mais novo
 *   manutencoes()             { emManutencao, voltaram }
 *
 * O formato de cada evento esta em src/domain/movimentacoes.js. As
 * mudancas de antes da 89 vem do Historico geral (atividade), so as
 * anteriores a marca inicio_historico_inventario: as de depois ja estao
 * aqui.
 */
import { query } from './db.js'

/** Diz ao gatilho quem esta mexendo no item, de onde e por que. Chamar dentro da transacao. */
export async function marcarAutor(db, { por = null, origem = null, nota = null } = {}) {
  await db.query(
    `SELECT set_config('atmosfera.usuario', $1, true), set_config('atmosfera.origem', $2, true),
            set_config('atmosfera.nota', $3, true)`,
    /* '-' = a propria API, sem pessoa (a conta automatica da situacao) */
    [por ? String(por) : '-', String(origem ?? '').slice(0, 40), String(nota ?? '').trim().slice(0, 500)],
  )
}

/** A tabela do historico ainda nao existe? (falta a atualizacao 89) */
export const semHistorico = (erro) => erro?.code === '42P01' && String(erro.message ?? '').includes('equipamento_historico')

const iso = (valor) => (valor instanceof Date ? valor.toISOString() : valor ?? null)

const paraItem = (j) =>
  j && typeof j === 'object'
    ? {
        tipo: j.tipo ?? null,
        marca: j.marca ?? '',
        modelo: j.modelo ?? '',
        patrimonio: j.patrimonio ?? '',
        kitItens: j.kit_itens ?? '',
      }
    : null

/* o item como esta hoje (ou, excluido, como estava na linha) */
const ITEM_ATUAL = `
  CASE WHEN e.id IS NULL THEN NULL
       ELSE jsonb_build_object('tipo', e.tipo, 'marca', e.marca, 'modelo', e.modelo,
                               'patrimonio', e.patrimonio, 'kit_itens', to_jsonb(e) -> 'kit_itens') END`

const paraEvento = (l) => ({
  id: `h${l.id}`,
  equipamentoId: String(l.equipamento_id),
  em: iso(l.em),
  por: l.por || l.por_nome ? { id: l.por ? String(l.por) : null, nome: l.por_nome ?? l.por_nome_atual ?? null } : null,
  acao: l.acao,
  origem: l.origem ?? null,
  nota: l.nota ?? null,
  antes: l.antes ?? {},
  depois: l.depois ?? {},
  item: paraItem(l.item_atual ?? l.item),
  excluido: l.item_atual == null,
})

/* o Historico geral de antes da 89: a acao, em palavras do historico do item */
const ACOES_ANTIGAS = { 'equipamento.cadastrado': 'cadastrado', 'equipamento.apagado': 'excluido' }
const paraAntigo = (l) => ({
  id: `a${l.id}`,
  equipamentoId: String(l.entidade_id),
  em: iso(l.criado_em),
  por: l.usuario_id ? { id: String(l.usuario_id), nome: l.usuario_nome ?? null } : null,
  acao: ACOES_ANTIGAS[l.acao] ?? 'alterado',
  origem: String(l.acao).startsWith('planta.') ? 'planta' : 'cadastro',
  nota: null,
  antes: {},
  depois: {},
  item: paraItem(l.item_atual) ?? {
    tipo: null,
    marca: l.detalhes?.modelo ?? l.detalhes?.item ?? '',
    modelo: '',
    patrimonio: l.detalhes?.patrimonio ?? '',
    kitItens: '',
  },
  excluido: l.item_atual == null,
  antigo: true,
  descricao: l.descricao,
  detalhes: l.detalhes ?? {},
})

/* de quando para tras vale o Historico geral (a marca da 89) */
let inicio = null
async function inicioDoHistorico() {
  if (inicio) return inicio
  const { rows } = await query(`SELECT valor FROM configuracao WHERE chave = 'inicio_historico_inventario'`)
  inicio = rows[0]?.valor ?? null
  return inicio
}

/* as linhas do Historico geral de antes da 89; sem a tabela, nenhuma */
async function antigos(onde, parametros) {
  try {
    const desde = await inicioDoHistorico()
    const { rows } = await query(
      `SELECT a.id, a.acao, a.descricao, a.detalhes, a.criado_em, a.usuario_id, a.entidade_id, u.name AS usuario_nome,
              ${ITEM_ATUAL} AS item_atual
         FROM atividade a
         LEFT JOIN usuario u ON u.id = a.usuario_id
         LEFT JOIN equipamento_ti e ON e.id::text = a.entidade_id
        WHERE a.entidade_tipo = 'equipamento'
          AND ($1::timestamptz IS NULL OR a.criado_em < $1::timestamptz)
          AND ${onde}`,
      [desde, ...parametros],
    )
    return rows.map(paraAntigo)
  } catch (erro) {
    if (erro.code === '42P01') return []
    throw erro
  }
}

/** O historico todo de um item, do mais novo para o mais antigo. null = o item nunca existiu. */
export async function historicoDoItem(id) {
  const [{ rows: itens }, { rows: linhas }, velhos] = await Promise.all([
    query(
      `SELECT e.id, e.criado_em, ${ITEM_ATUAL} AS item_atual FROM equipamento_ti e WHERE e.id = $1`,
      [id],
    ),
    query(
      `SELECT h.*, u.name AS por_nome_atual, ${ITEM_ATUAL} AS item_atual
         FROM equipamento_historico h
         LEFT JOIN usuario u ON u.id = h.por
         LEFT JOIN equipamento_ti e ON e.id = h.equipamento_id
        WHERE h.equipamento_id = $1
        ORDER BY h.id DESC`,
      [id],
    ),
    antigos(`a.entidade_id = $2 ORDER BY a.criado_em DESC, a.id DESC`, [String(id)]),
  ])
  const item = itens[0] ?? null
  if (!item && !linhas.length && !velhos.length) return null

  const eventos = [...linhas.map(paraEvento), ...velhos]
  /* o cadastro de antes de existir historico nenhum: a data em que o item entrou */
  if (item && !eventos.some((e) => e.acao === 'cadastrado')) {
    eventos.push({
      id: `c${item.id}`,
      equipamentoId: String(item.id),
      em: iso(item.criado_em),
      por: null,
      acao: 'cadastrado',
      origem: 'cadastro',
      nota: null,
      antes: {},
      depois: {},
      item: paraItem(item.item_atual),
      antigo: true,
      descricao: 'Cadastrado',
      detalhes: {},
    })
  }
  /* do mais novo para o mais antigo; no mesmo instante, a ordem em que entraram */
  eventos.sort((a, b) => new Date(b.em) - new Date(a.em))
  const primeiro = eventos.find((e) => e.item)
  return { item: item ? paraItem(item.item_atual) : primeiro?.item ?? null, excluido: !item, eventos }
}

const POR_PAGINA = 60

/**
 * As movimentacoes de todos os itens, do mais novo para o mais antigo, de
 * POR_PAGINA em POR_PAGINA. `cursor` ('h123' ou 'a45', o `proximo` da
 * pagina anterior): primeiro o historico da 89, depois o Historico geral
 * de antes dela.
 */
export async function movimentacoes(cursor = null) {
  const [, fonte, numero] = /^([ha])(\d{1,18})$/.exec(String(cursor ?? '')) ?? []
  const eventos = []
  if (fonte !== 'a') {
    const { rows } = await query(
      `SELECT h.*, u.name AS por_nome_atual, ${ITEM_ATUAL} AS item_atual
         FROM equipamento_historico h
         LEFT JOIN usuario u ON u.id = h.por
         LEFT JOIN equipamento_ti e ON e.id = h.equipamento_id
        WHERE ($1::bigint IS NULL OR h.id < $1::bigint)
        ORDER BY h.id DESC
        LIMIT ${POR_PAGINA + 1}`,
      [fonte === 'h' ? numero : null],
    )
    if (rows.length > POR_PAGINA) {
      const pagina = rows.slice(0, POR_PAGINA)
      return { eventos: pagina.map(paraEvento), proximo: `h${pagina[pagina.length - 1].id}` }
    }
    eventos.push(...rows.map(paraEvento))
  }
  const falta = POR_PAGINA - eventos.length
  const velhos = await antigos(
    `($2::bigint IS NULL OR a.id < $2::bigint) ORDER BY a.id DESC LIMIT ${falta + 1}`,
    [fonte === 'a' ? numero : null],
  )
  const pagina = velhos.slice(0, falta)
  eventos.push(...pagina)
  return { eventos, proximo: velhos.length > falta && pagina.length ? pagina[pagina.length - 1].id : null }
}

/**
 * As manutencoes: os itens que estao nela (desde quando, quem mandou, o
 * motivo e como ele estava — com quem e onde) e as que ja acabaram, das
 * mais novas para as mais antigas (as 100 ultimas).
 */
export async function manutencoes() {
  const [{ rows: agora }, { rows: voltas }] = await Promise.all([
    query(
      `SELECT e.id, ${ITEM_ATUAL} AS item_atual, e.atualizado_em, au.name AS atualizado_por_nome,
              f.em AS foi_em, f.por_nome AS foi_por, f.nota AS motivo, f.antes AS estava
         FROM equipamento_ti e
         LEFT JOIN usuario au ON au.id = e.atualizado_por
         LEFT JOIN LATERAL (
              SELECT h.em, coalesce(h.por_nome, u.name) AS por_nome, h.nota, h.antes
                FROM equipamento_historico h
                LEFT JOIN usuario u ON u.id = h.por
               WHERE h.equipamento_id = e.id AND h.depois ->> 'situacao' = 'manutencao'
               ORDER BY h.id DESC
               LIMIT 1) f ON true
        WHERE e.situacao = 'manutencao'
        ORDER BY coalesce(f.em, e.atualizado_em), e.id`,
    ),
    query(
      `SELECT v.id, v.equipamento_id, v.em AS voltou_em, coalesce(v.por_nome, uv.name) AS voltou_por, v.nota AS nota_volta,
              v.depois ->> 'situacao' AS ficou, v.item, ${ITEM_ATUAL} AS item_atual,
              f.em AS foi_em, f.por_nome AS foi_por, f.nota AS motivo, f.antes AS estava
         FROM equipamento_historico v
         LEFT JOIN usuario uv ON uv.id = v.por
         LEFT JOIN equipamento_ti e ON e.id = v.equipamento_id
         LEFT JOIN LATERAL (
              SELECT h.em, coalesce(h.por_nome, u.name) AS por_nome, h.nota, h.antes
                FROM equipamento_historico h
                LEFT JOIN usuario u ON u.id = h.por
               WHERE h.equipamento_id = v.equipamento_id AND h.id < v.id AND h.depois ->> 'situacao' = 'manutencao'
               ORDER BY h.id DESC
               LIMIT 1) f ON true
        WHERE v.acao = 'alterado' AND v.antes ->> 'situacao' = 'manutencao'
        ORDER BY v.id DESC
        LIMIT 100`,
    ),
  ])
  return {
    emManutencao: agora.map((l) => ({
      id: String(l.id),
      item: paraItem(l.item_atual),
      /* sem linha de ida (foi antes da 89): a ultima mudanca do item */
      desde: iso(l.foi_em ?? l.atualizado_em),
      exato: Boolean(l.foi_em),
      por: l.foi_em ? l.foi_por ?? null : l.atualizado_por_nome ?? null,
      motivo: l.motivo ?? null,
      estava: l.estava ?? {},
    })),
    voltaram: voltas.map((l) => ({
      id: `h${l.id}`,
      equipamentoId: String(l.equipamento_id),
      item: paraItem(l.item_atual ?? l.item),
      excluido: l.item_atual == null,
      foi: iso(l.foi_em),
      foiPor: l.foi_por ?? null,
      motivo: l.motivo ?? null,
      estava: l.estava ?? {},
      voltou: iso(l.voltou_em),
      voltouPor: l.voltou_por ?? null,
      notaDaVolta: l.nota_volta ?? null,
      ficou: l.ficou ?? null,
    })),
  }
}
