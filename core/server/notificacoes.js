import { query } from './db.js'
import { comAsEspecificas } from './sessao.js'
import { logger } from './logger.js'
import { notificar } from './push.js'

/* ============================================================
   AS NOTIFICACOES DO SITE (atualizacao 60)

   Um recado para UMA pessoa, na tabela `notificacao`: pede atencao
   ou aprovacao ("seu pedido de insumo espera decisao", "voce esta
   no ponto de encontro de amanha"). O selo vermelho do sino conta
   as que seguem pendentes — concluida_em NULL — e elas so saem do
   selo quando a situacao se resolve (o pedido aprovado, o encontro
   que ja passou), sem ninguem precisar marcar como lida.

   `chave` e a deduplicacao: a mesma situacao gera UMA notificacao
   pendente por pessoa. Avisar de novo atualiza a que ja existe —
   e, se ela tinha sido concluida, a chave pode nascer de novo (o
   pedido reaberto, o encontro remarcado).

   O INFORME (`detalhes.informe`) so conta o que aconteceu, e nao ha
   o que resolver: sai do sino quando a pessoa o ve.

   Quem grava e `avisar(...)`, que nao olha as permissoes de
   notificacao: quem manda um aviso chama `avisarPessoas` ou
   `avisarSetores` (avisosSetor.js), e elas chamam daqui. Mandar
   notificacao nunca derruba quem chamou: o erro vai para o log.
   ============================================================ */

/** Os ids das pessoas ativas cujo setor tem a permissao (ou acesso total). */
export async function pessoasComPermissao(chave) {
  const { rows } = await query(
    `SELECT u.id
       FROM usuario u
       LEFT JOIN cargo c ON c.id = u.cargo_id
      WHERE coalesce(u.ativo, true)
        AND (coalesce(c.acesso_total, false) OR $1 = ANY(coalesce(c.permissoes, '{}'::text[])))`,
    [chave],
  )
  /* o setor com a chave, mais quem a tem como especifica (atualizacao 63),
     menos quem teve ela tirada (atualizacao 74) */
  return comAsEspecificas(rows.map((l) => l.id), chave)
}

/**
 * Cria (ou atualiza) a notificacao de cada pessoa de `usuarioIds`.
 *
 *   avisar(ids, {
 *     tipo,        'insumo_pedido', 'ponto_encontro', ... (rotulo livre)
 *     chave,       a deduplicacao por pessoa — 'insumo_pedido:42'
 *     titulo, corpo, url,
 *     detalhes,    jsonb — o que a leitura usa para concluir sozinho
 *     concluida,   true = ja nasce concluida (aviso que nao pede nada:
 *                  a resposta do pedido, por exemplo)
 *   }, { exceto })
 *
 * `celular` false = so no sino. Devolve quantas foram criadas/atualizadas.
 */
export async function avisar(usuarioIds, campos, { exceto = null, celular = true } = {}) {
  const ids = [...new Set((usuarioIds ?? []).map(String))].filter((id) => id && id !== String(exceto ?? ''))
  if (ids.length === 0) return 0
  try {
    const { rowCount } = await query(
      `INSERT INTO notificacao (usuario_id, tipo, chave, titulo, corpo, url, detalhes, concluida_em)
       SELECT u, $2, $3, $4, $5, $6, $7, ${campos.concluida ? 'now()' : 'NULL'}
         FROM unnest($1::bigint[]) AS u
       ON CONFLICT (usuario_id, chave) WHERE chave IS NOT NULL
       DO UPDATE SET titulo = EXCLUDED.titulo, corpo = EXCLUDED.corpo, url = EXCLUDED.url,
                     detalhes = EXCLUDED.detalhes, criada_em = now(),
                     concluida_em = EXCLUDED.concluida_em, lida_em = NULL`,
      [
        ids,
        String(campos.tipo ?? 'aviso').slice(0, 40),
        campos.chave ? String(campos.chave).slice(0, 120) : null,
        String(campos.titulo ?? 'Notificação').slice(0, 200),
        campos.corpo ? String(campos.corpo).slice(0, 1000) : null,
        campos.url ? String(campos.url).slice(0, 300) : null,
        campos.detalhes ? JSON.stringify(campos.detalhes) : null,
      ],
    )
    /* o mesmo recado no celular de quem ligou as notificacoes */
    if (!campos.concluida && celular) {
      notificar(ids, { titulo: campos.titulo, corpo: campos.corpo, url: campos.url ?? '/core/app', tag: campos.chave ?? campos.tipo })
        .catch((erro) => logger.warn('notificacoes', `push: ${erro.message}`))
    }
    return rowCount ?? 0
  } catch (erro) {
    if (erro.code !== '42P01' && erro.code !== '42703') logger.error('notificacoes', erro.message)
    return 0
  }
}

/**
 * Conclui as notificacoes de uma chave — em TODAS as pessoas (o pedido
 * respondido, o encontro desmarcado). `chave` e a chave inteira
 * ('insumo_pedido:42'); terminada em ':', vale como prefixo
 * ('encontro:7:5:2026-11-25:' conclui todos os grupos daquele check
 * naquela data). Devolve quantas.
 */
export async function concluir(chave) {
  const texto = String(chave ?? '')
  if (!texto) return 0
  const prefixo = texto.endsWith(':')
  try {
    const { rowCount } = await query(
      `UPDATE notificacao SET concluida_em = now()
        WHERE concluida_em IS NULL AND ${prefixo ? 'chave LIKE $1' : 'chave = $1'}`,
      [prefixo ? `${texto}%` : texto],
    )
    return rowCount ?? 0
  } catch (erro) {
    if (erro.code !== '42P01' && erro.code !== '42703') logger.error('notificacoes', erro.message)
    return 0
  }
}
