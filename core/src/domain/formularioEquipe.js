/* ============================================================
   OS FORMULARIOS PARA A EQUIPE (atualizacao 75)

   O questionario que alguem monta no site (Avaliacoes > "Enviar formulário
   para colaborador"), do jeito do Microsoft Forms. Aqui moram os tipos de
   pergunta, o caminho de quem responde e a conferencia da resposta — a
   tela de montar, a pagina de responder e a API usam o mesmo arquivo.

   O formulario: { titulo, descricao, imagem, cor, agradecimento, anonimo,
   perguntas: [pergunta] }. Cada pergunta:

     { id, tipo, titulo, descricao, obrigatoria, imagem, ... }

     opcao     { opcoes: [{ id, texto, irPara? }], multipla, outra,
                 suspensa, embaralhar, limite: { modo, n } | null }
     texto     { longo, formato: 'livre' | 'numero' | 'email' }
     nota      { de, ate, simbolo, rotuloDe, rotuloAte }
     data      { }
     ranking   { opcoes }
     likert    { linhas, colunas }
     nps       { rotuloDe, rotuloAte }
     arquivo   { quantos }
     secao     { }   o titulo de uma parte; comeca uma pagina nova

   `irPara` (na opcao de escolha unica): o id de uma pergunta MAIS ADIANTE,
   ou 'fim' — a ramificacao do Forms. Sem ele, segue para a proxima.

   A RESPOSTA que viaja: { [idDaPergunta]: valor }
     opcao { marcadas: [id], outra: '' } · texto '' · nota/nps 7 ·
     data 'AAAA-MM-DD' · ranking [id] · likert { linha: coluna } ·
     arquivo [id do arquivo]

   A que fica GUARDADA explica a si mesma, para continuar legivel se a
   pergunta mudar depois: [{ id, tipo, titulo, valor }], com os textos
   dentro do valor (ver lerRespostas).
   ============================================================ */

export const LIMITES = {
  perguntas: 100,
  opcoes: 60,
  titulo: 500,
  descricao: 2000,
  opcao: 300,
  textoCurto: 500,
  textoLongo: 4000,
  arquivos: 5,
  bytesDoArquivo: 10 * 1024 * 1024,
  /* o formulario inteiro, com as imagens (a API recebe ate 8 MB) */
  bytesDoFormulario: 7 * 1024 * 1024,
}

export const CORES = ['#1a56c4', '#123b7a', '#0e7c86', '#1f6f4a', '#8a6a00', '#b5480f', '#b3261e', '#a1266b', '#6b3fa0', '#3d4654']

export const SIMBOLOS = [
  { id: 'numero', rotulo: 'Número' },
  { id: 'estrela', rotulo: 'Estrela' },
  { id: 'coracao', rotulo: 'Coração' },
  { id: 'joinha', rotulo: 'Joinha' },
]

/* o que o "Adicionar pergunta" oferece, na ordem */
export const MENU = [
  { id: 'unica', rotulo: 'Escolha única', dica: 'A pessoa seleciona uma opção', tipo: 'opcao', campos: { multipla: false } },
  { id: 'varias', rotulo: 'Caixas de seleção', dica: 'Check: dá para marcar várias', tipo: 'opcao', campos: { multipla: true } },
  { id: 'suspensa', rotulo: 'Lista suspensa', dica: 'As opções numa lista que abre', tipo: 'opcao', campos: { suspensa: true } },
  { id: 'texto', rotulo: 'Caixa de texto', dica: 'A pessoa escreve a resposta', tipo: 'texto', campos: {} },
  { id: 'nota', rotulo: 'Avaliação de 1 a 10', dica: 'Números, estrelas, corações', tipo: 'nota', campos: {} },
  { id: 'data', rotulo: 'Data', dica: 'Um dia no calendário', tipo: 'data', campos: {} },
  { id: 'ranking', rotulo: 'Classificação em ordem', dica: 'Pôr as opções em ordem', tipo: 'ranking', campos: {} },
  { id: 'likert', rotulo: 'Likert', dica: 'Uma tabela de afirmações', tipo: 'likert', campos: {} },
  { id: 'nps', rotulo: 'Net Promoter Score', dica: 'Recomendaria? De 0 a 10', tipo: 'nps', campos: {} },
  { id: 'arquivo', rotulo: 'Carregar arquivo', dica: 'A pessoa anexa um arquivo', tipo: 'arquivo', campos: {} },
  { id: 'secao', rotulo: 'Seção', dica: 'Começa uma página nova', tipo: 'secao', campos: {} },
]

export const NOME_DO_TIPO = {
  opcao: 'Opção',
  texto: 'Texto',
  nota: 'Avaliação',
  data: 'Data',
  ranking: 'Classificação',
  likert: 'Likert',
  nps: 'Net Promoter Score',
  arquivo: 'Arquivo',
  secao: 'Seção',
}

const TIPOS = Object.keys(NOME_DO_TIPO)
const ID = /^[a-z0-9]{4,20}$/

export const novoId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('')

const opcoesDe = (...textos) => textos.map((texto) => ({ id: novoId(), texto }))

/** A pergunta em branco de um item do MENU. */
export function novaPergunta(idDoMenu) {
  const item = MENU.find((m) => m.id === idDoMenu) ?? MENU[0]
  const base = { id: novoId(), tipo: item.tipo, titulo: '', descricao: '', obrigatoria: false, imagem: null }
  const doTipo = {
    opcao: () => ({
      opcoes: opcoesDe('Opção 1', 'Opção 2'),
      multipla: false,
      outra: false,
      suspensa: false,
      embaralhar: false,
      limite: null,
    }),
    texto: () => ({ longo: false, formato: 'livre' }),
    nota: () => ({ de: 1, ate: 10, simbolo: 'numero', rotuloDe: '', rotuloAte: '' }),
    data: () => ({}),
    ranking: () => ({ opcoes: opcoesDe('Opção 1', 'Opção 2', 'Opção 3') }),
    likert: () => ({
      linhas: opcoesDe('Afirmação 1', 'Afirmação 2'),
      colunas: opcoesDe('Discordo totalmente', 'Discordo', 'Neutro', 'Concordo', 'Concordo totalmente'),
    }),
    nps: () => ({
      titulo: 'Em uma escala de 0 a 10, qual a probabilidade de você recomendar a LWN a um amigo ou colega?',
      rotuloDe: 'Nada provável',
      rotuloAte: 'Muito provável',
    }),
    arquivo: () => ({ quantos: 1 }),
    secao: () => ({}),
  }[item.tipo]()
  return { ...base, ...doTipo, ...item.campos }
}

/** Uma copia com ids novos (o duplicar e o colar); a ramificacao aponta para fora e sai. */
export function copiarPergunta(pergunta) {
  const renovar = (lista) => lista?.map(({ irPara: _sai, ...o }) => ({ ...o, id: novoId() }))
  return {
    ...structuredClone(pergunta),
    id: novoId(),
    ...(pergunta.opcoes ? { opcoes: renovar(pergunta.opcoes) } : {}),
    ...(pergunta.linhas ? { linhas: renovar(pergunta.linhas) } : {}),
    ...(pergunta.colunas ? { colunas: renovar(pergunta.colunas) } : {}),
  }
}

export const formularioNovo = () => ({
  titulo: '',
  descricao: '',
  imagem: null,
  cor: CORES[0],
  agradecimento: '',
  anonimo: false,
  perguntas: [],
})

/* ---------------- conferir o formulario (a API, e a tela que copia e cola) ---------------- */

const texto = (v, maximo) => String(v ?? '').replace(/\u0000/g, '').slice(0, maximo)
const umDe = (v, lista, padrao) => (lista.includes(v) ? v : padrao)
const inteiro = (v, de, ate, padrao) => {
  const n = Number(v)
  return Number.isInteger(n) && n >= de && n <= ate ? n : padrao
}
const imagemDe = (v) =>
  typeof v === 'string' && /^data:image\/(png|jpe?g|webp|gif|avif);base64,[A-Za-z0-9+/]+={0,2}$/.test(v) ? v : null

function lerOpcoes(lista, usados) {
  return (Array.isArray(lista) ? lista : []).slice(0, LIMITES.opcoes).map((o) => {
    const id = ID.test(String(o?.id)) && !usados.has(o.id) ? o.id : novoId()
    usados.add(id)
    return { id, texto: texto(o?.texto, LIMITES.opcao), ...(o?.irPara ? { irPara: String(o.irPara) } : {}) }
  })
}

/** Uma pergunta so com o que ela pode ter. null = nao e uma pergunta. */
function lerPergunta(p, usados) {
  if (!p || !TIPOS.includes(p.tipo)) return null
  const id = ID.test(String(p.id)) && !usados.has(p.id) ? p.id : novoId()
  usados.add(id)
  const base = {
    id,
    tipo: p.tipo,
    titulo: texto(p.titulo, LIMITES.titulo),
    descricao: texto(p.descricao, LIMITES.descricao),
    obrigatoria: p.tipo !== 'secao' && p.obrigatoria === true,
    imagem: imagemDe(p.imagem),
  }
  switch (p.tipo) {
    case 'opcao': {
      const multipla = p.multipla === true
      const opcoes = lerOpcoes(p.opcoes, usados)
      const n = inteiro(p.limite?.n, 1, LIMITES.opcoes, 0)
      return {
        ...base,
        multipla,
        outra: p.outra === true,
        suspensa: p.suspensa === true && !multipla,
        embaralhar: p.embaralhar === true,
        limite: multipla && n ? { modo: umDe(p.limite.modo, ['maximo', 'minimo', 'igual'], 'maximo'), n } : null,
        /* so a escolha unica tem caminho proprio por opcao */
        opcoes: multipla ? opcoes.map(({ irPara: _sai, ...o }) => o) : opcoes,
      }
    }
    case 'texto':
      return { ...base, longo: p.longo === true, formato: umDe(p.formato, ['livre', 'numero', 'email'], 'livre') }
    case 'nota':
      return {
        ...base,
        de: inteiro(p.de, 0, 1, 1),
        ate: inteiro(p.ate, 2, 10, 10),
        simbolo: umDe(p.simbolo, SIMBOLOS.map((s) => s.id), 'numero'),
        rotuloDe: texto(p.rotuloDe, 80),
        rotuloAte: texto(p.rotuloAte, 80),
      }
    case 'ranking':
      return { ...base, opcoes: lerOpcoes(p.opcoes, usados).map(({ irPara: _sai, ...o }) => o) }
    case 'likert':
      return {
        ...base,
        linhas: lerOpcoes(p.linhas, usados).map(({ irPara: _sai, ...o }) => o),
        colunas: lerOpcoes(p.colunas, usados).map(({ irPara: _sai, ...o }) => o),
      }
    case 'nps':
      return { ...base, rotuloDe: texto(p.rotuloDe, 80), rotuloAte: texto(p.rotuloAte, 80) }
    case 'arquivo':
      return { ...base, quantos: inteiro(p.quantos, 1, LIMITES.arquivos, 1) }
    default:
      return base
  }
}

/**
 * As perguntas sem o desvio que perdeu o sentido: a ramificacao so vai para
 * a frente (para tras, quem responde andaria em circulo) e para pergunta que
 * existe. Sem nada a tirar, devolve a mesma lista.
 */
export function semDesvioPerdido(perguntas) {
  const lugar = new Map(perguntas.map((p, i) => [p.id, i]))
  const perdido = (o, i) => o.irPara && o.irPara !== 'fim' && !(lugar.get(o.irPara) > i)
  if (!perguntas.some((p, i) => p.tipo === 'opcao' && p.opcoes.some((o) => perdido(o, i)))) return perguntas
  return perguntas.map((p, i) =>
    p.tipo === 'opcao'
      ? { ...p, opcoes: p.opcoes.map((o) => (perdido(o, i) ? { id: o.id, texto: o.texto } : o)) }
      : p,
  )
}

/** As perguntas limpas: so os campos conhecidos, ids unicos e a ramificacao que vale. */
export function lerPerguntas(lista) {
  const usados = new Set()
  return semDesvioPerdido(
    (Array.isArray(lista) ? lista : [])
      .slice(0, LIMITES.perguntas)
      .map((p) => lerPergunta(p, usados))
      .filter(Boolean),
  )
}

/** O formulario do corpo do pedido, limpo. */
export function lerFormulario(corpo) {
  return {
    titulo: texto(corpo?.titulo, LIMITES.titulo).trim(),
    descricao: texto(corpo?.descricao, LIMITES.descricao),
    imagem: imagemDe(corpo?.imagem),
    cor: /^#[0-9a-fA-F]{6}$/.test(String(corpo?.cor)) ? corpo.cor : CORES[0],
    agradecimento: texto(corpo?.agradecimento, LIMITES.descricao),
    anonimo: corpo?.anonimo === true,
    perguntas: lerPerguntas(corpo?.perguntas),
  }
}

/** O que falta para poder ENVIAR: [{ id da pergunta | null, texto }]. Vazio = pronto. */
export function problemasDoFormulario(f) {
  const faltas = []
  const por = (id, t) => faltas.push({ id, texto: t })
  if (!f.titulo?.trim()) por(null, 'Dê um título ao formulário.')
  const numeros = numerosDasPerguntas(f.perguntas)
  const semTexto = (lista) => lista.some((o) => !o.texto.trim())
  for (const p of f.perguntas) {
    if (p.tipo === 'secao') continue
    const qual = `Pergunta ${numeros.get(p.id)}`
    if (!p.titulo.trim()) por(p.id, `${qual}: escreva a pergunta.`)
    if (p.tipo === 'opcao' || p.tipo === 'ranking') {
      if (p.opcoes.length < (p.outra ? 1 : 2)) por(p.id, `${qual}: ponha pelo menos duas opções.`)
      if (semTexto(p.opcoes)) por(p.id, `${qual}: há opção em branco.`)
      if (new Set(p.opcoes.map((o) => o.texto.trim().toLowerCase())).size < p.opcoes.length && !semTexto(p.opcoes)) {
        por(p.id, `${qual}: há opções repetidas.`)
      }
    }
    if (p.limite && p.limite.modo !== 'maximo' && p.limite.n > p.opcoes.length + (p.outra ? 1 : 0)) {
      por(p.id, `${qual}: o limite pede mais opções do que existem.`)
    }
    if (p.tipo === 'likert') {
      if (p.linhas.length < 1 || p.colunas.length < 2) por(p.id, `${qual}: o Likert precisa de uma afirmação e duas colunas.`)
      if (semTexto(p.linhas) || semTexto(p.colunas)) por(p.id, `${qual}: há linha ou coluna em branco.`)
    }
  }
  if (!f.perguntas.some((p) => p.tipo !== 'secao')) por(null, 'Adicione pelo menos uma pergunta.')
  return faltas
}

/** id -> o numero que a pergunta mostra (a secao nao conta). */
export function numerosDasPerguntas(perguntas) {
  let n = 0
  return new Map(perguntas.filter((p) => p.tipo !== 'secao').map((p) => [p.id, (n += 1)]))
}

/* ---------------- o caminho de quem responde ---------------- */

/** As perguntas que esta resposta percorre, na ordem (a ramificacao pula o resto). */
export function caminho(perguntas, respostas) {
  const lugar = new Map(perguntas.map((p, i) => [p.id, i]))
  const visitadas = []
  let i = 0
  while (i < perguntas.length) {
    const p = perguntas[i]
    visitadas.push(p)
    const marcada = p.tipo === 'opcao' && !p.multipla ? respostas?.[p.id]?.marcadas?.[0] : null
    const irPara = marcada ? p.opcoes.find((o) => o.id === marcada)?.irPara : null
    if (irPara === 'fim') break
    const destino = irPara ? lugar.get(irPara) : undefined
    i = destino > i ? destino : i + 1
  }
  return visitadas
}

/** O caminho cortado em paginas: cada secao comeca uma. [{ secao | null, perguntas }] */
export function paginas(perguntas, respostas) {
  const lista = [{ secao: null, perguntas: [] }]
  for (const p of caminho(perguntas, respostas)) {
    if (p.tipo === 'secao') lista.push({ secao: p, perguntas: [] })
    else lista.at(-1).perguntas.push(p)
  }
  return lista.filter((pg, i) => pg.secao || pg.perguntas.length > 0 || (i === 0 && lista.length === 1))
}

/* ---------------- conferir a resposta ---------------- */

const EMAIL = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i
const DIA = /^\d{4}-\d{2}-\d{2}$/

const diaExiste = (v) => {
  if (!DIA.test(v)) return false
  const d = new Date(`${v}T12:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}

/** "1.234,5" e "1234.5" -> 1234.5; null quando nao e numero. */
export function numeroDe(v) {
  let t = String(v ?? '').trim()
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null
}

const FALTA = 'Esta pergunta é obrigatória.'

function frasesDoLimite({ modo, n }) {
  const s = n === 1 ? 'opção' : 'opções'
  return { maximo: `Marque no máximo ${n} ${s}.`, minimo: `Marque pelo menos ${n} ${s}.`, igual: `Marque exatamente ${n} ${s}.` }[modo]
}
export const fraseDoLimite = (limite) => (limite ? frasesDoLimite(limite) : '')

/**
 * O valor de UMA pergunta, conferido: { valor } (null = em branco) ou
 * { erro }. `arquivos`: id -> { nome, url } dos que a pessoa enviou.
 */
export function lerValor(p, cru, arquivos = null) {
  const vazio = p.obrigatoria ? { erro: FALTA } : { valor: null }
  switch (p.tipo) {
    case 'opcao': {
      const marcadas = [...new Set(Array.isArray(cru?.marcadas) ? cru.marcadas.map(String) : [])]
      const escolhidas = p.opcoes.filter((o) => marcadas.includes(o.id)).map(({ id, texto: t }) => ({ id, texto: t }))
      const quisOutra = p.outra && marcadas.includes('outra')
      const outra = texto(cru?.outra, LIMITES.opcao).trim()
      if (quisOutra && !outra) return { erro: 'Escreva a outra opção.' }
      if (quisOutra) escolhidas.push({ id: 'outra', texto: outra })
      if (escolhidas.length === 0) return vazio
      if (!p.multipla && escolhidas.length > 1) return { erro: 'Escolha só uma opção.' }
      if (p.limite) {
        const { modo, n } = p.limite
        const k = escolhidas.length
        if ((modo === 'maximo' && k > n) || (modo === 'minimo' && k < n) || (modo === 'igual' && k !== n)) {
          return { erro: frasesDoLimite(p.limite) }
        }
      }
      return { valor: escolhidas }
    }
    case 'texto': {
      const t = texto(cru, p.longo ? LIMITES.textoLongo : LIMITES.textoCurto).trim()
      if (!t) return vazio
      if (p.formato === 'numero' && numeroDe(t) === null) return { erro: 'Escreva um número.' }
      if (p.formato === 'email' && !EMAIL.test(t)) return { erro: 'Escreva um e-mail válido.' }
      return { valor: p.formato === 'numero' ? numeroDe(t) : t }
    }
    case 'nota':
    case 'nps': {
      if (cru === null || cru === undefined || cru === '') return vazio
      const [de, ate] = p.tipo === 'nps' ? [0, 10] : [p.de, p.ate]
      const n = Number(cru)
      return Number.isInteger(n) && n >= de && n <= ate ? { valor: n } : { erro: `Escolha de ${de} a ${ate}.` }
    }
    case 'data': {
      const t = String(cru ?? '').trim()
      if (!t) return vazio
      return diaExiste(t) ? { valor: t } : { erro: 'Escolha uma data válida.' }
    }
    case 'ranking': {
      const ordem = [...new Set(Array.isArray(cru) ? cru.map(String) : [])]
        .map((id) => p.opcoes.find((o) => o.id === id))
        .filter(Boolean)
      if (ordem.length === 0) return vazio
      if (ordem.length < p.opcoes.length) return { erro: 'Ponha todas as opções em ordem.' }
      return { valor: ordem.map(({ id, texto: t }) => ({ id, texto: t })) }
    }
    case 'likert': {
      const pares = p.linhas
        .map((linha) => ({ linha, coluna: p.colunas.find((c) => c.id === String(cru?.[linha.id] ?? '')) }))
        .filter((x) => x.coluna)
        .map(({ linha, coluna }) => ({
          linha: { id: linha.id, texto: linha.texto },
          coluna: { id: coluna.id, texto: coluna.texto },
        }))
      if (pares.length === 0) return vazio
      if (p.obrigatoria && pares.length < p.linhas.length) return { erro: 'Responda todas as linhas.' }
      return { valor: pares }
    }
    case 'arquivo': {
      const ids = [...new Set(Array.isArray(cru) ? cru.map(String) : [])].slice(0, p.quantos)
      const lista = ids.map((id) => arquivos?.get(id)).filter(Boolean)
      if (lista.length === 0) return vazio
      return { valor: lista.map(({ nome, url }) => ({ nome, url })) }
    }
    default:
      return { valor: null }
  }
}

/**
 * A resposta inteira: { respostas: [{ id, tipo, titulo, valor }] } so das
 * perguntas do caminho, ou { erro, campo (o id da pergunta) }.
 */
export function lerRespostas(perguntas, corpo, arquivos = null) {
  const respostas = []
  for (const p of caminho(perguntas, corpo)) {
    if (p.tipo === 'secao') continue
    const { valor, erro } = lerValor(p, corpo?.[p.id], arquivos)
    if (erro) return { erro, campo: p.id }
    if (valor !== null) respostas.push({ id: p.id, tipo: p.tipo, titulo: p.titulo, valor })
  }
  return { respostas }
}

/* ---------------- ler as respostas guardadas ---------------- */

const diaBr = (iso) => String(iso).split('-').reverse().join('/')

/** Uma resposta guardada em texto corrido (a ficha da pessoa). */
export function respostaEmTexto(r) {
  if (!r) return ''
  switch (r.tipo) {
    case 'opcao':
      return r.valor.map((o) => (o.id === 'outra' ? `Outra: ${o.texto}` : o.texto)).join('\n')
    case 'ranking':
      return r.valor.map((o, i) => `${i + 1}º ${o.texto}`).join('\n')
    case 'likert':
      return r.valor.map((x) => `${x.linha.texto}: ${x.coluna.texto}`).join('\n')
    case 'arquivo':
      return r.valor.map((a) => a.nome).join('\n')
    case 'data':
      return diaBr(r.valor)
    case 'texto':
      return typeof r.valor === 'number' ? String(r.valor).replace('.', ',') : r.valor
    default:
      return String(r.valor)
  }
}

/**
 * A media de varias notas { valor, ate }. Todas com o mesmo maximo, fica
 * nele ("4,5 de 5"); com maximos diferentes, vai para 10. Sem nota, null.
 */
export function mediaDasNotas(notas) {
  if (notas.length === 0) return null
  const ate = notas.every((n) => n.ate === notas[0].ate) ? notas[0].ate : 10
  const soma = notas.reduce((s, n) => s + (n.valor / n.ate) * ate, 0)
  return { valor: Math.round((soma / notas.length) * 10) / 10, ate }
}

/** A nota de uma resposta: a media das perguntas de nota (estrelas, numeros e NPS), ou null. */
export function notaDasRespostas(perguntas, respostas) {
  return mediaDasNotas(
    (respostas ?? []).flatMap((r) => {
      if (r.tipo === 'nps') return [{ valor: r.valor, ate: 10 }]
      const p = r.tipo === 'nota' ? perguntas.find((x) => x.id === r.id && x.tipo === 'nota') : null
      return p ? [{ valor: r.valor, ate: p.ate }] : []
    }),
  )
}

/** "4,5 de 5". */
export const notaEmTexto = (nota) => (nota ? `${String(nota.valor).replace('.', ',')} de ${nota.ate}` : '')

/** As perguntas do resumo: as de hoje mais as que sairam mas tem resposta. */
export function perguntasDoResumo(perguntas, respostas) {
  const lista = perguntas.filter((p) => p.tipo !== 'secao')
  const ids = new Set(lista.map((p) => p.id))
  const antigas = new Map()
  for (const r of respostas) {
    for (const x of r.respostas) if (!ids.has(x.id) && !antigas.has(x.id)) antigas.set(x.id, x)
  }
  return [
    ...lista,
    ...[...antigas.values()].map((x) => ({
      id: x.id,
      tipo: x.tipo,
      titulo: x.titulo,
      removida: true,
      opcoes: [],
      linhas: [],
      colunas: [],
      ...(x.tipo === 'nota' ? { de: 1, ate: 10, simbolo: 'numero' } : {}),
    })),
  ]
}

const media = (lista) => (lista.length ? lista.reduce((a, b) => a + b, 0) / lista.length : null)

/**
 * Os numeros de uma pergunta para o resumo: { total, ... } conforme o tipo.
 *   opcao    barras [{ texto, n }]
 *   nota/nps barras [{ texto, n }], media, nps
 *   ranking  ordem [{ texto, posicao media }]
 *   likert   colunas [texto], linhas [{ texto, n: [por coluna], total }]
 *   o resto  itens [{ resposta (o registro), valor }]
 */
export function resumoDaPergunta(p, registros) {
  const dadas = registros
    .map((registro) => ({ registro, r: registro.respostas.find((x) => x.id === p.id) }))
    .filter((x) => x.r && x.r.tipo === p.tipo)
  const total = dadas.length
  const valores = dadas.map((x) => x.r.valor)

  if (p.tipo === 'opcao') {
    const contas = new Map(p.opcoes.map((o) => [o.id, { texto: o.texto, n: 0 }]))
    const outras = []
    for (const o of valores.flat()) {
      if (o.id === 'outra') {
        outras.push(o.texto)
        continue
      }
      /* a opcao que saiu do formulario continua contada, com o texto da resposta */
      if (!contas.has(o.id)) contas.set(o.id, { texto: o.texto, n: 0 })
      contas.get(o.id).n += 1
    }
    const barras = [...contas.values()]
    if (p.outra || outras.length > 0) barras.push({ texto: 'Outra', n: outras.length })
    return { total, barras, outras }
  }
  if (p.tipo === 'nota' || p.tipo === 'nps') {
    const [de, ate] = p.tipo === 'nps' ? [0, 10] : [p.de, p.ate]
    const teto = Math.max(ate, ...valores)
    const barras = Array.from({ length: teto - de + 1 }, (_, i) => ({
      texto: String(de + i),
      n: valores.filter((v) => v === de + i).length,
    }))
    const promotores = valores.filter((v) => v >= 9).length
    const detratores = valores.filter((v) => v <= 6).length
    return {
      total,
      barras,
      media: media(valores),
      ...(p.tipo === 'nps'
        ? {
            nps: total ? Math.round(((promotores - detratores) / total) * 100) : null,
            promotores,
            neutros: total - promotores - detratores,
            detratores,
          }
        : {}),
    }
  }
  if (p.tipo === 'ranking') {
    const lugares = new Map(p.opcoes.map((o) => [o.id, { texto: o.texto, posicoes: [] }]))
    for (const ordem of valores) {
      ordem.forEach((o, i) => {
        if (!lugares.has(o.id)) lugares.set(o.id, { texto: o.texto, posicoes: [] })
        lugares.get(o.id).posicoes.push(i + 1)
      })
    }
    const ordem = [...lugares.values()]
      .map((o) => ({ texto: o.texto, media: media(o.posicoes), primeiros: o.posicoes.filter((n) => n === 1).length }))
      .sort((a, b) => (a.media ?? Infinity) - (b.media ?? Infinity))
    return { total, ordem }
  }
  if (p.tipo === 'likert') {
    const colunas = new Map(p.colunas.map((c) => [c.id, c.texto]))
    const linhas = new Map(p.linhas.map((l) => [l.id, { texto: l.texto, contas: new Map() }]))
    for (const { linha, coluna } of valores.flat()) {
      if (!colunas.has(coluna.id)) colunas.set(coluna.id, coluna.texto)
      if (!linhas.has(linha.id)) linhas.set(linha.id, { texto: linha.texto, contas: new Map() })
      const contas = linhas.get(linha.id).contas
      contas.set(coluna.id, (contas.get(coluna.id) ?? 0) + 1)
    }
    return {
      total,
      colunas: [...colunas.values()],
      linhas: [...linhas.values()].map((l) => {
        const n = [...colunas.keys()].map((id) => l.contas.get(id) ?? 0)
        return { texto: l.texto, n, total: n.reduce((a, b) => a + b, 0) }
      }),
    }
  }
  return {
    total,
    itens: dadas.map((x) => ({ registro: x.registro, valor: x.r.valor, texto: respostaEmTexto(x.r) })),
    ...(p.tipo === 'texto' && total > 0 && valores.every((v) => typeof v === 'number') ? { media: media(valores) } : {}),
  }
}
