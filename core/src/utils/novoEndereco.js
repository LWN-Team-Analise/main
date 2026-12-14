/**
 * O endereco do Atmosfera: ele passou a morar no NAS do escritorio, em
 * atmosfera.lwnengenharia.com.br (nas/LEIA-ME.md). O endereco antigo,
 * lwnengenharia.com.br/core, ainda abre o sistema da Vercel, que grava no
 * Neon — e o que fosse feito ali nao chegaria ao NAS.
 *
 * Quem usa: o aviso no meio da tela (components/NovoEndereco) e a
 * pesquisa dos clientes (pesquisa/main.jsx), que so troca de endereco.
 */

const ANTIGOS = ['lwnengenharia.com.br', 'www.lwnengenharia.com.br']
const NOVO = 'https://atmosfera.lwnengenharia.com.br'

/* para ver o aviso em desenvolvimento: /core/login?novo-endereco */
const TESTE = 'novo-endereco'

/** Esta aba esta no endereco antigo? (no NAS, pelo IP dele e no notebook, nao) */
export function noEnderecoAntigo() {
  if (ANTIGOS.includes(window.location.hostname)) return true
  return Boolean(import.meta.env.DEV) && new URLSearchParams(window.location.search).has(TESTE)
}

/** O mesmo ponto do sistema, no endereco novo. */
export function enderecoNovo() {
  const atual = new URL(window.location.href)
  atual.searchParams.delete(TESTE)
  return NOVO + atual.pathname + atual.search + atual.hash
}
