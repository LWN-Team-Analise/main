/**
 * O PDF de uma saida, troca de condutor ou devolucao da Frota: o
 * formulario inteiro (veiculo, condutor, KM, obra, combustivel, as
 * perguntas e as observacoes) e as cinco fotos, duas por pagina.
 *
 * E ele que vai para o SharePoint (server/frotaSharePoint.js) no lugar
 * das fotos no banco. As fotos entram como vieram do celular (JPEG ja
 * reduzido em src/pages/Frotas/fotos.js): o PDF nao recomprime nada.
 *
 * A fonte e a Helvetica do proprio PDF, que so escreve o alfabeto do
 * Windows-1252 (o portugues inteiro cabe); o resto (emoji, setas) vira "?".
 */
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import {
  CHECKLIST,
  COMBUSTIVEL_MINIMO,
  PERGUNTA_COMBUSTIVEL,
  POSICOES,
  TIPOS,
  kmLegivel,
  rotuloDoCombustivel,
} from '../src/domain/frotas.js'

/** Foto que o PDF nao sabe embutir (so JPEG e PNG): quem chama guarda no banco. */
export class FotoForaDoPdf extends Error {}

const A4 = [595.28, 841.89]
const MARGEM = 42
const LARGURA = A4[0] - MARGEM * 2
const RODAPE = 34

const COR = {
  texto: rgb(0.11, 0.13, 0.17),
  apagado: rgb(0.43, 0.46, 0.51),
  linha: rgb(0.86, 0.88, 0.91),
  fundo: rgb(0.96, 0.97, 0.98),
  sim: rgb(0.09, 0.47, 0.25),
  nao: rgb(0.74, 0.13, 0.13),
}

const TITULOS = {
  saida: 'Saída de veículo',
  troca: 'Troca de condutor',
  devolucao: 'Devolução de veículo',
}

/* o que a Helvetica do PDF escreve: o ASCII, o Latin-1 e os extras do Windows-1252 */
const FORA_DA_FONTE = /[^\n\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/gu

/** O texto que a fonte escreve: acentos juntos (NFC), tab vira espaco, o resto "?". */
export function textoDaFonte(valor) {
  return String(valor ?? '')
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .replace(FORA_DA_FONTE, '?')
}

/** As linhas de `texto` que cabem em `largura`; palavra maior que a linha e cortada. */
export function quebrarLinhas(texto, fonte, tamanho, largura) {
  const cabe = (t) => fonte.widthOfTextAtSize(t, tamanho) <= largura
  const linhas = []
  for (const paragrafo of textoDaFonte(texto).split('\n')) {
    let linha = ''
    for (const palavra of paragrafo.split(/ +/).filter(Boolean)) {
      const junto = linha ? `${linha} ${palavra}` : palavra
      if (cabe(junto)) {
        linha = junto
        continue
      }
      if (linha) linhas.push(linha)
      let resto = palavra
      while (!cabe(resto)) {
        let n = resto.length - 1
        while (n > 1 && !cabe(resto.slice(0, n))) n -= 1
        linhas.push(resto.slice(0, n))
        resto = resto.slice(n)
      }
      linha = resto
    }
    linhas.push(linha)
  }
  return linhas
}

const dataBr = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—')

const agoraEmSaoPaulo = () =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(
    new Date(),
  )

/** "data:image/jpeg;base64,..." -> { tipo, bytes } */
function imagemDoDataUrl(dataUrl) {
  const m = /^data:(image\/[a-z+.-]+);base64,(.*)$/is.exec(String(dataUrl ?? ''))
  if (!m) return null
  /* copia num Uint8Array proprio: o Buffer do Node pode ser uma fatia de um
     bloco maior, e o pdf-lib le o bloco desde o comeco */
  return { tipo: m[1].toLowerCase(), bytes: new Uint8Array(Buffer.from(m[2], 'base64')) }
}

/**
 * Os bytes do PDF. `registro`:
 *   { id, tipo, titulo, data 'AAAA-MM-DD', hora 'HH:MM',
 *     veiculo { nome, marca, modelo, placa }, condutor, quem, km,
 *     obra (o texto da obra/destino, ou ''), respostas { pneus, ... },
 *     posto, combustivel (so a devolucao), observacao,
 *     fotos [{ posicao, conteudo (data URL) }] }
 */
export async function pdfDoRegistro(registro) {
  const doc = await PDFDocument.create()
  doc.setTitle(textoDaFonte(registro.titulo ?? TITULOS[registro.tipo]))
  doc.setAuthor('Atmosfera')
  doc.setCreator('Atmosfera — Frotas')
  doc.setProducer('Atmosfera')
  doc.setLanguage('pt-BR')
  doc.setCreationDate(new Date())

  const normal = await doc.embedFont(StandardFonts.Helvetica)
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold)

  let pagina = doc.addPage(A4)
  let y = A4[1] - MARGEM

  const escrever = (texto, x, alto, { fonte = normal, tamanho = 10, cor = COR.texto } = {}) =>
    pagina.drawText(textoDaFonte(texto), { x, y: alto, size: tamanho, font: fonte, color: cor })

  /* sem espaco para `altura` pontos: pagina nova */
  const garantir = (altura) => {
    if (y - altura >= MARGEM + RODAPE) return
    pagina = doc.addPage(A4)
    y = A4[1] - MARGEM
  }

  const secao = (titulo) => {
    garantir(40)
    y -= 22
    escrever(titulo.toUpperCase(), MARGEM, y, { fonte: negrito, tamanho: 8.5, cor: COR.apagado })
    y -= 7
    pagina.drawLine({ start: { x: MARGEM, y }, end: { x: MARGEM + LARGURA, y }, thickness: 0.6, color: COR.linha })
    y -= 4
  }

  /* ---------------- o cabecalho ---------------- */

  escrever('ATMOSFERA · FROTAS', MARGEM, y - 9, { fonte: negrito, tamanho: 8.5, cor: COR.apagado })
  y -= 34
  escrever(TITULOS[registro.tipo] ?? TIPOS[registro.tipo]?.rotulo ?? 'Registro', MARGEM, y, { fonte: negrito, tamanho: 21 })
  y -= 18
  const v = registro.veiculo ?? {}
  const carro = [v.nome, [v.marca, v.modelo].filter(Boolean).join(' '), v.placa].filter(Boolean).join('  ·  ')
  for (const linha of quebrarLinhas(carro, normal, 11.5, LARGURA)) {
    escrever(linha, MARGEM, y, { tamanho: 11.5, cor: COR.apagado })
    y -= 15
  }

  /* ---------------- os dados, em duas colunas ---------------- */

  secao('Registro')
  const devolucao = registro.tipo === 'devolucao'
  const campos = [
    ['Data e horário', `${dataBr(registro.data)}${registro.hora ? ` às ${String(registro.hora).slice(0, 5)}` : ''}`],
    [devolucao ? 'KM de devolução' : 'KM de saída', kmLegivel(registro.km)],
    ['Condutor', registro.condutor || '—'],
    [devolucao ? 'Quem deu a devolução' : 'Quem deu a saída', registro.quem || '—'],
  ]
  /* o combustivel da devolucao vai no checklist, como na tela */
  const coluna = (LARGURA - 16) / 2
  for (let i = 0; i < campos.length; i += 2) {
    const par = campos.slice(i, i + 2).map(([rotulo, valor, ruim]) => ({
      rotulo,
      linhas: quebrarLinhas(valor, negrito, 11, coluna),
      ruim,
    }))
    const altura = 14 + Math.max(...par.map((c) => c.linhas.length)) * 14
    garantir(altura + 6)
    y -= 6
    par.forEach((c, j) => {
      const x = MARGEM + j * (coluna + 16)
      escrever(c.rotulo, x, y - 9, { tamanho: 8.5, cor: COR.apagado })
      c.linhas.forEach((l, k) =>
        escrever(l, x, y - 24 - k * 14, { fonte: negrito, tamanho: 11, cor: c.ruim ? COR.nao : COR.texto }),
      )
    })
    y -= altura
  }
  /* a obra (ou o destino) na linha toda: o nome costuma ser comprido */
  if (registro.obra) {
    const linhas = quebrarLinhas(registro.obra, negrito, 11, LARGURA)
    garantir(20 + linhas.length * 14)
    y -= 6
    escrever(devolucao ? 'Obra (da saída)' : 'Destino / Obra', MARGEM, y - 9, { tamanho: 8.5, cor: COR.apagado })
    linhas.forEach((l, k) => escrever(l, MARGEM, y - 24 - k * 14, { fonte: negrito, tamanho: 11 }))
    y -= 14 + linhas.length * 14
  }

  /* ---------------- as perguntas ---------------- */

  secao('Checklist')
  const larguraPergunta = LARGURA - 90
  const linhaDoChecklist = (pergunta, resposta, cor, nota) => {
    const linhas = quebrarLinhas(pergunta, normal, 10, larguraPergunta)
    const notas = nota ? quebrarLinhas(nota, normal, 9.5, larguraPergunta - 12) : []
    const altura = 8 + linhas.length * 13 + notas.length * 12 + 4
    garantir(altura)
    linhas.forEach((l, k) => escrever(l, MARGEM, y - 14 - k * 13, { tamanho: 10 }))
    const largura = negrito.widthOfTextAtSize(textoDaFonte(resposta), 10)
    escrever(resposta, MARGEM + LARGURA - largura, y - 14, { fonte: negrito, tamanho: 10, cor })
    notas.forEach((l, k) =>
      escrever(l, MARGEM + 12, y - 14 - linhas.length * 13 - k * 12, { tamanho: 9.5, cor: COR.apagado }),
    )
    y -= altura
    pagina.drawLine({ start: { x: MARGEM, y: y + 1 }, end: { x: MARGEM + LARGURA, y: y + 1 }, thickness: 0.4, color: COR.linha })
  }
  if (devolucao && registro.combustivel !== null && registro.combustivel !== undefined) {
    const baixo = registro.combustivel < COMBUSTIVEL_MINIMO
    linhaDoChecklist(PERGUNTA_COMBUSTIVEL, rotuloDoCombustivel(registro.combustivel), baixo ? COR.nao : COR.sim)
  }
  for (const c of CHECKLIST) {
    const valor = registro.respostas?.[c.chave]
    const resposta = valor === true ? 'Sim' : valor === false ? 'Não' : '—'
    const cor = valor === false && c.importante ? COR.nao : valor === true ? COR.sim : COR.texto
    const nota = c.chave === 'semParar' && valor === true ? `Posto e valor: ${registro.posto || 'não informado'}` : null
    linhaDoChecklist(c.pergunta, resposta, cor, nota)
  }

  /* ---------------- as observacoes ---------------- */

  secao('Observações')
  for (const linha of quebrarLinhas(registro.observacao || '—', normal, 10.5, LARGURA)) {
    garantir(15)
    y -= 15
    escrever(linha, MARGEM, y, { tamanho: 10.5 })
  }

  /* ---------------- as fotos: duas por pagina ---------------- */

  const fotos = POSICOES.map((p) => ({
    rotulo: p.rotulo,
    imagem: imagemDoDataUrl(registro.fotos?.find((f) => f.posicao === p.chave)?.conteudo),
  })).filter((f) => f.imagem)

  const ALTURA_DA_VAGA = (A4[1] - MARGEM * 2 - RODAPE - 14) / 2
  for (let i = 0; i < fotos.length; i += 1) {
    if (i % 2 === 0) {
      pagina = doc.addPage(A4)
      y = A4[1] - MARGEM
    }
    const { rotulo, imagem } = fotos[i]
    let embutida
    try {
      if (imagem.tipo === 'image/jpeg' || imagem.tipo === 'image/jpg') embutida = await doc.embedJpg(imagem.bytes)
      else if (imagem.tipo === 'image/png') embutida = await doc.embedPng(imagem.bytes)
    } catch {
      embutida = null
    }
    if (!embutida) throw new FotoForaDoPdf(`A foto "${rotulo}" não entra no PDF.`)

    escrever(rotulo, MARGEM, y - 11, { fonte: negrito, tamanho: 11 })
    const caixa = { largura: LARGURA, altura: ALTURA_DA_VAGA - 26 }
    const escala = Math.min(caixa.largura / embutida.width, caixa.altura / embutida.height, 1.5)
    const w = embutida.width * escala
    const h = embutida.height * escala
    const topo = y - 20
    pagina.drawRectangle({
      x: MARGEM,
      y: topo - caixa.altura,
      width: caixa.largura,
      height: caixa.altura,
      color: COR.fundo,
    })
    pagina.drawImage(embutida, {
      x: MARGEM + (caixa.largura - w) / 2,
      y: topo - caixa.altura + (caixa.altura - h) / 2,
      width: w,
      height: h,
    })
    y -= ALTURA_DA_VAGA + 14
  }

  /* ---------------- o rodape de todas as paginas ---------------- */

  const paginas = doc.getPages()
  const gerado = `Registro nº ${registro.id ?? '—'} · gerado pelo Atmosfera em ${agoraEmSaoPaulo()}`
  paginas.forEach((p, i) => {
    p.drawLine({
      start: { x: MARGEM, y: MARGEM + 12 },
      end: { x: MARGEM + LARGURA, y: MARGEM + 12 },
      thickness: 0.4,
      color: COR.linha,
    })
    p.drawText(textoDaFonte(gerado), { x: MARGEM, y: MARGEM, size: 8, font: normal, color: COR.apagado })
    const numero = `página ${i + 1} de ${paginas.length}`
    p.drawText(numero, {
      x: MARGEM + LARGURA - normal.widthOfTextAtSize(numero, 8),
      y: MARGEM,
      size: 8,
      font: normal,
      color: COR.apagado,
    })
  })

  return doc.save()
}
