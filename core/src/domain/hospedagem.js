/* ------------------------------------------------------------
   A HOSPEDAGEM DA OBRA (atualizacao 71)

   O check "Hospedagem" (tipo 'hospedagem', a pergunta Sim/Nao da 2a
   etapa) respondido Sim abre um calendario de dias soltos. Cada trecho
   de dias SEGUIDOS vira um check proprio, logo abaixo dele:

     09 a 15              -> um check: 09 a 15
     09 a 12, 14 e 15     -> dois: 09 a 12 e 14 a 15
     09, 11, 13 e 15      -> quatro, um por dia

   Esses checks nao contam para a etapa andar (nao estao no roteiro), mas
   a obra so se conclui com todos marcados — e enquanto isso eles constam
   como pendentes.

   Sem import nenhum: a API (server/routes/dados.js) usa o mesmo
   agrupamento para gravar os periodos.
   ------------------------------------------------------------ */

export const CHECK_HOSPEDAGEM = 'hospedagem'

/** Um ano de dias, no maximo, por pedido. */
export const DIAS_MAXIMOS_HOSPEDAGEM = 366

const DIA = /^\d{4}-\d{2}-\d{2}$/

/** 'AAAA-MM-DD' + 1 dia, sem passar por fuso. */
function diaSeguinte(iso) {
  const [a, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d + 1)).toISOString().slice(0, 10)
}

/**
 * Os dias escolhidos em trechos de dias seguidos: [{ de, ate }], em
 * ordem. Repetido e o que nao e data saem.
 */
export function periodosDosDias(dias) {
  const lista = [...new Set((dias ?? []).map(String).filter((d) => DIA.test(d)))].sort()
  const periodos = []
  for (const dia of lista) {
    const ultimo = periodos[periodos.length - 1]
    if (ultimo && diaSeguinte(ultimo.ate) === dia) ultimo.ate = dia
    else periodos.push({ de: dia, ate: dia })
  }
  return periodos
}

/** A volta: os periodos em dias soltos (o calendario abre com eles marcados). */
export function diasDosPeriodos(periodos) {
  const dias = []
  for (const { de, ate } of periodos ?? []) {
    if (!DIA.test(de ?? '') || !DIA.test(ate ?? '') || ate < de) continue
    for (let d = de; d <= ate; d = diaSeguinte(d)) dias.push(d)
  }
  return [...new Set(dias)].sort()
}

const curta = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

/** '09/12' (um dia so) ou '09/12 a 12/12'. */
export function textoDoPeriodo({ de, ate }) {
  return de === ate ? curta(de) : `${curta(de)} a ${curta(ate)}`
}

/** "09/12 a 12/12, 14/12 a 15/12 e 18/12" */
export function listaDePeriodos(periodos) {
  const textos = (periodos ?? []).map(textoDoPeriodo)
  if (textos.length <= 1) return textos.join('')
  return `${textos.slice(0, -1).join(', ')} e ${textos[textos.length - 1]}`
}

/**
 * Os periodos que valem na obra: os do check Hospedagem que esta
 * marcado e nao respondeu Nao. A API apaga os periodos quando a
 * resposta vira Nao ou o check sai — isto so protege a tela no meio do
 * caminho.
 */
export function hospedagensDaObra(obra) {
  return (obra?.hospedagens ?? []).filter((h) => {
    const marca = obra.checks?.[h.checkId]
    return Boolean(marca) && marca.resposta !== false
  })
}

/** Os periodos de UM check Hospedagem. */
export function hospedagensDoCheck(obra, checkId) {
  return hospedagensDaObra(obra).filter((h) => h.checkId === String(checkId))
}

/** Os que ainda nao foram marcados: travam a conclusao da obra. */
export function hospedagensPendentes(obra) {
  return hospedagensDaObra(obra).filter((h) => !h.feitoEm)
}
