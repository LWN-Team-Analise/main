import { colocarTurnos, corDoTurno, ehAusencia, tipoPorId } from '@/domain/turnos'

/* ============================================================
   A ESCALA NO EXCEL — o "Exportar > Excel" dos Turnos

   A grade como esta na tela, numa aba do Excel (utils/planilha.js,
   baixarGrade):

     no alto      o periodo e quando foi exportado (e o filtro, se
                  havia um);
     os dias      o numero, o dia da semana, as pessoas e as horas; o
                  de hoje em azul, o nao operacional hachurado;
     Anotacoes    o recado de cada dia;
     as secoes    Obras e cada cronograma, com a linha de cada pessoa
                  (e os Turnos abertos). A secao fechada na tela vem
                  fechada no "+" do Excel, e abre ali.

   O turno e a celula com a BORDA na cor dele (a da esquerda grossa,
   como na tela), atravessando os dias que cobre; o da obra com a
   borda tracejada; a ausencia com o fundo listrado na cor; o ainda
   nao compartilhado com o ✱ e em italico; o conflito com o "!"
   vermelho. Turnos que se cruzam empilham em linhas, como na tela.

   So entra o que a tela mostra: o "Exibir" e o "Filtrar" valem.
   ============================================================ */

const TEXTO = '#0D0D0D'
const SUAVE = '#7A7A7A'
const LINHA = '#DDDDDD'
const ACENTO = '#123B7A'
const HOJE = '#E3E7EF'
const HOJE_CELULA = '#F1F3F7'
const HACHURA = '#DCDCDC'
const CONFLITO = '#D13438'

/* a largura de cada dia, em caracteres: a visao Mes e mais estreita, como na tela */
const LARGURA_DO_DIA = { dia: 44, semana: 20, duas: 16, mes: 11 }

const fino = { tipo: 'thin', cor: LINHA }

const hex = (n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0')
const rgb = (cor) => [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16))

/** A cor `cor` com `parte` dela sobre `fundo` (o color-mix da tela). */
function misturar(cor, parte, fundo = '#FFFFFF') {
  const a = rgb(cor)
  const b = rgb(fundo)
  return `#${a.map((v, i) => hex(b[i] + (v - b[i]) * parte)).join('')}`.toUpperCase()
}

const curta = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

/** Uma linha so, cortada com "…" no que cabe na celula (a tela corta igual). */
function cortar(texto, cabe) {
  const t = String(texto ?? '').replace(/\s+/g, ' ').trim()
  return t.length > cabe ? `${t.slice(0, Math.max(1, cabe - 1)).trimEnd()}…` : t
}

/**
 * A aba do Excel, pronta para o baixarGrade.
 *
 * tela: {
 *   periodo, visao, filtro,
 *   total: { rotulo, valor },
 *   dias: [{ iso, numero, semana, pessoas, horas, hoje, parado }],
 *   notas: null | [texto de cada dia],
 *   conflitos: Set dos ids,
 *   secoes: [{ titulo, detalhe, fechada, parados?: Set, vazio?, linhas: [{ nome, detalhe, turnos }] }],
 * }
 */
export function abaDosTurnos(tela) {
  const n = tela.dias.length
  const isoDosDias = tela.dias.map((d) => d.iso)
  const larguraDoDia = LARGURA_DO_DIA[tela.visao] ?? 16
  const celulas = []
  const linhas = {}
  let l = 0

  /* o alto: o periodo e quando foi exportado */
  celulas.push({ l, c: 0, valor: `Turnos · ${tela.periodo}`, estilo: { negrito: true, tamanho: 14, cor: TEXTO } })
  linhas[l] = { altura: 24 }
  l += 1
  const agora = new Date()
  const quando = `${agora.toLocaleDateString('pt-BR')} às ${agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
  celulas.push({
    l,
    c: 0,
    valor: `Exportado em ${quando}${tela.filtro ? ` · Filtro: "${tela.filtro}"` : ''}`,
    estilo: { tamanho: 9, cor: SUAVE },
  })
  l += 2

  /* a linha dos dias */
  const linhaDosDias = l
  celulas.push({
    l,
    c: 0,
    valor: [
      { texto: `${tela.total.rotulo}: `, tamanho: 9, cor: SUAVE },
      { texto: tela.total.valor, negrito: true, tamanho: 9, cor: TEXTO },
    ],
    estilo: { vertical: 'center', alinhar: 'left', recuo: 1, borda: { direita: fino, cima: fino, baixo: fino } },
  })
  tela.dias.forEach((d, i) => {
    celulas.push({
      l,
      c: i + 1,
      valor: [
        { texto: String(d.numero), negrito: true, tamanho: 16, cor: d.hoje ? ACENTO : TEXTO },
        { texto: `  ${d.semana}\n`, tamanho: 9, cor: d.hoje ? ACENTO : SUAVE },
        { texto: `${d.pessoas} · ${d.horas}`, tamanho: 9, cor: SUAVE },
      ],
      estilo: {
        quebra: true,
        vertical: 'center',
        alinhar: 'left',
        recuo: 1,
        fundo: d.hoje ? HOJE : undefined,
        listras: d.parado ? HACHURA : undefined,
        borda: { esquerda: fino, cima: fino, baixo: d.hoje ? { tipo: 'thick', cor: ACENTO } : fino },
      },
    })
  })
  linhas[l] = { altura: 40 }
  l += 1

  /* as anotacoes do dia */
  if (tela.notas) {
    celulas.push({
      l,
      c: 0,
      valor: 'Anotações do dia',
      estilo: { tamanho: 9, cor: SUAVE, vertical: 'center', alinhar: 'left', recuo: 1, borda: { direita: fino, baixo: fino } },
    })
    tela.notas.forEach((texto, i) => {
      celulas.push({
        l,
        c: i + 1,
        valor: texto,
        estilo: {
          tamanho: 9,
          cor: TEXTO,
          quebra: true,
          vertical: 'top',
          fundo: tela.dias[i].hoje ? HOJE_CELULA : undefined,
          borda: { esquerda: fino, baixo: fino },
        },
      })
    })
    linhas[l] = { altura: 42 }
    l += 1
  }

  /** O card do turno: a celula (junta nos dias que cobre) com a borda na cor dele. */
  const celulaDoTurno = (turno, linha, ini, fim) => {
    const cor = corDoTurno(turno.cor).toUpperCase()
    const ausencia = ehAusencia(turno)
    const tipo = ausencia ? tipoPorId(turno.tipo) : null
    const rascunho = turno.compartilhado === false
    const conflito = tela.conflitos?.has(turno.id)
    const varios = turno.dataInicio !== turno.dataFim
    const linha2 = turno.subtitulo || (varios ? `${curta(turno.dataInicio)} – ${curta(turno.dataFim)}` : '')
    const hora = turno.horaInicio ? (turno.horaFim ? `${turno.horaInicio} – ${turno.horaFim}` : turno.horaInicio) : ''
    const cabe = Math.max(8, Math.floor(larguraDoDia * (fim - ini + 1) * 1.3) - 3)
    const partes = [
      conflito && { texto: '! ', negrito: true, tamanho: 10, cor: CONFLITO },
      rascunho && { texto: '✱ ', negrito: true, tamanho: 10, cor },
      { texto: cortar(turno.titulo, cabe), negrito: true, italico: rascunho, tamanho: 10, cor: TEXTO },
      linha2 && { texto: `\n${cortar(linha2, cabe)}`, italico: rascunho, tamanho: 9, cor: SUAVE },
      hora && { texto: `\n${hora}`, negrito: true, italico: rascunho, tamanho: 9, cor: SUAVE },
      tipo && { texto: `\n${tipo.curto}`, negrito: true, tamanho: 9, cor: misturar(cor, 0.7, TEXTO) },
    ].filter(Boolean)
    /* o da obra mora na obra: a borda tracejada, como na tela */
    const lado = { tipo: turno.origem === 'obra' ? 'dashed' : 'thin', cor }
    return {
      celula: {
        l: linha,
        c: ini + 1,
        ate: { l: linha, c: fim + 1 },
        valor: partes,
        estilo: {
          quebra: true,
          vertical: 'center',
          alinhar: 'left',
          recuo: 1,
          fundo: ausencia ? misturar(cor, 0.08) : undefined,
          listras: ausencia ? misturar(cor, 0.22) : undefined,
          borda: { esquerda: { tipo: 'thick', cor }, direita: lado, cima: lado, baixo: lado },
        },
      },
      linhasDeTexto: 1 + (linha2 ? 1 : 0) + (hora ? 1 : 0) + (tipo ? 1 : 0),
    }
  }

  /** Uma linha da grade (a pessoa, os turnos abertos, a execucao...): uma linha do Excel por faixa. */
  const desenharLinha = (linha, parados, dentro) => {
    const { colocados, faixas } = colocarTurnos(linha.turnos, isoDosDias)
    const primeira = l
    const ultima = l + faixas - 1
    celulas.push({
      l: primeira,
      c: 0,
      ate: { l: ultima, c: 0 },
      valor: [
        { texto: linha.nome, negrito: true, tamanho: 10, cor: TEXTO },
        linha.detalhe && { texto: `\n${linha.detalhe}`, tamanho: 9, cor: SUAVE },
      ].filter(Boolean),
      estilo: { quebra: true, vertical: 'center', alinhar: 'left', recuo: 1, borda: { direita: fino, baixo: fino } },
    })
    const ocupado = Array.from({ length: faixas }, () => new Array(n).fill(false))
    /* o dia logo depois de um turno nao desenha a linha da esquerda: ela e a
       borda colorida do turno */
    const depoisDeTurno = Array.from({ length: faixas }, () => new Array(n + 1).fill(false))
    const texto = new Array(faixas).fill(1)
    for (const { turno, ini, fim, faixa } of colocados) {
      for (let i = ini; i <= fim; i += 1) ocupado[faixa][i] = true
      depoisDeTurno[faixa][fim + 1] = true
      const { celula, linhasDeTexto } = celulaDoTurno(turno, primeira + faixa, ini, fim)
      celulas.push(celula)
      texto[faixa] = Math.max(texto[faixa], linhasDeTexto)
    }
    for (let f = 0; f < faixas; f += 1) {
      for (let i = 0; i < n; i += 1) {
        if (ocupado[f][i]) continue
        const d = tela.dias[i]
        celulas.push({
          l: primeira + f,
          c: i + 1,
          estilo: {
            fundo: d.hoje ? HOJE_CELULA : undefined,
            listras: parados?.has(d.iso) ? HACHURA : undefined,
            borda: { esquerda: depoisDeTurno[f][i] ? null : fino, baixo: f === faixas - 1 ? fino : null },
          },
        })
      }
      linhas[primeira + f] = { altura: Math.max(34, texto[f] * 12.5 + 10), ...dentro }
    }
    l = ultima + 1
  }

  for (const secao of tela.secoes) {
    celulas.push({
      l,
      c: 0,
      valor: [
        { texto: secao.titulo, negrito: true, tamanho: 11, cor: TEXTO },
        secao.detalhe && { texto: `   ${secao.detalhe}`, tamanho: 9, cor: SUAVE },
      ].filter(Boolean),
      estilo: { vertical: 'bottom', alinhar: 'left' },
    })
    linhas[l] = { altura: 26, recolhida: secao.fechada || undefined }
    l += 1
    /* as linhas da secao: o grupo do Excel, fechado se estava fechado na tela */
    const dentro = { nivel: 1, oculta: secao.fechada || undefined }
    for (const linha of secao.linhas) desenharLinha(linha, secao.parados, dentro)
    if (secao.vazio) {
      celulas.push({ l, c: 0, valor: secao.vazio, estilo: { italico: true, tamanho: 9, cor: SUAVE, alinhar: 'left', recuo: 1 } })
      linhas[l] = { ...dentro }
      l += 1
    }
  }

  return {
    nome: 'Turnos',
    larguras: [32, ...Array(n).fill(larguraDoDia)],
    linhas,
    celulas,
    congelar: { linhas: linhaDosDias + 1, colunas: 1 },
    semGrade: true,
    paisagem: true,
  }
}
