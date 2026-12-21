/**
 * OS TURNOS DO TEAMS -> os Turnos do site (atualizacao 59, parte 8)
 *
 * O que a empresa lanca no app Turnos (Shifts) do Teams aparece sozinho
 * na aba Turnos: turno novo entra, turno mudado muda, turno apagado sai.
 * Esta e a mao de la para ca; a de ca para la e a turnosParaTeams.js.
 *
 * Como chega
 *   - Ao abrir a aba Turnos (e a cada minuto com ela aberta), o GET de
 *     /api/turnos sincroniza o periodo da tela, se a ultima vez daquele
 *     periodo foi ha mais de INTERVALO_MS. Quem edita os turnos tem ainda
 *     o "Atualizar do Teams", que forca na hora.
 *   - O servidor (servidor.js) sincroniza as semanas em volta de hoje a
 *     cada 3 minutos, com ou sem alguem na tela, e a tarefa do dia
 *     (tarefas.json) confere o periodo largo.
 *
 * O que vira o que
 *   grupo do Teams (schedulingGroup)  -> cronograma (pelo id; o de mesmo
 *                                        nome e aproveitado na primeira vez)
 *   turno compartilhado (sharedShift) -> turno, com hora, titulo, observacao
 *                                        e a cor do tema
 *   folga (timeOff)                   -> ausencia do dia inteiro: ferias,
 *                                        atestado, folga ou dia nao operacional,
 *                                        pelo nome do motivo
 *   turno aberto (openShift)          -> turno aberto (sem pessoa)
 *   Rascunho do Teams (ainda nao compartilhado) nao vem: a equipe tambem
 *   nao ve ele la.
 *
 * A pessoa e achada pela conta Microsoft: usuario.outlook_id (quem ja
 * entrou com o Outlook) ou, com a permissao User.Read.All, pelo e-mail.
 * Turno de quem nao esta no site fica de fora (conta no resumo).
 *
 * O que precisa
 *   GRAPH_TENANT_ID, GRAPH_CLIENT_ID e GRAPH_CLIENT_SECRET — o mesmo
 *   aplicativo do e-mail, com a permissao de APLICATIVO Schedule.Read.All
 *   (e, para achar pelo e-mail, User.Read.All), com o consentimento do
 *   administrador — para gravar la, Schedule.ReadWrite.All;
 *   o id do time do Teams onde estao os turnos: TEAMS_TURNOS_EQUIPE ou, sem
 *   ela, a linha 'teams_turnos_equipe' da tabela configuracao. No banco ele
 *   vai junto quando o servidor muda de lugar: na ida para o NAS a variavel
 *   ficou para tras e os turnos pararam de chegar sem ninguem ser avisado;
 *   TEAMS_TURNOS_COMO (opcional) — o id de um dono do time, se a Microsoft
 *   pedir o cabecalho MS-APP-ACTS-AS.
 * Sem eles, nada acontece e a aba segue so com o que e feito no site.
 */
import { emTransacao, query } from './db.js'
import { logger } from './logger.js'
import { aplicativoConfigurado, tokenDoAplicativo } from './graph.js'
import { CORES, TIPOS, TITULO_MAXIMO, SUBTITULO_MAXIMO, corHex, somarDias } from '../src/domain/turnos.js'

const GRAPH = 'https://graph.microsoft.com/v1.0'
const COMO = String(process.env.TEAMS_TURNOS_COMO ?? '').trim()
const FUSO = 'America/Sao_Paulo'
const CHAVE = 'teams_turnos'
const CHAVE_EQUIPE = 'teams_turnos_equipe'
/* os grupos como estavam na ultima leitura: e o que diz quem SAIU no Teams */
const CHAVE_GRUPOS = 'teams_turnos_grupos'

/* o mesmo periodo nao vai ao Teams mais de uma vez a cada 3 minutos */
const INTERVALO_MS = 3 * 60 * 1000
/* a tela nao espera o Teams mais do que isto: passou, abre com o que tem */
const ESPERA_MS = 9000
/* a folga comeca antes do periodo (ferias de 30 dias que ja estavam correndo) */
const FOLGA_ANTES_DIAS = 40

let equipe = { quando: 0, id: '' }
async function idDaEquipe() {
  const daVariavel = String(process.env.TEAMS_TURNOS_EQUIPE ?? '').trim()
  if (daVariavel) return daVariavel
  if (Date.now() - equipe.quando > 60_000) {
    const { rows } = await query('SELECT valor FROM configuracao WHERE chave = $1', [CHAVE_EQUIPE]).catch(() => ({ rows: [] }))
    equipe = { quando: Date.now(), id: String(rows[0]?.valor ?? '').trim() }
  }
  return equipe.id
}

export const integracaoConfigurada = async () => aplicativoConfigurado() && Boolean(await idDaEquipe())

export const caminhoDaAgenda = async () => `/teams/${encodeURIComponent(await idDaEquipe())}/schedule`

/* ---------------- o Graph ---------------- */

function erroDoGraph(status, corpo) {
  const codigo = corpo?.error?.code ?? ''
  const texto = corpo?.error?.message ?? ''
  let mensagem = `Teams respondeu ${status} ${codigo} ${texto}`.trim()
  if (status === 401 || status === 403) {
    mensagem =
      'O aplicativo da Microsoft ainda não pode ler os turnos do Teams: falta a permissão de aplicativo ' +
      'Schedule.Read.All com o consentimento do administrador.'
  } else if (status === 404) {
    mensagem = 'O time do Teams não foi encontrado (confira TEAMS_TURNOS_EQUIPE) ou ele não tem o app Turnos.'
  }
  const erro = new Error(mensagem)
  erro.status = status
  return erro
}

async function lerDoGraph(token, caminho) {
  const itens = []
  let url = `${GRAPH}${caminho}`
  for (let pagina = 0; url && pagina < 200; pagina += 1) {
    const resposta = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, ...(COMO ? { 'MS-APP-ACTS-AS': COMO } : {}) },
      signal: AbortSignal.timeout(15000),
    })
    const corpo = await resposta.json().catch(() => null)
    if (!resposta.ok) throw erroDoGraph(resposta.status, corpo)
    if (Array.isArray(corpo?.value)) itens.push(...corpo.value)
    else if (corpo) itens.push(corpo)
    url = corpo?.['@odata.nextLink'] ?? null
  }
  return itens
}

/* ---------------- gravar no Teams (turnosParaTeams.js) ---------------- */

const GRAVAM = ['Schedule.ReadWrite.All', 'Group.ReadWrite.All']
let confereDeNovo = 0

/** O aplicativo ja pode gravar os turnos? A permissao recem-dada vale em ate 5 minutos. */
export async function podeGravar() {
  try {
    const papeis = (token) => JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString()).roles ?? []
    if (papeis(await tokenDoAplicativo()).some((p) => GRAVAM.includes(p))) return true
    if (Date.now() < confereDeNovo) return false
    confereDeNovo = Date.now() + 5 * 60 * 1000
    return papeis(await tokenDoAplicativo({ novo: true })).some((p) => GRAVAM.includes(p))
  } catch {
    return false
  }
}

const esperar = (ms) => new Promise((pronto) => setTimeout(pronto, ms))

/** Uma chamada na agenda do time. O "devagar" (429) e a queda (5xx) tentam mais duas vezes; criar, so no 429. */
export async function chamarGraph(metodo, caminho, corpo) {
  const url = `${GRAPH}${await caminhoDaAgenda()}${caminho}`
  for (let vez = 1; ; vez += 1) {
    const token = await tokenDoAplicativo()
    let resposta
    try {
      resposta = await fetch(url, {
        method: metodo,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(corpo ? { 'Content-Type': 'application/json' } : {}),
          ...(COMO ? { 'MS-APP-ACTS-AS': COMO } : {}),
        },
        body: corpo ? JSON.stringify(corpo) : undefined,
        signal: AbortSignal.timeout(15000),
      })
    } catch {
      throw Object.assign(new Error('O Teams não respondeu agora. Nada foi mudado: tente de novo.'), { status: 504, doTeams: true })
    }
    const lido = resposta.status === 204 ? null : await resposta.json().catch(() => null)
    if (resposta.ok) return lido
    const deNovo = resposta.status === 429 || (resposta.status >= 500 && metodo !== 'POST')
    if (deNovo && vez < 3) {
      await esperar(Math.min(Number(resposta.headers.get('retry-after')) || vez, 5) * 1000)
      continue
    }
    const texto = lido?.error?.message ?? ''
    const mensagem =
      resposta.status === 401 || resposta.status === 403
        ? 'O aplicativo da Microsoft não pode gravar os turnos no Teams: falta a permissão de aplicativo Schedule.ReadWrite.All.'
        : `O Teams não aceitou a mudança${texto ? `: ${texto}` : ` (${resposta.status}).`}`
    throw Object.assign(new Error(mensagem), { status: resposta.status, doTeams: true })
  }
}

/* o que o site acabou de apagar no Teams: a leitura que ja estava a caminho
   ainda traz o turno, e ele nao pode voltar */
const apagados = new Map()
export function guardarApagado(teamsId) {
  const agora = Date.now()
  apagados.set(teamsId, agora)
  for (const [id, quando] of apagados) if (agora - quando > 10 * 60 * 1000) apagados.delete(id)
}

/* ---------------- datas: o Teams fala em UTC, o site no dia de Sao Paulo ---------------- */

const formato = new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSO,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** '2026-11-20T11:00:00Z' -> { dia: '2026-11-20', hora: '08:00' } em Sao Paulo. */
function local(iso, menosMinutos = 0) {
  const data = new Date(new Date(iso).getTime() - menosMinutos * 60000)
  const p = Object.fromEntries(formato.formatToParts(data).map((x) => [x.type, x.value]))
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` }
}

/** A meia-noite de Sao Paulo de um dia, em UTC, para o filtro do Graph. */
function meiaNoite(dia) {
  /* Sao Paulo nao tem horario de verao desde 2019: -03:00 o ano todo */
  return new Date(`${dia}T00:00:00-03:00`).toISOString()
}

/* ---------------- o que vira o que ---------------- */

const TEMA_PARA_COR = {
  white: 'cinza',
  gray: 'cinza',
  blue: 'ceu',
  darkBlue: 'marinho',
  green: 'esmeralda',
  darkGreen: 'verde',
  purple: 'roxo',
  darkPurple: 'uva',
  pink: 'rosa',
  darkPink: 'pink',
  yellow: 'amarelo',
  darkYellow: 'laranja',
}
/* a cor do site -> o tema do Teams, que tem so 12: a mais parecida */
const COR_PARA_TEMA = {
  vermelho: 'darkPink', vinho: 'darkPink', coral: 'darkYellow', laranja: 'darkYellow', amarelo: 'yellow',
  lima: 'green', verde: 'darkGreen', esmeralda: 'green', turquesa: 'green', ceu: 'blue', azul: 'blue',
  marinho: 'darkBlue', anil: 'purple', roxo: 'purple', uva: 'darkPurple', rosa: 'pink', pink: 'darkPink',
  marrom: 'darkYellow', cinza: 'gray', grafite: 'gray',
}
export function temaDaCor(cor) {
  if (COR_PARA_TEMA[cor]) return COR_PARA_TEMA[cor]
  const hex = corHex(cor)
  if (!hex) return 'blue'
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const [r, g, b] = rgb(hex)
  const perto = CORES.map((c) => {
    const [r2, g2, b2] = rgb(c.cor)
    return [c.id, (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2]
  }).sort((x, y) => x[1] - y[1])[0][0]
  return COR_PARA_TEMA[perto]
}

const corDoTema = (tema) => (CORES.some((c) => c.id === TEMA_PARA_COR[tema]) ? TEMA_PARA_COR[tema] : 'azul')

const semAcento = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

/** O motivo da folga do Teams -> o tipo de ausencia do site. */
export function tipoDoMotivo(nome) {
  const t = semAcento(nome)
  if (/ferias/.test(t)) return 'ferias'
  if (/atest|medic|doen|saude|licenca/.test(t)) return 'atestado'
  if (/nao operacional|feriado|recesso/.test(t)) return 'nao_operacional'
  return 'folga'
}

const corte = (texto, maximo) => String(texto ?? '').trim().slice(0, maximo)

/**
 * As horas do turno. O turno de menos de 24 h fica no dia em que comeca,
 * mesmo o da noite (22:00 as 07:00): e a regra da aba, em que o fim antes
 * do inicio e o turno que passa da meia-noite. Gravado como dois dias, ele
 * valeria 22:00 as 07:00 nos dois e esbarraria no turno da noite seguinte.
 */
function periodoDoTurno(inicio, fim) {
  const a = local(inicio)
  const b = local(fim)
  if (new Date(fim) - new Date(inicio) < 24 * 3600 * 1000) {
    return { data_inicio: a.dia, data_fim: a.dia, hora_inicio: a.hora, hora_fim: b.hora }
  }
  const ultimo = local(fim, 1).dia
  return { data_inicio: a.dia, data_fim: ultimo < a.dia ? a.dia : ultimo, hora_inicio: a.hora, hora_fim: b.hora }
}

/* ---------------- as pessoas ---------------- */

/* conta Microsoft -> usuario do site; o que o e-mail resolveu fica guardado */
const pessoaPorConta = new Map()
let semUsersReadAll = false

async function mapaDePessoas(token, contas) {
  const { rows } = await query(
    `SELECT id, lower(outlook_id) AS conta, lower(email) AS email, lower(outlook_email) AS outlook_email
       FROM usuario WHERE coalesce(ativo, true)`,
  )
  const porConta = new Map()
  const porEmail = new Map()
  rows.forEach((r) => {
    if (r.conta) porConta.set(r.conta, String(r.id))
    if (r.email) porEmail.set(r.email, String(r.id))
    if (r.outlook_email) porEmail.set(r.outlook_email, String(r.id))
  })
  const resultado = new Map()
  const perguntar = []
  for (const conta of contas) {
    const chave = String(conta).toLowerCase()
    if (porConta.has(chave)) resultado.set(chave, porConta.get(chave))
    else if (!pessoaPorConta.has(chave)) perguntar.push(conta)
  }

  /* quem nao entrou com o Outlook: o e-mail da conta, perguntado ao Graph de
     oito em oito (a equipe inteira na primeira vez cabe na espera da tela) */
  const fila = [...perguntar]
  const trabalhar = async () => {
    while (fila.length > 0 && !semUsersReadAll) {
      const conta = fila.shift()
      const chave = String(conta).toLowerCase()
      try {
        const [u] = await lerDoGraph(token, `/users/${encodeURIComponent(conta)}?$select=mail,userPrincipalName`)
        pessoaPorConta.set(chave, String(u?.mail || u?.userPrincipalName || '').toLowerCase() || null)
      } catch (erro) {
        /* sem User.Read.All: fica so o outlook_id, sem perguntar de novo a cada turno */
        if (erro.status === 401 || erro.status === 403) semUsersReadAll = true
        else pessoaPorConta.set(chave, null)
      }
    }
  }
  await Promise.all(Array.from({ length: 8 }, trabalhar))

  for (const conta of contas) {
    const chave = String(conta).toLowerCase()
    if (resultado.has(chave)) continue
    const email = pessoaPorConta.get(chave)
    if (email && porEmail.has(email)) resultado.set(chave, porEmail.get(email))
  }
  return resultado
}

/* a conta Microsoft de uma pessoa do site: a que ela usa para entrar ou, sem
   ela, a do e-mail (User.Read.All) */
const contaPorEmail = new Map()
export async function contaDoUsuario(usuarioId) {
  const { rows } = await query(
    'SELECT name, lower(outlook_id) AS conta, lower(email) AS email, lower(outlook_email) AS outlook_email FROM usuario WHERE id = $1',
    [usuarioId],
  )
  const u = rows[0]
  if (!u) return { conta: null, nome: '' }
  if (u.conta) return { conta: u.conta, nome: u.name }
  const token = await tokenDoAplicativo()
  for (const email of [u.outlook_email, u.email].filter(Boolean)) {
    const guardada = contaPorEmail.get(email)
    if (guardada && Date.now() - guardada.quando < 30 * 60 * 1000) {
      if (guardada.conta) return { conta: guardada.conta, nome: u.name }
      continue
    }
    try {
      const [achado] = await lerDoGraph(token, `/users/${encodeURIComponent(email)}?$select=id`)
      contaPorEmail.set(email, { conta: achado?.id?.toLowerCase() ?? null, quando: Date.now() })
      if (achado?.id) return { conta: achado.id.toLowerCase(), nome: u.name }
    } catch (erro) {
      if (erro.status === 404) contaPorEmail.set(email, { conta: null, quando: Date.now() })
    }
  }
  return { conta: null, nome: u.name }
}

/* ---------------- os cronogramas ---------------- */

async function cronogramasDosGrupos(cliente, grupos) {
  const { rows } = await cliente.query('SELECT id, nome, ordem, teams_grupo_id FROM cronograma')
  const porGrupo = new Map(rows.filter((r) => r.teams_grupo_id).map((r) => [r.teams_grupo_id, String(r.id)]))
  /* "CRONOGRAMA LWN" no Teams e o "Cronograma LWN" do site; "Anápolis" e "Anapolis" tambem */
  const chaveDoNome = (nome) => semAcento(nome).trim().replace(/\s+/g, ' ')
  const porNome = new Map(rows.filter((r) => !r.teams_grupo_id).map((r) => [chaveDoNome(r.nome), r]))
  let ordem = Math.max(0, ...rows.map((r) => r.ordem ?? 0))
  for (const grupo of grupos) {
    if (porGrupo.has(grupo.id)) continue
    const nome = corte(grupo.nome, 60) || 'Teams'
    const mesmoNome = porNome.get(chaveDoNome(nome))
    if (mesmoNome) {
      await cliente.query('UPDATE cronograma SET teams_grupo_id = $2 WHERE id = $1', [mesmoNome.id, grupo.id])
      porGrupo.set(grupo.id, String(mesmoNome.id))
      porNome.delete(chaveDoNome(nome))
      continue
    }
    ordem += 1
    const { rows: novo } = await cliente.query(
      `INSERT INTO cronograma (nome, ordem, teams_grupo_id) VALUES ($1, $2, $3)
       ON CONFLICT (nome) DO UPDATE SET teams_grupo_id = EXCLUDED.teams_grupo_id
       RETURNING id`,
      [nome, ordem, grupo.id],
    )
    porGrupo.set(grupo.id, String(novo[0].id))
  }
  return porGrupo
}

/* ---------------- sincronizar ---------------- */

const SEM_GRUPO = 'sem-grupo'

/**
 * O que mudou nos grupos do Teams desde a ultima leitura: o nome novo vale
 * aqui, e quem saiu do grupo sai do cronograma (se nao tem turno nele de hoje
 * em diante). Na primeira leitura nao ha com o que comparar, e ninguem sai.
 */
async function acompanharGrupos(cliente, grupos, cronograma, pessoaDe) {
  const { rows } = await cliente.query('SELECT valor FROM configuracao WHERE chave = $1', [CHAVE_GRUPOS])
  let antes = {}
  try {
    antes = JSON.parse(rows[0]?.valor ?? '{}')
  } catch {
    /* estragado: recomeca daqui */
  }
  const agora = {}
  for (const g of grupos) {
    const nome = corte(g.displayName, 60)
    const contas = (g.userIds ?? []).map((id) => id.toLowerCase()).sort()
    agora[g.id] = { nome, contas }
    const era = antes[g.id]
    if (!era) continue
    if (era.nome !== nome) {
      await cliente.query(
        'UPDATE cronograma SET nome = $2 WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM cronograma o WHERE o.nome = $2 AND o.id <> $1)',
        [cronograma.get(g.id), nome],
      )
    }
    const sairam = era.contas.filter((c) => !contas.includes(c)).map(pessoaDe).filter(Boolean)
    if (sairam.length > 0) {
      await cliente.query(
        `DELETE FROM cronograma_membro m
          WHERE m.cronograma_id = $1 AND m.usuario_id = ANY($2::bigint[])
            AND NOT EXISTS (SELECT 1 FROM turno t WHERE t.cronograma_id = m.cronograma_id
                                AND t.usuario_id = m.usuario_id AND t.data_fim >= current_date)`,
        [cronograma.get(g.id), sairam],
      )
    }
  }
  const valor = JSON.stringify(agora)
  if (valor !== rows[0]?.valor) {
    await cliente.query(
      'INSERT INTO configuracao (chave, valor) VALUES ($1, $2) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()',
      [CHAVE_GRUPOS, valor],
    )
  }
}

/**
 * Traz do Teams o que cai entre `de` e `ate` ('AAAA-MM-DD') e deixa o site
 * igual: cria, muda e apaga. Devolve o resumo.
 */
export async function sincronizar(de, ate) {
  if (!(await integracaoConfigurada())) return { configurada: false }
  /* o que o site gravou no Teams daqui para a frente (com folga para o relogio)
     pode nao estar nesta leitura: nao se apaga por isso */
  const comecou = new Date(Date.now() - 2 * 60 * 1000).toISOString()
  const token = await tokenDoAplicativo()
  const base = await caminhoDaAgenda()
  const dia0 = somarDias(de, -1)
  const dia1 = somarDias(ate, 1)
  const folga0 = somarDias(de, -FOLGA_ANTES_DIAS)
  const filtro = (campo, inicio) =>
    `$filter=${encodeURIComponent(`${campo}/startDateTime ge ${meiaNoite(inicio)} and ${campo}/endDateTime le ${meiaNoite(somarDias(dia1, 1))}`)}`

  /* os turnos sao obrigatorios (sem eles nao ha o que sincronizar); o resto,
     se a Microsoft recusar, fica de fora sem apagar nada daquele tipo */
  const avisos = []
  const opcional = async (nome, promessa) => {
    try {
      return await promessa
    } catch (erro) {
      avisos.push(`${nome}: ${erro.message}`)
      return null
    }
  }
  const [todosOsGrupos, turnos, folgas, motivos, abertos] = await Promise.all([
    lerDoGraph(token, `${base}/schedulingGroups`),
    lerDoGraph(token, `${base}/shifts?${filtro('sharedShift', dia0)}`),
    opcional('folgas', lerDoGraph(token, `${base}/timesOff?${filtro('sharedTimeOff', folga0)}`)),
    opcional('motivos das folgas', lerDoGraph(token, `${base}/timeOffReasons`)),
    opcional('turnos abertos', lerDoGraph(token, `${base}/openShifts?${filtro('sharedOpenShift', dia0)}`)),
  ])

  /* o Teams guarda os grupos apagados (sem nome e sem ninguem): so os ativos viram cronograma */
  const grupos = todosOsGrupos.filter((g) => g.isActive !== false && String(g.displayName ?? '').trim())
  const nomeDoMotivo = new Map((motivos ?? []).map((m) => [m.id, m.displayName]))
  const contas = new Set()
  grupos.forEach((g) => (g.userIds ?? []).forEach((id) => contas.add(id)))
  turnos.forEach((t) => t.userId && contas.add(t.userId))
  ;(folgas ?? []).forEach((f) => f.userId && contas.add(f.userId))
  const { rows: guardados } = await query('SELECT valor FROM configuracao WHERE chave = $1', [CHAVE_GRUPOS])
  for (const m of String(guardados[0]?.valor ?? '').matchAll(/"([0-9a-f-]{36})"/g)) contas.add(m[1])
  const pessoas = await mapaDePessoas(token, [...contas])
  const pessoaDe = (conta) => (conta ? pessoas.get(String(conta).toLowerCase()) ?? null : null)

  const linhas = []
  let semPessoa = 0
  /* o turno de um grupo apagado no Teams vai para o cronograma da pessoa */
  const ativo = (id) => Boolean(id) && grupos.some((g) => g.id === id)

  for (const t of turnos) {
    const s = t.sharedShift
    if (!s?.startDateTime || !s?.endDateTime) continue
    const usuario = pessoaDe(t.userId)
    if (!usuario) {
      semPessoa += 1
      continue
    }
    const atividade = (s.activities ?? []).find((a) => a.displayName)?.displayName
    linhas.push({
      teams_id: `turno:${t.id}`,
      grupo: ativo(t.schedulingGroupId) ? t.schedulingGroupId : SEM_GRUPO,
      grupoDaPessoa: !ativo(t.schedulingGroupId),
      usuario_id: usuario,
      ...periodoDoTurno(s.startDateTime, s.endDateTime),
      titulo: corte(s.displayName || atividade || 'Turno', TITULO_MAXIMO),
      subtitulo: corte(s.notes, SUBTITULO_MAXIMO) || null,
      cor: corDoTema(s.theme),
      tema: s.theme,
      tipo: 'turno',
      alterado: t.lastModifiedDateTime ?? null,
    })
  }

  for (const f of folgas ?? []) {
    const s = f.sharedTimeOff
    if (!s?.startDateTime || !s?.endDateTime) continue
    const usuario = pessoaDe(f.userId)
    if (!usuario) {
      semPessoa += 1
      continue
    }
    const motivo = nomeDoMotivo.get(s.timeOffReasonId) ?? ''
    const tipo = tipoDoMotivo(motivo)
    const inicio = local(s.startDateTime).dia
    const fim = local(s.endDateTime, 1).dia
    linhas.push({
      teams_id: `folga:${f.id}`,
      grupo: SEM_GRUPO,
      grupoDaPessoa: true,
      usuario_id: usuario,
      data_inicio: inicio,
      data_fim: fim < inicio ? inicio : fim,
      hora_inicio: null,
      hora_fim: null,
      titulo: corte(motivo || TIPOS.find((x) => x.id === tipo)?.rotulo || 'Folga', TITULO_MAXIMO),
      subtitulo: corte(s.notes, SUBTITULO_MAXIMO) || null,
      cor: TIPOS.find((x) => x.id === tipo)?.cor ?? 'amarelo',
      tipo,
      alterado: f.lastModifiedDateTime ?? null,
    })
  }

  for (const a of abertos ?? []) {
    const s = a.sharedOpenShift
    if (!s?.startDateTime || !s?.endDateTime) continue
    linhas.push({
      teams_id: `aberto:${a.id}`,
      grupo: ativo(a.schedulingGroupId) ? a.schedulingGroupId : SEM_GRUPO,
      usuario_id: null,
      ...periodoDoTurno(s.startDateTime, s.endDateTime),
      titulo: corte(s.displayName || 'Turno aberto', TITULO_MAXIMO),
      subtitulo: corte(s.notes, SUBTITULO_MAXIMO) || null,
      cor: corDoTema(s.theme),
      tema: s.theme,
      tipo: 'turno',
      alterado: a.lastModifiedDateTime ?? null,
    })
  }

  const resumo = await emTransacao(async (cliente) => {
    /* os cronogramas: um por grupo do Teams (e o "Teams" para o que vem sem grupo) */
    const precisa = new Map(grupos.map((g) => [g.id, { id: g.id, nome: g.displayName }]))
    if (linhas.some((l) => l.grupo === SEM_GRUPO && !l.grupoDaPessoa)) precisa.set(SEM_GRUPO, { id: SEM_GRUPO, nome: 'Teams' })
    const cronograma = await cronogramasDosGrupos(cliente, [...precisa.values()])

    await acompanharGrupos(cliente, grupos, cronograma, pessoaDe)

    /* a folga nao tem grupo no Teams: vai para o cronograma onde a pessoa ja esta */
    const { rows: membros } = await cliente.query('SELECT cronograma_id, usuario_id FROM cronograma_membro')
    const cronogramaDaPessoa = new Map()
    membros.forEach((m) => {
      if (!cronogramaDaPessoa.has(String(m.usuario_id))) cronogramaDaPessoa.set(String(m.usuario_id), String(m.cronograma_id))
    })
    grupos.forEach((g) =>
      (g.userIds ?? []).forEach((conta) => {
        const usuario = pessoaDe(conta)
        if (usuario && !cronogramaDaPessoa.has(usuario)) cronogramaDaPessoa.set(usuario, cronograma.get(g.id))
      }),
    )

    /* o Teams tem 12 cores e nao tem o "dia inteiro": quando o que ele diz e o
       mesmo que o site mandou, fica como esta no site */
    const { rows: jaAqui } = await cliente.query(
      `SELECT teams_id, cor, hora_inicio IS NULL AS inteiro FROM turno WHERE teams_id = ANY($1::text[])`,
      [linhas.map((l) => l.teams_id)],
    )
    const aqui = new Map(jaAqui.map((r) => [r.teams_id, r]))

    const registros = []
    for (const l of linhas) {
      if (apagados.has(l.teams_id)) continue
      const igual = aqui.get(l.teams_id)
      if (igual && l.tema && temaDaCor(igual.cor) === l.tema) l.cor = igual.cor
      if (igual?.inteiro && l.hora_inicio === '00:00' && l.hora_fim === '00:00') Object.assign(l, { hora_inicio: null, hora_fim: null })
      let cronogramaId = l.grupoDaPessoa ? cronogramaDaPessoa.get(l.usuario_id) : cronograma.get(l.grupo)
      if (!cronogramaId) {
        if (!cronograma.has(SEM_GRUPO)) {
          const extra = await cronogramasDosGrupos(cliente, [{ id: SEM_GRUPO, nome: 'Teams' }])
          cronograma.set(SEM_GRUPO, extra.get(SEM_GRUPO))
        }
        cronogramaId = cronograma.get(SEM_GRUPO)
      }
      const { grupo: _g, grupoDaPessoa: _p, tema: _t, ...resto } = l
      registros.push({ ...resto, cronograma_id: cronogramaId })
    }

    /* as pessoas de cada grupo (e de cada turno de hoje em diante) entram no
       cronograma: e a linha delas que mostra o turno. Quem sai do grupo sai
       pelo acompanharGrupos, e o turno antigo dela nao a traz de volta */
    const hoje = local(new Date()).dia
    const pares = new Set()
    grupos.forEach((g) =>
      (g.userIds ?? []).forEach((conta) => {
        const usuario = pessoaDe(conta)
        if (usuario) pares.add(`${cronograma.get(g.id)}:${usuario}`)
      }),
    )
    registros.forEach((r) => r.usuario_id && r.data_fim >= hoje && pares.add(`${r.cronograma_id}:${r.usuario_id}`))
    if (pares.size > 0) {
      await cliente.query(
        `INSERT INTO cronograma_membro (cronograma_id, usuario_id)
         SELECT split_part(p, ':', 1)::bigint, split_part(p, ':', 2)::bigint FROM unnest($1::text[]) p
         ON CONFLICT DO NOTHING`,
        [[...pares]],
      )
    }

    /* AS COPIAS FEITAS A MAO. Antes da integracao, os turnos do Teams eram
       lancados aqui a mao; com eles chegando sozinhos, cada pessoa ficava com
       dois turnos iguais no dia (e todo mundo em conflito). O turno do site
       igual a um do Teams (mesma pessoa, mesmo dia, mesmo horario) passa a
       SER o do Teams — fica a linha que ja existia (com a obra ligada, se
       tiver), e a que a sincronizacao tinha criado sai.

       SO A COPIA ANTIGA: a que ja existia quando o turno do Teams chegou ao
       site. O turno feito, colado ou compartilhado aqui DEPOIS (o site ja
       mostrava o do Teams) e de proposito — e era apagado: colar um card
       das 08:00 as 17:00 para quem tem o turno das 08:00 as 17:00 no Teams
       fazia o colado sumir na proxima sincronizacao (e o "Compartilhar com
       a equipe", que rele a aba, era quando ele sumia). O rascunho (ainda
       nao compartilhado) tambem fica: e trabalho em andamento. */
    let adotados = 0
    if (registros.length > 0) {
      const { rows: pares } = await cliente.query(
        `WITH entrada AS (
           SELECT * FROM jsonb_to_recordset($1::jsonb) AS r(
                  teams_id text, usuario_id bigint, data_inicio date, data_fim date, hora_inicio time, hora_fim time)
            WHERE usuario_id IS NOT NULL
         ), par AS (
           SELECT DISTINCT ON (e.teams_id) e.teams_id, m.id AS manual_id
             FROM entrada e
             JOIN turno m ON m.teams_id IS NULL
                         AND m.compartilhado
                         AND m.usuario_id = e.usuario_id
                         AND m.data_inicio = e.data_inicio
                         AND m.data_fim BETWEEN e.data_fim AND e.data_fim + 1
                         AND m.hora_inicio IS NOT DISTINCT FROM e.hora_inicio
                         AND m.hora_fim IS NOT DISTINCT FROM e.hora_fim
                         /* o do Teams ainda nao estava aqui quando ele foi feito */
                         AND NOT EXISTS (SELECT 1 FROM turno ja
                                          WHERE ja.teams_id = e.teams_id AND ja.criado_em <= m.criado_em)
            ORDER BY e.teams_id, m.id
         )
         SELECT DISTINCT ON (manual_id) teams_id, manual_id FROM par ORDER BY manual_id, teams_id`,
        [JSON.stringify(registros)],
      )
      if (pares.length > 0) {
        /* primeiro sai a linha que a sincronizacao tinha criado, depois a do site
           vira a do Teams (o teams_id e unico) */
        await cliente.query('DELETE FROM turno WHERE teams_id = ANY($1::text[])', [pares.map((p) => p.teams_id)])
        const { rowCount } = await cliente.query(
          `UPDATE turno m SET teams_id = p.teams_id, teams_alterado_em = NULL
             FROM unnest($1::bigint[], $2::text[]) AS p(manual_id, teams_id)
            WHERE m.id = p.manual_id`,
          [pares.map((p) => p.manual_id), pares.map((p) => p.teams_id)],
        )
        adotados = rowCount
      }
    }

    let gravados = 0
    if (registros.length > 0) {
      const { rowCount } = await cliente.query(
        `INSERT INTO turno (cronograma_id, usuario_id, data_inicio, data_fim, hora_inicio, hora_fim,
                            titulo, subtitulo, cor, tipo, compartilhado, compartilhado_em, teams_id, teams_alterado_em)
         SELECT r.cronograma_id, r.usuario_id, r.data_inicio, r.data_fim, r.hora_inicio, r.hora_fim,
                r.titulo, r.subtitulo, r.cor, r.tipo, true, now(), r.teams_id, r.alterado
           FROM jsonb_to_recordset($1::jsonb) AS r(
                  cronograma_id bigint, usuario_id bigint, data_inicio date, data_fim date,
                  hora_inicio time, hora_fim time, titulo text, subtitulo text, cor text,
                  tipo text, teams_id text, alterado timestamptz)
         ON CONFLICT (teams_id) DO UPDATE
            SET cronograma_id = EXCLUDED.cronograma_id, usuario_id = EXCLUDED.usuario_id,
                data_inicio = EXCLUDED.data_inicio, data_fim = EXCLUDED.data_fim,
                hora_inicio = EXCLUDED.hora_inicio, hora_fim = EXCLUDED.hora_fim,
                titulo = EXCLUDED.titulo, subtitulo = EXCLUDED.subtitulo, cor = EXCLUDED.cor,
                tipo = EXCLUDED.tipo, compartilhado = true,
                teams_alterado_em = EXCLUDED.teams_alterado_em, atualizado_em = now()
          /* a leitura que saiu antes de uma edicao do site chega com a versao velha: nao volta atras */
          WHERE (turno.teams_alterado_em IS NULL OR EXCLUDED.teams_alterado_em IS NULL
                 OR EXCLUDED.teams_alterado_em >= turno.teams_alterado_em)
            AND (turno.teams_alterado_em IS DISTINCT FROM EXCLUDED.teams_alterado_em
             OR turno.cronograma_id IS DISTINCT FROM EXCLUDED.cronograma_id
             OR turno.usuario_id IS DISTINCT FROM EXCLUDED.usuario_id)`,
        [JSON.stringify(registros)],
      )
      gravados = rowCount
    }

    /* o que sumiu do Teams sai daqui — so do tipo que veio, e so dentro do
       periodo que foi perguntado (o de fora nao foi conferido) */
    const apagar = async (prefixo, inicio) => {
      const ids = registros.filter((r) => r.teams_id.startsWith(prefixo)).map((r) => r.teams_id)
      const { rowCount } = await cliente.query(
        `DELETE FROM turno
          WHERE teams_id LIKE $1 AND data_inicio >= $2 AND data_fim <= $3
            AND coalesce(teams_alterado_em, 'epoch') < $5
            AND NOT (teams_id = ANY($4::text[]))`,
        [`${prefixo}%`, inicio, dia1, ids, comecou],
      )
      return rowCount
    }
    let removidos = await apagar('turno:', dia0)
    if (folgas) removidos += await apagar('folga:', folga0)
    if (abertos) removidos += await apagar('aberto:', dia0)

    /* a copia a mao de varios dias (ex.: 18 a 22, das 08:00 as 17:00) que o
       Teams cobre dia a dia com o mesmo horario tambem e repetida: sai. So a
       sem obra ligada, so dentro do periodo conferido e, como acima, so a
       copia ANTIGA ja compartilhada — feita antes de os turnos do Teams que a
       cobrem chegarem ao site */
    const { rowCount: repetidos } = await cliente.query(
      `DELETE FROM turno m
        WHERE m.teams_id IS NULL AND m.usuario_id IS NOT NULL AND m.obra_id IS NULL
          AND m.compartilhado
          AND m.data_inicio >= $1 AND m.data_fim <= $2
          AND EXISTS (SELECT 1 FROM turno t WHERE t.teams_id IS NOT NULL AND t.usuario_id = m.usuario_id)
          AND NOT EXISTS (
                SELECT 1 FROM generate_series(m.data_inicio, m.data_fim, interval '1 day') AS d(dia)
                 WHERE NOT EXISTS (
                         SELECT 1 FROM turno t
                          WHERE t.teams_id IS NOT NULL
                            AND t.usuario_id = m.usuario_id
                            AND d.dia::date BETWEEN t.data_inicio AND t.data_fim
                            AND t.hora_inicio IS NOT DISTINCT FROM m.hora_inicio
                            AND t.hora_fim IS NOT DISTINCT FROM m.hora_fim
                            AND t.criado_em > m.criado_em))`,
      [dia0, dia1],
    )

    return { gravados, removidos, semPessoa, adotados, repetidos }
  })

  return { configurada: true, ...resumo, recebidos: linhas.length + semPessoa, avisos }
}

/* ---------------- quando sincronizar ---------------- */

const ultimaPorPeriodo = new Map()
const emAndamento = new Map()

async function gravarEstado(estado) {
  await query(
    `INSERT INTO configuracao (chave, valor) VALUES ($1, $2)
     ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`,
    [CHAVE, JSON.stringify(estado)],
  ).catch((erro) => logger.error('turnos-teams', erro.message))
}

/** O que a tela mostra: ligado? quando foi a ultima? deu erro? */
export async function estadoDoTeams() {
  if (!(await integracaoConfigurada())) return { configurada: false }
  /* grava: o que muda no site tambem muda no Teams */
  const grava = await podeGravar()
  try {
    const { rows } = await query('SELECT valor FROM configuracao WHERE chave = $1', [CHAVE])
    const guardado = rows[0] ? JSON.parse(rows[0].valor) : {}
    return { configurada: true, grava, ultima: guardado.ultima ?? null, erro: guardado.erro ?? null, avisos: guardado.avisos ?? [] }
  } catch {
    return { configurada: true, grava, ultima: null, erro: null, avisos: [] }
  }
}

/** Sincroniza o periodo agora (o mesmo periodo nao roda duas vezes ao mesmo tempo). */
export function sincronizarAgora(de, ate) {
  const chave = `${de}:${ate}`
  if (emAndamento.has(chave)) return emAndamento.get(chave)
  const promessa = sincronizar(de, ate)
    .then(async (resumo) => {
      ultimaPorPeriodo.set(chave, Date.now())
      await gravarEstado({ ultima: new Date().toISOString(), erro: null, avisos: resumo.avisos ?? [], resumo })
      return resumo
    })
    .catch(async (erro) => {
      /* tabela ou coluna que ainda nao existe: a atualizacao 59 nao rodou */
      const mensagem =
        erro.code === '42703' || erro.code === '42P01'
          ? 'O banco ainda não tem os turnos do Teams (atualização 59 em core/db).'
          : erro.message
      ultimaPorPeriodo.set(chave, Date.now())
      logger.error('turnos-teams', mensagem)
      await gravarEstado({ ultima: new Date().toISOString(), erro: mensagem, avisos: [] })
      throw new Error(mensagem)
    })
    .finally(() => emAndamento.delete(chave))
  emAndamento.set(chave, promessa)
  return promessa
}

/** Este periodo (ou um maior que o cobre) ja veio do Teams ha pouco? */
function emDia(de, ate) {
  const limite = Date.now() - INTERVALO_MS
  for (const [chave, quando] of ultimaPorPeriodo) {
    if (quando < limite) ultimaPorPeriodo.delete(chave)
    else if (chave.slice(0, 10) <= de && chave.slice(11) >= ate) return true
  }
  return false
}

/**
 * Para o GET da aba: sincroniza o periodo se a ultima vez dele ja passou de
 * INTERVALO_MS, sem fazer a tela esperar mais do que ESPERA_MS, e nunca
 * derruba a leitura. Devolve o estado para a tela.
 */
export async function sincronizarSeVelho(de, ate) {
  if (!(await integracaoConfigurada())) return { configurada: false }
  if (!emDia(de, ate)) {
    await Promise.race([
      sincronizarAgora(de, ate).catch(() => null),
      new Promise((pronto) => setTimeout(pronto, ESPERA_MS)),
    ])
  }
  return estadoDoTeams()
}
