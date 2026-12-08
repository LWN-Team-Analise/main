/**
 * A SITUACAO AUTOMATICA DOS ITENS DO INVENTARIO.
 *
 * Em uso e disponivel ninguem escolhe (src/domain/equipamentos.js): o item
 * com alguem — a pessoa da equipe ou o nome escrito de quem nao tem
 * cadastro — esta em uso; o item colocado num posto da planta tambem (o
 * assento, com ou sem alguem sentado, o posto avulso e o equipamento
 * independente), menos no armario, onde fica guardado; sem nada disso,
 * disponivel. Manutencao e baixado ficam como estao.
 *
 * Toda rota que muda uma dessas coisas chama `acertarSituacoes` depois de
 * gravar: o cadastro do item, o item posto ou retirado de um posto, e a
 * sala salva (a pessoa do posto mudou, ou o posto saiu do desenho).
 *
 *   await acertarSituacoes({ itens: [id] })     // so estes itens
 *   await acertarSituacoes({ sala: salaId })    // os itens desta sala
 *   await acertarSituacoes({ naPlanta: true })  // todos os itens da planta
 *
 * Devolve [{ id, situacao }] dos que mudaram. Como o historico, ele NUNCA
 * derruba a acao: se falhar, o erro vai para o log e a tela, que faz a
 * mesma conta, mostra certo ate a proxima vez.
 */
import { query } from './db.js'
import { logger } from './logger.js'
import { situacaoDoEquipamento } from '../src/domain/equipamentos.js'
import { postosEmUso } from '../src/domain/planta.js'

export async function acertarSituacoes({ itens = null, sala = null, naPlanta = false } = {}) {
  const ids = (itens ?? []).map(String).filter((id) => /^\d{1,18}$/.test(id))
  if (!ids.length && !sala && !naPlanta) return []
  try {
    const { rows } = await query(
      `SELECT id, situacao, responsavel_id, quem_usa, planta_sala_id, planta_posto
         FROM equipamento_ti
        WHERE situacao IN ('em_uso', 'disponivel')
          AND (id = ANY ($1::bigint[]) OR planta_sala_id = $2::bigint OR ($3::boolean AND planta_sala_id IS NOT NULL))`,
      [ids, sala, Boolean(naPlanta)],
    )
    if (!rows.length) return []

    const salas = [...new Set(rows.map((l) => l.planta_sala_id).filter(Boolean).map(String))]
    const { rows: plantas } = salas.length
      ? await query('SELECT id, elementos FROM planta_sala WHERE id = ANY ($1::bigint[])', [salas])
      : { rows: [] }
    const ocupados = postosEmUso(plantas)

    const mudar = []
    for (const l of rows) {
      const noPosto = l.planta_sala_id && l.planta_posto ? ocupados.has(`${l.planta_sala_id}|${l.planta_posto}`) : false
      const situacao = situacaoDoEquipamento(
        { situacao: l.situacao, responsavelId: l.responsavel_id, quemUsa: l.quem_usa },
        noPosto,
      )
      if (situacao !== l.situacao) mudar.push({ id: String(l.id), situacao })
    }
    if (!mudar.length) return []

    await query(
      `UPDATE equipamento_ti e SET situacao = m.situacao
         FROM unnest($1::bigint[], $2::text[]) AS m (id, situacao)
        WHERE e.id = m.id`,
      [mudar.map((m) => m.id), mudar.map((m) => m.situacao)],
    )
    return mudar
  } catch (erro) {
    logger.warn('inventario', `situacao dos itens nao acertada: ${erro.message}`)
    return []
  }
}
