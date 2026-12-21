import crypto from 'node:crypto'
import { Router } from 'express'
import { emTransacao, query } from '../db.js'
import { cargoPode, exige, exigeSessao, meuCargo, tratar } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { estadoDoTeams, podeGravar, sincronizarAgora, sincronizarSeVelho } from '../turnosTeams.js'
import {
  cronogramaNoTeams,
  editarNoTeams,
  enviarPendentes,
  excluirGrupoNoTeams,
  excluirNoTeams,
  lerParaMudar,
  recusadosPeloTeams,
} from '../turnosParaTeams.js'
import { garantirEscuta } from '../respostasTeams.js'
import { processarAvisosDoChat } from '../avisosObra.js'
import {
  ANOTACAO_MAXIMA,
  CORES,
  COR_DA_OBRA,
  DIAS_MAXIMOS,
  SUBTITULO_MAXIMO,
  TIPOS,
  TIPO_PADRAO,
  TITULO_MAXIMO,
  corHex,
  corValida,
  dataValida,
  diasEntre,
  lerHora,
  somarDias,
} from '../../src/domain/turnos.js'

/* ============================================================
   TURNOS — /api/turnos (atualizacao 31)

     GET    /?de=&ate=             os cronogramas (com as pessoas), os
                                   turnos do periodo e as anotacoes
     POST   /                      cria um turno (nasce sem compartilhar)
     POST   /colar                 cola os turnos copiados num dia de uma
                                   pessoa (ou dos turnos abertos)
     POST   /copiar-agenda         copia a agenda do periodo anterior para
                                   o atual
     POST   /compartilhar          compartilha com a equipe os escolhidos
                                   (ou todos os do periodo)
     PUT    /:id                   edita
     DELETE /:id                   apaga
     PUT    /anotacoes/:dia        a "Anotacao do dia" (vazia apaga)
     POST   /cronogramas           cria um cronograma
     PUT    /cronogramas/:id       renomeia e/ou troca as pessoas
     PUT    /cronogramas/:id/ordem { membros: [ids] } — a ordem das pessoas
                                   no cronograma (arrastar na tela)
     DELETE /cronogramas/:id       apaga (com os turnos dele)

   Os turnos que vem das OBRAS nao moram aqui: sao lidos das proprias
   obras a cada GET, e mudam por la — assim nao ha duas copias para
   ficarem diferentes:

     o check com horario   cada pessoa de cada data (o ponto de
                           encontro), na linha da pessoa;
     a execucao            os dias da execucao de cada obra (com o
                           carro reservado), na secao "Obras";
     os prazos             os checks com prazo ainda nao feitos, no dia
                           do prazo, na secao "Obras".

   Quem pode: ver_turnos ve; editar_turnos cria e muda turnos,
   anotacoes e cronogramas; ordenar_turnos arrasta as pessoas para a
   ordem de cada cronograma (atualizacao 54).

   COMPARTILHAR (atualizacao 32), como no Teams: o turno criado, colado
   ou copiado da agenda anterior nasce como RASCUNHO — quem edita ve (em
   italico, com o asterisco), a equipe nao. Ele passa a valer para todos
   no "Compartilhar com a equipe". Editar um turno ja compartilhado nao o
   tira da equipe.

   OS TURNOS DO TEAMS (atualizacao 59, parte 8), nos dois sentidos. De la
   para ca (server/turnosTeams.js): o GET sincroniza o periodo com o app
   Turnos do Teams antes de ler. Daqui para la (server/turnosParaTeams.js):
   compartilhar cria la, e editar ou excluir muda primeiro la — se o Teams
   recusar, nada muda aqui. O turno que esta nos dois tem `teams_id` e chega
   com origem 'teams'. Enquanto o aplicativo da Microsoft nao tem a permissao
   de gravar, ele e so de leitura aqui (409). Mais duas rotas:
     POST   /teams/sincronizar     { de, ate } — o "Atualizar do Teams"
     GET    /teams/cron            o cron da Vercel (CRON_SECRET): as
                                   proximas semanas, uma vez por dia
   ============================================================ */

const router = Router()

const VER = 'ver_turnos'
const EDITAR = 'editar_turnos'
const ORDENAR = 'ordenar_turnos'

const texto = (valor) => String(valor ?? '').trim()
const idValido = (valor) => /^\d{1,15}$/.test(String(valor ?? ''))
/* o periodo de uma leitura: as duas semanas da tela, com folga */
const PERIODO_MAXIMO = 62
/* execucao sem os dias escolhidos (periodo corrido de antes da
   atualizacao 20): no maximo isto de dias */
const DIAS_CORRIDOS_MAXIMOS = 120

/** Tabela ou coluna que ainda nao existe (atualizacao nao rodada) vale como vazia. */
const vazioSeFaltar = (erro) => {
  if (erro.code === '42P01' || erro.code === '42703') return { rows: [] }
  throw erro
}

/** ['2026-10-06', '2026-10-07', '2026-10-09'] -> [['2026-10-06', '2026-10-07'], ['2026-10-09', '2026-10-09']] */
function trechos(dias) {
  const lista = []
  for (const dia of dias) {
    const ultimo = lista.at(-1)
    if (ultimo && somarDias(ultimo[1], 1) === dia) ultimo[1] = dia
    else lista.push([dia, dia])
  }
  return lista
}

function falhou(erro, res, onde) {
  if (erro.code === '42P01' || erro.code === '42703') {
    return res.status(503).json({
      erro: 'O banco ainda não está atualizado para os Turnos (atualizações 31, 32 e 58 em core/db). Rode npm run db:atualizar e suba a API de novo.',
    })
  }
  if (erro.code === '23505') return res.status(409).json({ erro: 'Já existe um cronograma com esse nome.', campo: 'nome' })
  if (erro.code === '23503') return res.status(400).json({ erro: 'A pessoa, a obra ou o cronograma não existe mais.' })
  return tratar(erro, res, onde)
}

function paraTurno(l) {
  return {
    id: String(l.id),
    /* o que veio do Teams (atualizacao 59) muda la, nao aqui */
    origem: l.do_teams ? 'teams' : 'manual',
    cronogramaId: String(l.cronograma_id),
    usuarioId: l.usuario_id === null ? null : String(l.usuario_id),
    dataInicio: l.data_inicio,
    dataFim: l.data_fim,
    horaInicio: l.hora_inicio ?? null,
    horaFim: l.hora_fim ?? null,
    titulo: l.titulo,
    subtitulo: l.subtitulo ?? '',
    cor: l.cor,
    /* turno, ferias, atestado, folga ou nao_operacional (atualizacao 58) */
    tipo: l.tipo || TIPO_PADRAO,
    obraId: l.obra_id === null ? null : String(l.obra_id),
    checkId: l.check_id === null ? null : String(l.check_id),
    /* false = rascunho: so quem edita os turnos ve */
    compartilhado: l.compartilhado !== false,
  }
}

const SELECT_TURNO = `
  SELECT t.id, t.cronograma_id, t.usuario_id,
         to_char(t.data_inicio, 'YYYY-MM-DD') AS data_inicio, to_char(t.data_fim, 'YYYY-MM-DD') AS data_fim,
         to_char(t.hora_inicio, 'HH24:MI') AS hora_inicio, to_char(t.hora_fim, 'HH24:MI') AS hora_fim,
         t.titulo, t.subtitulo, t.cor, t.obra_id, t.check_id, t.compartilhado,
         -- o tipo (atualizacao 58) lido sem depender da coluna: sem ela, todo turno e de trabalho
         coalesce(to_jsonb(t) ->> 'tipo', 'turno') AS tipo,
         -- veio do Teams (atualizacao 59), lido sem depender da coluna
         (to_jsonb(t) ->> 'teams_id') IS NOT NULL AS do_teams
    FROM turno t`

/* ---------------- leitura ---------------- */

/* ---------------- a ordem das pessoas em cada cronograma ----------------

   Quem tem `ordenar_turnos` arrasta as pessoas na tela para a ordem que
   quiser. A ordem
   fica em `configuracao` (uma linha por cronograma, chave
   "turnos_ordem:<id>", a lista dos ids em JSON), e nao numa coluna nova:
   assim ela nao depende de atualizacao no banco. Quem nao esta na lista
   (entrou no cronograma depois) vem no fim, em ordem alfabetica; quem saiu
   do cronograma e ignorado. */
const chaveDaOrdem = (cronogramaId) => `turnos_ordem:${cronogramaId}`

async function ordensGuardadas() {
  try {
    const { rows } = await query("SELECT chave, valor FROM configuracao WHERE chave LIKE 'turnos_ordem:%'")
    const ordens = {}
    for (const l of rows) {
      try {
        const lista = JSON.parse(l.valor)
        if (Array.isArray(lista)) ordens[l.chave.slice('turnos_ordem:'.length)] = lista.map(String)
      } catch {
        /* valor estragado: fica a ordem alfabetica */
      }
    }
    return ordens
  } catch (erro) {
    if (erro.code === '42P01') return {}
    throw erro
  }
}

/** Os membros (ja em ordem alfabetica) na ordem guardada; os de fora dela, no fim. */
function naOrdem(membros, guardada) {
  if (!guardada?.length) return membros
  const presentes = new Set(membros)
  const primeiro = guardada.filter((id) => presentes.has(id))
  const ja = new Set(primeiro)
  return [...primeiro, ...membros.filter((id) => !ja.has(id))]
}

router.get('/', exigeSessao, exige(VER), async (req, res) => {
  /* o rascunho (ainda nao compartilhado) so aparece para quem edita */
  let edita = false
  try {
    edita = cargoPode(await meuCargo(req.dono.sub), EDITAR)
  } catch (erro) {
    return falhou(erro, res, 'turnos/ler')
  }
  const de = texto(req.query.de)
  const ate = texto(req.query.ate)
  if (!dataValida(de) || !dataValida(ate) || ate < de) return res.status(400).json({ erro: 'Período inválido.' })
  if (diasEntre(de, ate) > PERIODO_MAXIMO) return res.status(400).json({ erro: 'Período longo demais.' })
  /* o periodo da tela vem do Teams antes de ser lido (nunca derruba a leitura) */
  const teams = await sincronizarSeVelho(de, ate).catch(() => ({ configurada: true, erro: 'Não foi possível falar com o Teams.' }))
  try {
    const [cronogramas, membros, turnos, daObra, anotacoes, execucoes, reservas, prazos, ordens] = await Promise.all([
      query('SELECT id, nome, ordem FROM cronograma ORDER BY ordem, id'),
      query(
        `SELECT m.cronograma_id, m.usuario_id
           FROM cronograma_membro m
           JOIN usuario u ON u.id = m.usuario_id AND coalesce(u.ativo, true)
          ORDER BY lower(u.name)`,
      ),
      query(
        `${SELECT_TURNO}
          WHERE t.data_inicio <= $2 AND t.data_fim >= $1
            AND (t.compartilhado OR $3)
          ORDER BY t.data_inicio, t.hora_inicio NULLS FIRST, t.id`,
        [de, ate, edita],
      ),
      /* o check com horario das obras: cada pessoa de cada data — e de
         cada ponto de encontro da data (o grupo, atualizacao 60) */
      query(
        `SELECT h.obra_id, h.check_id, to_char(h.dia, 'YYYY-MM-DD') AS dia, to_char(h.hora, 'HH24:MI') AS hora,
                COALESCE((to_jsonb(h) ->> 'grupo')::int, 0) AS grupo,
                m.usuario_id, o.proposta, cl.nome AS cliente, ck.titulo AS check_titulo
           FROM obra_horario h
           JOIN obra_horario_membro m
             ON m.obra_id = h.obra_id AND m.check_id = h.check_id AND m.dia = h.dia
            AND COALESCE((to_jsonb(m) ->> 'grupo')::int, 0) = COALESCE((to_jsonb(h) ->> 'grupo')::int, 0)
           JOIN obra o                ON o.id = h.obra_id
           LEFT JOIN cliente cl       ON cl.id = o.cliente_id
           JOIN etapa_check ck        ON ck.id = h.check_id
          WHERE h.dia BETWEEN $1 AND $2
          ORDER BY h.dia, h.hora, grupo`,
        [de, ate],
      ),
      query(
        `SELECT to_char(dia, 'YYYY-MM-DD') AS dia, texto FROM turno_anotacao WHERE dia BETWEEN $1 AND $2`,
        [de, ate],
      ),
      /* a execucao das obras que cai no periodo (atualizacoes 15 e 20) */
      query(
        `SELECT o.id, o.proposta, o.tipo, cl.nome AS cliente,
                to_char(o.execucao_inicio, 'YYYY-MM-DD') AS inicio,
                to_char(o.execucao_prazo, 'YYYY-MM-DD') AS prazo,
                to_char(o.data_inicio, 'YYYY-MM-DD') AS data_inicio,
                ARRAY(SELECT to_char(d, 'YYYY-MM-DD') FROM unnest(coalesce(o.execucao_dias, '{}'::date[])) d ORDER BY d) AS dias
           FROM obra o
           LEFT JOIN cliente cl ON cl.id = o.cliente_id
          WHERE o.execucao_prazo IS NOT NULL
            AND o.execucao_prazo >= $1
            AND coalesce(o.execucao_inicio, o.data_inicio, o.execucao_prazo) <= $2`,
        [de, ate],
      ).catch(vazioSeFaltar),
      /* o carro reservado de cada obra (atualizacao 23) */
      query(
        `SELECT r.obra_id, v.nome AS veiculo
           FROM obra_reserva_veiculo r JOIN veiculo v ON v.id = r.veiculo_id`,
      ).catch(vazioSeFaltar),
      /* os checks com prazo no periodo que ainda nao foram feitos (atualizacao 13) */
      query(
        `SELECT p.obra_id, p.check_id, to_char(p.prazo, 'YYYY-MM-DD') AS prazo, ck.titulo,
                o.proposta, cl.nome AS cliente
           FROM obra_prazo_check p
           JOIN etapa_check ck  ON ck.id = p.check_id
           JOIN obra o          ON o.id = p.obra_id AND o.concluida_em IS NULL
           LEFT JOIN cliente cl ON cl.id = o.cliente_id
          WHERE p.prazo BETWEEN $1 AND $2
            AND NOT EXISTS (SELECT 1 FROM obra_check oc WHERE oc.obra_id = p.obra_id AND oc.check_id = p.check_id)
          ORDER BY p.prazo`,
        [de, ate],
      ).catch(vazioSeFaltar),
      ordensGuardadas(),
    ])

    /* a execucao de cada obra, em trechos de dias seguidos */
    const carroDa = Object.fromEntries(reservas.rows.map((l) => [l.obra_id, l.veiculo]))
    const execucao = execucoes.rows.flatMap((l) => {
      let dias = l.dias ?? []
      if (dias.length === 0) {
        const comeco = l.inicio ?? l.data_inicio ?? l.prazo
        const total = comeco > l.prazo ? 0 : Math.min(diasEntre(comeco, l.prazo), DIAS_CORRIDOS_MAXIMOS)
        dias = Array.from({ length: total + 1 }, (_, i) => somarDias(comeco > l.prazo ? l.prazo : comeco, i))
      }
      const nome = [l.cliente, l.proposta].filter(Boolean).join(' - ') || 'Obra'
      return trechos(dias.filter((d) => d >= de && d <= ate)).map(([ini, fim]) => ({
        id: `exec-${l.id}-${ini}`,
        origem: 'execucao',
        linha: 'execucao',
        cronogramaId: null,
        usuarioId: null,
        dataInicio: ini,
        dataFim: fim,
        horaInicio: null,
        horaFim: null,
        titulo: l.cliente || l.proposta || 'Obra',
        subtitulo: ['Execução', l.proposta, carroDa[l.id]].filter(Boolean).join(' · '),
        cor: l.tipo === 'emergencia' ? 'vermelho' : 'verde',
        obraId: String(l.id),
        checkId: null,
        obraNome: nome,
        veiculo: carroDa[l.id] ?? null,
      }))
    })

    const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
    const prazosDeTarefas = prazos.rows.map((l) => ({
      id: `prazo-${l.obra_id}-${l.check_id}`,
      origem: 'prazo',
      linha: 'prazo',
      cronogramaId: null,
      usuarioId: null,
      dataInicio: l.prazo,
      dataFim: l.prazo,
      horaInicio: null,
      horaFim: null,
      titulo: l.titulo,
      subtitulo: [l.cliente, l.proposta].filter(Boolean).join(' - '),
      /* vencido em vermelho; o que ainda vem, em laranja */
      cor: l.prazo < hoje ? 'vermelho' : 'laranja',
      obraId: String(l.obra_id),
      checkId: String(l.check_id),
      obraNome: [l.cliente, l.proposta].filter(Boolean).join(' - ') || 'Obra',
    }))

    const pessoasDo = {}
    membros.rows.forEach((l) => (pessoasDo[l.cronograma_id] ??= []).push(String(l.usuario_id)))

    /* Quem SAIU da equipe (excluido) continua na grade so com os turnos que
       ja tinha no periodo: e o historico. Vem no fim do cronograma, por
       nome; a tela mostra a linha sem deixar lancar turno novo. */
    const saiuDo = {}
    const semLinha = [
      ...new Set(
        turnos.rows
          .filter((t) => t.usuario_id !== null && !(pessoasDo[t.cronograma_id] ?? []).includes(String(t.usuario_id)))
          .map((t) => String(t.usuario_id)),
      ),
    ]
    if (semLinha.length > 0) {
      const { rows: sairam } = await query(
        'SELECT id, name FROM usuario WHERE id = ANY($1::bigint[]) AND NOT coalesce(ativo, true) ORDER BY lower(name)',
        [semLinha],
      )
      const ordemDoNome = new Map(sairam.map((l, i) => [String(l.id), i]))
      turnos.rows.forEach((t) => {
        const quem = String(t.usuario_id)
        if (!ordemDoNome.has(quem)) return
        const lista = (saiuDo[t.cronograma_id] ??= [])
        if (!lista.includes(quem)) lista.push(quem)
      })
      Object.values(saiuDo).forEach((lista) => lista.sort((a, b) => ordemDoNome.get(a) - ordemDoNome.get(b)))
    }

    return res.json({
      /* o que o Teams nao aceitou so interessa a quem edita */
      teams: edita && teams.grava ? { ...teams, recusados: recusadosPeloTeams() } : teams,
      cronogramas: cronogramas.rows.map((c) => ({
        id: String(c.id),
        nome: c.nome,
        ordem: c.ordem,
        membros: [...naOrdem(pessoasDo[c.id] ?? [], ordens[String(c.id)]), ...(saiuDo[c.id] ?? [])],
      })),
      turnos: [
        ...turnos.rows.map(paraTurno),
        ...daObra.rows.map((l) => ({
          id: `obra-${l.obra_id}-${l.check_id}-${l.dia}-${l.grupo}-${l.usuario_id}`,
          origem: 'obra',
          /* sem cronograma: aparece na linha da pessoa em todo cronograma dela */
          cronogramaId: null,
          usuarioId: String(l.usuario_id),
          dataInicio: l.dia,
          dataFim: l.dia,
          horaInicio: l.hora,
          horaFim: null,
          titulo: l.cliente || l.proposta || 'Obra',
          subtitulo: [l.proposta, l.check_titulo].filter(Boolean).join(' · '),
          cor: COR_DA_OBRA,
          obraId: String(l.obra_id),
          checkId: String(l.check_id),
        })),
      ],
      anotacoes: Object.fromEntries(anotacoes.rows.map((l) => [l.dia, l.texto])),
      /* as tarefas das obras que nao tem pessoa: a secao "Obras" da grade */
      obras: [...execucao, ...prazosDeTarefas],
    })
  } catch (erro) {
    return falhou(erro, res, 'turnos/ler')
  }
})

/* ---------------- os turnos ---------------- */

/** Le e confere o turno do corpo. Devolve { erro, campo } ou { campos } (colunas). */
async function lerTurno(corpo) {
  const cronogramaId = texto(corpo?.cronogramaId)
  if (!idValido(cronogramaId)) return { erro: 'Escolha o cronograma.', campo: 'cronogramaId' }
  const { rows: cr } = await query('SELECT id FROM cronograma WHERE id = $1', [cronogramaId])
  if (!cr[0]) return { erro: 'Esse cronograma não existe mais.', campo: 'cronogramaId' }

  /* sem pessoa = turno aberto */
  const usuarioId = texto(corpo?.usuarioId) || null
  if (usuarioId) {
    if (!idValido(usuarioId)) return { erro: 'Pessoa inválida.', campo: 'usuarioId' }
    const { rows } = await query(
      'SELECT 1 FROM cronograma_membro WHERE cronograma_id = $1 AND usuario_id = $2',
      [cronogramaId, usuarioId],
    )
    if (!rows[0]) return { erro: 'Essa pessoa não está neste cronograma.', campo: 'usuarioId' }
  }

  const titulo = texto(corpo?.titulo)
  if (!titulo) return { erro: 'Dê um título ao turno.', campo: 'titulo' }
  if (titulo.length > TITULO_MAXIMO) return { erro: `O título passa de ${TITULO_MAXIMO} letras.`, campo: 'titulo' }
  const subtitulo = texto(corpo?.subtitulo)
  if (subtitulo.length > SUBTITULO_MAXIMO) {
    return { erro: `A observação passa de ${SUBTITULO_MAXIMO} letras.`, campo: 'subtitulo' }
  }

  /* uma das amostras (o id) ou uma cor propria em #RRGGBB */
  const corBruta = texto(corpo?.cor) || COR_DA_OBRA
  if (!corValida(corBruta)) return { erro: 'Cor desconhecida: escolha uma amostra ou um #RRGGBB.', campo: 'cor' }
  const cor = corHex(corBruta) ?? corBruta

  /* o tipo: o turno de trabalho, ou uma ausencia (ferias, atestado, folga,
     dia nao operacional), que e sempre o dia inteiro, sem obra nem tarefa */
  const tipo = texto(corpo?.tipo) || TIPO_PADRAO
  if (!TIPOS.some((t) => t.id === tipo)) return { erro: 'Tipo de turno desconhecido.', campo: 'tipo' }
  const ausencia = tipo !== TIPO_PADRAO

  const dataInicio = texto(corpo?.dataInicio)
  const dataFim = texto(corpo?.dataFim) || dataInicio
  if (!dataValida(dataInicio)) return { erro: 'Informe a data de início.', campo: 'dataInicio' }
  if (!dataValida(dataFim)) return { erro: 'Informe a data de fim.', campo: 'dataFim' }
  if (dataFim < dataInicio) return { erro: 'O fim não pode ser antes do início.', campo: 'dataFim' }
  if (diasEntre(dataInicio, dataFim) >= DIAS_MAXIMOS) {
    return { erro: 'Um turno cobre no máximo um ano.', campo: 'dataFim' }
  }

  /* os dois horarios, ou nenhum (o dia inteiro — e sempre, na ausencia) */
  const horaInicio = !ausencia && texto(corpo?.horaInicio) ? lerHora(corpo.horaInicio) : null
  const horaFim = !ausencia && texto(corpo?.horaFim) ? lerHora(corpo.horaFim) : null
  if (!ausencia && texto(corpo?.horaInicio) && !horaInicio) return { erro: 'Horário de início inválido.', campo: 'horaInicio' }
  if (!ausencia && texto(corpo?.horaFim) && !horaFim) return { erro: 'Horário de fim inválido.', campo: 'horaFim' }
  if (Boolean(horaInicio) !== Boolean(horaFim)) {
    return { erro: 'Informe o início e o fim — ou marque o dia inteiro.', campo: horaInicio ? 'horaFim' : 'horaInicio' }
  }

  /* a tarefa da obra, quando o turno veio de uma (a ausencia nao tem) */
  const obraId = ausencia ? null : texto(corpo?.obraId) || null
  const checkId = ausencia ? null : texto(corpo?.checkId) || null
  if (obraId) {
    if (!idValido(obraId)) return { erro: 'Obra inválida.', campo: 'obraId' }
    const { rows } = await query('SELECT id FROM obra WHERE id = $1', [obraId])
    if (!rows[0]) return { erro: 'Essa obra não existe mais.', campo: 'obraId' }
  }
  if (checkId && (!obraId || !idValido(checkId))) return { erro: 'Tarefa inválida.', campo: 'checkId' }

  return {
    campos: {
      cronograma_id: cronogramaId,
      usuario_id: usuarioId,
      data_inicio: dataInicio,
      data_fim: dataFim,
      hora_inicio: horaInicio,
      hora_fim: horaFim,
      titulo,
      subtitulo: subtitulo || null,
      cor,
      tipo,
      obra_id: obraId,
      check_id: checkId,
    },
  }
}

async function descreverTurno(turnoId) {
  const { rows } = await query(
    `SELECT t.titulo, to_char(t.data_inicio, 'DD/MM/YYYY') AS de, to_char(t.data_fim, 'DD/MM/YYYY') AS ate,
            u.name AS pessoa, c.nome AS cronograma
       FROM turno t
       JOIN cronograma c  ON c.id = t.cronograma_id
       LEFT JOIN usuario u ON u.id = t.usuario_id
      WHERE t.id = $1`,
    [turnoId],
  )
  const l = rows[0]
  if (!l) return {}
  return {
    turno: l.titulo,
    pessoa: l.pessoa ?? 'turno aberto',
    cronograma: l.cronograma,
    dias: l.de === l.ate ? l.de : `${l.de} a ${l.ate}`,
  }
}

router.post('/', exigeSessao, exige(EDITAR), async (req, res) => {
  try {
    const lido = await lerTurno(req.body)
    if (lido.erro) return res.status(400).json(lido)
    /* nasce como rascunho: a equipe so ve depois do "Compartilhar" */
    const c = { ...lido.campos, criado_por: req.dono.sub, compartilhado: false }
    const colunas = Object.keys(c)
    const { rows } = await query(
      `INSERT INTO turno (${colunas.join(', ')})
       VALUES (${colunas.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
      Object.values(c),
    )
    const { rows: novo } = await query(`${SELECT_TURNO} WHERE t.id = $1`, [rows[0].id])
    await registrarAtividade(req, {
      acao: 'turno.criado',
      categoria: 'turno',
      entidade: ['turno', rows[0].id],
      descricao: 'Turno criado',
      detalhes: await descreverTurno(rows[0].id),
    })
    return res.status(201).json({ turno: paraTurno(novo[0]) })
  } catch (erro) {
    return falhou(erro, res, 'turnos/criar')
  }
})

/* ---------------- copiar, colar e compartilhar ---------------- */

const COLUNAS_DA_COPIA = 'hora_inicio, hora_fim, titulo, subtitulo, cor, tipo, obra_id, check_id'

/**
 * Cola os turnos copiados num DIA de uma linha (pessoa, ou os turnos
 * abertos) de um cronograma. O primeiro deles cai no dia escolhido e os
 * outros guardam a distancia que tinham entre si; cada um mantem os
 * dias que cobria, o horario, o titulo e a cor. Os colados nascem como
 * rascunho.
 *
 * Os cards que vem das obras (ponto de encontro, execucao, prazo de
 * tarefa) nao sao linhas da tabela turno: chegam em `modelos`, com os
 * campos do card, e viram turnos feitos a mao (conferidos como no criar).
 *
 * { origem: [ids], modelos: [{ titulo, subtitulo, cor, dataInicio, dataFim,
 *   horaInicio, horaFim, obraId, checkId }], cronogramaId, usuarioId
 *   (vazio = aberto), dia }
 */
router.post('/colar', exigeSessao, exige(EDITAR), async (req, res) => {
  const origem = [...new Set((Array.isArray(req.body?.origem) ? req.body.origem : []).map(String))]
  const cronogramaId = texto(req.body?.cronogramaId)
  const usuarioId = texto(req.body?.usuarioId) || null
  const dia = texto(req.body?.dia)
  const modelos = Array.isArray(req.body?.modelos) ? req.body.modelos.filter((m) => m && typeof m === 'object') : []
  if (origem.length + modelos.length === 0 || origem.length + modelos.length > 100 || origem.some((id) => !idValido(id))) {
    return res.status(400).json({ erro: 'Copie um ou mais turnos antes de colar.' })
  }
  if (modelos.some((m) => !dataValida(texto(m.dataInicio)) || (texto(m.dataFim) && !dataValida(texto(m.dataFim))))) {
    return res.status(400).json({ erro: 'Um dos cards copiados está sem data.' })
  }
  if (!idValido(cronogramaId)) return res.status(400).json({ erro: 'Escolha onde colar.' })
  if (!dataValida(dia)) return res.status(400).json({ erro: 'Escolha o dia onde colar.' })
  try {
    if (usuarioId) {
      if (!idValido(usuarioId)) return res.status(400).json({ erro: 'Pessoa inválida.' })
      const { rows } = await query(
        'SELECT 1 FROM cronograma_membro WHERE cronograma_id = $1 AND usuario_id = $2',
        [cronogramaId, usuarioId],
      )
      if (!rows[0]) return res.status(400).json({ erro: 'Essa pessoa não está neste cronograma.' })
    }
    const { rows: fontes } = origem.length
      ? await query(
          `SELECT id, to_char(data_inicio, 'YYYY-MM-DD') AS inicio, to_char(data_fim, 'YYYY-MM-DD') AS fim
             FROM turno WHERE id = ANY($1::bigint[]) ORDER BY data_inicio, id`,
          [origem],
        )
      : { rows: [] }
    if (fontes.length + modelos.length === 0) return res.status(404).json({ erro: 'Os turnos copiados não existem mais.' })

    /* o primeiro de todos (turno ou card da obra) cai no dia escolhido */
    const primeiro = [...fontes.map((l) => l.inicio), ...modelos.map((m) => texto(m.dataInicio))].sort()[0]
    const deslocar = diasEntre(primeiro, dia)

    /* os cards das obras passam pela mesma conferencia do criar */
    const lidos = []
    for (const m of modelos) {
      const inicio = texto(m.dataInicio)
      const lido = await lerTurno({
        ...m,
        cronogramaId,
        usuarioId,
        dataInicio: somarDias(inicio, deslocar),
        dataFim: somarDias(texto(m.dataFim) || inicio, deslocar),
      })
      if (lido.erro) return res.status(400).json(lido)
      lidos.push(lido.campos)
    }

    const novos = await emTransacao(async (db) => {
      const ids = []
      for (const fonte of fontes) {
        const { rows } = await db.query(
          `INSERT INTO turno (cronograma_id, usuario_id, data_inicio, data_fim, ${COLUNAS_DA_COPIA},
                              criado_por, compartilhado)
           SELECT $2, $3, data_inicio + $4::int, data_fim + $4::int, ${COLUNAS_DA_COPIA}, $5, false
             FROM turno WHERE id = $1
           RETURNING id`,
          [fonte.id, cronogramaId, usuarioId, deslocar, req.dono.sub],
        )
        ids.push(rows[0].id)
      }
      for (const campos of lidos) {
        const c = { ...campos, criado_por: req.dono.sub, compartilhado: false }
        const colunas = Object.keys(c)
        const { rows } = await db.query(
          `INSERT INTO turno (${colunas.join(', ')})
           VALUES (${colunas.map((_, i) => `$${i + 1}`).join(', ')})
           RETURNING id`,
          Object.values(c),
        )
        ids.push(rows[0].id)
      }
      return ids
    })
    await registrarAtividade(req, {
      acao: 'turno.colado',
      categoria: 'turno',
      entidade: ['cronograma', cronogramaId],
      descricao: novos.length === 1 ? 'Turno colado' : 'Turnos colados',
      detalhes: { turnos: novos.length, dia: dia.split('-').reverse().join('/') },
    })
    /* os ids voltam para a tela deixar os colados escolhidos (prontos para o "Compartilhar") */
    return res.status(201).json({ colados: novos.length, ids: novos.map(String) })
  } catch (erro) {
    return falhou(erro, res, 'turnos/colar')
  }
})

/**
 * O "Copiar agenda" do Teams: os turnos que comecam no periodo ANTERIOR
 * (do mesmo tamanho do que esta na tela) vem para este, os mesmos dias
 * da semana, como rascunho. Os das obras nao entram (eles vem das obras).
 * Copiar de novo nao duplica: o turno que ja tem a sua copia igual no
 * periodo (mesma linha, dias, horario e titulo) fica de fora.
 *
 * { de, ate } — o periodo que esta na tela.
 */
router.post('/copiar-agenda', exigeSessao, exige(EDITAR), async (req, res) => {
  const de = texto(req.body?.de)
  const ate = texto(req.body?.ate)
  if (!dataValida(de) || !dataValida(ate) || ate < de || diasEntre(de, ate) > PERIODO_MAXIMO) {
    return res.status(400).json({ erro: 'Período inválido.' })
  }
  const dias = diasEntre(de, ate) + 1
  try {
    const grava = await podeGravar()
    const { rows } = await query(
      `INSERT INTO turno (cronograma_id, usuario_id, data_inicio, data_fim, ${COLUNAS_DA_COPIA},
                          criado_por, compartilhado)
       SELECT cronograma_id, usuario_id, data_inicio + $3::int, data_fim + $3::int, ${COLUNAS_DA_COPIA}, $4, false
         FROM turno o
        WHERE o.data_inicio BETWEEN ($1::date - $3::int) AND ($2::date - $3::int)
          -- sem gravar no Teams, o de la nao se copia: a semana nova chega por la
          AND ($5 OR (to_jsonb(o) ->> 'teams_id') IS NULL)
          AND NOT EXISTS (
                SELECT 1 FROM turno c
                 WHERE c.cronograma_id = o.cronograma_id
                   AND c.usuario_id IS NOT DISTINCT FROM o.usuario_id
                   AND c.data_inicio = o.data_inicio + $3::int
                   AND c.data_fim = o.data_fim + $3::int
                   AND c.hora_inicio IS NOT DISTINCT FROM o.hora_inicio
                   AND c.hora_fim IS NOT DISTINCT FROM o.hora_fim
                   AND c.titulo = o.titulo)
       RETURNING id`,
      [de, ate, dias, req.dono.sub, grava],
    )
    await registrarAtividade(req, {
      acao: 'turno.agenda_copiada',
      categoria: 'turno',
      entidade: ['turno', 'agenda'],
      descricao: 'Agenda copiada do período anterior',
      detalhes: { turnos: rows.length, periodo: `${de.split('-').reverse().join('/')} a ${ate.split('-').reverse().join('/')}` },
    })
    return res.status(201).json({ copiados: rows.length, ids: rows.map((l) => String(l.id)) })
  } catch (erro) {
    return falhou(erro, res, 'turnos/copiar-agenda')
  }
})

/**
 * Manda para o Teams o que falta. A tela espera ate 8 segundos: o que passar
 * disso continua indo, e o resultado aparece na proxima leitura.
 */
const mandar = () =>
  Promise.race([
    enviarPendentes(),
    new Promise((pronto) => setTimeout(() => pronto({ enviados: 0, recusados: 0, continua: true }), 8000)),
  ])

/**
 * "Compartilhar com a equipe": { ids: [...] } compartilha os escolhidos;
 * sem ids, { de, ate } compartilha todos os rascunhos do periodo.
 */
router.post('/compartilhar', exigeSessao, exige(EDITAR), async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? [...new Set(req.body.ids.map(String))] : null
  const de = texto(req.body?.de)
  const ate = texto(req.body?.ate)
  if (ids && (ids.length === 0 || ids.some((id) => !idValido(id)))) {
    return res.status(400).json({ erro: 'Escolha os turnos para compartilhar.' })
  }
  if (!ids && (!dataValida(de) || !dataValida(ate) || ate < de)) {
    return res.status(400).json({ erro: 'Período inválido.' })
  }
  try {
    const { rowCount } = ids
      ? await query(
          `UPDATE turno SET compartilhado = true, compartilhado_em = now(), compartilhado_por = $2
            WHERE id = ANY($1::bigint[]) AND NOT compartilhado`,
          [ids, req.dono.sub],
        )
      : await query(
          `UPDATE turno SET compartilhado = true, compartilhado_em = now(), compartilhado_por = $3
            WHERE NOT compartilhado AND data_inicio <= $2 AND data_fim >= $1`,
          [de, ate, req.dono.sub],
        )
    if (rowCount) {
      await registrarAtividade(req, {
        acao: 'turno.compartilhado',
        categoria: 'turno',
        entidade: ['turno', 'equipe'],
        descricao: rowCount === 1 ? 'Turno compartilhado com a equipe' : 'Turnos compartilhados com a equipe',
        detalhes: { turnos: rowCount },
      })
    }
    return res.json({ compartilhados: rowCount, teams: rowCount ? await mandar() : null })
  } catch (erro) {
    return falhou(erro, res, 'turnos/compartilhar')
  }
})

/* ---------------- anotacoes do dia ---------------- */

router.put('/anotacoes/:dia', exigeSessao, exige(EDITAR), async (req, res) => {
  const dia = req.params.dia
  if (!dataValida(dia)) return res.status(400).json({ erro: 'Data inválida.' })
  const valor = texto(req.body?.texto)
  if (valor.length > ANOTACAO_MAXIMA) {
    return res.status(400).json({ erro: `A anotação passa de ${ANOTACAO_MAXIMA} letras.` })
  }
  try {
    if (!valor) {
      await query('DELETE FROM turno_anotacao WHERE dia = $1', [dia])
    } else {
      await query(
        `INSERT INTO turno_anotacao (dia, texto, atualizado_por) VALUES ($1, $2, $3)
         ON CONFLICT (dia) DO UPDATE
            SET texto = EXCLUDED.texto, atualizado_por = EXCLUDED.atualizado_por, atualizado_em = now()`,
        [dia, valor, req.dono.sub],
      )
    }
    return res.json({ dia, texto: valor })
  } catch (erro) {
    return falhou(erro, res, 'turnos/anotacao')
  }
})

/* ---------------- cronogramas ---------------- */

/** As pessoas da lista: todas ativas? Devolve os ids limpos, ou null. */
async function lerPessoas(bruto) {
  const ids = [...new Set((Array.isArray(bruto) ? bruto : []).map(String))]
  if (ids.some((id) => !idValido(id))) return null
  if (ids.length === 0) return ids
  /* quem foi excluido do sistema fica de fora sem barrar o resto: a grade
     traz essa pessoa no cronograma so pelo historico de turnos dela, e uma
     tela aberta de antes pode manda-la junto. O "ativo" vazio conta como
     ativo, como na leitura dos cronogramas */
  const { rows } = await query('SELECT id FROM usuario WHERE id = ANY($1::bigint[]) AND coalesce(ativo, true)', [ids])
  const ativos = new Set(rows.map((l) => String(l.id)))
  return ids.filter((id) => ativos.has(id))
}

router.post('/cronogramas', exigeSessao, exige(EDITAR), async (req, res) => {
  const nome = texto(req.body?.nome).slice(0, 80)
  if (!nome) return res.status(400).json({ erro: 'Dê um nome ao cronograma.', campo: 'nome' })
  const pessoas = await lerPessoas(req.body?.membros)
  if (!pessoas) return res.status(400).json({ erro: 'Uma das pessoas não está mais na equipe.', campo: 'membros' })
  try {
    const id = await emTransacao(async (db) => {
      const { rows } = await db.query(
        `INSERT INTO cronograma (nome, ordem)
         VALUES ($1, coalesce((SELECT max(ordem) FROM cronograma), -1) + 1) RETURNING id`,
        [nome],
      )
      if (pessoas.length) {
        await db.query(
          'INSERT INTO cronograma_membro (cronograma_id, usuario_id) SELECT $1, unnest($2::bigint[])',
          [rows[0].id, pessoas],
        )
      }
      return rows[0].id
    })
    await registrarAtividade(req, {
      acao: 'cronograma.criado',
      categoria: 'turno',
      entidade: ['cronograma', id],
      descricao: 'Cronograma criado',
      detalhes: { cronograma: nome, pessoas: pessoas.length },
    })
    return res.status(201).json({ cronograma: { id: String(id), nome, membros: pessoas } })
  } catch (erro) {
    if (erro.doTeams) return res.status(502).json({ erro: erro.message })
    return falhou(erro, res, 'turnos/cronograma-criar')
  }
})

router.put('/cronogramas/:id', exigeSessao, exige(EDITAR), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ erro: 'Cronograma inválido.' })
  const nome = req.body?.nome === undefined ? null : texto(req.body.nome).slice(0, 80)
  if (nome === '') return res.status(400).json({ erro: 'Dê um nome ao cronograma.', campo: 'nome' })
  const pessoas = req.body?.membros === undefined ? undefined : await lerPessoas(req.body.membros)
  if (pessoas === null) {
    return res.status(400).json({ erro: 'Uma das pessoas não está mais na equipe.', campo: 'membros' })
  }
  try {
    if (pessoas || nome) {
      const { rows: hoje } = await query(
        `SELECT m.usuario_id, u.name,
                (SELECT count(*)::int FROM turno t
                  WHERE t.cronograma_id = m.cronograma_id AND t.usuario_id = m.usuario_id
                    AND t.data_fim >= current_date AND (to_jsonb(t) ->> 'teams_id') IS NOT NULL) AS turnos
           FROM cronograma_membro m JOIN usuario u ON u.id = m.usuario_id AND coalesce(u.ativo, true)
          WHERE m.cronograma_id = $1`,
        [req.params.id],
      )
      const antes = hoje.map((l) => String(l.usuario_id))
      const saem = pessoas ? hoje.filter((l) => !pessoas.includes(String(l.usuario_id))) : []
      /* os turnos que a pessoa ainda tem no Teams a trariam de volta */
      const preso = saem.find((l) => l.turnos > 0)
      if (preso) {
        return res.status(409).json({
          erro: `${preso.name} ainda tem ${preso.turnos} turno${preso.turnos === 1 ? '' : 's'} de hoje em diante neste cronograma. Exclua ou passe para outra pessoa antes de tirar.`,
          campo: 'membros',
        })
      }
      await cronogramaNoTeams(req.params.id, {
        nome,
        entram: pessoas ? pessoas.filter((id) => !antes.includes(id)) : [],
        saem: saem.map((l) => String(l.usuario_id)),
      })
    }
    const achou = await emTransacao(async (db) => {
      const { rows } = await db.query('SELECT nome FROM cronograma WHERE id = $1 FOR UPDATE', [req.params.id])
      if (!rows[0]) return null
      if (nome) await db.query('UPDATE cronograma SET nome = $1 WHERE id = $2', [nome, req.params.id])
      if (pessoas) {
        await db.query(
          'DELETE FROM cronograma_membro WHERE cronograma_id = $1 AND NOT (usuario_id = ANY($2::bigint[]))',
          [req.params.id, pessoas],
        )
        if (pessoas.length) {
          await db.query(
            `INSERT INTO cronograma_membro (cronograma_id, usuario_id)
             SELECT $1, unnest($2::bigint[]) ON CONFLICT DO NOTHING`,
            [req.params.id, pessoas],
          )
        }
        /* quem saiu do cronograma leva junto os turnos que tinha nele — menos
           quem foi excluido do sistema: os turnos que sobraram dele sao
           historico e ficam. Os do Teams (so os que ja passaram chegam aqui)
           tambem: la eles continuam */
        await db.query(
          `DELETE FROM turno
            WHERE cronograma_id = $1 AND usuario_id IS NOT NULL AND (to_jsonb(turno) ->> 'teams_id') IS NULL AND NOT (usuario_id = ANY($2::bigint[]))
              AND usuario_id IN (SELECT id FROM usuario WHERE coalesce(ativo, true))`,
          [req.params.id, pessoas],
        )
      }
      return rows[0].nome
    })
    if (achou === null) return res.status(404).json({ erro: 'Cronograma não encontrado.' })
    await registrarAtividade(req, {
      acao: 'cronograma.editado',
      categoria: 'turno',
      entidade: ['cronograma', req.params.id],
      descricao: 'Cronograma editado',
      detalhes: { cronograma: nome || achou, pessoas: pessoas?.length },
    })
    return res.json({ ok: true })
  } catch (erro) {
    if (erro.doTeams) return res.status(502).json({ erro: erro.message })
    return falhou(erro, res, 'turnos/cronograma-editar')
  }
})

/* a ordem das pessoas, como ficou depois de arrastar na tela. A lista tem de
   ser exatamente quem esta no cronograma agora: se alguem entrou ou saiu
   enquanto a tela estava aberta, a tela recarrega e tenta de novo */
router.put('/cronogramas/:id/ordem', exigeSessao, exige(ORDENAR), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ erro: 'Cronograma inválido.' })
  const bruto = req.body?.membros
  if (!Array.isArray(bruto) || bruto.length > 500) return res.status(400).json({ erro: 'Lista de pessoas inválida.' })
  const ordem = bruto.map(String)
  if (ordem.some((id) => !idValido(id)) || new Set(ordem).size !== ordem.length) {
    return res.status(400).json({ erro: 'Lista de pessoas inválida.' })
  }
  try {
    const existe = await query('SELECT 1 FROM cronograma WHERE id = $1', [req.params.id])
    if (!existe.rows[0]) return res.status(404).json({ erro: 'Cronograma não encontrado.' })
    const { rows } = await query(
      `SELECT m.usuario_id FROM cronograma_membro m
         JOIN usuario u ON u.id = m.usuario_id AND coalesce(u.ativo, true)
        WHERE m.cronograma_id = $1`,
      [req.params.id],
    )
    const atuais = new Set(rows.map((l) => String(l.usuario_id)))
    /* quem saiu da equipe (excluido) aparece no fim da grade so com o
       historico (o GET acrescenta): se vier na lista, nao conta e nao entra
       na ordem. O que sobra tem de ser exatamente quem esta no cronograma */
    const fora = ordem.filter((id) => !atuais.has(id))
    if (fora.length > 0) {
      const { rows: naEquipe } = await query(
        'SELECT id FROM usuario WHERE id = ANY($1::bigint[]) AND coalesce(ativo, true)',
        [fora],
      )
      if (naEquipe.length > 0) {
        return res.status(409).json({ erro: 'As pessoas deste cronograma mudaram enquanto a tela estava aberta. Recarregue e arraste de novo.' })
      }
    }
    const daEquipe = ordem.filter((id) => atuais.has(id))
    if (daEquipe.length !== atuais.size) {
      return res.status(409).json({ erro: 'As pessoas deste cronograma mudaram enquanto a tela estava aberta. Recarregue e arraste de novo.' })
    }
    await query(
      `INSERT INTO configuracao (chave, valor, atualizado_em, atualizado_por) VALUES ($1, $2, now(), $3)
       ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now(), atualizado_por = EXCLUDED.atualizado_por`,
      [chaveDaOrdem(req.params.id), JSON.stringify(daEquipe), req.dono.sub],
    )
    return res.json({ ok: true, membros: daEquipe })
  } catch (erro) {
    return falhou(erro, res, 'turnos/cronograma-ordem')
  }
})

router.delete('/cronogramas/:id', exigeSessao, exige(EDITAR), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ erro: 'Cronograma inválido.' })
  try {
    /* o cronograma do Teams com turnos pela frente nao sai num clique: seriam
       os turnos de todo mundo, aqui e la */
    const { rows: ligado } = await query(
      `SELECT to_jsonb(c) ->> 'teams_grupo_id' AS grupo,
              (SELECT count(*)::int FROM turno t WHERE t.cronograma_id = c.id AND t.data_fim >= current_date
                  AND (to_jsonb(t) ->> 'teams_id') IS NOT NULL) AS turnos
         FROM cronograma c WHERE c.id = $1`,
      [req.params.id],
    )
    if (ligado[0]?.turnos > 0) {
      return res.status(409).json({
        erro: `Este cronograma também está no Teams e tem ${ligado[0].turnos} turnos de hoje em diante. Exclua os turnos antes de excluir o cronograma.`,
      })
    }
    if (ligado[0]?.grupo && (await podeGravar())) await excluirGrupoNoTeams(ligado[0].grupo)
    const { rows } = await query('DELETE FROM cronograma WHERE id = $1 RETURNING nome', [req.params.id])
    if (!rows[0]) return res.status(404).json({ erro: 'Cronograma não encontrado.' })
    /* a ordem guardada vai junto */
    await query('DELETE FROM configuracao WHERE chave = $1', [chaveDaOrdem(req.params.id)]).catch(() => {})
    await registrarAtividade(req, {
      acao: 'cronograma.excluido',
      categoria: 'turno',
      entidade: ['cronograma', req.params.id],
      descricao: 'Cronograma excluído',
      detalhes: { cronograma: rows[0].nome },
    })
    return res.status(204).end()
  } catch (erro) {
    if (erro.doTeams) return res.status(502).json({ erro: erro.message })
    return falhou(erro, res, 'turnos/cronograma-apagar')
  }
})

/* ---------------- editar e apagar um turno (depois das rotas fixas) ---------------- */

const SO_NO_TEAMS =
  'Este turno vem do Teams, e o site ainda não tem permissão para gravar lá. Mude pelo Teams, e a mudança chega aqui sozinha.'

/** O recado do Teams para a tela: nada mudou em nenhum dos dois. */
const doTeams = (erro, res) => res.status([400, 404, 409].includes(erro.status) ? erro.status : 502).json({ erro: erro.message })

router.put('/:id', exigeSessao, exige(EDITAR), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ erro: 'Turno inválido.' })
  try {
    const linha = await lerParaMudar(req.params.id)
    if (!linha) return res.status(404).json({ erro: 'Turno não encontrado.' })
    if (linha.teams_id && !(await podeGravar())) return res.status(409).json({ erro: SO_NO_TEAMS })
    const lido = await lerTurno(req.body)
    if (lido.erro) return res.status(400).json(lido)
    let c = lido.campos
    if (linha.teams_id) {
      c = { ...c, ...(await editarNoTeams(linha, c)) }
      /* esticado para varios dias: um turno por dia, como no Teams. Este fica
         com o primeiro dia; os outros nascem ja da equipe, e a fila os leva */
      if (c.teams_id && c.tipo === TIPO_PADRAO && c.data_fim > c.data_inicio) {
        await query(
          `INSERT INTO turno (cronograma_id, usuario_id, data_inicio, data_fim, hora_inicio, hora_fim, titulo, subtitulo,
                              cor, tipo, obra_id, check_id, criado_por, compartilhado, compartilhado_em, compartilhado_por)
           SELECT $1, $2, d::date, d::date, $5, $6, $7, $8, $9, $10, $11, $12, $13, true, now(), $13
             FROM generate_series($3::date + 1, $4::date, interval '1 day') AS d`,
          [c.cronograma_id, c.usuario_id, c.data_inicio, c.data_fim, c.hora_inicio, c.hora_fim, c.titulo, c.subtitulo, c.cor, c.tipo, c.obra_id, c.check_id, req.dono.sub],
        )
        c.data_fim = c.data_inicio
      }
    }
    const colunas = Object.keys(c)
    const { rowCount } = await query(
      `UPDATE turno SET ${colunas.map((col, i) => `${col} = $${i + 1}`).join(', ')}, atualizado_em = now()
        WHERE id = $${colunas.length + 1}`,
      [...Object.values(c), req.params.id],
    )
    if (!rowCount) return res.status(404).json({ erro: 'Turno não encontrado.' })
    const { rows } = await query(`${SELECT_TURNO} WHERE t.id = $1`, [req.params.id])
    await registrarAtividade(req, {
      acao: 'turno.editado',
      categoria: 'turno',
      entidade: ['turno', req.params.id],
      descricao: 'Turno editado',
      detalhes: await descreverTurno(req.params.id),
    })
    if (linha.compartilhado) await mandar()
    return res.json({ turno: paraTurno(rows[0]) })
  } catch (erro) {
    if (erro.doTeams) return doTeams(erro, res)
    return falhou(erro, res, 'turnos/editar')
  }
})

router.delete('/:id', exigeSessao, exige(EDITAR), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ erro: 'Turno inválido.' })
  try {
    const linha = await lerParaMudar(req.params.id)
    if (!linha) return res.status(404).json({ erro: 'Turno não encontrado.' })
    if (linha.teams_id) {
      if (!(await podeGravar())) return res.status(409).json({ erro: SO_NO_TEAMS })
      await excluirNoTeams(linha)
    }
    const detalhes = await descreverTurno(req.params.id)
    const { rowCount } = await query('DELETE FROM turno WHERE id = $1', [req.params.id])
    if (!rowCount) return res.status(404).json({ erro: 'Turno não encontrado.' })
    await registrarAtividade(req, {
      acao: 'turno.excluido',
      categoria: 'turno',
      entidade: ['turno', req.params.id],
      descricao: 'Turno excluído',
      detalhes,
    })
    return res.status(204).end()
  } catch (erro) {
    if (erro.doTeams) return doTeams(erro, res)
    return falhou(erro, res, 'turnos/apagar')
  }
})

/* ---------------- os turnos do Teams (atualizacao 59) ---------------- */

/** O "Atualizar do Teams": sincroniza o periodo da tela agora. */
router.post('/teams/sincronizar', exigeSessao, exige(EDITAR), async (req, res) => {
  const de = texto(req.body?.de)
  const ate = texto(req.body?.ate)
  if (!dataValida(de) || !dataValida(ate) || ate < de || diasEntre(de, ate) > PERIODO_MAXIMO) {
    return res.status(400).json({ erro: 'Período inválido.' })
  }
  try {
    const resumo = await sincronizarAgora(de, ate)
    if (resumo.configurada === false) {
      return res.status(503).json({ erro: 'A integração com o Teams não está configurada (falta o id do time).' })
    }
    const foram = await mandar()
    return res.json({ resumo: { ...resumo, enviados: foram.enviados }, teams: await estadoDoTeams() })
  } catch (erro) {
    return res.status(502).json({ erro: erro.message })
  }
})

/* a tarefa do dia: o periodo largo, do mes passado ate oito meses adiante (o
   Teams tem turnos lancados com meio ano de antecedencia) */
function cronConfere(cabecalho) {
  const segredo = process.env.CRON_SECRET
  if (!segredo) return false
  const a = crypto.createHash('sha256').update(String(cabecalho ?? '')).digest()
  const b = crypto.createHash('sha256').update(`Bearer ${segredo}`).digest()
  return crypto.timingSafeEqual(a, b)
}

router.get('/teams/cron', async (req, res) => {
  if (!cronConfere(req.headers.authorization)) return res.status(401).json({ erro: 'Sem permissão.' })
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
  /* de carona: renova a escuta das respostas pelo Teams (server/respostasTeams.js),
     que vale 70 h — o cron diario nunca a deixa vencer */
  const respostas = await garantirEscuta({ renovar: true })
  /* e o aviso do chat da obra que ficou na fila sem ninguem no site */
  await processarAvisosDoChat({ forcar: true }).catch(() => 0)
  try {
    const resumo = await sincronizarAgora(somarDias(hoje, -45), somarDias(hoje, 240))
    await enviarPendentes()
    return res.json({ resumo, respostasTeams: respostas })
  } catch (erro) {
    return res.status(502).json({ erro: erro.message })
  }
})

export default router
