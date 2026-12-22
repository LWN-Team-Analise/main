/* ============================================================
   A PLANILHA "CONTROLE DE ENTREGAS" DOS PROJETOS (atualizacao 91)

   exportarControle: os projetos de uma pessoa (ou de todos) no modelo que
   a Excelencia ja usava — o titulo "CONTROLE DE ENTREGAS – NOME", o
   subtitulo, os quatro numeros e a tabela. Com "Todos", a tabela ganha a
   coluna Responsavel no fim.

   lerControle: o caminho de volta. So aceita a planilha no mesmo modelo
   (o titulo e as colunas, nessa ordem); o resto e recusado com o motivo.
   As colunas e as traducoes (status, prioridade, %) moram em
   domain/projetos.js, que a API tambem usa.
   ============================================================ */

import {
  COLUNAS_DA_PLANILHA,
  COLUNA_RESPONSAVEL,
  PRIORIDADE_PROJETO_POR_ID,
  SITUACAO_PROJETO_POR_ID,
  SUBTITULO_DA_PLANILHA,
  TITULO_DA_PLANILHA,
  avancoDaPlanilha,
  prioridadeDaPlanilha,
  semAcento,
  situacaoDaPlanilha,
} from '@/domain/projetos'
import { dataDaPlanilha, lerPlanilha } from '@/utils/lerPlanilha'
import { baixarGrade, paraNomeDeArquivo } from '@/utils/planilha'
import { dataBR } from '@/utils/formato'

const FUSO = 'America/Sao_Paulo'
const diaDoCarimbo = (carimbo) => (carimbo ? new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(new Date(carimbo)) : '')

const primeiroNome = (nome) => String(nome ?? '').trim().split(/\s+/)[0] ?? ''
const capitalizado = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : '')

/* ---------------- exportar ---------------- */

const AZUL = '#1F3B57'
const CINZA = '#5B6573'
const borda = { tipo: 'thin', cor: '#C9D1DB' }
const BORDAS = { esquerda: borda, direita: borda, cima: borda, baixo: borda }

/**
 * Baixa o .xlsx. `pessoa`: { nome } para a planilha de uma pessoa, ou null
 * para "Todos" (com a coluna Responsavel).
 */
export function exportarControle(projetos, pessoa) {
  const todos = !pessoa
  const colunas = [...COLUNAS_DA_PLANILHA, ...(todos ? [COLUNA_RESPONSAVEL] : [])]
  const ultima = colunas.length - 1
  const nome = todos ? 'TODOS' : String(pessoa.nome).toUpperCase()
  const celulas = []
  const por = (l, c, valor, estilo, ate) => celulas.push({ l, c, valor, estilo, ...(ate ? { ate } : {}) })

  por(0, 0, `${TITULO_DA_PLANILHA} – ${nome}`, { negrito: true, tamanho: 18, cor: AZUL }, { l: 0, c: ultima })
  por(1, 0, SUBTITULO_DA_PLANILHA, { italico: true, cor: CINZA }, { l: 1, c: ultima })

  /* os quatro numeros, cada um em quatro colunas */
  const numeros = [
    ['TOTAL DE TAREFAS', projetos.length],
    ['EM ANDAMENTO', projetos.filter((p) => p.situacao === 'em_andamento').length],
    ['AGUARDANDO VALIDAÇÃO', projetos.filter((p) => p.situacao === 'aguardando_validacao').length],
    ['ATRASADAS', projetos.filter((p) => p.atrasado).length],
  ]
  numeros.forEach(([rotulo, valor], i) => {
    const c = i * 4
    por(3, c, rotulo, { negrito: true, tamanho: 10, cor: AZUL, fundo: '#E8EEF5', alinhar: 'center', borda: BORDAS }, { l: 3, c: c + 3 })
    por(4, c, valor, { negrito: true, tamanho: 20, cor: AZUL, alinhar: 'center', borda: BORDAS }, { l: 4, c: c + 3 })
  })

  /* o cabecalho da tabela, na linha 9 do Excel */
  const titulos = colunas.map((col) =>
    col.id === 'observacoes' ? `Observações do ${todos ? 'responsável' : capitalizado(primeiroNome(pessoa.nome))}` : col.titulo,
  )
  titulos.forEach((t, c) =>
    por(8, c, t, { negrito: true, cor: '#FFFFFF', fundo: AZUL, alinhar: 'center', vertical: 'center', quebra: true, borda: BORDAS }),
  )

  projetos.forEach((p, i) => {
    const l = 9 + i
    const valores = {
      id: Number(p.id),
      solicitadoEm: dataBR(p.solicitadoEm || diaDoCarimbo(p.criadoEm)),
      nome: p.nome,
      descricao: p.descricao,
      resultado: p.resultado,
      tipo: p.tipo,
      prioridade: PRIORIDADE_PROJETO_POR_ID[p.prioridade]?.rotulo ?? '',
      previsao: dataBR(p.previsao),
      situacao: SITUACAO_PROJETO_POR_ID[p.situacao]?.planilha ?? '',
      avanco: `${p.avanco}%`,
      entregueEm: dataBR(p.entregueEm),
      linkEntrega: p.linkEntrega,
      observacoes: p.observacoes,
      validacao: p.validacao,
      feedback: p.feedback,
      novoPrazo: dataBR(p.novoPrazo),
      responsavel: p.responsavel,
    }
    colunas.forEach((col, c) => {
      const centro = col.data || ['id', 'prioridade', 'avanco', 'validacao'].includes(col.id)
      por(l, c, valores[col.id] ?? '', { vertical: 'top', quebra: true, alinhar: centro ? 'center' : undefined, borda: BORDAS })
    })
  })

  baixarGrade(
    [
      {
        nome: 'Controle de Entregas',
        larguras: colunas.map((col) => col.largura),
        linhas: { 0: { altura: 30 }, 4: { altura: 34 }, 8: { altura: 32 } },
        celulas,
        congelar: { linhas: 9 },
        semGrade: true,
        paisagem: true,
      },
    ],
    `controle-de-entregas-${paraNomeDeArquivo(todos ? 'todos' : pessoa.nome)}`,
  )
}

/* ---------------- importar ---------------- */

/** O que o cabecalho de cada coluna precisa dizer (sem acento, minusculo). */
const ESPERADO = COLUNAS_DA_PLANILHA.map((col) => ({ ...col, chave: semAcento(col.titulo) }))
const confere = (col, valor) => (col.comeco ? semAcento(valor).startsWith(col.chave) : semAcento(valor) === col.chave)

const NAO_E_O_MODELO =
  'Esta planilha não está no modelo do Controle de Entregas. Exporte uma planilha por aqui e use-a como modelo (o título, os quatro números e as colunas, na mesma ordem).'

/** O texto de uma celula: numero vira texto, nada vira ''. */
const celula = (valor) => (valor === null || valor === undefined ? '' : String(valor).trim())

/** A pessoa da equipe pelo nome: o nome inteiro; senao, o primeiro nome (se for de uma so). */
export function pessoaPeloNome(nome, equipe) {
  const alvo = semAcento(nome)
  if (!alvo) return null
  const ativos = equipe.filter((p) => p.ativo !== false)
  const inteiro = ativos.filter((p) => semAcento(p.nome) === alvo)
  if (inteiro.length === 1) return inteiro[0]
  const doPrimeiro = ativos.filter((p) => semAcento(primeiroNome(p.nome)) === semAcento(primeiroNome(nome)))
  if (doPrimeiro.length === 1 && !alvo.includes(' ')) return doPrimeiro[0]
  const comeca = ativos.filter((p) => semAcento(p.nome).startsWith(alvo))
  return comeca.length === 1 ? comeca[0] : null
}

/**
 * Le o arquivo e confere o modelo. Devolve { dono, comResponsavel, linhas,
 * avisos }: `dono` e o nome do titulo ("LUIS"); cada linha traz o que a API
 * recebe e `numero` (a linha no Excel, para os avisos). Fora do modelo,
 * lanca o erro com o motivo.
 */
export async function lerControle(arquivo) {
  const { cabecalho, linhas: resto } = await lerPlanilha(arquivo)
  const todas = [cabecalho, ...resto]

  const titulo = todas.find((l) => celula(l[0]))
  if (!titulo || !semAcento(titulo[0]).startsWith(semAcento(TITULO_DA_PLANILHA))) throw new Error(NAO_E_O_MODELO)
  const dono = celula(titulo[0]).replace(/^.*?controle de entregas\s*[-–—:]?\s*/i, '').trim()

  const iCabecalho = todas.findIndex((l) => semAcento(l[0]) === 'id' && semAcento(l[1]) === ESPERADO[1].chave)
  if (iCabecalho < 0) throw new Error(NAO_E_O_MODELO)
  const titulos = todas[iCabecalho]
  const errada = ESPERADO.find((col, c) => !confere(col, titulos[c]))
  if (errada) throw new Error(`${NAO_E_O_MODELO} A coluna "${errada.titulo}" não está no lugar.`)
  const comResponsavel = semAcento(titulos[ESPERADO.length]) === semAcento(COLUNA_RESPONSAVEL.titulo)
  const sobra = titulos.slice(ESPERADO.length + (comResponsavel ? 1 : 0)).find((t) => celula(t))
  if (sobra) throw new Error(`${NAO_E_O_MODELO} A coluna "${celula(sobra)}" não faz parte do modelo.`)

  const avisos = []
  const linhas = []
  todas.slice(iCabecalho + 1).forEach((l, i) => {
    const numero = i + 1
    const v = Object.fromEntries(ESPERADO.map((col, c) => [col.id, l[c]]))
    const nome = celula(v.nome).replace(/\s+/g, ' ')
    if (!nome) {
      if (l.some((x) => celula(x))) avisos.push(`Linha ${numero}: sem a Tarefa, ficou de fora.`)
      return
    }
    const situacao = situacaoDaPlanilha(v.situacao)
    if (celula(v.situacao) && !situacao) avisos.push(`Linha ${numero}: o status "${celula(v.situacao)}" não existe; fica pelo %.`)
    const prioridade = prioridadeDaPlanilha(v.prioridade)
    if (celula(v.prioridade) && !prioridade) avisos.push(`Linha ${numero}: a prioridade "${celula(v.prioridade)}" não existe; fica sem.`)
    const datas = {}
    for (const campo of ['solicitadoEm', 'previsao', 'entregueEm', 'novoPrazo']) {
      datas[campo] = dataDaPlanilha(v[campo]) || null
      if (celula(v[campo]) && !datas[campo]) {
        const col = ESPERADO.find((x) => x.id === campo)
        avisos.push(`Linha ${numero}: a data "${celula(v[campo])}" (${col.titulo}) não foi entendida; fica vazia.`)
      }
    }
    linhas.push({
      numero,
      id: /^\d{1,15}$/.test(celula(v.id)) ? celula(v.id) : null,
      nome: nome.slice(0, 120),
      descricao: celula(v.descricao),
      resultado: celula(v.resultado),
      tipo: celula(v.tipo).replace(/\s+/g, ' '),
      prioridade,
      situacao,
      avanco: avancoDaPlanilha(v.avanco),
      linkEntrega: celula(v.linkEntrega),
      observacoes: celula(v.observacoes),
      validacao: celula(v.validacao),
      feedback: celula(v.feedback),
      ...datas,
      responsavelNome: comResponsavel ? celula(l[ESPERADO.length]) : '',
    })
  })
  if (!linhas.length) throw new Error('A planilha está no modelo, mas não tem nenhuma tarefa para importar.')
  return { dono, comResponsavel, linhas, avisos }
}
