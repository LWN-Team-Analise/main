import { query } from './db.js'
import { cargoPode, meuCargo } from './sessao.js'

/**
 * Os numeros vermelhos dos chamados no menu (atualizacao 93): em Tecnologia >
 * Chamados, os que ninguem assumiu, para quem atende; no Suporte de TI, os da
 * pessoa que esperam uma resposta dela.
 */
export async function chamadosNoMenu(usuarioId) {
  try {
    const { rows } = await query(
      `SELECT count(*) FILTER (WHERE situacao = 'aberto' AND responsavel_id IS NULL)::int AS novos,
              count(*) FILTER (WHERE situacao = 'aguardando' AND solicitante_id = $1)::int AS meus
         FROM chamado WHERE situacao IN ('aberto', 'aguardando')`,
      [usuarioId],
    )
    const { novos, meus } = rows[0]
    const atende = novos > 0 && cargoPode(await meuCargo(usuarioId), 'chamados_atender')
    return { suporte: meus, chamados: atende ? novos : 0 }
  } catch (erro) {
    if (erro.code === '42P01' || erro.code === '42703') return {}
    throw erro
  }
}
