/* ============================================================
   A INTEGRACAO DOS NOVOS COLABORADORES (atualizacao 90)

   Excelencia > Pessoas e Cultura > Integracao e Desligamento. Todo usuario
   novo entra sozinho (o gatilho integracao_entra_tg do banco) e passa pelas
   etapas abaixo, na ordem: a tela marca cada uma com a data e quem marcou.

   As etapas sao as do POP-LWN-EXC-031, Politica de Integracao Basica para
   Novos Contratados (o PDF fica na propria tela, no botao POP):

     - o Administrativo avisa no chat do Teams ate 2 dias uteis antes da
       admissao, para programar o treinamento (6.1);
     - o programa dura 5 dias uteis (6.2), um assunto por dia (6.4);
     - os registros sao a lista de treinamentos e os certificados das NRs (7).

   O prazo de cada etapa conta do primeiro dia (integracao.inicio): o aviso,
   2 dias uteis antes; o "Dia N", o N-esimo dia util a partir dele. Sabado,
   domingo e feriado nao contam (domain/demandas.js).

   Mudar uma etapa aqui muda a tela e a API juntas. Etapa que sai daqui
   continua no banco, mas some da tela: o andamento conta so as de agora.
   ============================================================ */

import { ehDiaUtil, somarDiasUteis } from './demandas.js'

export const ETAPAS = [
  {
    id: 'programacao',
    rotulo: 'Programação da integração',
    responsavel: 'Administrativo',
    resumo: 'Avisar no chat do Teams "Integração & Alinhamento LWN Team Análise", para programar o treinamento.',
    /* dias uteis contados do primeiro dia: negativo = antes dele */
    antes: 2,
  },
  {
    id: 'dia1',
    rotulo: 'Dia 1 · Boas-vindas, cultura e orientações',
    responsavel: 'Diretoria, Time de Excelência e Time ADM',
    resumo: 'Boas-vindas da Diretoria, Nossa Cultura (3 h), Orientações Administrativas (3 h) e a foto institucional.',
    dia: 1,
  },
  {
    id: 'dia2',
    rotulo: 'Dia 2 · Salas limpas e GMP',
    responsavel: 'Time da Qualidade',
    resumo: 'Introdução a Salas Limpas (6 h), Boas Práticas de Fabricação (GMP) e o exercício de preenchimento de protocolo.',
    dia: 2,
  },
  {
    id: 'dia3',
    rotulo: 'Dia 3 · Ensaios técnicos',
    responsavel: 'Time Técnico',
    resumo: 'Ensaios conforme a ABNT NBR ISO 14644-3 (3 h), os instrumentos na prática e os protocolos, relatórios e registros técnicos.',
    dia: 3,
  },
  {
    id: 'dia4',
    rotulo: 'Dia 4 · Segurança e treinamentos online',
    responsavel: 'Time ADM',
    resumo: 'Cursos online NR 35, NR 33 e NR 06, o preenchimento da documentação e a abertura da conta no banco.',
    dia: 4,
  },
  {
    id: 'dia5',
    rotulo: 'Dia 5 · Consolidação e encerramento',
    responsavel: 'Time de Excelência e Time ADM',
    resumo: 'Dúvidas gerais, alinhamentos finais e o início dos trabalhos.',
    dia: 5,
  },
  {
    id: 'registros',
    rotulo: 'Registros assinados',
    responsavel: 'Time da Qualidade',
    resumo: 'A lista de treinamentos assinada pelo colaborador e os certificados das NRs.',
    dia: 5,
  },
]

export const ETAPA_POR_ID = new Map(ETAPAS.map((e) => [e.id, e]))

/** O "em que etapa esta" de quem ja passou por todas. */
export const CONCLUIDA = 'concluida'

/** O PDF do POP: ate 10 MB. */
export const LIMITE_POP = 10 * 1024 * 1024

/* um dia antes ou depois, sem passar por fuso */
const outroDia = (iso, n) => {
  const [a, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10)
}

/** O `n`-esimo dia util ANTES de `iso`. */
function voltarDiasUteis(iso, n, feriados) {
  let dia = iso
  for (let faltam = n; faltam > 0; ) {
    dia = outroDia(dia, -1)
    if (ehDiaUtil(dia, feriados)) faltam -= 1
  }
  return dia
}

/**
 * O prazo da etapa ('AAAA-MM-DD') para quem comeca em `inicio`. O "Dia 1"
 * e o proprio primeiro dia, ou o proximo dia util quando ele cai no fim de
 * semana ou num feriado.
 */
export function prazoDaEtapa(etapa, inicio, feriados = null) {
  if (!inicio) return null
  if (etapa.antes) return voltarDiasUteis(inicio, etapa.antes, feriados)
  const primeiro = ehDiaUtil(inicio, feriados) ? inicio : somarDiasUteis(inicio, 1, feriados)
  return somarDiasUteis(primeiro, (etapa.dia ?? 1) - 1, feriados)
}

/**
 * A etapa em que a pessoa esta: a primeira que falta, na ordem. `feitas` e
 * o conjunto dos ids marcados. CONCLUIDA quando nao falta nenhuma.
 */
export function etapaAtual(feitas) {
  return ETAPAS.find((e) => !feitas.has(e.id))?.id ?? CONCLUIDA
}

/** 'feita' | 'atrasada' | 'hoje' | 'futura' — o selo de cada etapa na tela. */
export function situacaoDaEtapa({ feita, prazo }, hoje) {
  if (feita) return 'feita'
  if (!prazo || !hoje) return 'futura'
  if (prazo < hoje) return 'atrasada'
  return prazo === hoje ? 'hoje' : 'futura'
}

/* ------------------------------------------------------------
   O DESLIGAMENTO (atualizacao 93)

   Um botao so para dois casos: a pessoa TROCA de cargo e continua na
   empresa (`saiu: false`), ou SAI de vez. "Efetivação" so aparece para
   quem e estagiario, pelo cargo ou pelo regime de contrato.
   ------------------------------------------------------------ */
export const MOTIVOS_DESLIGAMENTO = [
  { id: 'efetivacao', rotulo: 'Efetivação', saiu: false, soEstagio: true },
  { id: 'mudanca_cargo', rotulo: 'Mudança de cargo', saiu: false },
  { id: 'pedido', rotulo: 'Pedido de demissão', saiu: true },
  { id: 'sem_justa_causa', rotulo: 'Dispensa sem justa causa', saiu: true },
  { id: 'justa_causa', rotulo: 'Dispensa por justa causa', saiu: true },
  { id: 'fim_contrato', rotulo: 'Fim do contrato', saiu: true },
  { id: 'outro', rotulo: 'Outro motivo de saída', saiu: true },
]
export const MOTIVO_POR_ID = new Map(MOTIVOS_DESLIGAMENTO.map((m) => [m.id, m]))

/** Estagiario pelo cargo ("Estagiário de Engenharia") ou pelo regime ("Estágio"). */
export const ehEstagio = ({ cargo, regime }) =>
  [cargo, regime].some((t) =>
    /\bestagi/.test(
      String(t ?? '')
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase(),
    ),
  )
