/**
 * OS TURNOS DO SITE -> o app Turnos do Teams
 *
 * A outra mao da turnosTeams.js: o que muda na aba Turnos muda no Teams.
 *
 *   compartilhar        o turno que a equipe passa a ver no site e criado la
 *                       (o rascunho nao vai: no Teams a equipe tambem nao ve)
 *   editar e excluir    primeiro no Teams e so depois aqui: se o Teams
 *                       recusar, nada muda em nenhum dos dois
 *   cronograma          o nome e as pessoas do grupo
 *
 * O turno compartilhado que ainda nao tem o par no Teams (teams_id vazio)
 * e a propria fila: se o Teams falhar na hora, a proxima sincronizacao
 * tenta de novo. So entra o que foi mexido de ENVIA_DESDE em diante: o que
 * ja existia so no site (as copias feitas a mao antes da integracao, que o
 * Teams corrigiu depois) nao e mandado para la.
 *
 * O que so existe no site: o dia nao operacional (o Teams nao tem), a obra
 * e a tarefa ligadas ao turno, e o ponto de encontro das obras.
 *
 * Precisa da permissao de APLICATIVO Schedule.ReadWrite.All (com o
 * consentimento do administrador). Sem ela o turno do Teams segue so de
 * leitura no site, e o que e compartilhado aqui espera a permissao chegar.
 */
import { emTransacao, query } from './db.js'
import { logger } from './logger.js'
import {
  chamarGraph,
  contaDoUsuario,
  guardarApagado,
  integracaoConfigurada,
  podeGravar,
  temaDaCor,
  tipoDoMotivo,
} from './turnosTeams.js'
import { somarDias } from '../src/domain/turnos.js'

const ENVIA_DESDE = '2026-12-21T00:00:00-03:00'
const POR_VEZ = 150
const AO_MESMO_TEMPO = 4

const TIPO_DO_GRAPH = {
  turno: { rota: 'shifts', campo: 'sharedShift', rascunho: 'draftShift' },
  folga: { rota: 'timesOff', campo: 'sharedTimeOff', rascunho: 'draftTimeOff' },
  aberto: { rota: 'openShifts', campo: 'sharedOpenShift', rascunho: 'draftOpenShift' },
}

/** O que o turno do site e no Teams: 'turno', 'folga', 'aberto' — ou null, o que so existe aqui. */
function especie(t) {
  if (t.tipo === 'nao_operacional') return null
  if (t.tipo && t.tipo !== 'turno') return t.usuario_id ? 'folga' : null
  return t.usuario_id ? 'turno' : 'aberto'
}

const recado = (texto, status = 502) => Object.assign(new Error(texto), { status, doTeams: true })

/* ---------------- o turno do site no formato do Teams ---------------- */

const emUtc = (dia, hora = '00:00') => new Date(`${dia}T${hora}:00-03:00`).toISOString()

/** O comeco e o fim: sem horario e o dia inteiro; o fim antes do inicio passa da meia-noite. */
function periodo(t, kind) {
  if (kind === 'folga') return { startDateTime: emUtc(t.data_inicio), endDateTime: emUtc(somarDias(t.data_fim, 1)) }
  if (!t.hora_inicio) return { startDateTime: emUtc(t.data_inicio), endDateTime: emUtc(somarDias(t.data_inicio, 1)) }
  const viraODia = t.hora_fim <= t.hora_inicio
  return {
    startDateTime: emUtc(t.data_inicio, t.hora_inicio),
    endDateTime: emUtc(viraODia ? somarDias(t.data_inicio, 1) : t.data_inicio, t.hora_fim),
  }
}

let motivos = { quando: 0, lista: [] }
async function motivoDaFolga(t) {
  if (Date.now() - motivos.quando > 10 * 60 * 1000) {
    const r = await chamarGraph('GET', '/timeOffReasons')
    motivos = { quando: Date.now(), lista: (r?.value ?? []).filter((m) => m.isActive !== false) }
  }
  const doTipo = motivos.lista.filter((m) => tipoDoMotivo(m.displayName) === t.tipo)
  const igual = motivos.lista.find((m) => m.displayName?.trim().toLowerCase() === t.titulo.trim().toLowerCase())
  /* "Folga" antes de "Banco de Horas" e dos outros que tambem caem em folga */
  const daPalavra = doTipo.find((m) => m.displayName?.trim().toLowerCase() === t.tipo)
  const achado = igual ?? daPalavra ?? doTipo[0]
  if (!achado) throw recado('O Teams não tem um motivo de folga que combine com este tipo.')
  return achado.id
}

/* ---------------- os grupos ---------------- */

/* uma mudanca por vez em cada grupo: o Teams recebe a lista inteira de pessoas */
const filaDoGrupo = new Map()
function noGrupo(id, fazer) {
  const antes = filaDoGrupo.get(id) ?? Promise.resolve()
  const vez = antes.catch(() => {}).then(fazer)
  filaDoGrupo.set(id, vez)
  vez.catch(() => {}).finally(() => filaDoGrupo.get(id) === vez && filaDoGrupo.delete(id))
  return vez
}

/** Muda o nome e as pessoas do grupo no Teams, mexendo so no que foi pedido. */
function mudarGrupo(grupoId, { nome, entram = [], saem = [] }) {
  return noGrupo(grupoId, async () => {
    const g = await chamarGraph('GET', `/schedulingGroups/${encodeURIComponent(grupoId)}`)
    const atuais = (g.userIds ?? []).map((id) => id.toLowerCase())
    const novos = [...new Set([...atuais, ...entram])].filter((id) => !saem.includes(id))
    const nomeNovo = nome || g.displayName
    if (nomeNovo === g.displayName && novos.length === atuais.length && novos.every((id) => atuais.includes(id))) return
    await chamarGraph('PUT', `/schedulingGroups/${encodeURIComponent(grupoId)}`, {
      displayName: nomeNovo,
      isActive: true,
      userIds: novos,
    })
  })
}

/** O grupo do Teams do cronograma; o cronograma feito no site ganha o dele na primeira vez. */
function grupoDoCronograma(cronogramaId) {
  return noGrupo(`cronograma:${cronogramaId}`, async () => {
    const { rows } = await query('SELECT nome, teams_grupo_id FROM cronograma WHERE id = $1', [cronogramaId])
    if (!rows[0]) throw recado('Esse cronograma não existe mais.', 404)
    if (rows[0].teams_grupo_id) return rows[0].teams_grupo_id === 'sem-grupo' ? null : rows[0].teams_grupo_id
    const novo = await chamarGraph('POST', '/schedulingGroups', { displayName: rows[0].nome, isActive: true, userIds: [] })
    await query('UPDATE cronograma SET teams_grupo_id = $2 WHERE id = $1', [cronogramaId, novo.id])
    return novo.id
  })
}

/* ---------------- criar, mudar e apagar la ---------------- */

async function contaDe(usuarioId) {
  const { conta, nome } = await contaDoUsuario(usuarioId)
  if (!conta) throw recado(`${nome || 'Essa pessoa'} não tem conta Microsoft com o e-mail do site: o turno não tem como ir para o Teams.`, 400)
  return conta
}

async function criarLa(t) {
  const kind = especie(t)
  const { rota, campo } = TIPO_DO_GRAPH[kind]
  const corpo = {}
  if (kind !== 'aberto') corpo.userId = await contaDe(t.usuario_id)
  if (kind !== 'folga') {
    corpo.schedulingGroupId = await grupoDoCronograma(t.cronograma_id)
    if (corpo.userId && corpo.schedulingGroupId) await mudarGrupo(corpo.schedulingGroupId, { entram: [corpo.userId] })
  }
  corpo[campo] =
    kind === 'folga'
      ? { timeOffReasonId: await motivoDaFolga(t), ...periodo(t, kind), theme: temaDaCor(t.cor) }
      : {
          displayName: t.titulo,
          notes: t.subtitulo ?? '',
          ...periodo(t, kind),
          theme: temaDaCor(t.cor),
          activities: [],
          ...(kind === 'aberto' ? { openSlotCount: 1 } : {}),
        }
  const novo = await chamarGraph('POST', `/${rota}`, corpo)
  return { teams_id: `${kind}:${novo.id}`, teams_alterado_em: novo.lastModifiedDateTime ?? null }
}

async function apagarLa(teamsId) {
  const [kind, id] = teamsId.split(/:(.*)/s)
  try {
    await chamarGraph('DELETE', `/${TIPO_DO_GRAPH[kind].rota}/${encodeURIComponent(id)}`)
  } catch (erro) {
    if (erro.status !== 404) throw erro
  }
  guardarApagado(teamsId)
}

/**
 * Leva a edicao de um turno que ja esta no Teams. So os campos que mudaram
 * no site vao: o resto fica como esta la agora (o titulo inteiro, as
 * atividades, a cor do tema). Trocar a pessoa, o tipo ou virar turno aberto
 * e outro turno para o Teams: nasce o novo e sai o antigo.
 */
async function mudarLa(antes, depois) {
  const [kind, id] = antes.teams_id.split(/:(.*)/s)
  const novoKind = especie(depois)
  if (!novoKind) {
    await apagarLa(antes.teams_id)
    return { teams_id: null, teams_alterado_em: null }
  }
  if (novoKind !== kind || String(antes.usuario_id ?? '') !== String(depois.usuario_id ?? '')) {
    const novo = await criarLa(depois)
    await apagarLa(antes.teams_id)
    return novo
  }
  const { rota, campo, rascunho } = TIPO_DO_GRAPH[kind]
  const caminho = `/${rota}/${encodeURIComponent(id)}`
  let atual
  try {
    atual = await chamarGraph('GET', caminho)
  } catch (erro) {
    if (erro.status === 404) throw recado('Este turno acabou de ser apagado no Teams. Atualize a tela.', 409)
    throw erro
  }
  const item = { ...(atual[campo] ?? atual[rascunho] ?? {}) }
  const mudou = (c) => String(antes[c] ?? '') !== String(depois[c] ?? '')
  if (['data_inicio', 'data_fim', 'hora_inicio', 'hora_fim'].some(mudou)) Object.assign(item, periodo(depois, kind))
  if (mudou('cor')) item.theme = temaDaCor(depois.cor)
  if (kind === 'folga') {
    if (mudou('tipo') || mudou('titulo')) item.timeOffReasonId = await motivoDaFolga(depois)
  } else {
    if (mudou('titulo')) item.displayName = depois.titulo
    if (mudou('subtitulo')) item.notes = depois.subtitulo ?? ''
  }
  const corpo = { [campo]: item, [rascunho]: null, isStagedForDeletion: false }
  if (atual.userId) corpo.userId = atual.userId
  if (kind !== 'folga') {
    corpo.schedulingGroupId = mudou('cronograma_id') ? await grupoDoCronograma(depois.cronograma_id) : atual.schedulingGroupId
    if (mudou('cronograma_id') && corpo.userId && corpo.schedulingGroupId) {
      await mudarGrupo(corpo.schedulingGroupId, { entram: [corpo.userId.toLowerCase()] })
    }
  }
  const novo = await chamarGraph('PUT', caminho, corpo)
  /* alguem mexeu no Teams entre a ultima leitura e agora: a data antiga fica,
     e a proxima sincronizacao traz para ca o que mudou por la */
  const mexeram = new Date(atual.lastModifiedDateTime ?? 0).getTime() !== new Date(antes.teams_alterado_em ?? 0).getTime()
  return {
    teams_id: antes.teams_id,
    teams_alterado_em: mexeram ? antes.teams_alterado_em : (novo?.lastModifiedDateTime ?? antes.teams_alterado_em),
  }
}

/* ---------------- a fila: o que ja e da equipe e ainda nao esta la ---------------- */

const enviando = new Map()
/* id do turno -> por que o Teams nao aceitou (a tela mostra a quem edita) */
const recusados = new Map()

const COLUNAS = `t.id, t.cronograma_id, t.usuario_id, to_char(t.data_inicio, 'YYYY-MM-DD') AS data_inicio,
  to_char(t.data_fim, 'YYYY-MM-DD') AS data_fim, to_char(t.hora_inicio, 'HH24:MI') AS hora_inicio,
  to_char(t.hora_fim, 'HH24:MI') AS hora_fim, t.titulo, t.subtitulo, t.cor, t.tipo, t.compartilhado,
  t.teams_id, t.teams_alterado_em`

const PENDENTE = `t.teams_id IS NULL AND t.compartilhado
  AND greatest(t.atualizado_em, t.compartilhado_em, t.criado_em) >= '${ENVIA_DESDE}'
  AND t.tipo <> 'nao_operacional' AND (t.tipo = 'turno' OR t.usuario_id IS NOT NULL)
  AND (t.usuario_id IS NULL OR EXISTS (SELECT 1 FROM usuario u WHERE u.id = t.usuario_id AND coalesce(u.ativo, true)))`

/**
 * No Teams cada turno tem no maximo 24 horas: o que cobre varios dias no
 * site vira um por dia, iguais, antes de ir. A folga de varios dias e uma so.
 */
async function partirEmDias() {
  await emTransacao(async (db) => {
    const { rows } = await db.query(
      `SELECT t.id FROM turno t WHERE ${PENDENTE} AND t.tipo = 'turno' AND t.data_fim > t.data_inicio FOR UPDATE`,
    )
    if (rows.length === 0) return
    const ids = rows.map((r) => r.id)
    await db.query(
      `INSERT INTO turno (cronograma_id, usuario_id, data_inicio, data_fim, hora_inicio, hora_fim, titulo, subtitulo,
                          cor, tipo, obra_id, check_id, criado_por, compartilhado, compartilhado_em, compartilhado_por)
       SELECT cronograma_id, usuario_id, d::date, d::date, hora_inicio, hora_fim, titulo, subtitulo,
              cor, tipo, obra_id, check_id, criado_por, true, now(), compartilhado_por
         FROM turno, generate_series(data_inicio + 1, data_fim, interval '1 day') AS d
        WHERE id = ANY($1::bigint[])`,
      [ids],
    )
    await db.query('UPDATE turno SET data_fim = data_inicio WHERE id = ANY($1::bigint[])', [ids])
  })
}

function enviarUm(t) {
  const chave = String(t.id)
  if (enviando.has(chave)) return enviando.get(chave)
  const promessa = (async () => {
    const la = await criarLa(t)
    const { rowCount } = await query(
      `UPDATE turno SET teams_id = $2, teams_alterado_em = $3 WHERE id = $1 AND (teams_id IS NULL OR teams_id = $2)`,
      [t.id, la.teams_id, la.teams_alterado_em],
    )
    /* excluido no site enquanto ia: sai de la tambem */
    if (!rowCount) await apagarLa(la.teams_id)
    recusados.delete(chave)
  })().finally(() => enviando.delete(chave))
  enviando.set(chave, promessa)
  return promessa
}

/** Manda para o Teams o que falta. Nunca estoura: devolve { enviados, recusados }. */
export async function enviarPendentes() {
  const nada = { enviados: 0, recusados: 0 }
  try {
    if (!(await integracaoConfigurada()) || !(await podeGravar())) return nada
    await partirEmDias()
    const { rows } = await query(
      `SELECT ${COLUNAS} FROM turno t WHERE ${PENDENTE} ORDER BY t.data_inicio, t.id LIMIT ${POR_VEZ}`,
    )
    for (const id of recusados.keys()) if (!rows.some((r) => String(r.id) === id)) recusados.delete(id)
    const fila = [...rows]
    const resumo = { ...nada }
    const trabalhar = async () => {
      while (fila.length > 0) {
        const t = fila.shift()
        try {
          await enviarUm(t)
          resumo.enviados += 1
        } catch (erro) {
          resumo.recusados += 1
          recusados.set(String(t.id), erro.message)
        }
      }
    }
    await Promise.all(Array.from({ length: AO_MESMO_TEMPO }, trabalhar))
    if (resumo.recusados) logger.error('turnos-para-teams', `${resumo.recusados} turno(s) o Teams nao aceitou: ${[...new Set(recusados.values())].join(' | ')}`)
    return resumo
  } catch (erro) {
    logger.error('turnos-para-teams', erro.message)
    return { ...nada, erro: erro.message }
  }
}

/** Para a tela de quem edita: quantos nao foram, e por que. */
export const recusadosPeloTeams = () => ({ quantos: recusados.size, motivos: [...new Set(recusados.values())].slice(0, 5) })

/* ---------------- para as rotas ---------------- */

/** Espera o turno que esta indo para o Teams agora, e devolve a linha dele (ou null). */
export async function lerParaMudar(id) {
  await enviando.get(String(id))?.catch(() => {})
  const { rows } = await query(`SELECT ${COLUNAS} FROM turno t WHERE t.id = $1`, [id])
  return rows[0] ?? null
}

/**
 * A edicao de um turno do Teams: muda la primeiro. Devolve o teams_id e a
 * data novos para gravar junto, ou estoura com o recado para a tela.
 * O turno de trabalho esticado para varios dias vai so com o primeiro: os
 * outros sao turnos novos (a rota cria e a fila manda).
 */
export async function editarNoTeams(antes, campos) {
  const depois = { ...antes, ...campos }
  if (especie(depois) && especie(depois) !== 'folga') depois.data_fim = depois.data_inicio
  return mudarLa(antes, depois)
}

export const excluirNoTeams = (linha) => apagarLa(linha.teams_id)

/** O cronograma ligado a um grupo do Teams muda la tambem (o nome e quem entrou ou saiu). */
export async function cronogramaNoTeams(id, { nome, entram, saem }) {
  if (!(await integracaoConfigurada()) || !(await podeGravar())) return
  const { rows } = await query('SELECT nome, teams_grupo_id FROM cronograma WHERE id = $1', [id])
  const grupo = rows[0]?.teams_grupo_id
  if (!grupo || grupo === 'sem-grupo') return
  const contas = async (ids) => (await Promise.all(ids.map((u) => contaDoUsuario(u)))).map((c) => c.conta).filter(Boolean)
  await mudarGrupo(grupo, {
    nome: nome && nome !== rows[0].nome ? nome : null,
    entram: await contas(entram),
    saem: await contas(saem),
  })
}

export async function excluirGrupoNoTeams(grupoId) {
  if (!grupoId || grupoId === 'sem-grupo') return
  try {
    await chamarGraph('DELETE', `/schedulingGroups/${encodeURIComponent(grupoId)}`)
  } catch (erro) {
    if (erro.status !== 404) throw erro
  }
}

