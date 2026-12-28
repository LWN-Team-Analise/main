/* ============================================================
   AVALIACAO DE DESEMPENHO (atualizacao 93)

   A prova que a supervisora monta e cada pessoa responde uma vez. A tela
   de montar, a de responder e a API usam este arquivo. O gabarito
   (`certas`, `aceitas`, `explicacao`) NUNCA vai para o navegador de quem
   ainda vai responder: a API manda `semGabarito(perguntas)` e quem corrige
   e o servidor.

   Pergunta: { id, tipo, titulo, pontos, explicacao, ... }
     unica      { opcoes: [{ id, texto }], certas: [id] }   uma certa
     multipla   { opcoes, certas: [id, id] }   acerta com todas, e so elas
     vf         { certas: ['v'] | ['f'] }      verdadeiro ou falso
     curta      { aceitas: ['texto', ...] }    sem diferenciar maiuscula e acento

   Resposta que viaja: { [idDaPergunta]: [ids] | 'texto' }
   ============================================================ */

export const TIPOS_PERGUNTA = [
  { id: 'unica', rotulo: 'Uma resposta certa' },
  { id: 'multipla', rotulo: 'Várias respostas certas' },
  { id: 'vf', rotulo: 'Verdadeiro ou falso' },
  { id: 'curta', rotulo: 'Resposta curta escrita' },
]
export const LIMITES_PROVA = { perguntas: 60, opcoes: 10, aceitas: 10, titulo: 150, enunciado: 1000, texto: 300, minutos: 600 }

export const OPCOES_VF = [
  { id: 'v', texto: 'Verdadeiro' },
  { id: 'f', texto: 'Falso' },
]
export const opcoesDe = (p) => (p.tipo === 'vf' ? OPCOES_VF : (p.opcoes ?? []))

/** Sem acento, maiuscula nem espaco a mais: "  São Paulo" -> "sao paulo". */
export const igualavel = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

const curto = (valor, maximo) => String(valor ?? '').trim().slice(0, maximo)

/** As perguntas limpas, so com os campos que existem. */
export function limparPerguntas(lista) {
  const usados = new Set()
  return (Array.isArray(lista) ? lista : []).slice(0, LIMITES_PROVA.perguntas).map((crua, i) => {
    const p = crua && typeof crua === 'object' ? crua : {}
    let id = curto(p.id, 40).replace(/[^\w-]/g, '') || `p${i + 1}`
    while (usados.has(id)) id = `${id}x`
    usados.add(id)
    const tipo = TIPOS_PERGUNTA.some((t) => t.id === p.tipo) ? p.tipo : 'unica'
    const limpa = {
      id,
      tipo,
      titulo: curto(p.titulo, LIMITES_PROVA.enunciado),
      pontos: Math.min(10, Math.max(1, Math.round(Number(p.pontos) || 1))),
      explicacao: curto(p.explicacao, LIMITES_PROVA.enunciado),
    }
    if (tipo === 'curta') {
      limpa.aceitas = (Array.isArray(p.aceitas) ? p.aceitas : [])
        .map((a) => curto(a, LIMITES_PROVA.texto))
        .filter(Boolean)
        .slice(0, LIMITES_PROVA.aceitas)
      return limpa
    }
    if (tipo !== 'vf') {
      limpa.opcoes = (Array.isArray(p.opcoes) ? p.opcoes : [])
        .slice(0, LIMITES_PROVA.opcoes)
        .map((o, n) => ({ id: curto(o?.id, 40).replace(/[^\w-]/g, '') || `o${n + 1}`, texto: curto(o?.texto, LIMITES_PROVA.texto) }))
        .filter((o, n, todas) => todas.findIndex((x) => x.id === o.id) === n)
    }
    const existem = new Set(opcoesDe(limpa).map((o) => o.id))
    limpa.certas = [...new Set((Array.isArray(p.certas) ? p.certas : []).map(String))].filter((c) => existem.has(c))
    if (tipo !== 'multipla') limpa.certas = limpa.certas.slice(0, 1)
    return limpa
  })
}

/** O que falta para publicar, ou '' (a frase diz a pergunta). */
export function erroParaPublicar(perguntas) {
  if (!perguntas.length) return 'Coloque ao menos uma pergunta.'
  for (const [i, p] of perguntas.entries()) {
    const qual = `Pergunta ${i + 1}`
    if (!p.titulo) return `${qual}: escreva o enunciado.`
    if (p.tipo === 'curta') {
      if (!p.aceitas.some(igualavel)) return `${qual}: escreva ao menos uma resposta aceita.`
      continue
    }
    const opcoes = opcoesDe(p)
    if (opcoes.length < 2) return `${qual}: coloque ao menos duas opções.`
    if (opcoes.some((o) => !o.texto)) return `${qual}: há uma opção sem texto.`
    if (!p.certas.length) return `${qual}: marque a resposta certa.`
  }
  return ''
}

/** As perguntas como quem responde pode ver: sem o gabarito. */
export const semGabarito = (perguntas) =>
  perguntas.map(({ id, tipo, titulo, pontos, opcoes }) => ({ id, tipo, titulo, pontos, ...(opcoes ? { opcoes } : {}) }))

/** So as respostas de perguntas que existem, no formato certo. */
export function limparRespostas(perguntas, respostas) {
  const cruas = respostas && typeof respostas === 'object' && !Array.isArray(respostas) ? respostas : {}
  const limpas = {}
  for (const p of perguntas) {
    if (!Object.hasOwn(cruas, p.id)) continue
    const valor = cruas[p.id]
    if (p.tipo === 'curta') limpas[p.id] = curto(valor, LIMITES_PROVA.texto)
    else {
      const existem = new Set(opcoesDe(p).map((o) => o.id))
      const marcadas = [...new Set((Array.isArray(valor) ? valor : []).map(String))].filter((id) => existem.has(id))
      limpas[p.id] = p.tipo === 'multipla' ? marcadas : marcadas.slice(0, 1)
    }
  }
  return limpas
}

export const respondida = (valor) => (Array.isArray(valor) ? valor.length > 0 : Boolean(String(valor ?? '').trim()))

export function acertou(pergunta, valor) {
  if (!respondida(valor)) return false
  if (pergunta.tipo === 'curta') return pergunta.aceitas.some((a) => igualavel(a) && igualavel(a) === igualavel(valor))
  return valor.length === pergunta.certas.length && pergunta.certas.every((c) => valor.includes(c))
}

/** A correcao: { acertos, total, nota } — a nota de 0 a 10, pelo peso de cada pergunta. */
export function corrigir(perguntas, respostas) {
  let acertos = 0
  let feitos = 0
  let pontos = 0
  for (const p of perguntas) {
    pontos += p.pontos
    if (acertou(p, respostas[p.id])) {
      acertos += 1
      feitos += p.pontos
    }
  }
  return { acertos, total: perguntas.length, nota: pontos ? Math.round((feitos / pontos) * 100) / 10 : 0 }
}

export const tomDaNota = (nota) => (nota >= 7 ? 'verde' : nota >= 5 ? 'laranja' : 'vermelho')
export const notaBR = (nota) => Number(nota ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
