import { query } from './db.js'
import { cargoPode, meuCargo } from './sessao.js'

/**
 * O numero vermelho da aba "Eventos e LWN Cast" no menu (atualizacao 87),
 * contado na hora: os eventos lancados desde a ultima vez que a pessoa abriu
 * a tela (evento_visto), menos os que ela mesma lancou. Quem nunca abriu
 * conta a partir do proprio cadastro — a pessoa nova nao herda o historico
 * inteiro.
 *
 * Diferente do treinamento, que fica ate a pessoa concluir: este some assim
 * que ela entra na tela (POST /api/eventos/visto).
 *
 * { 'eventos-e-lwn-cast': n }, o id da tela em domain/excelencia.js.
 */
export async function eventosNoMenu(usuarioId) {
  try {
    const { rows } = await query(
      `SELECT count(*)::int AS novos
         FROM evento e
        WHERE e.criado_por IS DISTINCT FROM $1
          AND e.criado_em > coalesce((SELECT visto_em FROM evento_visto WHERE usuario_id = $1),
                                     (SELECT criado_em FROM usuario WHERE id = $1),
                                     now())`,
      [usuarioId],
    )
    const novos = rows[0]?.novos ?? 0
    if (novos === 0) return {}
    /* a permissao so e lida quando ha o que mostrar */
    const cargo = await meuCargo(usuarioId)
    return cargoPode(cargo, 'ver_exc_eventos_e_lwn_cast') ? { 'eventos-e-lwn-cast': novos } : {}
  } catch (erro) {
    /* o banco ainda sem os eventos (atualizacao 87) */
    if (erro.code === '42P01' || erro.code === '42703') return {}
    throw erro
  }
}
