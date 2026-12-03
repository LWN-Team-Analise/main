/* ============================================================
   A REGRA DA SENHA NOVA — a mesma na tela (Configuracoes e o
   "Esqueci minha senha", com a lista em components/RegrasSenha) e na
   API (server/utils/senha.js, que o /api/auth/senha e o
   /api/auth/redefinir usam). Sem React e sem imports.

   Mais de 6 caracteres e, no minimo, uma letra maiuscula, uma
   minuscula, um numero e um caractere especial.
   ============================================================ */

/* "mais de 6": 7 caracteres ou mais */
export const SENHA_MINIMO = 7

/* `rotulo` e a linha da lista na tela; `falta` entra na frase do erro */
export const REGRAS_SENHA = [
  { id: 'tamanho', rotulo: 'Mais de 6 caracteres', falta: 'mais de 6 caracteres', cumpre: (s) => s.length >= SENHA_MINIMO },
  { id: 'maiuscula', rotulo: 'Uma letra maiúscula', falta: 'uma letra maiúscula', cumpre: (s) => /\p{Lu}/u.test(s) },
  { id: 'minuscula', rotulo: 'Uma letra minúscula', falta: 'uma letra minúscula', cumpre: (s) => /\p{Ll}/u.test(s) },
  { id: 'numero', rotulo: 'Um número', falta: 'um número', cumpre: (s) => /\d/.test(s) },
  /* especial = o que nao e letra, numero nem espaco: ! @ # $ % & * . - _ ... */
  {
    id: 'especial',
    rotulo: 'Um caractere especial (! @ # $ % & *)',
    falta: 'um caractere especial (! @ # $ % & *)',
    cumpre: (s) => /[^\p{L}\p{N}\s]/u.test(s),
  },
]

/** As regras que a senha ainda nao cumpre. */
export const regrasQueFaltam = (senha) => REGRAS_SENHA.filter((r) => !r.cumpre(String(senha ?? '')))

/**
 * '' quando a senha serve; senao, a frase do que falta:
 * "A senha precisa ter uma letra maiúscula e um número."
 */
export function erroDaSenha(senha) {
  const faltam = regrasQueFaltam(senha).map((r) => r.falta)
  if (!faltam.length) return ''
  const lista = faltam.length === 1 ? faltam[0] : `${faltam.slice(0, -1).join(', ')} e ${faltam[faltam.length - 1]}`
  return `A senha precisa ter ${lista}.`
}
