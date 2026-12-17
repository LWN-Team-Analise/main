/* ============================================================
   CENTRAL DE DEMANDAS (atualizacao 82)

   O que qualquer pessoa pede a Excelencia (Seu espaco > Solicitações à
   Excelência) e a Excelencia atende (Gestão da Excelência > Central de
   Demandas). Aqui ficam as regras, sem React: a API
   (server/routes/demandas.js) e as telas usam as mesmas.

   O caminho: o pedido entra "Aguardando aprovação", ja classificado pelas
   regras de prioridade; a supervisao aprova (com prioridade e prazo, e quem
   aprova vira o responsavel), rejeita com o motivo ou pede informacoes; quem
   atende executa, registra as horas e conclui; quem pediu avalia.
   ============================================================ */

import { nomeDoFeriado } from './ponto.js'

/** Na ordem do caminho. `tom` e a cor do selo (Demandas.css). */
export const STATUS = [
  { id: 'aguardando_aprovacao', rotulo: 'Aguardando aprovação', tom: 'laranja', descricao: 'Solicitação recebida pela Excelência.' },
  { id: 'aprovada', rotulo: 'Aprovada', tom: 'azul', descricao: 'Solicitação validada para atendimento.' },
  { id: 'em_andamento', rotulo: 'Em andamento', tom: 'azul', descricao: 'Atendimento iniciado.' },
  { id: 'aguardando_informacoes', rotulo: 'Aguardando informações', tom: 'laranja', descricao: 'Depende de informações de quem pediu.' },
  { id: 'aguardando_terceiros', rotulo: 'Aguardando terceiros', tom: 'laranja', descricao: 'Depende de outro responsável ou fornecedor.' },
  { id: 'convertida_projeto', rotulo: 'Convertida em projeto', tom: 'cinza', descricao: 'Demanda vinculada a um projeto.' },
  { id: 'concluida', rotulo: 'Concluída', tom: 'verde', descricao: 'Atendimento finalizado.' },
  { id: 'rejeitada', rotulo: 'Rejeitada', tom: 'vermelho', descricao: 'Solicitação não aprovada, com justificativa.' },
  { id: 'cancelada', rotulo: 'Cancelada', tom: 'cinza', descricao: 'Solicitação encerrada sem execução.' },
]
export const STATUS_POR_ID = Object.fromEntries(STATUS.map((s) => [s.id, s]))

/** As que acabaram: nao contam prazo nem recebem mais nada. */
export const ENCERRADAS = ['concluida', 'rejeitada', 'cancelada']
/** As que ja foram aprovadas e seguem abertas (o card "Em andamento" do painel). */
export const EM_ATENDIMENTO = ['aprovada', 'em_andamento', 'aguardando_informacoes', 'aguardando_terceiros', 'convertida_projeto']

/** Da mais critica para a menos: a ordem e a que decide entre duas regras. */
export const PRIORIDADES = [
  { id: 'P1', rotulo: 'Crítica', criterio: 'Paralisação operacional ou risco de segurança.' },
  { id: 'P2', rotulo: 'Alta', criterio: 'Impedimento de atividade essencial.' },
  { id: 'P3', rotulo: 'Normal', criterio: 'Demanda sem impedimento operacional significativo.' },
  { id: 'P4', rotulo: 'Baixa', criterio: 'Melhorias e solicitações não urgentes.' },
]
export const PRIORIDADE_POR_ID = Object.fromEntries(PRIORIDADES.map((p) => [p.id, p]))

export const LIMITES_DEMANDA = {
  assunto: 120,
  descricao: 5000,
  texto: 2000,
  anexos: 10,
  /* o corpo do pedido vai ate 8 MB, e a data URL ocupa um terco a mais */
  bytesDoAnexo: 5 * 1024 * 1024,
  minutosPorRegistro: 24 * 60,
  palavras: 30,
}

/* o primeiro retorno de fabrica, quando nada foi configurado */
export const RETORNO_PADRAO = 2

/** 7 -> '#007' */
export const numeroDaDemanda = (n) => `#${String(n ?? '').padStart(3, '0')}`

/** 95 -> '1h35' ; 60 -> '1h' ; 20 -> '20min' */
export function duracao(minutos) {
  const total = Math.max(0, Math.round(Number(minutos) || 0))
  const h = Math.floor(total / 60)
  const m = total % 60
  if (!h) return `${m}min`
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`
}

/* ---------------- a classificacao automatica ---------------- */

/** Sem acento e em minusculas. */
export const simples = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

/** A palavra (ou a frase) esta no texto, do comeco de uma palavra em diante? */
function temPalavra(texto, palavra) {
  const p = simples(palavra).trim()
  if (!p) return false
  for (let i = texto.indexOf(p); i >= 0; i = texto.indexOf(p, i + 1)) {
    if (i === 0 || !/[a-z0-9]/.test(texto[i - 1])) return true
  }
  return false
}

/** Quantas condicoes a regra tem (a regra sem nenhuma nunca vale). */
const condicoes = (r) => [r.categoriaId, r.subcategoriaId, r.setorId, r.palavras?.length > 0].filter(Boolean).length

/**
 * A regra que vale para a demanda, ou null. Toda condicao preenchida
 * precisa bater; das palavras-chave, basta uma. Entre varias, a de maior
 * criticidade; empatou, a mais especifica.
 */
export function classificar({ categoriaId, subcategoriaId, setorId, assunto, descricao }, regras) {
  const texto = simples(`${assunto ?? ''}\n${descricao ?? ''}`)
  const bate = (r) =>
    r.ativa !== false &&
    condicoes(r) > 0 &&
    (!r.categoriaId || String(r.categoriaId) === String(categoriaId ?? '')) &&
    (!r.subcategoriaId || String(r.subcategoriaId) === String(subcategoriaId ?? '')) &&
    (!r.setorId || String(r.setorId) === String(setorId ?? '')) &&
    (!r.palavras?.length || r.palavras.some((p) => temPalavra(texto, p)))
  return (
    (regras ?? [])
      .filter(bate)
      .sort((a, b) => a.prioridade.localeCompare(b.prioridade) || condicoes(b) - condicoes(a))[0] ?? null
  )
}

/**
 * Os dias uteis do prazo `tipo` ('retorno' | 'atendimento'): vale o mais
 * especifico — categoria e prioridade, so a categoria, so a prioridade e,
 * por ultimo, o geral. null = ninguem cadastrou.
 */
export function diasDoPrazo(prazos, tipo, { categoriaId = null, prioridade = null } = {}) {
  const peso = (p) => (p.categoriaId ? 2 : 0) + (p.prioridade ? 1 : 0)
  const serve = (prazos ?? [])
    .filter(
      (p) =>
        p.tipo === tipo &&
        (!p.categoriaId || String(p.categoriaId) === String(categoriaId ?? '')) &&
        (!p.prioridade || p.prioridade === prioridade),
    )
    .sort((a, b) => peso(b) - peso(a))[0]
  return serve?.dias ?? (tipo === 'retorno' ? RETORNO_PADRAO : null)
}

/* ---------------- os dias uteis ----------------
   Sabado, domingo e feriado nao contam: os nacionais e os de Sao Paulo
   (domain/ponto.js), mais os `feriados` que a empresa marcou na agenda. */

const maisDias = (iso, n) => {
  const [a, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10)
}

export function ehDiaUtil(iso, feriados = null) {
  const [a, m, d] = iso.split('-').map(Number)
  const semana = new Date(Date.UTC(a, m - 1, d)).getUTCDay()
  return semana !== 0 && semana !== 6 && !nomeDoFeriado(iso) && !feriados?.has(iso)
}

/** O `n`-esimo dia util depois de `iso`. */
export function somarDiasUteis(iso, n, feriados = null) {
  let dia = iso
  for (let faltam = Math.max(0, Math.min(400, Math.trunc(n))); faltam > 0; ) {
    dia = maisDias(dia, 1)
    if (ehDiaUtil(dia, feriados)) faltam -= 1
  }
  return dia
}

/** Quantos dias uteis de `de` ate `ate` (negativo quando ja passou). */
export function diasUteisEntre(de, ate, feriados = null) {
  if (de === ate) return 0
  const [ini, fim, sinal] = de < ate ? [de, ate, 1] : [ate, de, -1]
  let n = 0
  for (let dia = ini, i = 0; dia < fim && i < 800; i += 1) {
    dia = maisDias(dia, 1)
    if (ehDiaUtil(dia, feriados)) n += 1
  }
  return n * sinal
}

/**
 * O prazo que esta correndo: antes da primeira resposta da Excelencia, o do
 * retorno; depois da aprovacao, o do atendimento. null = nenhum.
 */
export function prazoCorrendo(d) {
  if (ENCERRADAS.includes(d.status)) return null
  if (d.prazo) return { tipo: 'atendimento', dia: d.prazo }
  if (d.prazoRetorno && !d.primeiroRetornoEm) return { tipo: 'retorno', dia: d.prazoRetorno }
  return null
}

/** 'vencido', 'proximo' (vence hoje ou no proximo dia util), 'ok' ou null. */
export function situacaoDoPrazo(d, hoje, feriados = null) {
  const prazo = prazoCorrendo(d)
  if (!prazo) return null
  if (prazo.dia < hoje) return 'vencido'
  return diasUteisEntre(hoje, prazo.dia, feriados) <= 1 ? 'proximo' : 'ok'
}
