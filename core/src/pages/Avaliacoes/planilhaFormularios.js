import { CONTATOS_PREFERIDOS, FORMULARIOS } from '../../domain/formularios.js'

/* ============================================================
   A PLANILHA DOS FORMULARIOS DO CLIENTE (Avaliacoes > Formularios)

   Do jeito da planilha que o Microsoft Forms exporta (a do "Avalie sua
   experiencia com a LWN Team Analise"): uma linha por resposta, o Id em
   ordem de resposta, a hora de inicio (quando o cliente abriu o link) e
   a de conclusao, "anonymous" no e-mail (o cliente responde sem login),
   o Nome do Forms vazio e, de cabecalho, o texto de cada pergunta. Os
   setores saem como o Forms os escreve ("A;B;"). Assim as respostas do
   site continuam a planilha que ja existia. No fim, a Obra (o Forms nao
   tinha).

   Uma aba por formulario, so com os respondidos: estes dois e, depois
   deles, os montados no site (abasDosMontados, formulario/
   planilhaDaEquipe.js). Monta as abas que o baixarPlanilha
   (utils/planilha.js) recebe.
   ============================================================ */

const simOuNao = (v) => (v === true ? 'Sim' : v === false ? 'Não' : '')

/* as colunas que o Forms poe antes das perguntas */
const DO_FORMS = [
  { titulo: 'Id', tipo: 'inteiro', largura: 6 },
  { titulo: 'Hora de início', tipo: 'dataHora', largura: 17 },
  { titulo: 'Hora de conclusão', tipo: 'dataHora', largura: 17 },
  { titulo: 'E-mail', tipo: 'texto', largura: 12 },
  { titulo: 'Nome', tipo: 'texto', largura: 10 },
]

/** O contato preferido numa celula: "WhatsApp: 11 91527-4572 (Stefni)". */
export function contatoPreferido(r) {
  const meio = CONTATOS_PREFERIDOS.find((p) => p.id === r.contatoPreferido)?.rotulo ?? ''
  const quem = [r.contatoValor, r.contatoNome ? `(${r.contatoNome})` : ''].filter(Boolean).join(' ')
  return [meio, quem].filter(Boolean).join(': ')
}

/** Os setores como o Forms escreve a escolha multipla: "A;B;". */
export const setoresDoForms = (setores) => (setores ?? []).map((s) => `${s};`).join('')

/** "obra de Fulano" ou "Fulano - proposta 123". */
const obraDe = (e) => (e.obraId ? (e.obraProposta ? `${e.clienteNome} - ${e.obraProposta}` : `obra de ${e.clienteNome}`) : '')

/** Os respondidos de um formulario, do mais antigo ao mais novo (o Id do Forms). */
function respondidos(envios, tipo) {
  return envios
    .filter((e) => e.tipo === tipo && e.respondidoEm && e.respostas)
    .sort((a, b) => String(a.respondidoEm).localeCompare(String(b.respondidoEm)) || Number(a.id) - Number(b.id))
}

/* o comeco de cada linha, como no Forms */
const inicio = (e, i) => [i + 1, e.abertoEm ?? e.respondidoEm, e.respondidoEm, 'anonymous', '']

/** As abas da planilha: a pesquisa de satisfacao (a do anexo) e o "Compartilhe sua experiencia". */
export function abasDosFormularios(envios) {
  const satisfacao = respondidos(envios ?? [], 'satisfacao')
  const experiencia = respondidos(envios ?? [], 'experiencia')
  return [
    {
      nome: FORMULARIOS.satisfacao.nome,
      tabela: 'Avalie',
      colunas: [
        ...DO_FORMS,
        {
          titulo:
            'Com qual setor da LWN Team Análise você entrou em contato? (Caso tenha sido atendido por mais de um setor, marcar).',
          tipo: 'texto',
          largura: 44,
        },
        { titulo: 'Caso sinta-se à vontade, diga seu Nome', tipo: 'texto', largura: 22 },
        { titulo: 'Qual nome da sua empresa?', tipo: 'texto', largura: 28 },
        { titulo: 'Qual é o seu contato preferido? (E-mail, telefone ou WhatsApp)', tipo: 'texto', largura: 34 },
        { titulo: 'Como você avalia o conhecimento técnico da equipe? (1- Péssimo a 10- Excelente)', tipo: 'inteiro', largura: 16 },
        { titulo: 'Sua expectativa foi atendida?', tipo: 'texto', largura: 12 },
        { titulo: 'Qual seu nível de satisfação? (1- Péssimo a 10- Excelente)', tipo: 'inteiro', largura: 16 },
        { titulo: 'Os prazos foram atendidos?', tipo: 'texto', largura: 12 },
        { titulo: 'O que podemos fazer para melhorar?', tipo: 'texto', largura: 44 },
        {
          titulo: 'Há algum aspecto do atendimento que você gostaria de destacar, seja positivo ou negativo?',
          tipo: 'texto',
          largura: 56,
        },
        { titulo: 'Obra', tipo: 'texto', largura: 30 },
      ],
      linhas: satisfacao.map((e, i) => {
        const r = e.respostas
        return [
          ...inicio(e, i),
          setoresDoForms(r.setores),
          r.nome ?? '',
          e.clienteNome ?? '',
          contatoPreferido(r),
          r.conhecimento ?? null,
          simOuNao(r.expectativa),
          r.satisfacao ?? null,
          simOuNao(r.prazos),
          r.melhorar ?? '',
          r.destaque ?? '',
          obraDe(e),
        ]
      }),
    },
    {
      nome: FORMULARIOS.experiencia.nome,
      tabela: 'Compartilhe',
      colunas: [
        ...DO_FORMS,
        { titulo: 'Caso sinta-se à vontade, diga seu Nome', tipo: 'texto', largura: 22 },
        { titulo: 'Qual nome da sua empresa?', tipo: 'texto', largura: 28 },
        { titulo: 'Através de qual forma você conheceu nossa empresa?', tipo: 'texto', largura: 18 },
        {
          titulo: 'Em uma escala de 0 a 10, qual a probabilidade de você recomendar a LWN Team Análise?',
          tipo: 'inteiro',
          largura: 18,
        },
        { titulo: 'Qual o motivo da sua nota?', tipo: 'texto', largura: 56 },
        { titulo: 'Obra', tipo: 'texto', largura: 30 },
      ],
      linhas: experiencia.map((e, i) => {
        const r = e.respostas
        return [...inicio(e, i), r.nome ?? '', e.clienteNome ?? '', r.conheceu ?? '', r.recomendacao ?? null, r.motivo ?? '', obraDe(e)]
      }),
    },
  ]
}

/** Quantos respondidos entram na planilha (o botao fica apagado sem nenhum). */
export const respondidosNaPlanilha = (envios) =>
  (envios ?? []).filter((e) => e.tipo !== 'apresentacao' && e.respondidoEm && e.respostas).length
