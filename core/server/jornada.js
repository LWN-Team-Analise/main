/**
 * A JORNADA DO CLIENTE (atualizacao 92)
 *
 * O caminho de uma obra contado para o cliente, como num rastreio de
 * encomenda: em que etapa ela esta, quanto ja foi feito e quando cada etapa
 * terminou. Serve a Excelencia > Jornada do Cliente (routes/jornada.js) e a
 * pagina publica de rastreio (routes/rastreio.js), que mostram a MESMA
 * conta — a de src/domain/jornada.js.
 *
 * O roteiro de cada obra e o mesmo da conclusao (avisosObra.roteiroDaObra):
 * a janela de vigencia, os checks proprios e os checks que so contam em
 * certos casos (o material de gases, a retirada do carro, a analise de
 * faturamento). O check que entrou no modelo depois da obra nao conta. Aqui
 * vale tambem para a obra concluida e para a cancelada.
 */
import { query } from './db.js'
import { entrouDepois } from './checksDaObra.js'
import { montarJornada } from '../src/domain/jornada.js'

/** As etapas de cada obra: Map(obraId -> [{ nome, descricao, ordem, checks: [{ conta, feitoEm }] }]). */
export async function etapasDasObras(ids) {
  const lista = [...new Set(ids.map(String))]
  const porObra = new Map(lista.map((id) => [id, []]))
  if (!lista.length) return porObra
  const { rows } = await query(
    `SELECT o.id AS obra_id, et.id AS etapa_id, et.ordem AS etapa_ordem, et.nome AS etapa_nome,
            et.descricao AS etapa_descricao,
            m.feito_em,
            ((ec.tipo IS DISTINCT FROM 'material_gases'
               OR EXISTS (SELECT 1 FROM obra_ensaio oe JOIN ensaio en ON en.id = oe.ensaio_id
                           WHERE oe.obra_id = o.id AND en.classificacao = 'gases'))
             AND (ec.tipo IS DISTINCT FROM 'retirada_carro'
               OR EXISTS (SELECT 1 FROM obra_reserva_veiculo rv
                           WHERE rv.obra_id = o.id AND rv.veiculo_id IS NOT NULL))
             AND (ec.tipo IS DISTINCT FROM 'analise_faturamento'
               OR EXISTS (SELECT 1 FROM obra_check ap
                            JOIN etapa_check eap ON eap.id = ap.check_id
                           WHERE ap.obra_id = o.id AND eap.tipo = 'aprovacao_protocolos'))
             AND NOT (${entrouDepois('o', 'ec')})) AS conta
       FROM obra o
       JOIN etapa_check ec ON CASE WHEN o.checks_proprios
                                   THEN ec.obra_id = o.id AND ec.vigente_ate IS NULL
                                   ELSE ec.obra_id IS NULL
                                        AND ec.vigente_de <= o.criado_em
                                        AND (ec.vigente_ate IS NULL OR o.criado_em < ec.vigente_ate)
                              END
       JOIN etapa_card kd ON kd.id = ec.card_id
                         AND kd.vigente_de <= o.criado_em
                         AND (kd.vigente_ate IS NULL OR o.criado_em < kd.vigente_ate)
       JOIN etapa et      ON et.id = kd.etapa_id
                         AND et.vigente_de <= o.criado_em
                         AND (et.vigente_ate IS NULL OR o.criado_em < et.vigente_ate)
       LEFT JOIN obra_check m ON m.obra_id = o.id AND m.check_id = ec.id
      WHERE o.id = ANY($1::bigint[])
      ORDER BY o.id, et.ordem, kd.ordem, ec.ordem`,
    [lista],
  )
  const etapaDe = new Map()
  for (const l of rows) {
    const chave = `${l.obra_id}:${l.etapa_id}`
    if (!etapaDe.has(chave)) {
      const etapa = { nome: l.etapa_nome, descricao: l.etapa_descricao ?? '', ordem: l.etapa_ordem, checks: [] }
      etapaDe.set(chave, etapa)
      porObra.get(String(l.obra_id))?.push(etapa)
    }
    etapaDe.get(chave).checks.push({ conta: l.conta === true, feitoEm: l.feito_em ? new Date(l.feito_em).toISOString() : null })
  }
  return porObra
}

const CONSULTA = `
  SELECT o.id, o.processo, o.proposta, o.tipo, o.cliente_id, c.nome AS cliente,
         o.criado_em, o.concluida_em, o.cancelamento_motivo
    FROM obra o LEFT JOIN cliente c ON c.id = o.cliente_id`

/** A linha da obra no formato que montarJornada le. */
const paraObra = (l) => ({
  id: String(l.id),
  processo: l.processo ?? null,
  proposta: l.proposta ?? '',
  tipo: l.tipo,
  clienteId: l.cliente_id === null ? null : String(l.cliente_id),
  cliente: l.cliente ?? 'Cliente removido',
  criadoEm: l.criado_em ? new Date(l.criado_em).toISOString() : null,
  concluidaEm: l.concluida_em ? new Date(l.concluida_em).toISOString() : null,
  cancelada: Boolean(l.cancelamento_motivo),
})

/** Todas as obras, cada uma com o resumo da jornada (sem os eventos). */
export async function listarJornadas() {
  const { rows } = await query(`${CONSULTA} ORDER BY o.criado_em DESC, o.id DESC`)
  const obras = rows.map(paraObra)
  const etapas = await etapasDasObras(obras.map((o) => o.id))
  return obras.map((o) => {
    const { eventos, ...resumo } = montarJornada(o, etapas.get(o.id) ?? [])
    return { ...o, ...resumo }
  })
}

/**
 * A jornada inteira de uma obra, pelo id ou pelo numero do processo, com a
 * logo do cliente (o quadrado do cartao; sem logo, null). null se nao existe.
 */
export async function jornadaDaObra({ id = null, processo = null }) {
  const { rows } = id
    ? await query(`${CONSULTA} WHERE o.id = $1`, [id])
    : await query(`${CONSULTA} WHERE o.processo = $1`, [processo])
  if (!rows[0]) return null
  const obra = paraObra(rows[0])
  const [etapas, logo] = await Promise.all([
    etapasDasObras([obra.id]),
    obra.clienteId ? query('SELECT logo FROM cliente WHERE id = $1', [obra.clienteId]) : { rows: [] },
  ])
  return { ...obra, logo: logo.rows[0]?.logo ?? null, ...montarJornada(obra, etapas.get(obra.id) ?? []) }
}
