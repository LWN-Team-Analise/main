/* ============================================================
   O ESTOQUE DE INSUMOS (atualizacao 94) — as regras do saldo, do consumo e
   da previsao. Sem React e sem banco: a API e a tela usam as mesmas.

   O estoque e a soma dos movimentos. O CONSUMO sao so as saidas (o que foi
   entregue a alguem); perda, descarte e ajuste mudam o estoque, mas nao
   entram na media.
   ============================================================ */

export const TIPOS_MOVIMENTO = [
  { id: 'entrada', rotulo: 'Entrada', tom: 'verde' },
  { id: 'saida', rotulo: 'Saída', tom: 'azul' },
  { id: 'perda', rotulo: 'Perda', tom: 'vermelho' },
  { id: 'descarte', rotulo: 'Descarte', tom: 'laranja' },
  { id: 'ajuste', rotulo: 'Ajuste', tom: 'cinza' },
]
/** Os que so entram com uma justificativa. */
export const PEDEM_JUSTIFICATIVA = ['perda', 'descarte', 'ajuste']

/* do mais urgente para o menos: a ordem da lista */
export const SITUACOES_ESTOQUE = [
  { id: 'esgotado', rotulo: 'Esgotado', tom: 'vermelho', texto: 'Não há mais nada em estoque.' },
  { id: 'critico', rotulo: 'Crítico', tom: 'vermelho', texto: 'Chegou ao estoque mínimo.' },
  { id: 'atencao', rotulo: 'Atenção', tom: 'laranja', texto: 'Perto de precisar repor.' },
  { id: 'normal', rotulo: 'Normal', tom: 'verde', texto: '' },
]
export const situacaoDoEstoque = (id) => SITUACOES_ESTOQUE.find((s) => s.id === id)

export const LIMITES_INSUMO = { nome: 120, unidade: 30, categoria: 60, quantidade: 999999, reposicao: 365, texto: 500 }

/** Quantos dias para tras entram na media de consumo. */
export const JANELA_DIAS = 90
/** Com menos que isto de historico, a media seria um chute. */
export const HISTORICO_MINIMO_DIAS = 30
export const HISTORICO_MINIMO_SAIDAS = 2
/* a compra sugerida cobre este tanto depois que a reposicao chega */
const COBERTURA_DIAS = 30
/* "Atencao" avisa ao menos com uma semana, mesmo na reposicao de um dia */
const AVISO_MINIMO_DIAS = 7

/**
 * A previsao de um item.
 *
 *   estoque, minimo, reposicaoDias   o de agora e o cadastro
 *   aEntregar      pedido e ainda nao entregue
 *   consumido      quanto saiu na janela (JANELA_DIAS)
 *   saidas         em quantas saidas
 *   diasDeHistorico  desde o primeiro movimento do item
 *
 * Devolve { temHistorico, mediaMensal, diasRestantes, situacao, sugestao };
 * sem historico, a media, os dias e a sugestao sao null.
 */
export function preverEstoque({ estoque, minimo, reposicaoDias, aEntregar = 0, consumido, saidas, diasDeHistorico }) {
  const temHistorico = diasDeHistorico >= HISTORICO_MINIMO_DIAS && saidas >= HISTORICO_MINIMO_SAIDAS
  const porDia = temHistorico ? consumido / Math.min(diasDeHistorico, JANELA_DIAS) : null
  const diasAteOMinimo = porDia ? (estoque - minimo) / porDia : null

  let situacao = 'normal'
  if (estoque <= 0) situacao = 'esgotado'
  else if (minimo > 0 && estoque <= minimo) situacao = 'critico'
  else if (diasAteOMinimo === null ? estoque <= minimo * 1.25 : diasAteOMinimo <= Math.max(reposicaoDias, AVISO_MINIMO_DIAS)) {
    situacao = 'atencao'
  }

  return {
    temHistorico,
    mediaMensal: porDia === null ? null : Math.round(porDia * 300) / 10,
    diasRestantes: porDia ? Math.max(0, Math.floor(estoque / porDia)) : null,
    situacao,
    /* o consumo ate a reposicao chegar e no mes seguinte, o minimo e o que
       ja foi pedido, menos o que ha */
    sugestao:
      porDia === null ? null : Math.max(0, Math.ceil(porDia * (reposicaoDias + COBERTURA_DIAS) + minimo + aEntregar - estoque)),
  }
}

/** "3 caixas", "1 galão", "2 pares": o plural das unidades de sempre. */
export function comUnidade(n, unidade) {
  const u = String(unidade || 'unidade')
  const numero = Number(n).toLocaleString('pt-BR')
  if (Math.abs(n) === 1 || u.length < 3) return `${numero} ${u}`
  if (/ão$/i.test(u)) return `${numero} ${u.slice(0, -2)}ões`
  if (/[rz]$/i.test(u)) return `${numero} ${u}es`
  return `${numero} ${u}${/[aeiou]$/i.test(u) ? 's' : ''}`
}
