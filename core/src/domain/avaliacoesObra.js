import { mediaDasNotas } from './formularioEquipe'
import { FORMULARIOS } from './formularios'

/* ============================================================
   AS AVALIACOES DE UMA OBRA: o que o cliente e os colaboradores
   responderam nos formularios ligados a ela. Aparecem na 5a etapa (o check
   da pesquisa e o "Avaliação de colaborador") e no botao "Avaliações".

   Nao sao as notas das etapas (obra_avaliacao_item), que viram a media da
   obra e das pessoas: aqui a escala e a do formulario.
   ============================================================ */

/** Os envios ao cliente que sao avaliacao (a mensagem da 2a etapa nao e). */
export const avaliacoesDoCliente = (envios) => (envios ?? []).filter((e) => e.tipo !== 'apresentacao')

const notaDoEnvio = (e) => (e.nota === null || e.nota === undefined ? null : { valor: Number(e.nota), ate: 10 })

/** A lista numa forma so: quem avaliou, quando, a nota e o formulario. */
export const doCliente = (envios) =>
  avaliacoesDoCliente(envios).map((e) => ({
    id: e.id,
    tipo: e.tipo,
    formulario: e.formularioTitulo ?? FORMULARIOS[e.tipo]?.nome,
    /* o nome que o cliente escreveu; sem ele, o contato que recebeu */
    nome: e.respostas?.nome || e.contatoNome || e.clienteNome,
    criadoEm: e.criadoEm,
    respondidoEm: e.respondidoEm,
    nota: notaDoEnvio(e),
    respostas: e.respostas,
  }))

/** { total, respondidas, nota } — a nota e a media das respondidas. */
export function resumoDasAvaliacoes(lista) {
  const respondidas = (lista ?? []).filter((a) => a.respondidoEm)
  return {
    total: lista?.length ?? 0,
    respondidas: respondidas.length,
    nota: mediaDasNotas(respondidas.map((a) => a.nota).filter(Boolean)),
  }
}
