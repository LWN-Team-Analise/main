/* O pedido da pagina publica (/core/pesquisa/<token>) a API dela: sem
   sessao, o token do link e a chave (server/routes/pesquisa.js). */

export async function pedir(caminho, opcoes) {
  let resposta
  try {
    resposta = await fetch(`/api/pesquisa/${caminho}`, opcoes)
  } catch {
    throw new Error('Sem conexão. Confira a internet e tente de novo.')
  }
  const dados = await resposta.json().catch(() => ({}))
  if (!resposta.ok) {
    const erro = new Error(dados.erro ?? 'Não foi possível falar com o servidor. Tente de novo.')
    erro.status = resposta.status
    erro.campo = dados.campo
    throw erro
  }
  return dados
}

/** Le o formulario do link ou, com `corpo`, manda a resposta. */
export const chamar = (token, corpo) =>
  pedir(
    encodeURIComponent(token),
    corpo && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) },
  )
