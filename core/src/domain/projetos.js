/* ============================================================
   OS PROJETOS DA EXCELENCIA (atualizacoes 88 e 91)

   Gestao da Excelencia > Projetos. O que a tela (pages/Projetos) e a API
   (server/routes/projetos.js) dividem: as situacoes, as prioridades, os
   limites, as contas que as duas fazem igual e o modelo da planilha
   "Controle de Entregas" (exportar e importar).

   A situacao e escolhida por quem edita (atualizacao 91), e o % de avanco a
   ajusta sozinho nos extremos: chegou a 100, concluido; voltou a 0, nao
   iniciado; saiu do 0 ou do 100, em andamento. "Aguardando validacao" so
   sai na mao. O projeto aberto com o prazo ja passado (o novo prazo, se
   houver; senao a previsao) esta ATRASADO — um aviso a mais, nao uma
   situacao.
   ============================================================ */

export const SITUACOES_PROJETO = [
  { id: 'nao_iniciado', rotulo: 'Não iniciado', tom: 'cinza', planilha: 'Não iniciada' },
  { id: 'em_andamento', rotulo: 'Em andamento', tom: 'azul', planilha: 'Em andamento' },
  { id: 'aguardando_validacao', rotulo: 'Aguardando validação', tom: 'laranja', planilha: 'Aguardando validação' },
  { id: 'concluido', rotulo: 'Concluído', tom: 'verde', planilha: 'Concluída' },
]
export const SITUACAO_PROJETO_POR_ID = Object.fromEntries(SITUACOES_PROJETO.map((s) => [s.id, s]))

export const PRIORIDADES_PROJETO = [
  { id: 'urgente', rotulo: 'Urgente', tom: 'vermelho' },
  { id: 'alta', rotulo: 'Alta', tom: 'laranja' },
  { id: 'media', rotulo: 'Média', tom: 'azul' },
  { id: 'baixa', rotulo: 'Baixa', tom: 'cinza' },
]
export const PRIORIDADE_PROJETO_POR_ID = Object.fromEntries(PRIORIDADES_PROJETO.map((p) => [p.id, p]))

export const LIMITES_PROJETO = {
  nome: 120,
  tipo: 80,
  descricao: 5000,
  texto: 2000,
  link: 600,
  validacao: 120,
  anexos: 20,
  /* o corpo do pedido vai ate 8 MB, e a data URL ocupa um terco a mais */
  bytesDoAnexo: 5 * 1024 * 1024,
  /* as linhas de uma importacao */
  importacao: 500,
}

/** 0 a 100, inteiro; o que nao for numero vira null. */
export function avancoValido(valor) {
  if (valor === '' || valor === null || valor === undefined) return null
  const n = Number(valor)
  if (!Number.isFinite(n)) return null
  return Math.min(100, Math.max(0, Math.round(n)))
}

/** A situacao que o % daria sozinho: 'nao_iniciado' | 'em_andamento' | 'concluido'. */
export function situacaoDoProjeto(avanco) {
  const n = Number(avanco) || 0
  if (n >= 100) return 'concluido'
  if (n <= 0) return 'nao_iniciado'
  return 'em_andamento'
}

/**
 * A situacao depois de o % mudar. Nos extremos o % manda (100 conclui, 0
 * volta a nao iniciado); no meio, so tira do "nao iniciado" e do
 * "concluido" — quem estava aguardando validacao continua aguardando.
 */
export function situacaoAoMudarAvanco(atual, avanco) {
  const n = Number(avanco) || 0
  if (n >= 100) return 'concluido'
  if (n <= 0) return 'nao_iniciado'
  return atual === 'nao_iniciado' || atual === 'concluido' || !SITUACAO_PROJETO_POR_ID[atual] ? 'em_andamento' : atual
}

/** O prazo que vale: o novo prazo, se houver; senao a previsao. 'AAAA-MM-DD' ou null. */
export const prazoDoProjeto = (p) => p?.novoPrazo || p?.previsao || null

/** O prazo ja passou e o projeto nao foi concluido? `hoje` e 'AAAA-MM-DD'. */
export function projetoAtrasado(p, hoje) {
  const prazo = prazoDoProjeto(p)
  const concluido = p?.situacao ? p.situacao === 'concluido' : Number(p?.avanco) >= 100
  return Boolean(prazo && hoje && prazo < hoje && !concluido)
}

/* ============================================================
   A PLANILHA "CONTROLE DE ENTREGAS"

   O modelo que a Excelencia ja usava: o titulo "CONTROLE DE ENTREGAS –
   NOME", o subtitulo, os quatro numeros (total, em andamento, aguardando
   validacao, atrasadas) e, depois, a tabela com estas colunas, nesta
   ordem. Exportada com "Todos", ganha a coluna Responsavel no fim. So se
   importa a planilha que tem o titulo e as colunas assim.
   ============================================================ */

export const TITULO_DA_PLANILHA = 'CONTROLE DE ENTREGAS'
export const SUBTITULO_DA_PLANILHA = 'Acompanhamento de tarefas, prazos, validações e desenvolvimento'

export const COLUNAS_DA_PLANILHA = [
  { id: 'id', titulo: 'ID', largura: 7 },
  { id: 'solicitadoEm', titulo: 'Data da solicitação', largura: 14, data: true },
  { id: 'nome', titulo: 'Tarefa', largura: 32 },
  { id: 'descricao', titulo: 'Descrição da atividade', largura: 48 },
  { id: 'resultado', titulo: 'Resultado esperado', largura: 32 },
  { id: 'tipo', titulo: 'Categoria', largura: 22 },
  { id: 'prioridade', titulo: 'Prioridade', largura: 11 },
  { id: 'previsao', titulo: 'Prazo', largura: 12, data: true },
  { id: 'situacao', titulo: 'Status', largura: 20 },
  { id: 'avanco', titulo: '% concluído', largura: 11 },
  { id: 'entregueEm', titulo: 'Data real da entrega', largura: 14, data: true },
  { id: 'linkEntrega', titulo: 'Link da entrega', largura: 30 },
  /* "Observações do Luis": o nome muda com quem exporta */
  { id: 'observacoes', titulo: 'Observações do', largura: 30, comeco: true },
  { id: 'validacao', titulo: 'Validação', largura: 13 },
  { id: 'feedback', titulo: 'Feedback', largura: 30 },
  { id: 'novoPrazo', titulo: 'Novo prazo', largura: 12, data: true },
]
export const COLUNA_RESPONSAVEL = { id: 'responsavel', titulo: 'Responsável', largura: 26 }

/** Texto sem acento, minusculo e de espacos simples: para comparar cabecalhos e nomes. */
export const semAcento = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

/** 'Não iniciada' -> 'nao_iniciado'; 'Atrasada' conta como em andamento. Sem jeito, null. */
export function situacaoDaPlanilha(texto) {
  const t = semAcento(texto)
  if (!t) return null
  if (t.startsWith('conclu') || t === 'finalizada' || t === 'entregue') return 'concluido'
  if (t.startsWith('aguard') || t.includes('validac')) return 'aguardando_validacao'
  if (t.startsWith('nao inic') || t === 'pendente' || t === 'a fazer') return 'nao_iniciado'
  if (t.startsWith('em andamento') || t.startsWith('andamento') || t.startsWith('atrasad') || t.startsWith('em execuc')) return 'em_andamento'
  return null
}

/** 'Média' -> 'media'. Sem jeito, null. */
export function prioridadeDaPlanilha(texto) {
  const t = semAcento(texto)
  return PRIORIDADES_PROJETO.find((p) => semAcento(p.rotulo) === t || p.id === t)?.id ?? null
}

/** '100%', '100', 1 (o Excel guarda 100% como 1), 0.5 -> 0 a 100. Vazio, null. */
export function avancoDaPlanilha(valor) {
  if (valor === '' || valor === null || valor === undefined) return null
  /* a celula de % do Excel guarda a fracao: 1 e 100%, 0,5 e 50% */
  if (typeof valor === 'number') return avancoValido(valor > 0 && valor <= 1 ? valor * 100 : valor)
  const t = String(valor).replace('%', '').replace(',', '.').trim()
  if (!t) return null
  return avancoValido(t)
}
