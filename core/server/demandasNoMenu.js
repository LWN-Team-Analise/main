import { query } from './db.js'
import { cargoPode, meuCargo } from './sessao.js'
import { ENCERRADAS } from '../src/domain/demandas.js'

/**
 * Os numeros vermelhos das demandas no menu, contados na hora:
 *
 *   solicitacoes  as que a pessoa pediu e ainda estao abertas, mais as
 *                 concluidas que esperam a nota dela;
 *   demandas      as novas, que esperam a aprovacao da Excelencia — para quem
 *                 ve todas na Central.
 *
 * Sai da tabela, e nao das notificacoes: quem e da Excelencia e pede algo nao
 * recebe aviso do proprio pedido, mas ele esta la, esperando.
 */
export async function demandasNoMenu(usuarioId) {
  try {
    const { rows } = await query(
      `SELECT count(*) FILTER (WHERE status = 'aguardando_aprovacao')::int AS novas,
              count(*) FILTER (WHERE solicitante_id = $1)::int AS abertas,
              (SELECT count(*) FROM notificacao
                WHERE usuario_id = $1 AND concluida_em IS NULL AND chave LIKE 'demanda_avaliar:%')::int AS sem_nota
         FROM demanda WHERE status <> ALL ($2)`,
      [usuarioId, ENCERRADAS],
    )
    const { novas, abertas, sem_nota: semNota } = rows[0]
    /* a permissao so e lida quando ha o que mostrar */
    const cargo = novas > 0 ? await meuCargo(usuarioId) : null
    const veNovas =
      cargoPode(cargo, 'ver_exc_demandas') && (cargoPode(cargo, 'demandas_todas') || cargoPode(cargo, 'demandas_gerenciar'))
    return { solicitacoes: abertas + semNota, demandas: veNovas ? novas : 0 }
  } catch (erro) {
    /* o banco ainda sem a Central (atualizacao 82) */
    if (erro.code === '42P01' || erro.code === '42703') return {}
    throw erro
  }
}
