/* ============================================================
   DESENVOLVIMENTO E CULTURA (atualizacao 93)

   O plano de desenvolvimento (PDI) de cada pessoa, com as acoes que ela
   vai cumprindo, e o mural de reconhecimentos.
   ============================================================ */

export const COMPETENCIAS = [
  { id: 'tecnica', rotulo: 'Conhecimento técnico' },
  { id: 'comunicacao', rotulo: 'Comunicação' },
  { id: 'lideranca', rotulo: 'Liderança' },
  { id: 'organizacao', rotulo: 'Organização e prazos' },
  { id: 'equipe', rotulo: 'Trabalho em equipe' },
  { id: 'seguranca', rotulo: 'Segurança do trabalho' },
  { id: 'cliente', rotulo: 'Atendimento ao cliente' },
]
export const COMPETENCIA_POR_ID = Object.fromEntries(COMPETENCIAS.map((c) => [c.id, c]))

export const VALORES = [
  { id: 'colaboracao', rotulo: 'Colaboração', tom: 'azul' },
  { id: 'qualidade', rotulo: 'Qualidade', tom: 'verde' },
  { id: 'iniciativa', rotulo: 'Iniciativa', tom: 'laranja' },
  { id: 'seguranca', rotulo: 'Segurança', tom: 'vermelho' },
  { id: 'aprendizado', rotulo: 'Aprendizado', tom: 'cinza' },
]
export const VALOR_POR_ID = Object.fromEntries(VALORES.map((v) => [v.id, v]))

/** O andamento do plano: { feitas, total, pct, situacao }. */
export function andamentoDoPlano(plano, hoje) {
  const total = plano.acoes.length
  const feitas = plano.acoes.filter((a) => a.feita).length
  const pct = total ? Math.round((feitas / total) * 100) : 0
  const situacao = total && feitas === total ? 'concluido' : plano.prazo && plano.prazo < hoje ? 'atrasado' : 'andamento'
  return { feitas, total, pct, situacao }
}
export const SITUACOES_PLANO = [
  { id: 'andamento', rotulo: 'Em andamento', tom: 'azul' },
  { id: 'atrasado', rotulo: 'Atrasados', tom: 'vermelho' },
  { id: 'concluido', rotulo: 'Concluídos', tom: 'verde' },
]
