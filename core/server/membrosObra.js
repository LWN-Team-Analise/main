/**
 * Entrar na obra sem o "Incluir membro" (a inclusao ja aceita).
 *
 *   - quem CRIA a obra (o "Nova obra", ou o Comercial que compartilha o
 *     negocio com a equipe) ja faz parte dela;
 *   - quem ABRE A PROPOSTA TECNICA (POST /api/dados/obras/:id/entrar) ou
 *     MARCA UM CHECK entra nela na hora (16/12). Antes era o contrario: so
 *     marcava quem ja estava na obra.
 *
 * Grava em obra_membro_parcial como "aceito": e a lista dos Incluidos da
 * tela de Membros. A inclusao pendente ou recusada que a pessoa ja tivesse
 * vira aceita.
 */
import { query } from './db.js'
import { logger } from './logger.js'
import { avisarEtapasConcluidas } from './avisosObra.js'
import { verificarEnviosDaObra } from './envioCliente.js'

/** A pessoa passa a fazer parte da obra (ja aceita). Devolve true se ela entrou agora. */
export async function incluirNaObra(obraId, usuarioId) {
  try {
    const { rowCount } = await query(
      `INSERT INTO obra_membro_parcial (obra_id, usuario_id, incluido_por, status, respondido_em)
       VALUES ($1, $2, $2, 'aceito', now())
       ON CONFLICT (obra_id, usuario_id) DO UPDATE
          SET status = 'aceito', motivo = NULL, respondido_em = now()
        WHERE obra_membro_parcial.status <> 'aceito'`,
      [obraId, usuarioId],
    )
    return rowCount > 0
  } catch (erro) {
    /* sem a atualizacao 30 nao ha a lista de incluidos: segue sem ela */
    if (erro.code !== '42P01') logger.error('membros/incluir', erro.message)
    return false
  }
}

/**
 * Depois de marcar check: quem marcou entra na obra, e a etapa que fechou
 * agora vai para os membros no Teams (server/avisosObra.js). Serve para
 * qualquer caminho que marca check.
 */
export async function depoisDeMarcar(usuarioId, obraId) {
  if (usuarioId) await incluirNaObra(obraId, usuarioId)
  await avisarEtapasConcluidas(obraId)
  /* a obra que entrou agora na 2a (ou na 5a) etapa: a mensagem de contato
     (ou a pesquisa de satisfacao) vai ao cliente (envioCliente.js) */
  await verificarEnviosDaObra(obraId)
}
