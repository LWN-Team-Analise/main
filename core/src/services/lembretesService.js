/**
 * O lembrete individual da pagina inicial (server/routes/lembretes.js):
 * os treinamentos que faltam, os documentos da Qualidade perto do prazo e
 * a folha de ponto por assinar — so de quem esta logado.
 */

import { get } from './api'

/** { itens, hoje } — cada item: { id, tipo, titulo, texto, prazo, atrasado, link }. */
export async function carregarLembretes() {
  const { itens, hoje } = await get('/lembretes')
  return { itens: itens ?? [], hoje: hoje ?? null }
}
