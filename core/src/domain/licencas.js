/* ============================================================
   LICENCAS (atualizacao 93) — as regras que a tela
   (pages/Excelencia/Licencas.jsx) e a API (server/routes/licencas.js) usam
   ============================================================ */

export const TIPOS_LICENCA = [
  { id: 'software', rotulo: 'Programa ou sistema' },
  { id: 'site', rotulo: 'Site com login e senha' },
  { id: 'documento', rotulo: 'Documento' },
  { id: 'pdf', rotulo: 'PDF' },
  { id: 'link', rotulo: 'Link' },
]
export const TIPO_LICENCA_POR_ID = Object.fromEntries(TIPOS_LICENCA.map((t) => [t.id, t]))

export const PERIODICIDADES = [
  { id: 'unico', rotulo: 'Pagamento único' },
  { id: 'mensal', rotulo: 'Mensal' },
  { id: 'anual', rotulo: 'Anual' },
]

/** A validade: na ordem dos cartoes. `tom` e a cor (Demandas.css). */
export const VALIDADES = [
  { id: 'valida', rotulo: 'Em dia', tom: 'verde' },
  { id: 'vencendo', rotulo: 'Vencem em 30 dias', tom: 'laranja' },
  { id: 'vencida', rotulo: 'Vencidas', tom: 'vermelho' },
  { id: 'sem_prazo', rotulo: 'Sem vencimento', tom: 'cinza' },
]
export const VALIDADE_POR_ID = Object.fromEntries(VALIDADES.map((v) => [v.id, v]))

export const LIMITE_ARQUIVO_LICENCA = 10 * 1024 * 1024

/* o que pode ser guardado, pela extensao: o tipo com que o arquivo e
   devolvido sai daqui, e nunca do que o navegador disse no envio */
export const ARQUIVOS_LICENCA = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  txt: 'text/plain; charset=utf-8',
}
export const ACEITA_LICENCA = Object.keys(ARQUIVOS_LICENCA).map((e) => `.${e}`).join(',')

export const extensaoDe = (nome) => (String(nome ?? '').match(/\.([a-z0-9]+)$/i)?.[1] ?? '').toLowerCase()

const dias = (de, ate) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000)

/** Quantos dias faltam para vencer (negativo = ja venceu), ou null sem vencimento. */
export const diasParaVencer = (vencimento, hoje) => (vencimento ? dias(hoje, vencimento) : null)

export function validadeDe(vencimento, hoje) {
  const faltam = diasParaVencer(vencimento, hoje)
  if (faltam === null) return 'sem_prazo'
  if (faltam < 0) return 'vencida'
  return faltam <= 30 ? 'vencendo' : 'valida'
}

/** O endereco serve para virar link? So http e https (javascript: e outros ficam de fora). */
export function enderecoValido(valor) {
  try {
    return ['http:', 'https:'].includes(new URL(String(valor)).protocol)
  } catch {
    return false
  }
}
