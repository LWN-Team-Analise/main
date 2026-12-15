/**
 * Faz `fazer(item)` com a lista inteira, de poucos em poucos: a Microsoft
 * recusa muitos e-mails ou mensagens de uma vez da mesma conta.
 */
export async function emLotes(lista, quantos, fazer) {
  for (let i = 0; i < lista.length; i += quantos) await Promise.all(lista.slice(i, i + quantos).map(fazer))
}
