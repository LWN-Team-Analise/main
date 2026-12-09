/**
 * Os avisos da obra no Teams (server/teams.js).
 *
 * Quem recebe e quem ESTA na obra: quem marcou check nela e os incluidos
 * em Membros que aceitaram. A excecao e a propria inclusao, que vai para
 * a pessoa incluida (ainda pendente).
 *
 *   inclusao         "Fulano (cargo) incluiu voce na obra X; aceite
 *                    para fazer parte";
 *   etapa concluida  "A 1a Etapa foi concluida agora pela equipe
 *                    Comercial; entramos na 2a Etapa e as suas tarefas
 *                    sao...", e os parabens a quem terminou todas as
 *                    etapas do setor dele;
 *   obra concluida   os parabens a todos;
 *   chat             "chegou uma mensagem no chat da obra" (sem o texto;
 *                    com a imagem, se a mensagem trouxe uma) e o
 *                    "Responder aqui" (server/respostasTeams.js);
 *   avaliacao        a nota geral da obra e a nova nota de cada um.
 *
 * Nada aqui derruba quem chamou: o aviso que falhar fica no log.
 */
import { query } from './db.js'
import { idsComPermissaoEspecifica } from './sessao.js'
import { descreverObra, registrarAtividade } from './atividade.js'
import { logger } from './logger.js'
import { imagemDoDataUrl, linkDoSite, linkResponderNoTeams, mandarNoTeams } from './teams.js'
import { garantirEscuta, marcaDaObra } from './respostasTeams.js'
import { avisarSetores, nomeDe } from './avisosSetor.js'

/* a etapa fechada ha mais tempo que isto nao e anunciada: e o que impede
   o primeiro check depois da implantacao de anunciar etapas antigas */
const JANELA_DA_ETAPA = 15 * 60 * 1000

/** "Agener Uniao - LWN-888-01": a empresa primeiro, como no resto do sistema. */
async function nomeDaObra(obraId) {
  const { obra, cliente } = await descreverObra(obraId)
  return [cliente, obra].filter(Boolean).join(' - ') || 'obra'
}

/** Os membros: quem marcou check e os parciais que ACEITARAM. */
async function membrosDaObra(obraId) {
  const { rows } = await query(
    `SELECT usuario_id FROM obra_membro WHERE obra_id = $1
      UNION
     SELECT usuario_id FROM obra_membro_parcial WHERE obra_id = $1 AND status = 'aceito'`,
    [obraId],
  )
  return rows.map((l) => String(l.usuario_id))
}

const linkDaObra = (obraId) => linkDoSite(`/core/app/obras/${obraId}`)

/** 8.5 -> "8,5" */
const nota = (valor) =>
  valor === null || valor === undefined ? '—' : Number(valor).toLocaleString('pt-BR', { maximumFractionDigits: 1 })

/* ------------------------------------------------------------
   Inclusao
   ------------------------------------------------------------ */

/** A pessoa incluida (pendente) recebe quem a incluiu, com o cargo, e o pedido de aceitar. */
export async function avisarInclusao({ obraId, usuarioId, quemId }) {
  try {
    const { rows } = await query(
      `SELECT u.name, coalesce(nullif(t.nome, ''), nullif(u.cargo_titulo, ''), c.nome) AS cargo
         FROM usuario u
         LEFT JOIN cargo_titulo t ON t.id = u.cargo_titulo_id
         LEFT JOIN cargo c        ON c.id = u.cargo_id
        WHERE u.id = $1`,
      [quemId],
    )
    const quem = rows[0] ? `${rows[0].name}${rows[0].cargo ? ` (${rows[0].cargo})` : ''}` : 'Alguém da equipe'
    const obra = await nomeDaObra(obraId)
    await mandarNoTeams([usuarioId], {
      titulo: 'Você foi incluído em uma obra',
      linhas: [
        `${quem} incluiu você na obra **${obra}**.`,
        'A inclusão está pendente: aceite para fazer parte da obra e marcar os checks do seu setor.',
      ],
      link: linkDaObra(obraId),
      rotuloLink: 'Abrir a obra',
    })
  } catch (erro) {
    logger.error('avisos/inclusao', erro.message)
  }
}

/* ------------------------------------------------------------
   Etapa concluida
   ------------------------------------------------------------ */

/*
 * O roteiro DESTA obra, com o que ja foi feito: as mesmas regras da
 * conclusao da obra (routes/dados.js) — a janela de vigencia, os checks
 * proprios, o "Material de gases" que so conta com ensaio de gases e a
 * "Retirada do carro" que so conta com carro reservado.
 */
export async function roteiroDaObra(obraId) {
  const { rows } = await query(
    `SELECT et.id AS etapa_id, et.ordem AS etapa_ordem, et.nome AS etapa_nome,
            kd.id AS card_id, kd.titulo AS card_titulo,
            ec.id AS check_id, ec.titulo AS check_titulo, ec.tipo AS check_tipo,
            m.feito_em, m.feito_por,
            coalesce((SELECT array_agg(c.chave ORDER BY kc.ordem)
                        FROM etapa_check_cargo kc JOIN cargo c ON c.id = kc.cargo_id
                       WHERE kc.check_id = ec.id), '{}') AS setores_check,
            coalesce((SELECT array_agg(c.chave ORDER BY cc.ordem)
                        FROM etapa_card_cargo cc JOIN cargo c ON c.id = cc.cargo_id
                       WHERE cc.card_id = kd.id), '{}') AS setores_card,
            ((ec.tipo <> 'material_gases'
               OR EXISTS (SELECT 1 FROM obra_ensaio oe JOIN ensaio en ON en.id = oe.ensaio_id
                           WHERE oe.obra_id = o.id AND en.classificacao = 'gases'))
             AND (ec.tipo <> 'retirada_carro'
               OR EXISTS (SELECT 1 FROM obra_reserva_veiculo rv
                           WHERE rv.obra_id = o.id AND rv.veiculo_id IS NOT NULL))
             AND (ec.tipo <> 'analise_faturamento'
               OR EXISTS (SELECT 1 FROM obra_check ap
                            JOIN etapa_check eap ON eap.id = ap.check_id
                           WHERE ap.obra_id = o.id AND eap.tipo = 'aprovacao_protocolos'))) AS conta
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
      WHERE o.id = $1 AND o.concluida_em IS NULL
      ORDER BY et.ordem, kd.ordem, ec.ordem`,
    [obraId],
  )

  const etapas = []
  const porId = new Map()
  rows.forEach((l) => {
    if (!porId.has(l.etapa_id)) {
      const etapa = { id: String(l.etapa_id), ordem: l.etapa_ordem, nome: l.etapa_nome, cards: new Map() }
      porId.set(l.etapa_id, etapa)
      etapas.push(etapa)
    }
    const etapa = porId.get(l.etapa_id)
    if (!etapa.cards.has(l.card_id)) {
      etapa.cards.set(l.card_id, { titulo: l.card_titulo, setores: l.setores_card, checks: [] })
    }
    etapa.cards.get(l.card_id).checks.push({
      titulo: l.check_titulo,
      tipo: l.check_tipo ?? null,
      /* o dono proprio do check manda; sem ele, o do card */
      setores: l.setores_check.length > 0 ? l.setores_check : l.setores_card,
      conta: l.conta === true,
      feitoEm: l.feito_em ? new Date(l.feito_em).getTime() : null,
      feitoPor: l.feito_por ? String(l.feito_por) : null,
    })
  })

  return etapas.map((e) => {
    const cards = [...e.cards.values()]
    const contados = cards.flatMap((c) => c.checks).filter((k) => k.conta)
    return {
      ...e,
      cards,
      contados,
      completa: contados.length > 0 && contados.every((k) => k.feitoEm),
      setores: new Set(contados.flatMap((k) => k.setores)),
    }
  })
}

/* a etapa ja foi anunciada? O historico guarda o anuncio */
async function jaAnunciada(obraId, etapa) {
  const { rows } = await query(
    `SELECT 1 FROM atividade
      WHERE acao = 'obra.etapa_concluida' AND entidade_tipo = 'obra' AND entidade_id = $1
        AND detalhes ->> 'etapa' = $2
      LIMIT 1`,
    [String(obraId), etapa.nome],
  )
  return rows.length > 0
}

/** "Comercial", "Qualidade + Excelencia": os nomes dos setores. */
async function nomesDosSetores() {
  const { rows } = await query('SELECT chave, nome FROM cargo')
  return Object.fromEntries(rows.map((l) => [l.chave, l.nome]))
}

/**
 * Depois de marcar check: a etapa que FECHOU agora (todos os checks que
 * contam feitos, o ultimo ha menos de 15 minutos) e ainda nao foi
 * anunciada vai para os membros da obra — cada um com as tarefas DELE na
 * proxima etapa, e os parabens a quem terminou todas as etapas do setor.
 * O anuncio fica no historico ("1° Etapa concluida"), e e ele que impede
 * anunciar de novo quem desmarca e marca outra vez.
 *
 * Basta o id da obra: serve para qualquer caminho que marca check (o
 * clique, o prazo, os ensaios, a reserva, o horario).
 */
export async function avisarEtapasConcluidas(obraId) {
  try {
    const etapas = await roteiroDaObra(obraId)
    const agora = Date.now()
    const fechadas = []
    for (const etapa of etapas) {
      if (!etapa.completa) continue
      const ultimo = etapa.contados.reduce((a, b) => (b.feitoEm > a.feitoEm ? b : a))
      if (agora - ultimo.feitoEm > JANELA_DA_ETAPA) continue
      if (await jaAnunciada(obraId, etapa)) continue
      fechadas.push({ etapa, ultimo })
    }
    if (fechadas.length === 0) return

    const [obra, sobre, membros, setores] = await Promise.all([
      nomeDaObra(obraId),
      descreverObra(obraId),
      membrosDaObra(obraId),
      nomesDosSetores(),
    ])
    const nomeDoSetor = (chave) => setores[chave] ?? chave
    const nomeDoCard = (card) => card.titulo || card.setores.map(nomeDoSetor).join(' + ') || 'Card'

    for (const { etapa, ultimo } of fechadas) {
      const equipe = ultimo.setores.map(nomeDoSetor).join(' + ') || 'equipe'
      /* o anuncio antes do envio: dois cliques ao mesmo tempo nao anunciam duas vezes */
      await registrarAtividade(ultimo.feitoPor, {
        acao: 'obra.etapa_concluida',
        categoria: 'obra',
        entidade: ['obra', obraId],
        descricao: `${etapa.nome} concluída`,
        detalhes: { ...sobre, etapa: etapa.nome, equipe },
      })

      const depois = etapas.filter((e) => e.ordem > etapa.ordem && e.contados.length > 0)
      const proxima = depois.find((e) => !e.completa) ?? null

      await mandarNoTeams(membros, (pessoa) => {
        const linhas = [`A **${etapa.nome}** da obra **${obra}** foi concluída agora pela equipe ${equipe}.`]
        if (proxima) {
          linhas.push(`Entramos na **${proxima.nome}**.`)
          /* as tarefas DELA na proxima: os checks do setor dela, card a card */
          const tarefas = proxima.cards
            .map((card) => ({
              card,
              checks: card.checks.filter((k) => k.conta && !k.feitoEm && k.setores.includes(pessoa.setor)),
            }))
            .filter((t) => t.checks.length > 0)
            .map((t) => `- ${nomeDoCard(t.card)}: ${t.checks.map((k) => k.titulo).join(', ')}`)
          if (tarefas.length > 0) linhas.push(`Suas tarefas:\n${tarefas.join('\n')}`)
        } else if (depois.every((e) => e.completa)) {
          linhas.push('Todas as etapas da obra foram concluídas.')
        }
        /* os parabens: o setor dela trabalhou nesta etapa e todas as etapas
           dele na obra estao feitas (o tecnico que termina na 3a) */
        const doSetor = etapas.filter((e) => e.setores.has(pessoa.setor))
        if (etapa.setores.has(pessoa.setor) && doSetor.every((e) => e.completa)) {
          linhas.push('**Parabéns!** Você concluiu todas as etapas em que estava atribuído nesta obra.')
        }
        return {
          titulo: `${etapa.nome} concluída`,
          linhas,
          link: linkDaObra(obraId),
          rotuloLink: 'Abrir a obra',
        }
      })

      /* a etapa de EXECUCAO (a do check "Execução de ensaios") fechou antes
         do ultimo dia previsto: o Administrativo ajusta a hospedagem */
      const ehExecucao = etapa.cards.some((card) => card.checks.some((k) => k.tipo === 'execucao_ensaios'))
      if (ehExecucao) await avisarExecucaoAntesDoPrazo(obraId, obra)
    }
  } catch (erro) {
    logger.error('avisos/etapa', erro.message)
  }
}

/* ------------------------------------------------------------
   O prazo da execucao (atualizacao 59)

   Quem recebe e o setor com a chave marcada (so ela conta — o acesso
   total nao entra sozinho):
     aviso_prazo_obra    obra prolongada, encurtada ou com a execucao
                         concluida antes do prazo: a hospedagem (hotel)
     aviso_aditivo_obra  obra prolongada, com o motivo: o aditivo
   ------------------------------------------------------------ */

/** Os ids de quem esta num setor com a chave de aviso marcada. */
async function quemRecebe(chave) {
  const { rows } = await query(
    `SELECT u.id FROM usuario u JOIN cargo c ON c.id = u.cargo_id
      WHERE coalesce(u.ativo, true) AND $1 = ANY (c.permissoes)`,
    [chave],
  )
  /* o setor com a chave e quem a tem como permissao especifica (atualizacao 63) */
  return [...new Set([...rows.map((l) => String(l.id)), ...(await idsComPermissaoEspecifica(chave))])]
}

/** '2026-11-24' -> '24/11' */
const diaCurto = (iso) => `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}`

/** Hoje em Sao Paulo, 'AAAA-MM-DD' (o servidor roda em UTC). */
const hojeEmSaoPaulo = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })

/**
 * O ultimo dia da execucao mudou (PUT /obras/:id/execucao): `antes` e
 * `depois` sao os prazos ('AAAA-MM-DD'). Prolongar pede o motivo (a API
 * recusa sem ele) e vai para os dois avisos; encurtar vai so para a
 * hospedagem. Nunca derruba a gravacao.
 */
export async function avisarPrazoDaExecucao(obraId, { antes, depois, motivo, quem }) {
  try {
    if (!antes || !depois || antes === depois) return
    const obra = await nomeDaObra(obraId)
    const prolongou = depois > antes
    const dias = Math.round((Date.parse(depois) - Date.parse(antes)) / 86400000)
    const mudanca = prolongou
      ? `A execução da obra **${obra}** foi **prolongada**: o último dia passou de ${diaCurto(antes)} para ${diaCurto(depois)} (+${dias} ${dias === 1 ? 'dia' : 'dias'}).`
      : `A execução da obra **${obra}** agora termina **antes**: o último dia passou de ${diaCurto(antes)} para ${diaCurto(depois)}.`
    const linhas = (fim) => [mudanca, motivo ? `Motivo: ${motivo}` : null, quem ? `Alterado por ${quem}.` : null, fim]

    await mandarNoTeams(await quemRecebe('aviso_prazo_obra'), {
      titulo: prolongou ? 'Obra prolongada: confira a hospedagem' : 'Obra termina antes: ajuste a hospedagem',
      linhas: linhas(
        prolongou
          ? 'A equipe tem direito a hotel nos dias a mais: confira a hospedagem.'
          : 'Ajuste a hospedagem para o novo último dia.',
      ),
      link: linkDaObra(obraId),
      rotuloLink: 'Abrir a obra',
    })
    if (prolongou) {
      await mandarNoTeams(await quemRecebe('aviso_aditivo_obra'), {
        titulo: 'Obra prolongada: avalie o aditivo',
        linhas: linhas('Avalie com o cliente a geração do aditivo.'),
        link: linkDaObra(obraId),
        rotuloLink: 'Abrir a obra',
      })
    }
  } catch (erro) {
    logger.error('avisos/prazo-execucao', erro.message)
  }
}

/** A etapa de execucao fechou antes do ultimo dia previsto. */
async function avisarExecucaoAntesDoPrazo(obraId, obra) {
  try {
    const { rows } = await query("SELECT to_char(execucao_prazo, 'YYYY-MM-DD') AS prazo FROM obra WHERE id = $1", [obraId])
    const prazo = rows[0]?.prazo
    const hoje = hojeEmSaoPaulo()
    if (!prazo || hoje >= prazo) return
    await mandarNoTeams(await quemRecebe('aviso_prazo_obra'), {
      titulo: 'Execução concluída antes do prazo',
      linhas: [
        `A execução da obra **${obra}** foi concluída hoje (${diaCurto(hoje)}), antes do último dia previsto (${diaCurto(prazo)}).`,
        'Ajuste a hospedagem: a equipe não precisa mais dos dias que sobraram.',
      ],
      link: linkDaObra(obraId),
      rotuloLink: 'Abrir a obra',
    })
  } catch (erro) {
    logger.error('avisos/execucao-antes', erro.message)
  }
}

/* ------------------------------------------------------------
   Protocolos aprovados
   ------------------------------------------------------------ */

/** A Qualidade aprovou os protocolos: o Comercial fica sabendo da tarefa no Teams. */
export async function avisarAnaliseDeFaturamento(obraId, pessoas) {
  try {
    const obra = await nomeDaObra(obraId)
    await mandarNoTeams(pessoas, {
      titulo: 'Protocolos aprovados',
      linhas: [
        `A Qualidade aprovou os protocolos da obra **${obra}**.`,
        'Sua tarefa: **Análise para liberar para faturamento**.',
      ],
      link: linkDaObra(obraId),
      rotuloLink: 'Abrir a obra',
    })
  } catch (erro) {
    logger.error('avisos/faturamento', erro.message)
  }
}

/* ------------------------------------------------------------
   Obra concluida, chat e avaliacao
   ------------------------------------------------------------ */

/**
 * A obra concluida: os parabens a quem fez parte dela e, a quem esta num
 * setor com `aviso_obra_concluida` (e nao foi membro — esse ja recebeu os
 * parabens), o aviso de que ela fechou.
 */
export async function avisarObraConcluida(obraId, { quemId = null } = {}) {
  try {
    const [obra, membros, quem] = await Promise.all([nomeDaObra(obraId), membrosDaObra(obraId), nomeDe(quemId)])
    await mandarNoTeams(membros, {
      titulo: 'Obra concluída',
      linhas: [`**Parabéns!** A obra **${obra}** foi concluída. Obrigado pela participação.`],
      link: linkDoSite(`/core/app/concluidas/${obraId}`),
      rotuloLink: 'Ver a obra',
    })
    await avisarSetores(
      'aviso_obra_concluida',
      {
        titulo: 'Obra concluída',
        linhas: [`A obra **${obra}** foi concluída${quem ? ` por ${quem}` : ''}.`],
        link: linkDoSite(`/core/app/concluidas/${obraId}`),
        rotuloLink: 'Ver a obra',
      },
      { exceto: quemId, tambemFora: membros },
    )
  } catch (erro) {
    logger.error('avisos/conclusao', erro.message)
  }
}

/** A obra nova (criada em Obras ou pelo Comercial): quem tem `aviso_obra_nova`. */
export async function avisarObraNova(obraId, { quemId = null, emergencia = false } = {}) {
  try {
    const [obra, quem] = await Promise.all([nomeDaObra(obraId), nomeDe(quemId)])
    await avisarSetores(
      'aviso_obra_nova',
      {
        titulo: emergencia ? 'Obra de emergência criada' : 'Obra nova criada',
        linhas: [
          `A obra **${obra}** foi criada${quem ? ` por ${quem}` : ''}${emergencia ? ' (emergência: prioridade alta)' : ''}.`,
        ],
        link: linkDaObra(obraId),
        rotuloLink: 'Abrir a obra',
      },
      { exceto: quemId },
    )
  } catch (erro) {
    logger.error('avisos/obra-nova', erro.message)
  }
}

/** A obra cancelada, com o motivo: quem tem `aviso_obra_cancelada`. */
export async function avisarObraCancelada(obraId, { quemId = null, motivo = '', observacao = '' } = {}) {
  try {
    const [obra, quem] = await Promise.all([nomeDaObra(obraId), nomeDe(quemId)])
    await avisarSetores(
      'aviso_obra_cancelada',
      {
        titulo: 'Obra cancelada',
        linhas: [
          `A obra **${obra}** foi cancelada${quem ? ` por ${quem}` : ''}.`,
          motivo ? `Motivo: **${motivo}**` : null,
          observacao ? `Observação: ${observacao}` : null,
        ],
        link: linkDoSite(`/core/app/concluidas/${obraId}`),
        rotuloLink: 'Ver a obra',
      },
      { exceto: quemId },
    )
  } catch (erro) {
    logger.error('avisos/obra-cancelada', erro.message)
  }
}

/**
 * O FORMULARIO DE AVALIACAO AUTOMATICO (atualizacao 59): a obra concluida
 * (a cancelada nao passa por aqui) pede a avaliacao a quem avalia — o
 * setor com `editar_avaliacoes` e o acesso total. O link abre a tela de
 * Avaliacoes com o formulario daquela obra ja aberto (?obra=ID).
 */
export async function avisarAvaliacaoPendente(obraId) {
  try {
    const { rows } = await query(
      `SELECT u.id FROM usuario u JOIN cargo c ON c.id = u.cargo_id
        WHERE coalesce(u.ativo, true)
          AND NOT coalesce((to_jsonb(c) ->> 'painel_tv')::boolean, false)
          AND (c.acesso_total OR 'editar_avaliacoes' = ANY (c.permissoes))`,
    )
    /* o setor com a chave e quem a tem como permissao especifica (atualizacao 63) */
    const ids = [...new Set([...rows.map((l) => String(l.id)), ...(await idsComPermissaoEspecifica('editar_avaliacoes'))])]
    if (!ids.length) return
    const obra = await nomeDaObra(obraId)
    await mandarNoTeams(
      ids,
      {
        titulo: 'Obra concluída: avalie',
        linhas: [
          `A obra **${obra}** foi concluída.`,
          'O formulário de avaliação já está pronto: dê a nota de cada etapa e o motivo.',
        ],
        link: linkDoSite(`/core/app/avaliacoes?obra=${obraId}`),
        rotuloLink: 'Avaliar a obra',
      },
    )
  } catch (erro) {
    logger.error('avisos/avaliacao-pendente', erro.message)
  }
}

/**
 * Mensagem nova no chat da obra: so o aviso, sem o texto, para os membros
 * (menos quem escreveu). Como o aviso e sempre o mesmo, quem ja recebeu
 * por uma mensagem anterior dos ultimos 10 minutos nao recebe de novo —
 * cada mensagem avisa todos menos o autor, entao ja recebeu quem nao foi o
 * unico autor delas. So as ANTERIORES contam (id menor): dois envios
 * juntos nao se cancelam.
 *
 * A mensagem com IMAGEM leva a imagem dentro do aviso e vai para todos,
 * sem a janela dos 10 minutos: cada imagem e uma novidade.
 *
 * Com a escuta das respostas de pe (server/respostasTeams.js), o aviso
 * traz "Responder aqui" ao lado de "Abrir a obra": a resposta dada no
 * Teams volta para o chat da obra em nome de quem respondeu.
 */
export async function avisarChat(obraId, autorId, mensagemId = null) {
  try {
    const [obra, membros, anteriores, comImagem, responder] = await Promise.all([
      nomeDaObra(obraId),
      membrosDaObra(obraId),
      mensagemId
        ? query(
            `SELECT DISTINCT usuario_id FROM obra_chat
              WHERE obra_id = $1 AND id < $2 AND enviada_em > now() - interval '10 minutes'`,
            [obraId, mensagemId],
          )
        : { rows: [] },
      mensagemId
        ? query(
            `SELECT arquivo_conteudo FROM obra_chat
              WHERE id = $1 AND arquivo_tipo LIKE 'image/%' AND arquivo_conteudo IS NOT NULL`,
            [mensagemId],
          )
        : { rows: [] },
      garantirEscuta(),
    ])
    const imagem = imagemDoDataUrl(comImagem.rows[0]?.arquivo_conteudo)
    const autores = anteriores.rows.map((l) => String(l.usuario_id))
    const faltam = imagem ? membros : membros.filter((id) => !autores.some((autor) => autor !== String(id)))
    await mandarNoTeams(
      faltam,
      {
        titulo: 'Nova mensagem no chat da obra',
        linhas: [
          imagem
            ? `Chegou uma nova mensagem com imagem no chat da obra **${obra}**.`
            : `Chegou uma nova mensagem no chat da obra **${obra}**.`,
        ],
        imagem,
        link: linkDaObra(obraId),
        rotuloLink: 'Abrir a obra',
        ...(responder
          ? {
              responder: linkResponderNoTeams(marcaDaObra(obraId)),
              rotuloResponder: 'Responder aqui',
              rodape:
                'Para responder no chat da obra, clique em "Responder aqui" ou responda citando esta mensagem: a resposta vai para a obra em seu nome.',
            }
          : {}),
      },
      { exceto: autorId },
    )
  } catch (erro) {
    logger.error('avisos/chat', erro.message)
  }
}

/** A obra avaliada: a nota geral dela e a nova nota de cada membro. */
export async function avisarAvaliacao(obraId) {
  try {
    const [obra, membros, geral] = await Promise.all([
      nomeDaObra(obraId),
      membrosDaObra(obraId),
      query('SELECT nota FROM obra_avaliacao WHERE obra_id = $1', [obraId]),
    ])
    if (membros.length === 0) return
    const { rows } = await query('SELECT usuario_id, media FROM usuario_media WHERE usuario_id = ANY($1::bigint[])', [
      membros,
    ])
    const media = Object.fromEntries(rows.map((l) => [String(l.usuario_id), l.media]))
    await mandarNoTeams(membros, (pessoa) => ({
      titulo: 'Obra avaliada',
      linhas: [
        `A obra **${obra}** foi avaliada.`,
        `Nota geral da obra: **${nota(geral.rows[0]?.nota)}**`,
        `Sua nova nota: **${nota(media[pessoa.id])}**`,
      ],
      link: linkDaObra(obraId),
      rotuloLink: 'Abrir a obra',
    }))
  } catch (erro) {
    logger.error('avisos/avaliacao', erro.message)
  }
}
