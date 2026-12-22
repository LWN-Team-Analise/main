/* ============================================================
   OS PROJETOS DA EXCELENCIA (atualizacao 88)

   Gestao da Excelencia > Projetos. O que a tela (pages/Projetos) e a API
   (server/routes/projetos.js) dividem: as situacoes, os limites e as
   contas que as duas fazem igual.

   A situacao nao e escolhida: sai do % de avanco, que quem edita muda a
   mao. 0 e nao iniciado, 100 e concluido, o resto e em andamento. O
   projeto aberto com a previsao ja passada esta ATRASADO (um aviso a
   mais, nao uma situacao).
   ============================================================ */

export const SITUACOES_PROJETO = [
  { id: 'nao_iniciado', rotulo: 'Não iniciado', tom: 'cinza' },
  { id: 'em_andamento', rotulo: 'Em andamento', tom: 'azul' },
  { id: 'concluido', rotulo: 'Concluído', tom: 'verde' },
]
export const SITUACAO_PROJETO_POR_ID = Object.fromEntries(SITUACOES_PROJETO.map((s) => [s.id, s]))

export const LIMITES_PROJETO = {
  nome: 120,
  tipo: 80,
  descricao: 5000,
  texto: 2000,
  anexos: 20,
  /* o corpo do pedido vai ate 8 MB, e a data URL ocupa um terco a mais */
  bytesDoAnexo: 5 * 1024 * 1024,
}

/** 0 a 100, inteiro; o que nao for numero vira null. */
export function avancoValido(valor) {
  if (valor === '' || valor === null || valor === undefined) return null
  const n = Number(valor)
  if (!Number.isFinite(n)) return null
  return Math.min(100, Math.max(0, Math.round(n)))
}

/** 'nao_iniciado' | 'em_andamento' | 'concluido' */
export function situacaoDoProjeto(avanco) {
  const n = Number(avanco) || 0
  if (n >= 100) return 'concluido'
  if (n <= 0) return 'nao_iniciado'
  return 'em_andamento'
}

/** A previsao ja passou e o projeto nao chegou a 100%? `hoje` e 'AAAA-MM-DD'. */
export const projetoAtrasado = ({ avanco, previsao }, hoje) => Boolean(previsao && hoje && previsao < hoje && Number(avanco) < 100)
