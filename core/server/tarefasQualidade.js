import { query } from './db.js'
import { logger } from './logger.js'
import { cargoPode, meuCargo } from './sessao.js'
import { avisar, concluir } from './notificacoes.js'
import { avisarPessoas, celularDoSino, dataBr, linkDoSite, nomeDe } from './avisosSetor.js'

/* ============================================================
   AS TAREFAS DA QUALIDADE (atualizacao 78): o focal point, quem cuida de
   cada cliente e os avisos. As rotas estao em routes/qualidade.js; a regra
   do responsavel, em src/domain/tarefasQualidade.js.

   O focal point e UMA pessoa (configuracao, 'qualidade_focal_point'): e
   quem cadastra as tarefas e diz quem cuida de cada cliente, junto com o
   acesso total.
   ============================================================ */

const CHAVE_FOCAL = 'qualidade_focal_point'
/* acende o numero da aba Minhas tarefas (AppShell/novidades.js) */
const TIPO_DO_AVISO = 'tarefa_qualidade'
const chaveDaTarefa = (tarefaId) => `qualidade_tarefa:${tarefaId}`

/** { id, nome } de quem e o focal point, ou null. Quem saiu da equipe nao conta. */
export async function focalPoint() {
  const { rows } = await query(
    `SELECT u.id, u.name
       FROM configuracao c
       JOIN usuario u ON u.id::text = c.valor
      WHERE c.chave = $1 AND coalesce(u.ativo, true)`,
    [CHAVE_FOCAL],
  )
  return rows[0] ? { id: String(rows[0].id), nome: rows[0].name } : null
}

export const ehFocalPoint = async (usuarioId) => (await focalPoint())?.id === String(usuarioId)

/** O que a pessoa pode aqui: { focal, ehFocal, distribui }. */
export async function papelNasTarefas(usuarioId) {
  const [cargo, focal] = await Promise.all([meuCargo(usuarioId), focalPoint()])
  const ehFocal = focal?.id === String(usuarioId)
  return { focal, ehFocal, distribui: ehFocal || Boolean(cargo.acessoTotal) }
}

export async function definirFocalPoint(usuarioId, autorId) {
  if (!usuarioId) {
    await query('DELETE FROM configuracao WHERE chave = $1', [CHAVE_FOCAL])
    return
  }
  await query(
    `INSERT INTO configuracao (chave, valor, atualizado_por) VALUES ($1, $2, $3)
     ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_por = EXCLUDED.atualizado_por, atualizado_em = now()`,
    [CHAVE_FOCAL, String(usuarioId), autorId],
  )
}

/** A pessoa abre o Acompanhamento dos documentos? (o focal point trabalha la) */
export const abreOsDocumentos = async (usuarioId) => cargoPode(await meuCargo(usuarioId), 'ver_documentos')

/** A frase de recusa quando a pessoa nao tem a aba Minhas tarefas (nao veria o que recebeu), ou null. */
export const semAAbaDasTarefas = async (usuarioId, nome) =>
  cargoPode(await meuCargo(usuarioId), 'ver_tarefas')
    ? null
    : `${nome} não tem a aba Minhas tarefas. Libere em Gerenciar permissões (Seu espaço) ou escolha outra pessoa.`

/**
 * { clienteId: responsavelId }, so com quem esta na equipe. null no banco sem
 * a atualizacao 78: a tela nem mostra as tarefas.
 */
export async function lerRegras() {
  try {
    const { rows } = await query(
      `SELECT r.cliente_id, r.responsavel_id
         FROM qualidade_responsavel r
         JOIN usuario u ON u.id = r.responsavel_id
        WHERE coalesce(u.ativo, true)`,
    )
    return Object.fromEntries(rows.map((l) => [String(l.cliente_id), String(l.responsavel_id)]))
  } catch (erro) {
    if (erro.code === '42P01') return null
    throw erro
  }
}

/** Guarda a pessoa como responsavel dos clientes; sem pessoa, tira a regra. */
export async function guardarRegra(db, clienteIds, responsavelId, autorId) {
  if (!responsavelId) {
    await db.query('DELETE FROM qualidade_responsavel WHERE cliente_id = ANY ($1::bigint[])', [clienteIds])
    return
  }
  await db.query(
    `INSERT INTO qualidade_responsavel (cliente_id, responsavel_id, definido_por)
     SELECT c.id, $2, $3 FROM cliente c WHERE c.id = ANY ($1::bigint[])
     ON CONFLICT (cliente_id) DO UPDATE
       SET responsavel_id = EXCLUDED.responsavel_id, definido_por = EXCLUDED.definido_por, definido_em = now()`,
    [clienteIds, responsavelId, autorId],
  )
}

/* ---------------- os avisos ---------------- */

const resumo = (t) => [t.clienteNome, t.prazo ? `prazo ${dataBr(t.prazo)}` : ''].filter(Boolean).join(' · ')

/* o Teams leva uma mensagem por pessoa, e nao uma por tarefa */
const NA_MENSAGEM = 15

/**
 * Avisa quem recebeu cada tarefa. A pendencia no sino e de todos, uma por
 * tarefa, porque e ela que acende o numero em Minhas tarefas; o celular
 * (tambem um por tarefa) e a mensagem do Teams e dos outros (uma so, com
 * todas) seguem `aviso_tarefa_qualidade`. Quem deu a tarefa para si mesmo
 * nao recebe a mensagem. Nunca derruba quem chamou.
 */
export async function avisarResponsaveis(tarefas, autorId) {
  try {
    const porPessoa = new Map()
    for (const t of tarefas) {
      if (!t.responsavelId) continue
      porPessoa.set(t.responsavelId, [...(porPessoa.get(t.responsavelId) ?? []), t])
      const pendencia = {
        tipo: TIPO_DO_AVISO,
        chave: chaveDaTarefa(t.id),
        titulo: `Tarefa da Qualidade: ${t.titulo}`.slice(0, 200),
        corpo: resumo(t),
        url: '/core/app/tarefas',
      }
      await avisar([t.responsavelId], pendencia, { celular: false })
      await avisarPessoas('aviso_tarefa_qualidade', [t.responsavelId], { celular: celularDoSino(pendencia) })
    }
    if (porPessoa.size === 0) return
    const autor = await nomeDe(autorId)
    const mensagem = ({ id }) => {
      const minhas = porPessoa.get(id) ?? []
      if (minhas.length === 0) return null
      const resto = minhas.length - NA_MENSAGEM
      return {
        titulo: minhas.length === 1 ? 'Nova tarefa da Qualidade para você' : `${minhas.length} tarefas novas da Qualidade para você`,
        linhas: [
          ...minhas.slice(0, NA_MENSAGEM).map((t) => `**${t.titulo}**${resumo(t) ? ` (${resumo(t)})` : ''}`),
          resto > 0 ? `E mais ${resto}.` : '',
          autor ? `Enviada por ${autor}. Está em Seu espaço > Minhas tarefas.` : 'Está em Seu espaço > Minhas tarefas.',
        ].filter(Boolean),
        link: linkDoSite('/core/app/tarefas'),
        rotuloLink: 'Abrir minhas tarefas',
      }
    }
    await avisarPessoas(
      'aviso_tarefa_qualidade',
      [...porPessoa.keys()],
      { mensagem, canais: ['teams', 'email', 'whatsapp'] },
      { exceto: autorId },
    )
  } catch (erro) {
    logger.error('qualidade/aviso-tarefas', erro.message)
  }
}

/** A tarefa saiu da mao de quem estava (concluida, cancelada, excluida ou repassada). */
export const encerrarAviso = (tarefaId) => concluir(chaveDaTarefa(tarefaId))

/** O focal point fica sabendo da tarefa concluida por outra pessoa. */
export async function avisarConclusao(tarefa, autorId) {
  try {
    const focal = await focalPoint()
    if (!focal) return
    const autor = await nomeDe(autorId)
    const titulo = `Tarefa concluída: ${tarefa.titulo}`.slice(0, 200)
    const corpo = [tarefa.clienteNome, autor ? `por ${autor}` : ''].filter(Boolean).join(' · ')
    const url = '/core/app/qualidade/documentos?funil=tarefas&visao=arquivo'
    await avisarPessoas(
      'aviso_tarefa_concluida',
      [focal.id],
      {
        sino: { tipo: 'tarefa_concluida', chave: `qualidade_tarefa_feita:${tarefa.id}`, titulo, corpo, url, detalhes: { informe: true } },
        mensagem: { titulo, linhas: [corpo], link: linkDoSite(url), rotuloLink: 'Abrir as tarefas' },
      },
      { exceto: autorId },
    )
  } catch (erro) {
    logger.error('qualidade/aviso-conclusao', erro.message)
  }
}
