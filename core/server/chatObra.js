/**
 * O chat da obra fora da rota: quem esta na obra, quem pode ve-la e o
 * gravar de uma mensagem com os avisos que vem junto.
 *
 * Mora aqui (e nao em routes/dados.js) porque a mensagem chega por dois
 * caminhos: a tela do site (POST /api/dados/obras/:id/chat) e a resposta
 * dada no Teams ao aviso "Nova mensagem no chat da obra"
 * (server/respostasTeams.js). Os dois gravam e avisam do mesmo jeito.
 */
import { query } from './db.js'
import { cargoPode, meuCargo } from './sessao.js'
import { descreverObra } from './atividade.js'
import { avisarPessoas } from './avisosSetor.js'
import { agendarAvisoDoChat } from './avisosObra.js'
import { imagemAssinada, imagemDoDataUrl, linkDoSite } from './teams.js'
import { logger } from './logger.js'

/** A pessoa esta na obra: marcou check nela, ou foi incluida e ACEITOU (a pendente nao vale). */
export async function estaNaObra(obraId, usuarioId) {
  const { rows } = await query(
    `SELECT EXISTS (SELECT 1 FROM obra_membro WHERE obra_id = $1 AND usuario_id = $2)
         OR EXISTS (SELECT 1 FROM obra_membro_parcial
                     WHERE obra_id = $1 AND usuario_id = $2 AND status = 'aceito') AS ok`,
    [obraId, usuarioId],
  )
  return rows[0]?.ok === true
}

/* Ver a obra POR DENTRO (anexo, chat, ferramentas, observacao): quem abre
   a aba Obras ou Concluidas, ou quem esta na obra — o membro parcial pode
   ser de um setor sem a aba. So estar logado nao basta. */
export async function podeVerObra(usuarioId, obraId) {
  const meu = await meuCargo(usuarioId)
  if (cargoPode(meu, 'ver_obras') || cargoPode(meu, 'ver_concluidas')) return true
  return estaNaObra(obraId, usuarioId)
}

/** Quem recebe o que acontece na obra: os do check e os parciais que aceitaram. */
export async function membrosDaObraIds(obraId) {
  const { rows } = await query(
    `SELECT usuario_id FROM obra_membro WHERE obra_id = $1
      UNION
     SELECT usuario_id FROM obra_membro_parcial WHERE obra_id = $1 AND status = 'aceito'`,
    [obraId],
  ).catch((erro) => {
    /* sem a atualizacao 30, so os do check */
    if (erro.code !== '42P01') throw erro
    return query('SELECT usuario_id FROM obra_membro WHERE obra_id = $1', [obraId])
  })
  return rows.map((l) => l.usuario_id)
}

/**
 * A mensagem nova do chat, na hora: quem foi citado com @ recebe "Fulano
 * mencionou voce" (`aviso_mencao`) e os `destinos`, "Fulano: texto" (a
 * `chave` do chat). Quem escreveu nao recebe nada. `canais`: os do chat
 * que saem agora — no da obra so o celular, porque os outros esperam 5
 * minutos e vao de uma vez (avisosObra.js).
 */
export async function avisarMensagem({ chave, destinos, mencoes, linha, onde, url, tag, canais }) {
  const fala = linha.texto || (linha.arquivo_nome ? `enviou ${linha.arquivo_nome}` : 'enviou um arquivo')
  const exceto = linha.usuario_id
  const link = { link: linkDoSite(url), rotuloLink: 'Abrir o chat' }
  const citados = await avisarPessoas(
    'aviso_mencao',
    (mencoes ?? []).map(String),
    {
      celular: { titulo: `${linha.autor_nome} mencionou você`, corpo: `${onde}: ${fala}`, url, tag },
      mensagem: { titulo: `${linha.autor_nome} mencionou você`, linhas: [`**${onde}**: ${fala}`], ...link },
    },
    { exceto },
  )
  /* o citado que nao recebeu a mencao num canal recebe a mensagem comum */
  await avisarPessoas(
    chave,
    destinos ?? [],
    {
      celular: { titulo: onde, corpo: `${linha.autor_nome}: ${fala}`, url, tag },
      mensagem: { titulo: onde, linhas: [`**${linha.autor_nome}**: ${fala}`], ...link },
      ...(canais ? { canais } : {}),
    },
    { exceto, tambemFora: citados },
  )
}

/**
 * Grava a mensagem no chat da obra e avisa: o celular de quem esta na obra
 * (os citados com o @) e o Teams ("Nova mensagem no chat da obra").
 *
 * `enviadaEm` e a hora em que a mensagem nasceu fora do site (a resposta
 * do Teams): ela vira a hora da mensagem e e tambem o que impede gravar
 * duas vezes a mesma — o Teams pode avisar de novo da mesma resposta, e a
 * mesma pessoa nao manda duas mensagens no mesmo milissegundo. Ja gravada,
 * devolve null.
 *
 * Devolve { linha, mencoes } (a linha do banco, as mencoes em texto).
 */
export async function publicarNoChatDaObra({
  obraId,
  usuarioId,
  autorNome,
  texto = null,
  respondeA = null,
  arquivo = null,
  mencoes = [],
  enviadaEm = null,
}) {
  const { rows } = await query(
    `INSERT INTO obra_chat (obra_id, usuario_id, autor_nome, texto, responde_a,
                            arquivo_nome, arquivo_tipo, arquivo_conteudo, enviada_em)
     SELECT $1::bigint, $2::bigint, $3::text, $4::text, $5::bigint, $6::text, $7::text, $8::text,
            coalesce($9::timestamptz, now())
      WHERE $9::timestamptz IS NULL
         OR NOT EXISTS (SELECT 1 FROM obra_chat
                         WHERE obra_id = $1::bigint AND usuario_id = $2::bigint AND enviada_em = $9::timestamptz)
     RETURNING *`,
    [
      obraId,
      usuarioId,
      autorNome,
      texto || null,
      respondeA || null,
      arquivo?.nome ?? null,
      arquivo?.tipo ?? null,
      arquivo?.conteudo ?? null,
      enviadaEm,
    ],
  )
  const linha = rows[0]
  if (!linha) return null

  const citados = [...new Set((mencoes ?? []).map((n) => Number(n)).filter(Number.isFinite))]
  if (citados.length > 0) {
    await query(
      `INSERT INTO obra_chat_mencao (mensagem_id, usuario_id)
       SELECT $1, unnest($2::bigint[]) ON CONFLICT DO NOTHING`,
      [linha.id, citados],
    )
  }

  /* quem participa da obra recebe; quem foi citado recebe com o @ */
  const membros = await membrosDaObraIds(obraId)
  const { obra: proposta, cliente } = await descreverObra(obraId)
  await avisarMensagem({
    chave: 'aviso_chat_obra',
    canais: ['site'],
    /* os do check e os parciais que aceitaram (membrosDaObraIds ja devolve os ids) */
    destinos: membros,
    mencoes: citados,
    linha,
    onde: `Chat da obra ${[cliente, proposta].filter(Boolean).join(' - ')}`.trim(),
    url: `/core/app/obras/${obraId}`,
    tag: `chat-obra-${obraId}`,
  })
  /* e no Teams: o aviso com a previa sai depois de 5 minutos, juntando as
     proximas mensagens (server/avisosObra.js, agendarAvisoDoChat) */
  await agendarAvisoDoChat(obraId, linha.id)

  return { linha, mencoes: citados.map(String) }
}

/**
 * GET /api/teams/imagem/:id/:assinatura — a imagem de uma mensagem do chat
 * da obra, para o cartao do aviso no Teams (o cartao so mostra imagem por
 * endereco publico). Sem sessao: so abre com a assinatura certa, tirada do
 * JWT_SECRET (server/teams.js); a mensagem apagada nao abre mais.
 */
export async function servirImagemDoChat(req, res) {
  const { id, assinatura } = req.params
  if (!/^\d{1,15}$/.test(String(id ?? '')) || !imagemAssinada(id, assinatura)) return res.status(404).end()
  try {
    const { rows } = await query(
      `SELECT arquivo_conteudo FROM obra_chat
        WHERE id = $1 AND apagada_em IS NULL AND arquivo_tipo LIKE 'image/%'`,
      [id],
    )
    const imagem = imagemDoDataUrl(rows[0]?.arquivo_conteudo)
    if (!imagem) return res.status(404).end()
    res.set('Content-Type', imagem.tipo)
    res.set('Cache-Control', 'private, max-age=86400')
    res.set('X-Content-Type-Options', 'nosniff')
    return res.send(Buffer.from(imagem.base64, 'base64'))
  } catch (erro) {
    logger.error('chat/imagem-teams', erro.message)
    return res.status(500).end()
  }
}
