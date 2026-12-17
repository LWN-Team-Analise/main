/* ============================================================
   Regras de dominio das obras.

   O roteiro (etapas > cards > checks) NAO mora mais aqui: ele e
   cadastro, vem do banco e a tela de obra cria e apaga etapa,
   card e check. O que sobra neste arquivo sao as regras que leem
   esse roteiro — quem fechou, quem falta, quem pode marcar.

   Vocabulario:
     roteiro  = [{ id, numero, nome, cards: [...] }]
     card     = { id, titulo, cargos: ['gq', ...], checks: [...] }
     marcados = { [checkId]: { feitoPor, feitoEm } } — o que a obra ja fez

   Tudo aqui e funcao pura (sem React) para servir tanto as telas
   quanto o contexto.
   ============================================================ */

import { podeFazer } from './permissoes'
import { resumoDasLinhas } from './itensEnsaio'
import { PREFIXO_PROPOSTA } from './anexos'
import { hospedagensPendentes } from './hospedagem'
import { ETAPA_DA_AVALIACAO } from './formularios'
import {
  CHECK_ANALISE_FATURAMENTO,
  MOTIVO_DA_TRAVA,
  RECADO_FATURAR_TRAVADO,
  RECADO_LIBERACAO_FATURADA,
  SETORES_DO_FATURAMENTO,
  lerRegrasCheck,
  regraDoUsuario,
  regraLibera,
} from './regrasCheck'

export const PRIORIDADES = [
  { id: 'baixa', rotulo: 'Baixa' },
  { id: 'media', rotulo: 'Média' },
  { id: 'alta', rotulo: 'Alta' },
]

/**
 * Como a prioridade se escreve na tela.
 *
 * As tres so com a inicial maiuscula. Quem faz a alta saltar da lista e a
 * COR (vermelho), nao a caixa alta — que gritava no meio de um card ja
 * cheio de informacao.
 *
 * Vive aqui, e nao em cada tela, porque o card do quadro, a tela da obra,
 * o filtro e o pop-up de cadastro escrevem a MESMA palavra — e ja houve
 * o dia em que um deles dizia "média" e o outro "Media".
 */
export const PRIORIDADE_ROTULO = { alta: 'Alta', media: 'Média', baixa: 'Baixa' }

/** O rotulo de uma prioridade, com reserva para valor desconhecido. */
export function rotuloDaPrioridade(id) {
  return PRIORIDADE_ROTULO[id] ?? id ?? "—"
}

export const PRIORIDADE_PESO = { alta: 3, media: 2, baixa: 1 }

export const TIPOS = [
  { id: 'padrao', rotulo: 'Obra padrão' },
  { id: 'emergencia', rotulo: 'Obra emergência' },
]

/** Emergencia nasce e continua alta: a tela nem oferece a escolha. */
export const PRIORIDADE_FIXA = { emergencia: 'alta' }

export function prioridadeDaObra({ tipo, prioridade }) {
  return PRIORIDADE_FIXA[tipo] ?? prioridade
}

/* ------------------------------------------------------------
   A prioridade da EMERGENCIA se escreve "Urgente"

   No banco ela continua sendo 'alta' — e o gatilho que garante isso,
   e mexer no valor gravado obrigaria a migrar a coluna, o CHECK e
   todas as obras antigas para ganhar uma palavra.

   O que muda e a LEITURA. "Alta" numa obra de emergencia nao
   distinguia nada: a obra padrao tambem podia ser alta, e as duas
   apareciam iguais no quadro. "Urgente" e a palavra que so a
   emergencia usa.

   A escolha do formulario continua sendo entre as TRES de sempre — e
   so na obra padrao. Urgente nao e uma quarta opcao a marcar; e o
   nome que a emergencia da a prioridade que ela ja tem.
   ------------------------------------------------------------ */

/** Como a prioridade DESTA obra se escreve. */
export function rotuloPrioridadeObra(obra) {
  if (obra?.tipo === 'emergencia') return 'Urgente'
  return rotuloDaPrioridade(obra?.prioridade)
}

/**
 * O tom da pastilha: 'urgente' na emergencia, a propria prioridade nas
 * outras. E o que o `data-pri` do CSS le para pintar.
 */
export function tomPrioridadeObra(obra) {
  return obra?.tipo === 'emergencia' ? 'urgente' : obra?.prioridade
}

export function prioridadeTravada(tipo) {
  return tipo in PRIORIDADE_FIXA
}

/** O rotulo da etapa sai da posicao: 1 -> "1ª Etapa". */
export function rotuloDaEtapa(numero) {
  return `${numero}ª Etapa`
}

/* ------------------------------------------------------------
   O nome da obra na tela

   Uma obra se chama "Agener Uniao - LWN-888-01 - SMOKE": primeiro
   a empresa, depois o n. da proposta (como foi digitado). Era o
   contrario ate 29/10; a empresa veio para a frente para as obras
   de um mesmo cliente ficarem juntas e serem achadas de relance.
   A busca continua achando pelo numero da proposta.

   Vive aqui, e nao em cada tela, porque o card do quadro, a
   capa da obra, a lista de Concluidas, o chat e o sininho
   escrevem o MESMO nome — e obra antiga, sem proposta, precisa
   cair no nome do cliente sozinho em todos eles.
   ------------------------------------------------------------ */

export function tituloDaObra(obra, cliente) {
  const nome = cliente?.nome ?? 'Cliente removido'
  const proposta = String(obra?.proposta ?? '').trim()
  return proposta ? `${nome} - ${proposta}` : nome
}

/* ------------------------------------------------------------
   O roteiro que CADA obra enxerga

   O roteiro anda para a frente: o que e criado dentro de uma
   obra vale para ela e para as proximas, e o que e excluido
   some dela em diante — as anteriores continuam com o roteiro
   que tinham no dia em que nasceram.

   Quem carimba isso e o servidor, em vigenteDe/vigenteAte de
   cada etapa, card e check. Aqui a gente so aplica a janela:

       vigenteDe <= nascimento < vigenteAte

   A excecao e o check que entrou no modelo DEPOIS da obra e foi levado as
   antigas (check.nasAntigas, atualizacao 85). Ele aparece vazio e vem com
   `tardio`: nao segura card, etapa nem a fila dos outros setores, mas
   precisa ser marcado para a obra poder ser concluida.

   Depois de filtrar, as etapas sao renumeradas (1ª, 2ª, 3ª...)
   dentro da propria obra: se a 2ª etapa saiu do roteiro em
   maio, a obra de junho ve a antiga 3ª como a sua 2ª.
   ------------------------------------------------------------ */

const dentroDaJanela = (peca, quando) => {
  if (!quando) return !peca?.vigenteAte
  const t = new Date(quando).getTime()
  const de = peca?.vigenteDe ? new Date(peca.vigenteDe).getTime() : -Infinity
  const ate = peca?.vigenteAte ? new Date(peca.vigenteAte).getTime() : Infinity
  return de <= t && t < ate
}

/**
 * O roteiro como ele estava (e continua) para uma obra criada em
 * `nascimento`. Sem data, devolve o roteiro que vale hoje.
 */
export function roteiroVigente(roteiro, nascimento, obra = null) {
  const quando = nascimento ?? new Date().toISOString()
  /* Obra com checks PROPRIOS (obra.checksProprios, atualizacao 18) le so
     as copias dela: mexer num check dentro de uma obra vale so para
     aquela obra. As outras leem so os checks do roteiro — o check de uma
     obra nao aparece em nenhuma outra. */
  const proprios = Boolean(obra?.checksProprios)
  const daObra = (check) => String(check.obraId) === String(obra?.id)
  const nasceu = new Date(quando).getTime()
  const entrouDepois = (check) => Boolean(check.vigenteDe) && new Date(check.vigenteDe).getTime() > nasceu
  /* o check do modelo que ja virou copia nesta obra nao entra de novo */
  const copiados = new Set(
    proprios
      ? (roteiro ?? [])
          .flatMap((e) => (e.cards ?? []).flatMap((c) => c.checks ?? []))
          .filter((k) => daObra(k) && k.origemId)
          .map((k) => String(k.origemId))
      : [],
  )
  const doCheck = (check) =>
    (proprios ? daObra(check) && !check.vigenteAte : !check.obraId && dentroDaJanela(check, quando)) ||
    (!check.obraId && check.nasAntigas && entrouDepois(check) && !copiados.has(String(check.id)))

  return (roteiro ?? [])
    .filter((etapa) => dentroDaJanela(etapa, quando))
    .map((etapa, indice) => ({
      ...etapa,
      // a numeracao e da OBRA, nao do cadastro: sem buraco na fila
      numero: indice + 1,
      cards: (etapa.cards ?? [])
        .filter((card) => dentroDaJanela(card, quando))
        .map((card) => ({
          ...card,
          checks: (card.checks ?? []).filter(doCheck).map((k) => (entrouDepois(k) ? { ...k, tardio: true } : k)),
        })),
    }))
}

/* ------------------------------------------------------------
   Leitura do que ja foi feito
   ------------------------------------------------------------ */

const feito = (marcados, checkId) => Boolean(marcados?.[checkId])

/**
 * Os checks que a obra COBRA no card. O check opcional (o "Material de
 * gases" na obra sem ensaio de gases — ver aplicarRegraDosGases) fica
 * de fora: pode ser marcado, mas nao segura card, etapa nem conclusao.
 */
export const checksExigidos = (card) => (card?.checks ?? []).filter((c) => !c.opcional)

/**
 * Card sem nenhum check nao entra na conta de nada.
 *
 * E o estado de quem acabou de criar o card e ainda nao escreveu os
 * checks. Se ele contasse, um card vazio deixaria a etapa travada em
 * TODAS as obras ate alguem lembrar de preencher — e ninguem ia
 * descobrir o porque.
 */
const cardVale = (card) => checksExigidos(card).length > 0

/** Card fechado = todos os checks cobrados dele marcados. */
export function cardConcluido(card, marcados) {
  if (!cardVale(card)) return false
  return checksExigidos(card).every((c) => feito(marcados, c.id))
}

/* os checks que seguram a etapa: o que entrou depois da obra (tardio) so
   segura a conclusao */
const checksDaFila = (card) => checksExigidos(card).filter((c) => !c.tardio)

/** Etapa fecha quando todos os cards que valem fecharam (fora os checks tardios). */
export function etapaConcluida(etapa, marcados) {
  const valem = (etapa?.cards ?? []).filter(cardVale)
  if (valem.length === 0) return false
  return valem.every((card) => checksDaFila(card).every((c) => feito(marcados, c.id)))
}

/**
 * Os cards abertos AGORA: os da etapa em que a obra esta, os que a analise de
 * faturamento ja liberou na seguinte (cardsAdiantados) e, nas etapas ja
 * fechadas, os que ganharam um check depois (tardio) e ainda devem ele. A
 * propria analise fica de fora enquanto espera os protocolos: ninguem pode
 * marcar ela ainda. [{ numero, card }]
 */
export function cardsAbertos(roteiro, obra) {
  const visto = semAnaliseEmEspera(roteiro, obra)
  const marcados = obra?.checks
  const atual = etapaAtual(visto, marcados)
  const abertos = (e) => {
    if (e.numero === atual) return e.cards ?? []
    if (!etapaConcluida(e, marcados)) return cardsAdiantados(visto, obra, e.numero)
    return (e.cards ?? []).filter((card) => cardVale(card) && !cardConcluido(card, marcados))
  }
  return (visto ?? []).flatMap((e) => abertos(e).map((card) => ({ numero: e.numero, card })))
}

/**
 * Os setores com check para marcar agora, cada um uma vez, com a etapa em
 * que ele deve: [{ setor, numero }] — vira [téc] [gq] no card do Quadro.
 * Quem segura uma etapa vem antes de quem so deve um check tardio.
 */
export function pendenciasAbertas(roteiro, obra) {
  const etapaDoSetor = new Map()
  const devem = cardsAbertos(roteiro, obra).filter(({ card }) => cardVale(card) && !cardConcluido(card, obra?.checks))
  const segura = ({ card }) => checksDaFila(card).some((c) => !feito(obra?.checks, c.id))
  ;[...devem.filter(segura), ...devem.filter((d) => !segura(d))].forEach(({ numero, card }) => {
    card.cargos.forEach((setor) => {
      if (!etapaDoSetor.has(setor)) etapaDoSetor.set(setor, numero)
    })
  })
  return [...etapaDoSetor].map(([setor, numero]) => ({ setor, numero }))
}

/** Quantos cards da etapa contam para o placar "2/3". */
export function cardsQueValem(etapa) {
  return (etapa?.cards ?? []).filter(cardVale)
}

/** Etapa em andamento: a primeira que ainda nao fechou. */
export function etapaAtual(roteiro, marcados) {
  const aberta = roteiro?.find((e) => !etapaConcluida(e, marcados))
  return aberta ? aberta.numero : (roteiro?.length ?? 1)
}

/**
 * true quando todas as etapas do roteiro fecharam.
 *
 * ATENCAO: isto e "marcou tudo", nao "a obra acabou". Sao coisas
 * diferentes desde que a conclusao virou um clique:
 *
 *   obraConcluida()  -> nao sobrou check em aberto. E o que faz o
 *                       botao "Concluir obra" aparecer;
 *   obraFechada()    -> alguem clicou nele. E o que tira a obra do
 *                       quadro e a leva para Concluidas.
 *
 * Antes as duas eram a mesma coisa, e um check marcado por engano
 * mandava a obra inteira para o arquivo sem ninguem decidir nada.
 */
/**
 * Etapa VAZIA não segura a obra.
 *
 * `etapaConcluida` devolve false para a etapa sem card com check —
 * e está certa no contexto dela, que é a FILA: uma etapa sem nada
 * escrito ainda não foi preenchida, e liberar a seguinte por causa
 * disso seria pular o trabalho.
 *
 * Aqui a pergunta é outra: "sobrou alguma coisa por marcar?". Uma
 * etapa sem nenhum check não tem o que marcar, então não pode ser o
 * motivo de a obra nunca poder ser encerrada. Enquanto ela contava,
 * bastava UMA etapa vazia no roteiro — a última criada e ainda sem
 * cards, por exemplo — para o botão "Concluir obra" não aparecer
 * nunca mais, em obra nenhuma que tivesse esse roteiro.
 */
export function obraConcluida(roteiro, marcados) {
  const comTrabalho = (roteiro ?? []).flatMap((e) => (e?.cards ?? []).filter(cardVale))
  if (comTrabalho.length === 0) return false
  return comTrabalho.every((card) => cardConcluido(card, marcados))
}

/** Os checks desta etapa que nao seguram ela, mas ainda faltam para concluir a obra (tardios). */
export const checksQueFaltamNoFim = (etapa, marcados) =>
  (etapa?.cards ?? []).flatMap((card) => checksExigidos(card).filter((c) => c.tardio && !feito(marcados, c.id)))

/**
 * O MOMENTO em que a obra ficou pronta: o carimbo do ULTIMO check
 * marcado, quando nao sobra nenhum por marcar — a 5a etapa inclusive.
 * Enquanto faltar check, null.
 */
export function prontaEm(roteiro, obra) {
  if (!obra || !obraConcluida(roteiro, obra.checks)) return null
  return (
    Object.values(obra.checks ?? {})
      .map((m) => m?.feitoEm)
      .filter(Boolean)
      .sort()
      .at(-1) ?? null
  )
}

/**
 * O PRAZO FINAL da obra: o DIA em que o ultimo check foi marcado.
 *
 * Ele nao se escolhe mais no cadastro. A obra chega a 5a etapa, os
 * checks vao sendo marcados, e quando o ultimo usuario marca o ultimo
 * check que faltava para concluir, o prazo final aparece — e e esse dia.
 * Antes disso a obra nao tem prazo final.
 *
 * 'AAAA-MM-DD' no fuso local, ou null. O `dataConclusao` que as obras
 * antigas ainda guardam (o prazo que se escolhia no cadastro) continua
 * no banco, mas nao aparece mais nem pinta o card.
 */
export function prazoFinalDaObra(roteiro, obra) {
  const quando = prontaEm(roteiro, obra)
  if (!quando) return null
  const d = new Date(quando)
  if (Number.isNaN(d.getTime())) return String(quando).slice(0, 10)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/**
 * A obra foi ENCERRADA por alguem?
 *
 * O carimbo vem do banco (obra.concluida_em), gravado no clique do
 * "Concluir obra". Enquanto ele for nulo a obra continua no quadro,
 * mesmo com todos os checks marcados.
 */
export function obraFechada(obra) {
  return Boolean(obra?.concluidaEm)
}

export { ETAPA_DA_AVALIACAO }

/** A obra aberta que chegou a 5a etapa: a que o cliente pode avaliar. */
export function naEtapaDaAvaliacao(roteiro, obra) {
  if (obraFechada(obra) || !roteiro?.length) return false
  return etapaAtual(roteiro, obra?.checks) >= Math.min(ETAPA_DA_AVALIACAO, roteiro.at(-1).numero)
}

/**
 * Ja da para AVALIAR a obra? So quando ela chega a 5a etapa ou ja foi
 * concluida; antes disso a avaliacao dela esta bloqueada. A que ja tem nota
 * continua aberta.
 */
export const avaliacaoLiberada = (roteiro, obra) =>
  Boolean(obra?.avaliacao) || obraFechada(obra) || naEtapaDaAvaliacao(roteiro, obra)

/* a obra CANCELADA (atualizacao 59): os motivos moram em cancelamento.js,
   que a API tambem importa */
export { MOTIVOS_CANCELAMENTO, motivoDoCancelamento, obraCancelada } from './cancelamento'

/* a hospedagem da obra (atualizacao 71): os periodos viram checks que
   travam so a conclusao. Moram em hospedagem.js, que a API tambem importa */
export {
  CHECK_HOSPEDAGEM,
  diasDosPeriodos,
  hospedagensDaObra,
  hospedagensDoCheck,
  hospedagensPendentes,
  listaDePeriodos,
  periodosDosDias,
  textoDoPeriodo,
} from './hospedagem'

/**
 * A obra esta pronta para ser concluida?
 *
 * Quatro condicoes, e as quatro precisam valer:
 *   - ainda esta aberta (nao adianta concluir duas vezes);
 *   - o roteiro dela tem check (obra sem roteiro nao "acaba");
 *   - nao sobrou nenhum check por marcar;
 *   - nenhum periodo da hospedagem esta pendente (atualizacao 71): eles
 *     nao seguram a etapa, mas seguram a conclusao.
 */
export function prontaParaConcluir(roteiro, obra) {
  if (obraFechada(obra)) return false
  return obraConcluida(roteiro, obra?.checks) && hospedagensPendentes(obra).length === 0
}

/**
 * Percentual concluido da obra (0–100), usado nas barras de progresso.
 *
 * `hospedagens` sao os periodos da hospedagem que valem na obra
 * (hospedagensDaObra): entram na conta como checks, para a barra so
 * fechar em 100% quando o "Concluir obra" puder aparecer.
 */
export function progressoDaObra(roteiro, marcados, hospedagens = []) {
  const todos = (roteiro ?? []).flatMap((e) => e.cards.flatMap(checksExigidos))
  if (todos.length === 0) return 0
  const feitos = todos.filter((c) => feito(marcados, c.id)).length + hospedagens.filter((h) => h.feitoEm).length
  return Math.round((feitos / (todos.length + hospedagens.length)) * 100)
}

/**
 * Estado da etapa na tela de detalhe:
 *  'concluida' | 'atual' | 'bloqueada'
 *
 * Obra PADRAO anda em fila: so a etapa atual aceita marcacao e as
 * seguintes ficam com cadeado ate a anterior fechar.
 * Obra EMERGENCIA abre todas de uma vez — numa emergencia ninguem pode
 * ficar esperando a etapa anterior fechar para agir.
 */
export function estadoDaEtapa(roteiro, obra, numero) {
  const marcados = obra?.checks ?? {}
  const etapa = roteiro?.find((e) => e.numero === numero)
  if (etapaConcluida(etapa, marcados)) return 'concluida'
  if (obra?.tipo === 'emergencia') return 'atual'
  const anteriores = (roteiro ?? []).filter((e) => e.numero < numero)
  return anteriores.every((e) => etapaConcluida(e, marcados)) ? 'atual' : 'bloqueada'
}

/**
 * A etapa como ELA aparece para esta pessoa, dentro da obra.
 *
 * Quem tem "Check em todas as etapas" nao espera a fila: a etapa com
 * cadeado ja esta aberta para ela, como numa obra de emergencia. Para
 * o resto da empresa (o Quadro, o "falta na etapa tal", a etapa em que a
 * obra esta) a fila continua a mesma: por isso aqui, e nao em
 * `estadoDaEtapa`. A API nao trava por etapa.
 */
export function estadoDaEtapaPara(usuario, estado) {
  return estado === 'bloqueada' && podeFazer(usuario, 'check_todas_etapas') ? 'atual' : estado
}

/* ------------------------------------------------------------
   A analise de faturamento adianta dois cards da etapa seguinte (17/12)

   Marcada a "Análise para liberar para faturamento" (4a etapa), os cards do
   Comercial e do Administrativo na 5a abrem na hora, sem esperar o resto da
   4a. O da Excelencia, como o de qualquer outro setor, continua esperando a
   4a etapa INTEIRA fechar. Desmarcada a analise, os dois voltam a esperar.

   So o card abre. A obra continua na 4a etapa ate ela fechar: no Quadro, na
   avaliacao do cliente e na pesquisa que o servidor manda sozinho. Na obra
   de EMERGENCIA nada muda, porque ali todas as etapas nascem abertas.
   ------------------------------------------------------------ */

/** Os cards da etapa `numero` (ainda com cadeado) que a analise ja liberou. */
export function cardsAdiantados(roteiro, obra, numero) {
  if (estadoDaEtapa(roteiro, obra, numero) !== 'bloqueada') return []
  const cardsDa = (n) => (roteiro ?? []).find((e) => e.numero === n)?.cards ?? []
  const analisada = cardsDa(numero - 1).some((card) =>
    (card.checks ?? []).some((k) => k.tipo === CHECK_ANALISE_FATURAMENTO && feito(obra?.checks, k.id)),
  )
  if (!analisada) return []
  return cardsDa(numero).filter((card) => (card.cargos ?? []).some((s) => SETORES_DO_FATURAMENTO.includes(s)))
}

/* ------------------------------------------------------------
   As etapas do FLUXO

   As tres primeiras etapas de fabrica tem um papel fixo (vem do
   banco, etapa.papel — ver db/atualizacao-14.sql.txt). E so para o
   sistema saber onde esta cada coisa; na tela ele nao aparece — a
   etapa e "1ª Etapa", "2ª Etapa"...:

     planejamento   1a — mora ali o "Planejamento de ensaios";
     intermediaria  2a;
     execucao       3a — exige o prazo DA EXECUCAO, e e ali que os
                    ensaios sao executados dia a dia.

   Etapa FIXA (etapa.fixa) e de fabrica: nao se renomeia, nao se
   reordena e nao se exclui. So a criada a mao segue editavel.
   ------------------------------------------------------------ */

/** A etapa de execucao do roteiro desta obra (ou null). */
export function etapaDeExecucao(roteiro) {
  return (roteiro ?? []).find((e) => e.papel === 'execucao') ?? null
}

/** Os checks do sistema: o que abre a escolha, o que abre a execucao e o de gases. */
export const CHECK_PLANEJAMENTO = 'planejamento_ensaios'
export const CHECK_EXECUCAO = 'execucao_ensaios'
export const CHECK_GASES = 'material_gases'
/* o "Prazo da execucao" da 1a etapa (atualizacao 19): definir o prazo
   da execucao marca ele, e a 3a etapa so mostra o prazo, travado */
export const CHECK_PRAZO_EXECUCAO = 'prazo_execucao'
/* o "Tipo de ensaio" do Comercial (atualizacao 54): os tipos de item que o
   Planejamento de ensaios pode usar */
export const CHECK_TIPO_ENSAIO = 'tipo_ensaio'
/* o "Determinar Focal Point" da 2a etapa (atualizacao 55): o setor escolhe
   uma pessoa dele, e escolher marca o check */
export const CHECK_FOCAL_POINT = 'focal_point'
/* os dois da Excelencia (atualizacao 67): o "Contato com o cliente" (2a
   etapa) marca sozinho quando a mensagem de apresentacao sai; a "Pesquisa
   de satisfacao" (5a etapa) marca quando o formulario vai ao cliente e fica
   amarela (sem resposta) ou verde (respondida) — server/envioCliente.js */
export const CHECK_CONTATO_CLIENTE = 'contato_cliente'
export const CHECK_PESQUISA = 'pesquisa_satisfacao'

/* onde o Ponto de encontro acontece (atualizacao 56): no local da obra (o
   endereco do cliente), na empresa ou num endereco escrito */
export const LOCAIS_DO_ENCONTRO = [
  { id: 'obra', rotulo: 'No local da obra' },
  { id: 'empresa', rotulo: 'Na empresa (LWN)' },
  { id: 'outro', rotulo: 'Outro lugar' },
]
export const LOCAL_DO_ENCONTRO = Object.fromEntries(LOCAIS_DO_ENCONTRO.map((l) => [l.id, l.rotulo]))

/**
 * Os tipos de item que o Planejamento desta obra pode usar: null quando o
 * roteiro dela nao tem o check "Tipo de ensaio", ou quando ele entrou depois
 * da obra (tardio) e ninguem escolheu ainda (livre, como antes); senao os que
 * o Comercial escolheu ([] = ainda nao escolheu).
 */
export function tiposDoComercial(obra, roteiro) {
  const check = (roteiro ?? [])
    .flatMap((e) => (e.cards ?? []).flatMap((c) => c.checks ?? []))
    .find((k) => k.tipo === CHECK_TIPO_ENSAIO)
  const tipos = obra?.tiposEnsaio ?? []
  return !check || (check.tardio && tipos.length === 0) ? null : tipos
}

/**
 * Onde ESTA obra define o prazo da execucao: { etapa, card, check } do
 * check "Prazo da execucao", ou null — a obra criada antes da
 * atualizacao 19 nao tem esse check, e define o prazo na propria etapa
 * de execucao, como sempre.
 */
export function checkDoPrazoDaExecucao(roteiro) {
  for (const etapa of roteiro ?? []) {
    for (const card of etapa.cards ?? []) {
      const check = (card.checks ?? []).find((c) => c.tipo === CHECK_PRAZO_EXECUCAO)
      if (check) return { etapa, card, check }
    }
  }
  return null
}

/**
 * A primeira etapa DEPOIS da do check que ja tem algum check marcado nesta
 * obra (ou null). O Prazo da execucao e o Ponto de encontro so se
 * desmarcam enquanto as etapas seguintes estao sem check — a API recusa
 * igual (etapaSeguinteMarcada, em server/routes/dados.js).
 */
export function etapaSeguinteComCheck(roteiro, obra, checkId) {
  const marcados = obra?.checks ?? {}
  const daqui = (roteiro ?? []).find((e) => (e.cards ?? []).some((c) => (c.checks ?? []).some((k) => String(k.id) === String(checkId))))
  if (!daqui) return null
  return (
    (roteiro ?? []).find(
      (e) => e.numero > daqui.numero && (e.cards ?? []).some((c) => (c.checks ?? []).some((k) => marcados[k.id])),
    ) ?? null
  )
}

/** O recado de quando o check nao desmarca por causa da etapa seguinte. */
export const recadoEtapaSeguinte = (etapa) =>
  `A ${etapa.numero}ª etapa já tem check marcado. Para desmarcar este, desmarque antes os checks das etapas seguintes.`

/* ------------------------------------------------------------
   A "Proposta tecnica" (1a etapa)

   O check "Proposta tecnica" da 1a etapa pede o documento: o clique
   abre o pop-up de anexo, e e anexar que marca ele. O arquivo vai para
   os Anexos da obra com o nome comecando por PREFIXO_PROPOSTA — e por
   esse nome que o check acha o seu documento, sem coluna nova no banco.
   ------------------------------------------------------------ */

export { PREFIXO_PROPOSTA }

const semAcento = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

/** true para o check "Proposta tecnica" da 1a etapa. */
export function ehPropostaTecnica(etapa, check) {
  return etapa?.numero === 1 && semAcento(check?.titulo).startsWith('proposta tecnica')
}

/** O documento da proposta tecnica desta obra: o anexo mais recente dela (ou null). */
export function anexoDaProposta(obra) {
  return (
    (obra?.anexos ?? [])
      .filter((a) => String(a.nome ?? '').startsWith(PREFIXO_PROPOSTA))
      .sort((a, b) => String(b.enviadoEm ?? '').localeCompare(String(a.enviadoEm ?? '')))[0] ?? null
  )
}

/** O nome do arquivo como a pessoa o enviou, sem o prefixo da proposta. */
export const nomeDaProposta = (anexo) => String(anexo?.nome ?? '').slice(PREFIXO_PROPOSTA.length)

/* ------------------------------------------------------------
   A reserva de carro (atualizacao 23)

   "Reserva de carro" (1a etapa, Time Tecnico): o SUPERVISOR escolhe um
   carro da frota que esteja na garagem; reservar e que marca o check.
   "Retirada do carro" (3a etapa): so existe na obra que reservou um
   carro — sem reserva ele sai do roteiro dela (nao aparece e nao
   conta). Registrar a saida do carro, ali mesmo, e que marca o check,
   e a saida fica salva na aba Frotas.
   ------------------------------------------------------------ */

export const CHECK_RESERVA = 'reserva_carro'
export const CHECK_RETIRADA = 'retirada_carro'

/**
 * QUANDO o carro reservado sai (atualizacao 54): a partir do primeiro dia
 * da execucao, ou da VESPERA quando quem tem `conceder_carro` liberou. A
 * mesma conta de server/routes/frotas.js (janelaDaRetirada). null quando a
 * obra nao tem periodo — ai nao ha trava.
 */
export function janelaDaRetirada(obra) {
  const dias = diasDaExecucao(obra)
  if (!dias.length) return null
  const vespera = somarDias(dias[0], -1)
  const liberada = Boolean(obra?.reserva?.liberada)
  return { primeiro: dias[0], vespera, aPartirDe: liberada ? vespera : dias[0], liberada }
}

/* ------------------------------------------------------------
   O "Solicitar OS" (atualizacoes 38 e 40; o tipo continua enviar_os)

   2a etapa, card do Time Tecnico, obrigatorio como os outros. E o UNICO
   check que ninguem marca na mao — nem concluindo sem a informacao:
   quem marca e o LWN Control, quando uma OS ligada a esta obra e
   APROVADA (server/almoxarife). A OS aprovada que e excluida leva o
   check junto. O clique leva ao Solicitar OS do LWN Control com o
   cliente e a obra ja escolhidos.
   ------------------------------------------------------------ */

export const CHECK_ENVIAR_OS = 'enviar_os'

export const DICA_ENVIAR_OS =
  'Clique para pedir a OS no LWN Control, com o cliente, a obra e as datas do prazo da execução já preenchidos (só o responsável se escolhe). O check se marca sozinho quando o supervisor aprova a OS, e só sai se a OS for excluída.'

/* ------------------------------------------------------------
   A "Retirada" e a "Devolucao das ferramentas" (atualizacao 42)

   3a etapa, card do Time Tecnico. Como o "Solicitar OS", ninguem marca
   na mao: o LWN Control marca a Retirada quando as ferramentas da OS
   desta obra sao retiradas (a aba Retirada) e a Devolucao quando a
   devolutiva fecha a OS (a aba Devolutiva). A Devolucao fica travada ate
   a Retirada. Marcados, so saem se a OS for excluida. O clique leva a
   aba do Control, com a OS da obra em destaque.
   ------------------------------------------------------------ */

export const CHECK_RETIRADA_OS = 'retirada_os'
export const CHECK_DEVOLUCAO_OS = 'devolucao_os'

/* ------------------------------------------------------------
   A "Gestao dos instrumentos" (atualizacao 43)

   3a etapa, card do Almoxarife: e a separacao das TAGs da OS. O LWN
   Control marca quando o Almoxarife conclui a separacao (o "Separar
   TAGS" da aba Retirada). O clique leva direto a separacao da OS da
   obra. A Retirada das ferramentas so libera depois dela: e a separacao
   que poe as ferramentas na baia para o tecnico bipar.
   ------------------------------------------------------------ */

export const CHECK_SEPARAR_OS = 'separar_os'

/** Os quatro checks que so o LWN Control marca. */
export const CHECKS_DA_OS = [CHECK_ENVIAR_OS, CHECK_SEPARAR_OS, CHECK_RETIRADA_OS, CHECK_DEVOLUCAO_OS]
export const ehCheckDaOS = (check) => CHECKS_DA_OS.includes(check?.tipo)

/* A excecao a regra de cima: o setor com `check_sem_informacao` tambem
   conclui os quatro na obra, sem a OS — como conclui qualquer check que
   pede informacao. Ficam com o selo "sem informacao" ate o LWN Control
   registrar aquele passo de verdade. */

export const DICA_SEPARAR_OS =
  'Clique para separar as TAGs da OS desta obra no LWN Control. O check se marca sozinho quando a separação é concluída (por aqui ou direto no Control), e só sai se a OS for excluída.'

export const DICA_RETIRADA_OS =
  'Liberado depois que o Almoxarife separa as TAGs (Gestão dos instrumentos). Clique para ir à Retirada do LWN Control, com a OS desta obra em destaque. O check se marca sozinho quando as ferramentas são retiradas (bipadas na baia), e só sai se a OS for excluída.'

export const DICA_DEVOLUCAO_OS =
  'Liberado depois da retirada. Clique para ir à Devolutiva do LWN Control, com a OS desta obra em destaque. O check se marca sozinho quando todas as ferramentas voltam, e só sai se a OS for excluída.'

/**
 * Em que pe estao a Separacao, a Retirada e a Devolucao da obra, pelas
 * O.S. ligadas a ela (obra.ordensServico). Um passo so abre depois do
 * outro — separar, retirar, devolver:
 *   separacao  'feita' | 'pendente' (ha OS aprovada esperando) | null (sem OS aprovada)
 *   retirada   'feita' | 'pendente' (TAGs separadas) | 'bloqueada' (falta a separacao) | null
 *   devolucao  'feita' | 'pendente' (retirada, esperando a volta) | 'bloqueada' (falta a retirada)
 *   osSeparar, osRetirar, osDevolver  a OS que espera cada passo (a primeira)
 */
export function estadoDasFerramentasDaOS(obra) {
  const aprovadas = (obra?.ordensServico ?? []).filter((o) => o.aprovada)
  /* a OS ja retirada passou pela separacao, mesmo sem a data dela */
  const separada = (o) => o.separada || o.retirada || o.devolvida
  const osSeparar = aprovadas.find((o) => !separada(o)) ?? null
  const osRetirar = aprovadas.find((o) => separada(o) && !o.retirada) ?? null
  const osDevolver = aprovadas.find((o) => o.retirada && !o.devolvida) ?? null
  return {
    separacao: aprovadas.some(separada) ? 'feita' : aprovadas.length ? 'pendente' : null,
    retirada: aprovadas.some((o) => o.retirada)
      ? 'feita'
      : aprovadas.some(separada)
        ? 'pendente'
        : aprovadas.length
          ? 'bloqueada'
          : null,
    devolucao: aprovadas.some((o) => o.devolvida)
      ? 'feita'
      : aprovadas.some((o) => o.retirada)
        ? 'pendente'
        : 'bloqueada',
    osSeparar,
    osRetirar,
    osDevolver,
  }
}

/**
 * O endereco da aba do LWN Control com a OS da obra em destaque (e, com
 * `acao`, ja aberta nela). Abre a aba DENTRO do Atmosfera, na Area
 * almoxarife (pages/Almoxarife/AlmoxarifeNaArea.jsx), que leva o "?" junto
 * para o quadro.
 */
export const enderecoDaAbaDaOS = (aba, os, acao) => {
  const busca = new URLSearchParams()
  if (os) busca.set('os', os.id)
  if (os && acao) busca.set('acao', acao)
  const texto = busca.toString()
  return `/core/app/almoxarife/${aba}${texto ? `?${texto}` : ''}`
}

/**
 * Para onde os checks da O.S. levam no LWN Control, com a OS da obra em
 * destaque — ou null quando nao ha OS esperando aquele passo ou a pessoa
 * nao abre aquela aba.
 */
export function destinoDoCheckNoControl(usuario, check, obra) {
  if (!podeFazer(usuario, 'ver_almoxarife')) return null
  if (check?.tipo === CHECK_ENVIAR_OS && podeFazer(usuario, 'almox_solicitacoes')) {
    return enderecoSolicitarOS(obra.id)
  }
  const { osSeparar, osRetirar, osDevolver } = estadoDasFerramentasDaOS(obra)
  if (check?.tipo === CHECK_SEPARAR_OS && osSeparar && podeFazer(usuario, 'almox_separar_tags')) {
    return enderecoDaAbaDaOS('retirada', osSeparar, 'separar')
  }
  if (check?.tipo === CHECK_RETIRADA_OS && osRetirar && podeFazer(usuario, 'almox_conferencia')) {
    return enderecoDaAbaDaOS('retirada', osRetirar)
  }
  if (check?.tipo === CHECK_DEVOLUCAO_OS && osDevolver && podeFazer(usuario, 'almox_devolutiva')) {
    return enderecoDaAbaDaOS('devolutiva', osDevolver)
  }
  return null
}

/** O endereco do Solicitar OS do LWN Control para esta obra. */
export const enderecoSolicitarOS = (obraId) => `/core/app/control/solicitar?obra=${encodeURIComponent(obraId)}`

/**
 * Em que pe esta o "Solicitar OS" da obra, pelas O.S. ligadas a ela
 * (obra.ordensServico, da carga):
 *   'aprovada'  alguma foi aprovada (o check marcado);
 *   'aguardando' alguma espera o aval do supervisor;
 *   'reprovada' a ultima foi reprovada: e pedir de novo;
 *   null        nenhuma ainda.
 */
export function estadoDoSolicitarOS(obra) {
  const ordens = obra?.ordensServico ?? []
  if (ordens.some((o) => o.aprovada)) return 'aprovada'
  if (ordens.some((o) => o.status === 'aguardando_aprovacao')) return 'aguardando'
  if (ordens.length && ordens[ordens.length - 1].status === 'reprovada') return 'reprovada'
  return null
}

/** O numero da primeira O.S. aprovada da obra ("#0512"), ou null. */
export function numeroDaOSAprovada(obra) {
  const os = (obra?.ordensServico ?? []).find((o) => o.aprovada)
  return os ? `#${String(os.numero ?? os.id).padStart(4, '0')}` : null
}

/** O roteiro da obra sem o "Retirada do carro" quando ela nao reservou carro. */
export function aplicarRegraDaReserva(roteiro, obra) {
  if (obra?.reserva?.veiculoId) return roteiro
  const tem = (roteiro ?? []).some((e) =>
    (e.cards ?? []).some((c) => (c.checks ?? []).some((k) => k.tipo === CHECK_RETIRADA)),
  )
  if (!tem) return roteiro
  return roteiro.map((etapa) => ({
    ...etapa,
    cards: etapa.cards.map((card) => ({
      ...card,
      checks: card.checks.filter((check) => check.tipo !== CHECK_RETIRADA),
    })),
  }))
}

/* ------------------------------------------------------------
   A "Análise para liberar para faturamento" (4a etapa, Comercial)

   O card do Comercial aparece em TODAS as obras, como no modelo (17/12;
   antes ele ficava escondido ate a vez dele, e a obra parecia estar sem o
   card). O check espera a Qualidade marcar "Aprovação dos protocolos"
   (atualizacao 50): ate la fica com o cadeado e ninguem marca, como o
   "Faturar". O servidor confere igual (server/routes/dados.js).
   ------------------------------------------------------------ */
export const CHECK_APROVACAO_PROTOCOLOS = 'aprovacao_protocolos'
export { CHECK_ANALISE_FATURAMENTO }
export const DICA_TARDIO =
  'Este check entrou no modelo depois que a obra começou: não segura nenhuma etapa, mas precisa ser marcado para a obra ser concluída.'
export const DICA_ANALISE_FATURAMENTO =
  'Libera quando a Qualidade marca "Aprovação dos protocolos". Ao ser marcado, já abre o card do Comercial e o ' +
  'do Administrativo na etapa seguinte, sem esperar o resto desta.'

const ehAnaliseDeFaturamento = (check) => check.tipo === CHECK_ANALISE_FATURAMENTO

/** A analise desta obra ainda espera os protocolos? (a ja marcada nao espera mais) */
export const analiseEmEspera = (roteiro, obra, check) =>
  ehAnaliseDeFaturamento(check) && !feito(obra?.checks, check.id) && !estadoDoFaturamento(roteiro, obra).aprovado

/** O roteiro sem a analise que espera os protocolos: o que a obra cobra AGORA (cardsAbertos). */
function semAnaliseEmEspera(roteiro, obra) {
  const espera = (check) => analiseEmEspera(roteiro, obra, check)
  if (!(roteiro ?? []).some((e) => (e.cards ?? []).some((c) => (c.checks ?? []).some(espera)))) return roteiro
  return roteiro.map((etapa) => ({
    ...etapa,
    cards: etapa.cards
      .map((card) => ({ ...card, checks: card.checks.filter((k) => !espera(k)) }))
      .filter((card, i) => card.checks.length > 0 || etapa.cards[i].checks.length === 0),
  }))
}

/* ------------------------------------------------------------
   O "Faturar" (5a etapa, Administrativo) espera o Comercial

   O Administrativo so marca "Faturar" depois que o Comercial marca
   "Liberado para faturamento" (atualizacao 58; os dois checks trocaram de
   card em 02/12). Antes disso ele aparece travado, com o cadeado, e ninguem
   marca — nem o acesso total, nem quem conclui check sem a informacao. Do
   outro lado, a liberacao nao se desmarca enquanto o "Faturar" estiver
   marcado. A obra cujo roteiro nao tem o check da liberacao nao tem trava.
   O servidor confere igual (server/routes/dados.js, faturamentoLiberado).
   ------------------------------------------------------------ */
export const CHECK_LIBERADO_FATURAMENTO = 'liberado_faturamento'
export const CHECK_FATURAR = 'faturar'
/* os recados moram em regrasCheck.js, que o servidor tambem le */
export { RECADO_FATURAR_TRAVADO, RECADO_LIBERACAO_FATURADA }

/**
 * Em que pe esta o faturamento da obra:
 *   aprovado  os protocolos estao aprovados: a analise do Comercial pode
 *             ser marcada;
 *   liberado  o "Liberado para faturamento" esta marcado: o "Faturar" pode
 *             ser marcado;
 *   faturado  o "Faturar" esta marcado.
 * O check que o roteiro nao tem nao trava ninguem: ai nao ha o que esperar.
 */
export function estadoDoFaturamento(roteiro, obra) {
  const checks = (roteiro ?? []).flatMap((e) => (e.cards ?? []).flatMap((c) => c.checks ?? []))
  const marcado = (check) => Boolean(obra?.checks?.[check.id])
  const passou = (tipo) => {
    const esperados = checks.filter((k) => k.tipo === tipo)
    return esperados.length === 0 || esperados.some(marcado)
  }
  return {
    aprovado: passou(CHECK_APROVACAO_PROTOCOLOS),
    liberado: passou(CHECK_LIBERADO_FATURAMENTO),
    faturado: checks.some((k) => k.tipo === CHECK_FATURAR && marcado(k)),
  }
}

/**
 * Quem reserva o carro: o SUPERVISOR — o cargo da pessoa (Supervisor),
 * nao o setor — ou quem esta num setor com acesso total. `cargoTitulo`
 * e o nome do cargo como a equipe o le (src/context/DadosContext).
 */
export function podeReservarCarro(usuario, cargoTitulo) {
  if (usuario?.acessoTotal) return true
  return semAcento(cargoTitulo ?? usuario?.cargoTitulo).startsWith('supervisor')
}

/**
 * A ordem das listas de clientes: os PRIORITARIOS primeiro, na posicao
 * deles (as unidades da LWN, atualizacao 23), depois o resto em ordem
 * alfabetica.
 */
export function ordemDosClientes(a, b) {
  const pa = a.ordemPrioridade ?? Infinity
  const pb = b.ordemPrioridade ?? Infinity
  return pa !== pb ? pa - pb : a.nome.localeCompare(b.nome, 'pt-BR')
}

/** true para os checks do sistema (nao se excluem nem se renomeiam). */
export function checkDoSistema(check) {
  return Boolean(check?.tipo) && check.tipo !== 'comum'
}

/* ------------------------------------------------------------
   O check "Material de gases" (2a etapa, Qualidade)

   Cada ensaio do catalogo e HVAC ou GASES. O check de gases (tipo
   'material_gases', atualizacao 17) so e OBRIGATORIO na obra que
   tem algum ensaio de GASES planejado; nas outras ele fica opcional.
   O servidor faz a mesma conta na conclusao da obra.
   ------------------------------------------------------------ */

/** Os ensaios de GASES planejados na obra. */
export function ensaiosDeGases(obra, ensaioPorId) {
  return (obra?.ensaios ?? [])
    .map((id) => ensaioPorId(id))
    .filter((e) => e?.classificacao === 'gases')
}

/**
 * O roteiro da obra com o check de gases resolvido:
 *   - sem ensaio de gases: `opcional: true` (fica fora da conta);
 *   - com ensaio de gases: `exigidoPor` traz os nomes deles, que a
 *     tela mostra ao passar o mouse.
 */
export function aplicarRegraDosGases(roteiro, gases) {
  const tem = (roteiro ?? []).some((e) =>
    (e.cards ?? []).some((c) => (c.checks ?? []).some((k) => k.tipo === CHECK_GASES)),
  )
  if (!tem) return roteiro
  const nomes = (gases ?? []).map((e) => e.nome)
  return roteiro.map((etapa) => ({
    ...etapa,
    cards: etapa.cards.map((card) => ({
      ...card,
      checks: card.checks.map((check) =>
        check.tipo === CHECK_GASES
          ? { ...check, opcional: nomes.length === 0, exigidoPor: nomes }
          : check,
      ),
    })),
  }))
}

/* ------------------------------------------------------------
   As datas da obra, e o que cada uma diz:

     dataInicio                        o comeco da obra (cadastro);
     execucaoInicio -> execucaoPrazo   so a ETAPA DE EXECUCAO (3a),
                                       definido dentro da obra. Nao
                                       mexe na cor nem no tipo;
     prazo final                       NAO se escolhe: e o dia em que o
                                       ultimo check da obra foi marcado
                                       (prazoFinalDaObra). So existe com
                                       a obra pronta.

   O TIPO e o do cadastro: so e Obra Emergencial a que foi aberta como
   emergencia. Execucao curta (hoje, amanha) nao transforma obra padrao
   em emergencia.
   ------------------------------------------------------------ */

/* ------------------------------------------------------------
   A execucao dos ENSAIOS

   O Planejamento de ensaios escolhe os ensaios da obra
   (obra.ensaios, a lista de ids). Na execucao, cada ensaio ganha um
   percentual por DIA (obra.execucao[ensaioId] = [{ dia, percentual }],
   do dia mais antigo ao mais novo). O andamento de agora de um
   ensaio e o percentual do dia mais recente; o da execucao inteira e
   a media dos ensaios. Ela so fecha com todos em 100%.
   ------------------------------------------------------------ */

/**
 * { itens: [{ id, nome, percentual, dias }], geral, dias, completo },
 * ou null quando a obra nao planejou ensaio nenhum.
 */
export function progressoExecucao(obra, nomeDoEnsaio = (id) => id) {
  const ids = obra?.ensaios ?? []
  if (ids.length === 0) return null
  const itens = ids.map((id) => {
    const dias = obra.execucao?.[id] ?? []
    return {
      id,
      nome: nomeDoEnsaio(id),
      percentual: dias.length > 0 ? dias[dias.length - 1].percentual : 0,
      dias,
    }
  })
  /* na obra que planeja por item a execucao inteira e a parte das
     LINHAS feitas (cada linha pesa igual), e nao a media dos ensaios */
  const linhas = resumoDasLinhas(obra.itens)
  const geral =
    linhas.total > 0
      ? linhas.percentual
      : Math.round(itens.reduce((soma, i) => soma + i.percentual, 0) / itens.length)
  const dias = [...new Set(itens.flatMap((i) => i.dias.map((d) => d.dia)))].sort()
  return { itens, geral, dias, completo: itens.every((i) => i.percentual >= 100) }
}

/* ------------------------------------------------------------
   Prazos e a COR do card no quadro

   O tom do card, do mais calmo ao mais urgente:

     verde    ('ok')          obra padrao em dia;
     azul     ('emergencia')  obra de emergencia em dia;
     amarelo  ('atraso')      um check passou do prazo dele — ou esta a
                              3 dias de vencer.

   Vale o MAIS urgente de todos os motivos.

   O PRAZO FINAL da obra nao pinta mais o card: ele deixou de ser uma
   data escolhida no cadastro e passou a ser o dia em que o ultimo check
   foi marcado (prazoFinalDaObra) — quando ele existe, nao ha mais nada
   para atrasar. O prazo DA EXECUCAO tambem nao entra.

   (laranja, vermelho e vencido continuam no PESO_DO_TOM e no CSS: eram
   do prazo final escolhido no cadastro.)

   Check ja feito nao atrasa nada, mesmo com o prazo no passado: o
   prazo serviu.
   ------------------------------------------------------------ */

export const AVISO_ANTES_DIAS = 3
export const PERTO_DE_TERMINAR = 80

/** O peso de cada tom: o card fica com o mais pesado. */
export const PESO_DO_TOM = { ok: 0, emergencia: 0, atraso: 1, laranja: 2, vermelho: 3, vencido: 4 }

/** Dias de `hoje` ate `data` ('AAAA-MM-DD'); negativo quando ja passou. */
export function diasAte(data, hoje) {
  const emDias = (iso) => {
    const [a, m, d] = String(iso).slice(0, 10).split('-').map(Number)
    return Date.UTC(a, m - 1, d) / 86400000
  }
  return Math.round(emDias(data) - emDias(hoje))
}

/** 'AAAA-MM-DD' + n dias (n pode ser negativo). Sem fuso no caminho. */
export function somarDias(iso, n) {
  const [a, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10)
}

/* periodo corrido antigo maior que isto vira so o comeco: protege a tela
   de um inicio de execucao digitado com o ano errado */
const MAX_DIAS_CORRIDOS = 400

/**
 * Os DIAS da execucao, do primeiro ao ultimo ('AAAA-MM-DD').
 *
 * Desde a atualizacao 20 eles sao escolhidos um a um no calendario
 * (obra.execucaoDias): uma execucao de 5 dias pode ser so nos dias
 * uteis, pular uma semana, cair num feriado. A obra que definiu o
 * periodo antes disso tem so o inicio e o prazo, e os dias dela sao
 * todos os do meio — o periodo corrido de sempre.
 *
 * Lista vazia = sem prazo da execucao.
 */
export function diasDaExecucao(obra) {
  if (obra?.execucaoDias?.length) return obra.execucaoDias
  const prazo = obra?.execucaoPrazo
  if (!prazo) return []
  const inicio = obra.execucaoInicio ?? obra.dataInicio ?? prazo
  if (inicio > prazo) return [prazo]
  const total = Math.min(diasAte(prazo, inicio), MAX_DIAS_CORRIDOS)
  return Array.from({ length: total + 1 }, (_, i) => somarDias(inicio, i))
}

/**
 * Os dias agrupados em trechos seguidos:
 *   ['06/10', '07/10', '08/10', '13/10'] -> [['06/10', '08/10'], ['13/10', '13/10']]
 * (em 'AAAA-MM-DD', ja em ordem).
 */
export function trechosDosDias(dias) {
  const trechos = []
  for (const dia of dias) {
    const ultimo = trechos.at(-1)
    if (ultimo && somarDias(ultimo[1], 1) === dia) ultimo[1] = dia
    else trechos.push([dia, dia])
  }
  return trechos
}

/** '06/10 a 08/10, 13/10' — os trechos por extenso, para dica e resumo. */
export function resumoDosDias(dias) {
  const curta = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
  return trechosDosDias(dias)
    .map(([a, b]) => (a === b ? curta(a) : `${curta(a)} a ${curta(b)}`))
    .join(', ')
}

/**
 * O relogio do prazo final da obra: 'ok' | 'atraso' (amarelo) |
 * 'laranja' | 'vermelho' | 'vencido'.
 *
 * Mede o que RESTA do periodo (do inicio ao prazo):
 *   - mais da metade e mais de 3 dias ........ verde;
 *   - metade ou menos, ou 3 dias ou menos .... amarelo;
 *   - um quarto ou menos, ou 2 dias .......... laranja;
 *   - 1 dia (amanha) ou o proprio dia ........ vermelho;
 *   - passou ................................. vencido.
 */
export function urgenciaDoPrazo(inicio, prazo, hoje) {
  if (!prazo) return null
  const restam = diasAte(prazo, hoje)
  if (restam < 0) return 'vencido'
  if (restam <= 1) return 'vermelho'
  const total = inicio ? Math.max(1, diasAte(prazo, inicio)) : null
  const fracao = total ? restam / total : 1
  if (restam <= 2 || fracao <= 0.25) return 'laranja'
  if (restam <= AVISO_ANTES_DIAS || fracao <= 0.5) return 'atraso'
  return 'ok'
}

/**
 * A situacao da obra no quadro.
 *
 * Devolve { tom, motivos }. `tom` e um dos de PESO_DO_TOM e cada motivo
 *   { tom, venceu, alvo: 'obra' | 'check', prazo, dias, numero?,
 *     titulo?, setores: [chaves] }
 * — do mais urgente para o menos. Os `setores` sao quem ainda deve
 * naquele prazo: e o "atraso por causa de um setor" que a tela escreve.
 */
export function situacaoDaObra(roteiro, obra, hoje) {
  const tomBase = obra?.tipo === 'emergencia' ? 'emergencia' : 'ok'
  if (!obra || obraFechada(obra)) return { tom: tomBase, motivos: [] }

  const marcados = obra.checks ?? {}
  const prazos = obra.prazos ?? {}
  const motivos = []

  /* o prazo de um CHECK: venceu, ou vence em ate 3 dias — amarelo */
  ;(roteiro ?? []).forEach((etapa) => {
    ;(etapa.cards ?? []).forEach((card) => {
      ;(card.checks ?? []).forEach((check) => {
        const prazo = prazos.checks?.[check.id]
        if (!prazo || feito(marcados, check.id)) return
        const dias = diasAte(prazo, hoje)
        if (dias > AVISO_ANTES_DIAS) return
        motivos.push({
          tom: 'atraso',
          venceu: dias < 0,
          alvo: 'check',
          prazo,
          dias,
          numero: etapa.numero,
          titulo: check.titulo,
          setores: cargosDoCheck(check, card),
        })
      })
    })
  })

  motivos.sort(
    (a, b) =>
      PESO_DO_TOM[b.tom] - PESO_DO_TOM[a.tom] ||
      Number(b.venceu) - Number(a.venceu) ||
      a.dias - b.dias,
  )
  return { tom: motivos.length > 0 ? motivos[0].tom : tomBase, motivos }
}

/**
 * Como esta o prazo de UMA etapa ou de UM check, para a etiqueta dele:
 * 'vencido' | 'perto' | 'ok' — ou null quando nao ha prazo ou ja foi
 * feito. `andamento` e o percentual ja feito (0 para um check aberto).
 */
export function estadoDoPrazo(prazo, hoje, { feito: jaFeito = false, andamento = 0 } = {}) {
  if (!prazo || jaFeito) return null
  const dias = diasAte(prazo, hoje)
  if (dias < 0) return 'vencido'
  if (dias <= AVISO_ANTES_DIAS && andamento < PERTO_DE_TERMINAR) return 'perto'
  return 'ok'
}

/* ------------------------------------------------------------
   Quem pode o que
   ------------------------------------------------------------ */

/**
 * A chave do cargo de quem esta logado. Vem do banco
 * (usuario.cargoChave) e cai no texto de usuario.cargo quando a tabela
 * cargo ainda nao existe.
 */
export function chaveDoCargo(usuario) {
  if (!usuario) return null
  if (usuario.cargoChave) return usuario.cargoChave
  // sem a tabela cargo, normaliza o texto livre: "Técnico" -> "tecnico"
  return (
    String(usuario.cargo ?? '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || null
  )
}

/**
 * Setor com acesso total (diretoria).
 *
 * Le SO a marca `acessoTotal`, que e a mesma coluna que o servidor
 * consulta em `meuCargo()`. Ja houve aqui dois atalhos a mais — o
 * texto 'todos' na lista antiga e a chave do setor ser "diretor" —
 * e eles eram a origem do check que marcava e desmarcava sozinho:
 * a tela liberava o clique, o servidor recusava a gravacao e o
 * recarregamento devolvia o check ao estado anterior. Cliente e
 * servidor precisam responder a MESMA coisa.
 */
export function temAcessoTotal(usuario) {
  return Boolean(usuario?.acessoTotal)
}

/* reexportado porque quase toda tela ja importa deste arquivo; a
   lista de permissoes em si mora em src/domain/permissoes.js */
export { podeFazer }
/* as regras de check por cargo moram em regrasCheck.js (o servidor le de la) */
export { MOTIVO_DA_TRAVA, lerRegrasCheck, regraDoUsuario, regraLibera }

/**
 * Quem mexe no CPF dos OUTROS: quem tem a permissao "Incluir / editar /
 * excluir CPF" (`editar_cpf`; o acesso total passa por ela) e a
 * diretoria, que ja podia antes de a permissao existir. `pode` e o do
 * useDados, de quem esta logado.
 */
export function podeEditarCpf(usuario, pode) {
  return Boolean(pode?.('editar_cpf')) || chaveDoCargo(usuario) === 'diretor'
}

/**
 * Quem marca os checks de um card.
 *
 * Cada setor mexe so no que e dele: o ADM nao fecha check do Tecnico.
 * A excecao e o setor com acesso total (diretoria), que edita qualquer
 * card. (Card antigo, de antes de o card ser de um setor so, ainda pode
 * ter mais de um — e ai continua aceitando os que tem.)
 */
export function podeEditarCard(usuario, card) {
  if (!usuario) return false
  if (temAcessoTotal(usuario)) return true
  return (card?.cargos ?? []).includes(chaveDoCargo(usuario))
}

/**
 * De quem e um check.
 *
 * Normalmente e de quem e o card. Mas o check pode ter dono proprio — e
 * ai a lista DELE manda, e a do card nao entra. E o que permite pendurar
 * "Envio revisao externa" em GQ + Excelencia sem transformar o card
 * inteiro em "GQ + Excelencia".
 */
export function cargosDoCheck(check, card) {
  const proprios = check?.cargos ?? []
  return proprios.length > 0 ? proprios : (card?.cargos ?? [])
}

/** true quando o check tem dono diferente do card — a tela marca isso. */
export function checkTemDonoProprio(check) {
  return (check?.cargos ?? []).length > 0
}

/* ------------------------------------------------------------
   Membro da obra e regra do cargo (atualizacao 37)
   ------------------------------------------------------------ */

/**
 * A pessoa esta NA OBRA? E quem ja marcou check nela, quem entrou sozinho
 * abrindo a proposta tecnica (16/12) ou quem foi incluido em Membros e
 * ACEITOU — a inclusao pendente ainda nao vale. `obra.membros` ja vem do
 * servidor com todos eles. Nao trava nada: quem marca entra na obra.
 */
export function ehMembroDaObra(usuario, obra) {
  const eu = String(usuario?.id ?? '')
  if (!eu || !obra) return false
  return (obra.membros ?? []).map(String).includes(eu)
}

/**
 * Por que a pessoa NAO marca este check — ou null quando marca.
 *
 *   'cargo'   a regra do cargo dela no setor deixa este check de fora
 *             (a etapa vem antes da que ela marca, ou o check foi tirado);
 *   'setor'   o check e de outro setor.
 *
 * As portas de saida: acesso total passa por tudo; "check em todas as
 * etapas" passa pela trava do setor; a obra de EMERGENCIA passa pela do
 * setor e pela do cargo. Estar na obra nao e mais condicao (16/12): marcar
 * o check e o que inclui a pessoa nela (server/membrosObra.js).
 *
 * O servidor (podeMarcar, em server/routes/dados.js) responde a MESMA
 * coisa — se os dois divergirem, o check pisca: a tela libera e a API
 * recusa.
 */
export function travaDoCheck(usuario, check, card, obra) {
  if (!usuario) return 'setor'
  /* os da O.S. (Solicitar, Gestao dos instrumentos, Retirada e Devolucao)
     sao do LWN Control: so quem conclui check sem a informacao marca na
     obra, e dali em diante valem as travas de sempre, abaixo */
  if (ehCheckDaOS(check) && !podeFazer(usuario, 'check_sem_informacao')) return 'sistema'
  if (temAcessoTotal(usuario)) return null
  const emergencia = obra?.tipo === 'emergencia'
  /* o setor antes do cargo: o check de OUTRO setor e "de outro setor",
     mesmo que a etapa dele tambem fique fora do cargo da pessoa */
  const doSetor =
    emergencia || podeFazer(usuario, 'check_todas_etapas') || cargosDoCheck(check, card).includes(chaveDoCargo(usuario))
  if (!doSetor) return 'setor'
  if (!emergencia && !regraLibera(usuario.regraCheck, check?.etapaOrdem ?? card?.etapaOrdem, check)) return 'cargo'
  return null
}

/** Quem marca ESTE check: ninguem trava (`travaDoCheck`). */
export function podeEditarCheck(usuario, check, card, obra) {
  return travaDoCheck(usuario, check, card, obra) === null
}

/* ------------------------------------------------------------
   Concluir SEM a informacao (atualizacao 36)

   Alguns checks nao fecham no clique: pedem uma informacao antes
   (a resposta Sim/Nao, o horario, os ensaios, o documento...). O setor
   com a permissao `check_sem_informacao` pode concluir esses checks
   sem preencher — e o check fica marcado como "sem informacao" ate
   alguem preencher pelo caminho de sempre.
   ------------------------------------------------------------ */

/**
 * A informacao que ESTE check ainda pede nesta obra, para a tela dizer
 * ("a resposta Sim ou Não") — ou null quando o clique ja marca.
 *
 * A ordem e a de ObraDetalhe (clicarCheck): e o mesmo pop-up que o
 * "Preencher agora" abre. O servidor confere igual (faltaNoCheck, em
 * server/routes/dados.js).
 */
export function oQueOCheckPede(etapa, check, obra) {
  if (!check || !obra) return null
  if (check.tipo === CHECK_ENVIAR_OS) return 'a OS aprovada no LWN Control'
  if (check.tipo === CHECK_SEPARAR_OS) return 'a separação das TAGs no LWN Control'
  if (check.tipo === CHECK_RETIRADA_OS) return 'a retirada das ferramentas no LWN Control'
  if (check.tipo === CHECK_DEVOLUCAO_OS) return 'a devolução das ferramentas no LWN Control'
  if (check.tipo === CHECK_RESERVA) return obra.reserva ? null : 'a reserva do carro'
  if (check.tipo === CHECK_RETIRADA) return obra.reserva?.retirada ? null : 'o registro da retirada do carro'
  if (check.tipo === CHECK_PRAZO_EXECUCAO) return obra.execucaoPrazo ? null : 'o prazo da execução'
  if (check.tipo === CHECK_TIPO_ENSAIO) return (obra.tiposEnsaio ?? []).length > 0 ? null : 'o tipo de ensaio'
  if (check.tipo === CHECK_FOCAL_POINT) return obra.checks?.[check.id]?.escolhidoId ? null : 'o focal point'
  if (check.tipo === CHECK_PESQUISA) return 'o envio do formulário ao cliente'
  if (check.tipo === CHECK_PLANEJAMENTO) {
    return (obra.ensaios ?? []).length > 0 ? null : 'os ensaios do Planejamento de ensaios'
  }
  if (check.tipo === CHECK_EXECUCAO) {
    return progressoExecucao(obra)?.completo ? null : 'a execução de todos os ensaios em 100%'
  }
  if (ehPropostaTecnica(etapa, check)) return anexoDaProposta(obra) ? null : 'o documento da proposta técnica'
  if (check.horario) return (obra.horarios?.[check.id] ?? []).length > 0 ? null : 'o horário das datas'
  if (etapa?.papel === 'execucao' && !obra.execucaoPrazo) return 'o prazo da execução (a etapa de execução só anda com ele)'
  if (check.simNao) return 'a resposta Sim ou Não'
  return null
}

/**
 * true quando o clique no check abre um pop-up proprio — e e por la que
 * a informacao de um check concluido sem ela e preenchida depois. Na
 * etapa de execucao, o check comum so pedia o prazo da etapa: nao tem
 * pop-up dele.
 */
export function checkAbrePopup(etapa, check) {
  return (
    [
      CHECK_RESERVA,
      CHECK_RETIRADA,
      CHECK_PRAZO_EXECUCAO,
      CHECK_PLANEJAMENTO,
      CHECK_EXECUCAO,
      CHECK_TIPO_ENSAIO,
      CHECK_FOCAL_POINT,
      CHECK_PESQUISA,
    ].includes(check?.tipo) ||
    ehPropostaTecnica(etapa, check) ||
    Boolean(check?.horario) ||
    Boolean(check?.simNao)
  )
}

/* ------------------------------------------------------------
   Aparencia do card de setor: a cor do setor dono do card
   ------------------------------------------------------------ */

export function corDoCard(card, corDoCargo) {
  const cores = (card?.cargos ?? []).map(corDoCargo).filter(Boolean)
  if (cores.length === 0) return '#6b7280'
  return cores[0]
}

export function fundoDoCard(card, corDoCargo) {
  const cores = (card?.cargos ?? []).map(corDoCargo).filter(Boolean)
  if (cores.length === 0) return '#6b7280'
  if (cores.length === 1) return cores[0]
  return `linear-gradient(120deg, ${cores.join(', ')})`
}

/**
 * A cor do card no estilo NOVO (contorno, sem fundo): a cor SUAVE do
 * setor dono pinta o contorno e o nome. O card e de um setor so — o
 * gradiente de varios setores saiu. `cor` e a funcao de cor suave.
 */
export function corDoSetorDoCard(card, cor) {
  const primeira = (card?.cargos ?? []).map(cor).find(Boolean)
  return primeira ?? '#6b7280'
}

/** Nome que aparece no topo do card: o titulo escrito ou os cargos dele. */
export function nomeDoCard(card, nomeDoCargo) {
  if (card?.titulo) return card.titulo
  const nomes = (card?.cargos ?? []).map(nomeDoCargo).filter(Boolean)
  return nomes.length > 0 ? nomes.join(' + ') : 'Sem cargo'
}

/* ------------------------------------------------------------
   O fechamento da SUA parte numa etapa
   ------------------------------------------------------------ */

/**
 * O que anunciar depois de marcar `checkId` — ou null, quando nao ha
 * nada a anunciar.
 *
 * A pergunta que ele responde e "acabei a minha parte desta etapa?", e
 * ela so tem resposta interessante no instante da TRANSICAO: no check
 * que fecha o ultimo pendente do seu setor naquela etapa. Marcar o
 * penultimo nao anuncia nada, e desmarcar e remarcar nao repete o
 * anuncio de graca — e por isso que a conta olha o antes e o depois,
 * em vez de so o depois.
 *
 * Duas respostas possiveis:
 *
 *   fechou: true   — ninguem mais deve nada nesta etapa. A obra anda.
 *   fechou: false  — a sua parte acabou, mas `pendentes` ainda tem
 *                    setores. E o que a tela precisa dizer para
 *                    ninguem ficar esperando a obra andar sozinha.
 *
 * Na ULTIMA etapa o que falta e a obra poder ser concluida: `pendentes`
 * junta tambem quem ainda deve numa anterior: o card que a analise de
 * faturamento adiantou fecha antes de a 4a etapa fechar, e o check que entrou
 * depois da obra (tardio) fica para o fim.
 *
 * `liberados`: os setores com card ja aberto na etapa seguinte
 * (cardsAdiantados), quando o seu e um deles — nao precisam esperar.
 *
 * `obra` e a de ANTES da marcacao: quem chama esta funcao acabou de
 * clicar e ainda nao tem a resposta do banco.
 */
export function avisoDeEtapa(roteiro, obra, checkId, cargo) {
  if (!cargo || !checkId) return null

  const etapa = (roteiro ?? []).find((e) =>
    (e.cards ?? []).some((c) => (c.checks ?? []).some((k) => String(k.id) === String(checkId))),
  )
  if (!etapa) return null

  const meus = (etapa.cards ?? []).flatMap((card) =>
    checksDaFila(card).filter((k) => cargosDoCheck(k, card).includes(cargo)),
  )
  if (meus.length === 0) return null

  const antes = obra?.checks ?? {}
  const depois = { ...antes, [checkId]: true }

  /* so na virada: faltava alguma coisa sua, e agora nao falta mais */
  if (!meus.some((k) => !antes[k.id])) return null
  if (!meus.every((k) => depois[k.id])) return null

  /* quem mais deve check nesta etapa. O seu setor nao entra nela: ele
     acabou de fechar a parte dele */
  const ultima = etapa.numero === (roteiro?.length ?? 0)
  const pendentes = new Set()
  ;(ultima ? roteiro : [etapa]).forEach((e) => {
    ;(e.cards ?? []).forEach((card) => {
      ;(ultima ? checksExigidos : checksDaFila)(card).forEach((k) => {
        if (!depois[k.id]) cargosDoCheck(k, card).forEach((c) => pendentes.add(c))
      })
    })
  })

  const liberados = [
    ...new Set(cardsAdiantados(roteiro, { ...obra, checks: depois }, etapa.numero + 1).flatMap((c) => c.cargos)),
  ]

  return {
    numero: etapa.numero,
    nome: etapa.nome ?? '',
    ultima,
    pendentes: [...pendentes],
    liberados: liberados.includes(cargo) ? liberados : [],
    fechou: pendentes.size === 0,
  }
}

/* ------------------------------------------------------------
   O nome da etapa acrescenta alguma coisa ao rotulo dela?
   ------------------------------------------------------------ */

/** Tira acento, indicador ordinal e pontuacao: "3ª Etapa" -> "3 etapa". */
function achatar(texto) {
  return String(texto ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[ªº°]/g, '')
    .toLowerCase()
    /* o "a"/"o" solto que sobra do ordinal: "3a etapa" -> "3 etapa" */
    .replace(/(\d)[ao](?![a-z0-9])/g, '$1')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * O nome PROPRIO da etapa, ou string vazia quando ele so repete o
 * rotulo automatico.
 *
 * A tela mostra as duas coisas lado a lado — "3ª Etapa · Comercial" —,
 * e isso funciona enquanto a etapa tem nome de verdade. So que nada
 * impede alguem de chamar a etapa de "3° Etapa" no roteiro, e ai a
 * mesma informacao saia duas vezes, escrita de dois jeitos: "3ª Etapa
 * 3° Etapa".
 *
 * A comparacao ignora acento, indicador ordinal e pontuacao, porque e
 * exatamente ai que as duas grafias divergem: "3ª", "3º", "3°" e "3a"
 * sao a mesma coisa para quem le.
 */
export function nomeProprioDaEtapa(nome, rotulo) {
  const proprio = achatar(nome)
  if (!proprio) return ''
  return proprio === achatar(rotulo) ? '' : String(nome).trim()
}
