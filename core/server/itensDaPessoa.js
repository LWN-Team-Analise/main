/**
 * OS ITENS COM RESPONSAVEL ANDAM COM A PESSOA.
 *
 * A regra e o responsavel do item ("Com quem esta", responsavel_id):
 *
 *   com responsavel   quando a pessoa sai do assento, TODOS os itens dela
 *                     que estao nele saem junto, e vao para o assento novo
 *                     dela — na mesma sala ou em outra. Entre sair de um e
 *                     sentar no outro, ficam com ela, fora da planta
 *   sem responsavel   e da mesa: fica no lugar, saia ou chegue quem for.
 *                     Sentar na frente dele nao o torna da pessoa
 *
 *   itensDeQuemMudou   a sala foi salva (ou excluida): quem saiu de um
 *                      assento leva os itens dele, quem chegou traz os seus
 *   itemMudouDeDono    o "Com quem esta" do cadastro mudou: o item vai
 *                      para o assento da pessoa. Tirar o responsavel nao
 *                      tira o item do lugar: ele passa a ser da mesa
 *   pessoaDoLugar      quem senta no posto onde o item esta
 *
 * Tambem ficam onde estao o item de OUTRA pessoa (ou de quem so tem o nome
 * escrito) que esteja no assento e o que esta num ponto fixo (o roteador,
 * o PC da recepcao) — dar um responsavel a ele nao o tira de la. Os itens
 * de quem foi excluido do site saem do assento e ficam sem responsavel.
 *
 * Tudo recebe o `db` da transacao de quem chama e devolve os ids dos itens
 * mexidos; a situacao (em uso / disponivel) e acertada depois, pela rota
 * (situacaoDosItens.js).
 */
import { limparElementos, pessoaDoPosto, pessoasDosPostos } from '../src/domain/planta.js'

/** As salas, na ordem da tela. `nova`: { id, elementos } que vale no lugar da gravada. */
async function lerSalas(db, nova = null) {
  const { rows } = await db.query('SELECT id, elementos FROM planta_sala ORDER BY ordem, id')
  return rows.map((s) => ({
    id: String(s.id),
    elementos: limparElementos(nova && String(nova.id) === String(s.id) ? nova.elementos : s.elementos),
  }))
}

/** O assento da pessoa: { salaId, postoId }, ou null. */
function assentoDe(salas, pessoaId) {
  for (const sala of salas) {
    for (const [postoId, p] of pessoasDosPostos(sala.elementos)) {
      if (p === String(pessoaId)) return { salaId: sala.id, postoId }
    }
  }
  return null
}

const elementoEm = (salas, salaId, postoId) =>
  (salaId && salas.find((s) => s.id === String(salaId))?.elementos.find((e) => e.id === postoId)) || null

/** Quem senta no posto onde o item esta (o id da pessoa), ou null. */
export async function pessoaDoLugar(db, salaId, postoId) {
  if (!salaId || !postoId) return null
  const { rows } = await db.query('SELECT elementos FROM planta_sala WHERE id = $1', [salaId])
  return pessoasDosPostos(limparElementos(rows[0]?.elementos)).get(postoId) ?? null
}

/* os ids de quem existe e continua no site */
async function ativos(db, ids) {
  if (!ids.length) return new Set()
  const { rows } = await db.query('SELECT id FROM usuario WHERE id = ANY ($1::bigint[]) AND coalesce(ativo, true)', [ids])
  return new Set(rows.map((l) => String(l.id)))
}

/**
 * Traz para o assento da pessoa os itens dela que estao sem lugar, ou numa
 * cadeira sem ninguem. Os do armario e os dos pontos fixos foram postos la
 * de proposito e ficam.
 */
async function juntarItens(db, salas, pessoaId, por) {
  const assento = assentoDe(salas, pessoaId)
  if (!assento) return []
  const { rows } = await db.query(
    `SELECT id, planta_sala_id, planta_posto FROM equipamento_ti WHERE responsavel_id = $1 AND situacao <> 'baixado'`,
    [pessoaId],
  )
  const vao = rows.filter((l) => {
    const el = elementoEm(salas, l.planta_sala_id, l.planta_posto)
    return !el || (el.tipo === 'cadeira' && !pessoaDoPosto(el))
  })
  if (!vao.length) return []
  await db.query(
    `UPDATE equipamento_ti SET planta_sala_id = $2, planta_posto = $3, atualizado_em = now(), atualizado_por = $4
      WHERE id = ANY ($1::bigint[])`,
    [vao.map((l) => l.id), assento.salaId, assento.postoId, por],
  )
  return vao.map((l) => String(l.id))
}

/**
 * A sala `salaId` passou de `antes` para `depois` (as listas de elementos;
 * [] = a sala foi excluida). Chamar com a sala ainda no banco.
 */
export async function itensDeQuemMudou(db, { salaId, antes, depois, por }) {
  const eram = pessoasDosPostos(limparElementos(antes))
  const sao = pessoasDosPostos(limparElementos(depois))
  const sairam = [...eram].filter(([posto, p]) => sao.get(posto) !== p)
  const chegaram = [...sao].filter(([posto, p]) => eram.get(posto) !== p)
  if (!sairam.length && !chegaram.length) return []

  const pessoas = [...new Set([...sairam, ...chegaram].map(([, p]) => p))]
  const noSite = await ativos(db, pessoas)
  const mexidos = new Set()

  /* so os que tem a pessoa como responsavel: os outros ficam no lugar */
  for (const [posto, p] of sairam) {
    const { rows } = await db.query(
      `UPDATE equipamento_ti
          SET planta_sala_id = NULL, planta_posto = NULL, responsavel_id = CASE WHEN $5::boolean THEN responsavel_id END,
              atualizado_em = now(), atualizado_por = $4
        WHERE planta_sala_id = $1 AND planta_posto = $2 AND responsavel_id = $3
        RETURNING id`,
      [salaId, posto, p, por, noSite.has(p)],
    )
    rows.forEach((l) => mexidos.add(String(l.id)))
  }
  const salas = await lerSalas(db, { id: salaId, elementos: depois })
  for (const p of noSite) for (const id of await juntarItens(db, salas, p, por)) mexidos.add(id)
  return [...mexidos]
}

/**
 * O cadastro do item foi gravado. `antes`: { responsavel_id } de antes
 * (null = item novo). So age quando ele ganhou um responsavel, ou outro:
 * editar a marca, ou deixar o item sem responsavel, nao o tira do lugar.
 */
export async function itemMudouDeDono(db, itemId, antes, por) {
  const { rows } = await db.query(
    'SELECT responsavel_id, situacao, planta_sala_id, planta_posto FROM equipamento_ti WHERE id = $1',
    [itemId],
  )
  const item = rows[0]
  if (!item?.responsavel_id || item.situacao === 'baixado') return
  if (String(antes?.responsavel_id ?? '') === String(item.responsavel_id)) return

  const salas = await lerSalas(db)
  const lugar = elementoEm(salas, item.planta_sala_id, item.planta_posto)
  const sentado = pessoaDoPosto(lugar)
  if (sentado === String(item.responsavel_id)) return
  /* o ponto fixo (roteador, PC da recepcao) */
  if (lugar?.tipo === 'posto' && !sentado) return
  const vai = assentoDe(salas, item.responsavel_id)
  /* sem assento: sai do de outra pessoa e do armario; numa cadeira sem
     ninguem escolhido, espera por ele ali */
  if (!vai && lugar?.tipo === 'cadeira' && !sentado) return
  await db.query('UPDATE equipamento_ti SET planta_sala_id = $2, planta_posto = $3, atualizado_por = $4 WHERE id = $1', [
    itemId,
    vai?.salaId ?? null,
    vai?.postoId ?? null,
    por,
  ])
}
