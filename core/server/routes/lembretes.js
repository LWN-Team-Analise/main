import { Router } from 'express'
import { query } from '../db.js'
import { cargoPode, exigeSessao, meuCargo, tratar } from '../sessao.js'
import { logger } from '../logger.js'
import { treinamentosDe } from './treinamentos.js'
import { FUNIL_TAREFAS } from '../../src/domain/qualidade.js'

/* ============================================================
   /api/lembretes — o LEMBRETE INDIVIDUAL da pagina inicial (14/12)

     GET /    { itens, hoje } — o que esta pendente para quem esta logado

   Ninguem cadastra lembrete: ele sai sozinho do que ja existe no sistema,
   so para a pessoa, e some quando ela resolve:

     treinamento   os que ela deve assistir e ainda nao concluiu
                   (`ver_treinamentos`);
     documento     os documentos da Qualidade em que ela e a responsavel,
                   abertos, com o prazo vencido ou nos proximos 7 dias
                   (`ver_documentos`);
     qualidade     as tarefas da Qualidade que foram dadas a ela
                   (atualizacao 78), no mesmo prazo. Sem permissao: a tarefa
                   pode ir para alguem de outro setor;
     ponto         a folha dos tres ultimos meses fechados que tem
                   marcacao e ainda nao foi assinada (`ver_ponto`).

   As tarefas das obras (os checks do setor dela com prazo) a tela junta
   sozinha: ela ja tem as obras carregadas (src/pages/Home/useTarefas.js).

   Cada fonte e independente: a que falhar (ou o banco sem a tabela dela)
   fica de fora, e as outras aparecem.
   ============================================================ */

const router = Router()

/* o documento entra quando o prazo esta a esta distancia (ou passou) */
const DIAS_DOCUMENTO = 7

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/** Hoje no Brasil, 'AAAA-MM-DD'. */
const hojeNoBrasil = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())

const dataBr = (iso) => String(iso).slice(0, 10).split('-').reverse().join('/')

/** 'AAAA-MM-DD' somando dias (sem fuso: so o calendario). */
function somarDias(iso, dias) {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

/** O primeiro e o ultimo dia do mes `atras` meses antes do de `hoje`. */
function mesFechado(hoje, atras) {
  const [ano, mes] = hoje.split('-').map(Number)
  const inicio = new Date(Date.UTC(ano, mes - 1 - atras, 1))
  const fim = new Date(Date.UTC(ano, mes - atras, 0))
  return {
    inicio: inicio.toISOString().slice(0, 10),
    fim: fim.toISOString().slice(0, 10),
    nome: `${MESES[inicio.getUTCMonth()]} de ${inicio.getUTCFullYear()}`,
  }
}

/** "vence hoje", "venceu há 2 dias", "vence amanhã", "vence em 5 dias" */
function quandoVence(prazo, hoje) {
  const dias = Math.round((new Date(`${prazo}T12:00:00Z`) - new Date(`${hoje}T12:00:00Z`)) / 86400000)
  if (dias === 0) return 'vence hoje'
  if (dias === 1) return 'vence amanhã'
  if (dias === -1) return 'venceu ontem'
  if (dias < 0) return `venceu há ${-dias} dias`
  return `vence em ${dias} dias (${dataBr(prazo)})`
}

/** Roda a fonte; a que falha fica de fora (e vai para o log, se nao for so o banco sem a tabela). */
async function fonte(nome, fazer) {
  try {
    return await fazer()
  } catch (erro) {
    if (erro.code !== '42P01' && erro.code !== '42703') logger.warn(`lembretes/${nome}`, erro.message)
    return []
  }
}

async function deTreinamentos(usuarioId, hoje) {
  const lista = await treinamentosDe(usuarioId)
  return lista
    /* o bloqueado da trilha ainda nao e com a pessoa: abre depois do anterior */
    .filter((t) => !t.progresso?.concluidoEm && !t.bloqueado)
    .map((t) => ({
      id: `treinamento-${t.id}`,
      tipo: 'treinamento',
      titulo: t.titulo,
      texto: t.prazo
        ? `Treinamento para assistir: ${quandoVence(t.prazo, hoje)}.`
        : t.progresso
          ? 'Treinamento começado: falta terminar.'
          : 'Treinamento para assistir.',
      prazo: t.prazo,
      atrasado: Boolean(t.prazo && t.prazo < hoje),
      link: '/app/treinamentos',
    }))
}

async function deDocumentos(usuarioId, hoje, tarefas) {
  const { rows } = await query(
    `SELECT d.id, d.titulo, to_char(d.prazo, 'YYYY-MM-DD') AS prazo, cl.nome AS cliente
       FROM qualidade_documento d
       LEFT JOIN cliente cl ON cl.id = d.cliente_id
      WHERE d.responsavel_id = $1 AND d.status = 'aberto' AND d.prazo IS NOT NULL AND d.prazo <= $2::date
        AND (d.funil = '${FUNIL_TAREFAS}') = $3
      ORDER BY d.prazo, d.id
      LIMIT 20`,
    [usuarioId, somarDias(hoje, DIAS_DOCUMENTO), tarefas],
  )
  return rows.map((l) => ({
    id: `documento-${l.id}`,
    tipo: tarefas ? 'qualidade' : 'documento',
    titulo: l.titulo,
    texto: `${tarefas ? `Tarefa da Qualidade${l.cliente ? ` (${l.cliente})` : ''}` : 'Documento da Qualidade sob sua responsabilidade'}: ${quandoVence(l.prazo, hoje)}.`,
    prazo: l.prazo,
    atrasado: l.prazo < hoje,
    link: tarefas ? '/app/tarefas' : '/app/qualidade/documentos',
  }))
}

/** As folhas de ponto fechadas e ainda sem a assinatura da pessoa (tambem em meuPainel.js). */
export async function folhasPorAssinar(usuarioId, hoje) {
  const { rows: eu } = await query("SELECT nullif(btrim(cpf), '') AS cpf FROM usuario WHERE id = $1", [usuarioId])
  const cpf = eu[0]?.cpf
  if (!cpf) return []
  const itens = []
  for (const atras of [1, 2, 3]) {
    const mes = mesFechado(hoje, atras)
    const { rows } = await query(
      `SELECT to_char(min(p.data), 'YYYY-MM-DD') AS primeiro, to_char(max(p.data), 'YYYY-MM-DD') AS ultimo
         FROM ponto_dia p
        WHERE p.cpf = $1 AND p.data BETWEEN $2 AND $3`,
      [cpf, mes.inicio, mes.fim],
    )
    const { primeiro, ultimo } = rows[0] ?? {}
    if (!primeiro) continue
    const { rows: assinada } = await query(
      'SELECT 1 FROM ponto_assinatura a WHERE a.cpf = $1 AND a.inicio <= $2 AND a.fim >= $3 LIMIT 1',
      [cpf, primeiro, ultimo],
    )
    if (assinada.length > 0) continue
    itens.push({
      id: `ponto-${mes.inicio.slice(0, 7)}`,
      tipo: 'ponto',
      titulo: `Folha de ponto de ${mes.nome}`,
      texto: 'Confira e assine a sua folha de ponto.',
      prazo: null,
      /* o mes de antes do ultimo ja esta atrasado */
      atrasado: atras > 1,
      link: '/app/ponto',
    })
  }
  return itens
}

router.get('/', exigeSessao, async (req, res) => {
  try {
    const eu = req.dono.sub
    /* a tela da TV (PainelTv) nem pede: o card dela nao mostra lembrete */
    const cargo = await meuCargo(eu)
    const hoje = hojeNoBrasil()
    const partes = await Promise.all([
      cargoPode(cargo, 'ver_treinamentos') ? fonte('treinamentos', () => deTreinamentos(eu, hoje)) : [],
      cargoPode(cargo, 'ver_documentos') ? fonte('documentos', () => deDocumentos(eu, hoje, false)) : [],
      cargoPode(cargo, 'ver_tarefas') ? fonte('tarefas da qualidade', () => deDocumentos(eu, hoje, true)) : [],
      cargoPode(cargo, 'ver_ponto') ? fonte('ponto', () => folhasPorAssinar(eu, hoje)) : [],
    ])
    return res.json({ itens: partes.flat(), hoje })
  } catch (erro) {
    return tratar(erro, res, 'lembretes')
  }
})

export default router
