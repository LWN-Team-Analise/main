import crypto from 'node:crypto'
import { erroDaSenha } from '../../src/domain/senha.js'

/**
 * Validação de força da senha NOVA (troca em Configurações, "Esqueci minha
 * senha" e o painel da TV). A regra é a de src/domain/senha.js, a mesma
 * que a tela mostra: mais de 6 caracteres e, no mínimo, uma letra
 * maiúscula, uma minúscula, um número e um caractere especial.
 *
 * @param {string} senha - A senha a ser validada
 * @returns {object} { valido: boolean, erros: string[] } — cada erro já é uma frase para a tela
 */
export function validarForcaSenha(senha) {
  if (!senha || typeof senha !== 'string') {
    return { valido: false, erros: ['A senha é obrigatória.'] }
  }

  const erros = []
  const falta = erroDaSenha(senha)
  if (falta) erros.push(falta)

  // Verifica senhas comuns e fracas
  const senhasComuns = [
    'password',
    '12345678',
    'qwerty',
    'abc123',
    'letmein',
    'welcome',
    'admin123',
    'senha123',
  ]
  if (senhasComuns.includes(senha.toLowerCase())) {
    erros.push('Esta senha é muito comum. Escolha uma mais segura.')
  }

  return {
    valido: erros.length === 0,
    erros,
  }
}

/**
 * A senha provisoria de uma conta: 12 caracteres sorteados, sem os que se
 * confundem na hora de ler (0/O, 1/l/I). Quem cadastra passa para a pessoa,
 * e o sistema pede a troca no primeiro acesso.
 */
export function gerarSenhaProvisoria() {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  return Array.from({ length: 12 }, () => letras[crypto.randomInt(letras.length)]).join('')
}

/**
 * Gera uma senha forte aleatória.
 * @param {number} tamanho - Tamanho da senha (padrão: 16)
 * @returns {string} Senha gerada
 */
export function gerarSenhaForte(tamanho = 16) {
  const letrasMaiusculas = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const letrasMinusculas = 'abcdefghijklmnopqrstuvwxyz'
  const numeros = '0123456789'
  const especiais = '!@#$%^&*()_+-=[]{}|;:,.<>?'

  const todos = letrasMaiusculas + letrasMinusculas + numeros + especiais
  /* crypto, e nao Math.random: a senha temporaria e um segredo, e a
     sequencia do Math.random da para prever */
  const sorteio = (texto) => texto[crypto.randomInt(texto.length)]

  // Garante pelo menos um de cada tipo
  const letras = [
    sorteio(letrasMaiusculas),
    sorteio(letrasMinusculas),
    sorteio(numeros),
    sorteio(especiais),
  ]

  // Preenche o resto
  while (letras.length < tamanho) letras.push(sorteio(todos))

  // Embaralha (Fisher-Yates: o sort com aleatorio nao embaralha por igual)
  for (let i = letras.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1)
    ;[letras[i], letras[j]] = [letras[j], letras[i]]
  }
  return letras.join('')
}
