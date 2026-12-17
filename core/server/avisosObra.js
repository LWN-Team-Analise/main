/**
 * Os avisos da obra.
 *
 * Quem recebe e quem ESTA na obra: quem marcou check nela e os incluidos
 * em Membros que aceitaram. A excecao e a propria inclusao, que vai para
 * a pessoa incluida (ainda pendente). Por onde cada um recebe e o setor
 * dele que diz, em Gerenciar permissoes > Notificações (avisosSetor.js).
 *
 *   inclusao         "Fulano (cargo) incluiu voce na obra X; aceite
 *                    para fazer parte";
 *   etapa concluida  "A 1a Etapa foi concluida agora pela equipe
 *                    Comercial; entramos na 2a Etapa e as suas tarefas
 *                    sao...", e os parabens a quem terminou todas as
 *                    etapas do setor dele;
 *   cards liberados  a analise do Comercial ja abriu os cards dele e do
 *                    Administrativo na etapa seguinte;
 *   obra concluida   os parabens a todos;
 *   chat             "chegou uma mensagem no chat da obra", no Teams com a
 *                    previa e o "Responder aqui" (server/respostasTeams.js);
 *   avaliacao        a nota geral da obra e a nova nota de cada um.
 *
 * Nada aqui derruba quem chamou: o aviso que falhar fica no log.
 */
import { query } from './db.js'
import { comAsEspecificas } from './sessao.js'
import { descreverObra, registrarAtividade } from './atividade.js'
import { entrouDepois } from './checksDaObra.js'
import { logger } from './logger.js'
import {
  appConfigurado,
  linkDaImagemDoChat,
  linkDoSite,
  linkResponderNoTeams,
  mandarAvisoDoChat,
} from './teams.js'
import { temEmail } from './email.js'
import { whatsappLigado } from './whatsapp.js'
import { garantirEscuta, marcaDaObra } from './respostasTeams.js'
import { avisarPessoas, avisarSetores, nomeDe, quemRecebe } from './avisosSetor.js'
import { CHECK_ANALISE_FATURAMENTO, SETORES_DO_FATURAMENTO } from '../src/domain/regrasCheck.js'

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
    await avisarPessoas('aviso_inclusao_obra', [usuarioId], {
      /* no sino do site a solicitacao ja aparece sozinha, com o Aceitar */
      celular: {
        titulo: 'Inclusão em obra',
        corpo: `${rows[0]?.name ?? 'Alguém'} incluiu você como membro da obra ${obra}. Aceite ou recuse.`,
        url: `/core/app/obras/${obraId}`,
        tag: `parcial-${obraId}`,
      },
      mensagem: {
        titulo: 'Você foi incluído em uma obra',
        linhas: [
          `${quem} incluiu você na obra **${obra}**.`,
          'A inclusão está pendente: aceite para fazer parte da obra.',
        ],
        link: linkDaObra(obraId),
        rotuloLink: 'Abrir a obra',
      },
    })
  } catch (erro) {
    logger.error('avisos/inclusao', erro.message)
  }
}

/** Quem incluiu fica sabendo se a pessoa aceitou ou recusou (com o motivo). */
export async function avisarRespostaDaInclusao({ obraId, usuarioId, quemIncluiuId, aceitou, motivo = null }) {
  try {
    const [obra, nome] = await Promise.all([nomeDaObra(obraId), nomeDe(usuarioId)])
    const titulo = aceitou ? 'Inclusão aceita' : 'Inclusão recusada'
    const frase = (quem, qual) =>
      aceitou ? `${quem} aceitou ser membro da obra ${qual}.` : `${quem} recusou ser membro da obra ${qual}: ${motivo}`
    await avisarPessoas('aviso_inclusao_resposta', [quemIncluiuId], {
      celular: {
        titulo,
        corpo: frase(nome || 'A pessoa', obra),
        url: `/core/app/obras/${obraId}`,
        tag: `parcial-resposta-${obraId}-${usuarioId}`,
      },
      mensagem: {
        titulo,
        linhas: [frase(`**${nome || 'A pessoa'}**`, `**${obra}**`)],
        link: linkDaObra(obraId),
        rotuloLink: 'Abrir a obra',
      },
    })
  } catch (erro) {
    logger.error('avisos/inclusao-resposta', erro.message)
  }
}

/* ------------------------------------------------------------
   Etapa concluida
   ------------------------------------------------------------ */

/*
 * O roteiro DESTA obra, com o que ja foi feito: as mesmas regras da
 * conclusao da obra (routes/dados.js) — a janela de vigencia, os checks
 * proprios, o "Material de gases" que so conta com ensaio de gases e a
 * "Retirada do carro" que so conta com carro reservado. O check que entrou
 * depois da obra (atualizacao 85) nao conta: ele nao segura a etapa.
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

/** "Comercial", "Qualidade + Excelencia": como se escreve um setor (pela chave) e um card. */
async function nomesDosSetores() {
  const { rows } = await query('SELECT chave, nome FROM cargo')
  const setores = Object.fromEntries(rows.map((l) => [l.chave, l.nome]))
  const nomeDoSetor = (chave) => setores[chave] ?? chave
  return { nomeDoSetor, nomeDoCard: (card) => card.titulo || card.setores.map(nomeDoSetor).join(' + ') || 'Card' }
}

/** O que um setor ainda tem para marcar nestes cards, uma linha por card ('' = nada). */
const tarefasDoSetor = (cards, setor, nomeDoCard) =>
  cards
    .map((card) => ({ card, checks: card.checks.filter((k) => k.conta && !k.feitoEm && k.setores.includes(setor)) }))
    .filter((t) => t.checks.length > 0)
    .map((t) => `- ${nomeDoCard(t.card)}: ${t.checks.map((k) => k.titulo).join(', ')}`)
    .join('\n')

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

    const [obra, sobre, membros, { nomeDoSetor, nomeDoCard }] = await Promise.all([
      nomeDaObra(obraId),
      descreverObra(obraId),
      membrosDaObra(obraId),
      nomesDosSetores(),
    ])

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

      const mensagem = (pessoa) => {
        const linhas = [`A **${etapa.nome}** da obra **${obra}** foi concluída agora pela equipe ${equipe}.`]
        if (proxima) {
          linhas.push(`Entramos na **${proxima.nome}**.`)
          /* as tarefas DELA na proxima: os checks do setor dela, card a card */
          const tarefas = tarefasDoSetor(proxima.cards, pessoa.setor, nomeDoCard)
          if (tarefas) linhas.push(`Suas tarefas:\n${tarefas}`)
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
      }
      await avisarPessoas('aviso_etapa_obra', membros, { mensagem })

      /* a etapa de EXECUCAO (a do check "Execução de ensaios") fechou antes
         do ultimo dia previsto: o Administrativo ajusta a hospedagem */
      const ehExecucao = etapa.cards.some((card) => card.checks.some((k) => k.tipo === 'execucao_ensaios'))
      if (ehExecucao) await avisarExecucaoAntesDoPrazo(obraId, obra)
    }
  } catch (erro) {
    logger.error('avisos/etapa', erro.message)
  }
}

/**
 * O Comercial marcou a "Análise para liberar para faturamento": o card dele e
 * o do Administrativo na etapa seguinte ja abriram, sem esperar o resto desta
 * (cardsAdiantados, em src/domain/obras.js). Os membros da obra desses dois
 * setores ficam sabendo das tarefas deles.
 *
 * Nao sai quando a etapa fechou junto (avisarEtapasConcluidas ja contou as
 * tarefas) nem na obra de emergencia, onde tudo nasce aberto. O historico
 * guarda que saiu: e uma vez por obra.
 */
export async function avisarCardsLiberados(obraId, { quemId = null } = {}) {
  try {
    const { rows } = await query(
      `SELECT o.tipo, EXISTS (SELECT 1 FROM atividade a
                                WHERE a.acao = 'obra.cards_liberados' AND a.entidade_tipo = 'obra'
                                  AND a.entidade_id = o.id::text) AS saiu
         FROM obra o WHERE o.id = $1`,
      [obraId],
    )
    if (!rows[0] || rows[0].saiu || rows[0].tipo === 'emergencia') return

    const etapas = await roteiroDaObra(obraId)
    const daAnalise = etapas.findIndex((e) =>
      e.cards.some((c) => c.checks.some((k) => k.tipo === CHECK_ANALISE_FATURAMENTO && k.feitoEm)),
    )
    const proxima = daAnalise < 0 ? null : etapas[daAnalise + 1]
    if (!proxima || etapas.slice(0, daAnalise + 1).every((e) => e.completa)) return
    const liberados = proxima.cards.filter((c) => c.setores.some((s) => SETORES_DO_FATURAMENTO.includes(s)))
    if (liberados.length === 0) return

    const [obra, sobre, membros, { nomeDoCard }] = await Promise.all([
      nomeDaObra(obraId),
      descreverObra(obraId),
      membrosDaObra(obraId),
      nomesDosSetores(),
    ])
    const cards = liberados.map(nomeDoCard).join(' e ')
    await registrarAtividade(quemId, {
      acao: 'obra.cards_liberados',
      categoria: 'obra',
      entidade: ['obra', obraId],
      descricao: `${proxima.nome}: cards liberados pela análise de faturamento`,
      detalhes: { ...sobre, etapa: proxima.nome, setores: cards },
    })

    const { rows: pessoas } = await query('SELECT id, cargo FROM usuario WHERE id = ANY ($1::bigint[])', [membros])
    const comTarefa = pessoas.filter((p) => tarefasDoSetor(liberados, p.cargo, nomeDoCard)).map((p) => String(p.id))
    /* o "Faturar" ainda espera o "Liberado para faturamento" */
    const aberto = (tipo) => liberados.some((c) => c.checks.some((k) => k.tipo === tipo && !k.feitoEm))
    const faturarEspera = aberto('faturar') && aberto('liberado_faturamento')
    await avisarPessoas(
      'aviso_etapa_obra',
      comTarefa,
      {
        mensagem: (pessoa) => ({
          titulo: `${proxima.nome} liberada para você`,
          linhas: [
            `A análise para o faturamento da obra **${obra}** foi feita. A sua parte da **${proxima.nome}** já está liberada, sem esperar o resto da ${etapas[daAnalise].nome}.`,
            `Suas tarefas:\n${tarefasDoSetor(liberados, pessoa.setor, nomeDoCard)}`,
            faturarEspera && liberados.some((c) => c.checks.some((k) => k.tipo === 'faturar' && k.setores.includes(pessoa.setor)))
              ? 'O "Faturar" abre assim que o "Liberado para faturamento" for marcado.'
              : null,
          ],
          link: linkDaObra(obraId),
          rotuloLink: 'Abrir a obra',
        }),
      },
      { exceto: quemId },
    )
  } catch (erro) {
    logger.error('avisos/cards-liberados', erro.message)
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

/* quem recebe e o de sempre (avisarSetores, server/avisosSetor.js): o
   setor com a chave e quem a tem como permissao especifica no Teams, e os
   setores que marcaram o e-mail ou o WhatsApp (atualizacao 73) */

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

    await avisarSetores('aviso_prazo_obra', {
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
      await avisarSetores('aviso_aditivo_obra', {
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
    await avisarSetores('aviso_prazo_obra', {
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

/**
 * A Qualidade aprovou os protocolos: o setor marcado (o Comercial, de
 * fabrica) fica sabendo da tarefa. O e-mail tem modelo proprio e sai de
 * routes/dados.js.
 */
export async function avisarAnaliseDeFaturamento(obraId, { avisoId, quemId }) {
  try {
    const obra = await nomeDaObra(obraId)
    await avisarSetores(
      'aviso_protocolos_aprovados',
      {
        titulo: 'Protocolos aprovados',
        linhas: [
          `A Qualidade aprovou os protocolos da obra **${obra}**.`,
          'Sua tarefa: **Análise para liberar para faturamento**.',
        ],
        link: linkDaObra(obraId),
        rotuloLink: 'Abrir a obra',
      },
      {
        /* no sino o aviso ja aparece, com os da obra: aqui, so o celular */
        celular: {
          titulo: `Protocolos aprovados — ${obra}`,
          corpo: 'Faça a análise para liberar para faturamento.',
          url: `/core/app/obras/${obraId}`,
          tag: `aviso-${avisoId}`,
        },
        canais: ['site', 'teams', 'whatsapp'],
        exceto: quemId,
      },
    )
  } catch (erro) {
    logger.error('avisos/faturamento', erro.message)
  }
}

/* ------------------------------------------------------------
   Obra concluida, chat e avaliacao
   ------------------------------------------------------------ */

/**
 * A obra concluida: os parabens a quem fez parte dela e, a quem esta num
 * setor com `aviso_obra_concluida` (e nao recebeu os parabens naquele
 * canal), o aviso de que ela fechou.
 */
export async function avisarObraConcluida(obraId, { quemId = null } = {}) {
  try {
    const [obra, membros, quem] = await Promise.all([nomeDaObra(obraId), membrosDaObra(obraId), nomeDe(quemId)])
    const parabens = await avisarPessoas('aviso_obra_participou', membros, {
      mensagem: {
        titulo: 'Obra concluída',
        linhas: [`**Parabéns!** A obra **${obra}** foi concluída. Obrigado pela participação.`],
        link: linkDoSite(`/core/app/concluidas/${obraId}`),
        rotuloLink: 'Ver a obra',
      },
    })
    await avisarSetores(
      'aviso_obra_concluida',
      {
        titulo: 'Obra concluída',
        linhas: [`A obra **${obra}** foi concluída${quem ? ` por ${quem}` : ''}.`],
        link: linkDoSite(`/core/app/concluidas/${obraId}`),
        rotuloLink: 'Ver a obra',
      },
      { exceto: quemId, tambemFora: parabens },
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
    /* o setor com a chave, mais as especificas, menos as tiradas (atualizacoes 63 e 74) */
    const ids = await comAsEspecificas(rows.map((l) => l.id), 'editar_avaliacoes')
    if (!ids.length) return
    const obra = await nomeDaObra(obraId)
    await avisarPessoas('aviso_avaliacao_pendente', ids, {
      mensagem: {
        titulo: 'Obra concluída: avalie',
        linhas: [
          `A obra **${obra}** foi concluída.`,
          'O formulário de avaliação já está pronto: dê a nota de cada etapa e o motivo.',
        ],
        link: linkDoSite(`/core/app/avaliacoes?obra=${obraId}`),
        rotuloLink: 'Avaliar a obra',
      },
    })
  } catch (erro) {
    logger.error('avisos/avaliacao-pendente', erro.message)
  }
}

/* ------------------------------------------------------------
   O AVISO DO CHAT DA OBRA NO TEAMS (atualizacao 70), no e-mail e no
   WhatsApp (o celular toca na hora: server/chatObra.js)

   A mensagem nova no chat da obra nao avisa na hora: o aviso espera 5
   minutos pelas proximas mensagens (chat_aviso_pendente: uma linha por
   obra, contando da PRIMEIRA mensagem ainda nao avisada — nunca espera
   mais que isso). Vencida a espera, cada membro (menos quem so escreveu)
   recebe o aviso com a PREVIA das mensagens: um cartao desenhado como o
   print do chat (cartaoDoChat), com quem escreveu, a hora, o texto e as
   imagens.

   Mais mensagens depois do aviso: se ele ainda e o ULTIMO aviso que a
   conta mandou para a pessoa, ele e EDITADO — o cartao antigo sai e entra
   um com as mensagens dele mais as novas. Se outro aviso saiu depois, vai
   um aviso novo, so com as novas (server/teams.js, mandarAvisoDoChat). No
   e-mail e no WhatsApp nao ha o que editar: cada leva e um aviso, com o
   texto das mensagens.

   QUEM DISPARA: na Vercel nao ha processo esperando 5 minutos, entao o
   aviso vencido sai no primeiro pedido que confere a fila
   (processarAvisosDoChat): a presenca que toda tela aberta manda a cada
   minuto (routes/presenca.js), o cron diario do Teams e, no servidor do
   NAS, um relogio de 1 minuto (servidor.js). A fila e tomada com DELETE
   ... RETURNING: dois servidores conferindo juntos nao avisam duas vezes.
   ------------------------------------------------------------ */

/* a espera pelas proximas mensagens */
const ESPERA_DO_CHAT = '5 minutes'
/* a mesma instancia confere a fila no maximo a cada tanto */
const CONFERIR_A_CADA = 20_000
/* o cartao mostra as ultimas mensagens da conversa, com o texto cortado */
const PREVIA_MAXIMA = 6
const TEXTO_MAXIMO = 500
/* as mensagens que o servidor le de uma vez para montar as previas */
const LEITURA_MAXIMA = 300

/**
 * Mensagem nova no chat da obra: entra na fila do aviso (a obra que ja
 * esta esperando nao recomeca a contar). Sem a atualizacao 70, o aviso sai
 * na hora, como antes.
 */
export async function agendarAvisoDoChat(obraId, mensagemId) {
  if (!appConfigurado() && !temEmail() && !whatsappLigado()) return
  try {
    await query(
      `INSERT INTO chat_aviso_pendente (obra_id, primeira_id) VALUES ($1, $2)
       ON CONFLICT (obra_id) DO NOTHING`,
      [obraId, mensagemId],
    )
  } catch (erro) {
    if (erro.code === '42P01') return avisarLoteDoChat(obraId, mensagemId)
    logger.error('avisos/chat', erro.message)
  }
}

let ultimaConferencia = 0

/**
 * Manda os avisos do chat que ja esperaram os 5 minutos. `forcar` ignora
 * o intervalo entre conferencias (o cron, o relogio do NAS). Devolve
 * quantas obras avisou.
 */
export async function processarAvisosDoChat({ forcar = false } = {}) {
  if (!forcar && Date.now() - ultimaConferencia < CONFERIR_A_CADA) return 0
  ultimaConferencia = Date.now()
  let vencidos
  try {
    ;({ rows: vencidos } = await query(
      `DELETE FROM chat_aviso_pendente WHERE desde <= now() - interval '${ESPERA_DO_CHAT}'
       RETURNING obra_id, primeira_id`,
    ))
  } catch (erro) {
    if (erro.code !== '42P01') logger.error('avisos/chat-fila', erro.message)
    return 0
  }
  for (const v of vencidos) await avisarLoteDoChat(String(v.obra_id), String(v.primeira_id))
  return vencidos.length
}

/* "14:32" (hoje) ou "09/12 14:32", na hora de Brasilia */
const HORA = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })
const DIA = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' })
export function horaDaMensagem(quando, agora = new Date()) {
  const data = new Date(quando)
  if (Number.isNaN(data.getTime())) return ''
  const hora = HORA.format(data)
  return DIA.format(data) === DIA.format(agora) ? hora : `${DIA.format(data)} ${hora}`
}

const cortar = (texto) => {
  const limpo = String(texto ?? '').trim()
  return limpo.length > TEXTO_MAXIMO ? `${limpo.slice(0, TEXTO_MAXIMO - 1).trimEnd()}…` : limpo
}

/** "Fulano", "Fulano e Ciclano", "Fulano, Ciclano e Beltrano". */
export function listaDeNomes(nomes) {
  const unicos = [...new Set(nomes.filter(Boolean))]
  if (unicos.length <= 1) return unicos[0] ?? ''
  return `${unicos.slice(0, -1).join(', ')} e ${unicos[unicos.length - 1]}`
}

/**
 * O cartao da previa (Adaptive Card): o print da conversa — as mensagens
 * seguidas da mesma pessoa num balao so, com o nome e a hora em cima. O
 * texto vai em TextRun (sem markdown: o que a pessoa escreveu aparece como
 * ela escreveu). `linkDaImagem(id)` e o endereco da imagem de uma mensagem.
 */
export function cartaoDoChat({ obra, mensagens, linkDaImagem, agora = new Date() }) {
  const mostradas = mensagens.slice(-PREVIA_MAXIMA)
  const escondidas = mensagens.length - mostradas.length
  const grupos = []
  for (const m of mostradas) {
    const anterior = grupos[grupos.length - 1]
    if (anterior && anterior.autorId === String(m.usuario_id ?? '')) anterior.itens.push(m)
    else grupos.push({ autorId: String(m.usuario_id ?? ''), autor: m.autor_nome, hora: m.enviada_em, itens: [m] })
  }
  const linhaDeTexto = (texto, extra = {}) => ({
    type: 'RichTextBlock',
    spacing: 'Small',
    inlines: [{ type: 'TextRun', text: texto, ...extra }],
  })
  const conteudo = (m) => {
    const itens = []
    if (m.imagem) itens.push({ type: 'Image', url: linkDaImagem(m.id), altText: m.arquivo_nome || 'Imagem', size: 'Auto', spacing: 'Small' })
    else if (m.arquivo_nome) itens.push(linhaDeTexto(`📎 ${m.arquivo_nome}`, { isSubtle: true }))
    if (m.texto) itens.push(linhaDeTexto(cortar(m.texto)))
    return itens
  }
  return {
    $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
    type: 'AdaptiveCard',
    version: '1.4',
    body: [
      linhaDeTexto(`Chat da obra ${obra}`, { weight: 'Bolder', size: 'Small', isSubtle: true }),
      ...(escondidas > 0
        ? [linhaDeTexto(`+ ${escondidas} mensage${escondidas === 1 ? 'm anterior' : 'ns anteriores'}`, { isSubtle: true, size: 'Small' })]
        : []),
      ...grupos.map((g) => ({
        type: 'Container',
        style: 'emphasis',
        spacing: 'Small',
        items: [
          {
            type: 'RichTextBlock',
            inlines: [
              { type: 'TextRun', text: g.autor || 'Alguém', weight: 'Bolder', size: 'Small' },
              { type: 'TextRun', text: `   ${horaDaMensagem(g.hora, agora)}`, isSubtle: true, size: 'Small' },
            ],
          },
          ...g.itens.flatMap(conteudo),
        ],
      })),
    ],
  }
}

/**
 * O que cada pessoa recebe de uma leva de mensagens da obra. `mensagens`
 * sao as do chat (as mais antigas primeiro, sem as apagadas); `primeiraId`,
 * a primeira da leva. Com `anterior` (o aviso que vai ser editado), a
 * previa vai do comeco dele ate a ultima mensagem; sem ele, so a leva. So
 * vai algo se ha mensagem NOVA de outra pessoa.
 */
export function avisoDaLeva({ pessoa, anterior, mensagens, primeiraId, obra, obraId, linkDaImagem, extras = {}, agora }) {
  const de = Number(anterior ? anterior.de : primeiraId)
  const novasDepois = anterior ? Number(anterior.ate) : Number(primeiraId) - 1
  const faixa = mensagens.filter((m) => Number(m.id) >= de)
  const dosOutros = faixa.filter((m) => String(m.usuario_id ?? '') !== String(pessoa.id))
  if (!dosOutros.some((m) => Number(m.id) > novasDepois)) return null
  const ate = Math.max(...faixa.map((m) => Number(m.id)))
  const autores = listaDeNomes(dosOutros.map((m) => m.autor_nome))
  const uma = dosOutros.length === 1
  return {
    de,
    ate,
    mensagem: {
      titulo: uma ? 'Nova mensagem no chat da obra' : 'Novas mensagens no chat da obra',
      linhas: [
        uma
          ? `**${autores}** escreveu no chat da obra **${obra}**.`
          : `${dosOutros.length} mensagens de **${autores}** no chat da obra **${obra}**.`,
      ],
      /* o id muda a cada versao: na edicao, o cartao antigo sai e o novo entra */
      cartao: { id: `previa-${obraId}-${ate}`, conteudo: cartaoDoChat({ obra, mensagens: faixa, linkDaImagem, agora }) },
      ...extras,
    },
  }
}

/* a leva vencida: monta e manda (ou edita) o aviso de cada membro */
async function avisarLoteDoChat(obraId, primeiraId) {
  try {
    const [obra, membros, responder, lidas] = await Promise.all([
      nomeDaObra(obraId),
      membrosDaObra(obraId),
      garantirEscuta(),
      /* da mensagem mais antiga que um aviso editavel desta obra mostra (ou
         da primeira da leva) ate agora; as apagadas nao entram */
      query(
        `SELECT id, usuario_id, autor_nome, texto, arquivo_nome,
                (arquivo_tipo LIKE 'image/%' AND arquivo_conteudo IS NOT NULL) AS imagem, enviada_em
           FROM obra_chat
          WHERE obra_id = $1 AND apagada_em IS NULL
            AND id >= least($2::bigint, coalesce((SELECT min(chat_de) FROM teams_ultimo_aviso WHERE obra_id = $1), $2::bigint))
          ORDER BY id DESC
          LIMIT ${LEITURA_MAXIMA}`,
        [obraId, primeiraId],
      ).catch((erro) => {
        /* sem a atualizacao 70 (o caminho de saida na hora): so a leva */
        if (erro.code !== '42P01') throw erro
        return query(
          `SELECT id, usuario_id, autor_nome, texto, arquivo_nome,
                  (arquivo_tipo LIKE 'image/%' AND arquivo_conteudo IS NOT NULL) AS imagem, enviada_em
             FROM obra_chat WHERE obra_id = $1 AND apagada_em IS NULL AND id >= $2
            ORDER BY id DESC LIMIT ${LEITURA_MAXIMA}`,
          [obraId, primeiraId],
        )
      }),
    ])
    const mensagens = lidas.rows.reverse()
    if (mensagens.length === 0 || membros.length === 0) return
    const extras = {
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
    }
    const agora = new Date()
    const leva = { mensagens, primeiraId, obra, obraId, linkDaImagem: linkDaImagemDoChat, extras, agora }
    const { teams } = await quemRecebe('aviso_chat_obra', membros)
    await mandarAvisoDoChat(
      teams.map((p) => p.id),
      obraId,
      (pessoa, anterior) => avisoDaLeva({ ...leva, pessoa, anterior }),
    )
    await avisarPessoas('aviso_chat_obra', membros, {
      mensagem: (pessoa) => {
        const dela = avisoDaLeva({ ...leva, pessoa, anterior: null })?.mensagem
        if (!dela) return null
        const falas = mensagens
          .filter((m) => Number(m.id) >= Number(primeiraId) && String(m.usuario_id ?? '') !== String(pessoa.id))
          .slice(-PREVIA_MAXIMA)
          .map((m) => `${m.autor_nome || 'Alguém'}: ${cortar(m.texto) || m.arquivo_nome || 'enviou um arquivo'}`)
        return { titulo: dela.titulo, linhas: [...dela.linhas, ...falas], link: extras.link, rotuloLink: extras.rotuloLink }
      },
      canais: ['email', 'whatsapp'],
    })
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
    const mensagem = (pessoa) => ({
      titulo: 'Obra avaliada',
      linhas: [
        `A obra **${obra}** foi avaliada.`,
        `Nota geral da obra: **${nota(geral.rows[0]?.nota)}**`,
        `Sua nova nota: **${nota(media[pessoa.id])}**`,
      ],
      link: linkDaObra(obraId),
      rotuloLink: 'Abrir a obra',
    })
    await avisarPessoas('aviso_obra_avaliada', membros, { mensagem })
  } catch (erro) {
    logger.error('avisos/avaliacao', erro.message)
  }
}
