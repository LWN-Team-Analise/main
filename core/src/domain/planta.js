/* ============================================================
   A PLANTA DO ESCRITORIO (atualizacao 65) — Area da excelencia >
   Inventario > Planta.

   Uma sala por vez (planta_sala), cada uma com o tamanho (em cm) e a
   lista de ELEMENTOS desenhados nela (planta_sala.elementos, jsonb).
   Todo elemento tem o centro (x, y) em cm, a rotacao (graus, sentido do
   relogio) e se esta espelhado:

     mesa     `forma` retangular, quadrada, redonda ou com pontas
              (`lados`); a retangular e a quadrada vem com `qtd` mesas
              juntas, e cada uma (`partes`) tem o setor e a cor dela
     bloco    pela `variante`: o BLOCO (movel, armario: com `guarda`,
              clicar mostra os itens do inventario guardados nele), a
              SALA (um comodo: paredes e o nome no meio) e o PILAR (com
              `forma`, como a mesa). Sao blocos para a planta continuar
              valida para quem ainda le a versao antiga
     parede   retangulo cheio, fino
     porta    o vao de largura `w`, com a linha da parede no lado de
              baixo do quadrado w x h; `estilo` com abertura (a folha e
              o arco) ou so a porta; espelhar abre para a direita
     texto    um nome solto ("Comercial", "Sala do Willian")
     cadeira  a cadeira vista de cima; a frente aponta para CIMA sem
              rotacao. Quem senta e `usuarioId`, e o `setor` pinta a
              cadeira. Com `posto`, ela e um POSTO: o ponto preto do PDF,
              com os itens do inventario
     Com `z`, o elemento tem a CAMADA escolhida a mao (o que fica por
     cima de que, ver mudarCamada); sem, a camada do tipo (camadaPadrao).

     posto    o posto AVULSO, que nao e cadeira (o DECO, o roteador ao
              lado da porta do Comercial). Com `equipamento`, e o
              EQUIPAMENTO INDEPENDENTE: o computador ligado que ninguem
              usa (servidor, PC da recepcao) — sem pessoa, e os itens dele
              ficam em uso. Para quem ainda le a versao antiga, e um
              posto avulso comum

   Os itens do inventario ficam no posto pelo proprio item
   (equipamento_ti.planta_sala_id + planta_posto = o id do elemento). Os
   que tem responsavel vao com a pessoa quando ela sai do assento; os sem
   responsavel ficam no lugar (server/itensDaPessoa.js).

   Sem React e sem imports: a tela e a API (server/routes/planta.js)
   limpam a lista com o mesmo `limparElementos`.
   ============================================================ */

export const TIPOS_ELEMENTO = ['mesa', 'bloco', 'parede', 'porta', 'texto', 'cadeira', 'posto']

/* as variantes do bloco e as formas da mesa e do pilar */
export const VARIANTES_BLOCO = ['bloco', 'sala', 'pilar']
export const FORMAS = ['retangular', 'quadrada', 'redonda', 'poligono']
export const ROTULO_FORMA = { retangular: 'Retangular', quadrada: 'Quadrada', redonda: 'Redonda', poligono: 'Com pontas' }
export const LADOS_MIN = 3
export const LADOS_MAX = 12
export const MESAS_MAX = 12

/* as cores das mesas do PDF, e mais algumas */
export const CORES_MESA = [
  { cor: '#e3a9ee', nome: 'Roxo' },
  { cor: '#fce9a4', nome: 'Amarelo' },
  { cor: '#a6dbff', nome: 'Azul' },
  { cor: '#e97373', nome: 'Vermelho' },
  { cor: '#b9e8c4', nome: 'Verde' },
  { cor: '#ffc896', nome: 'Laranja' },
  { cor: '#e7d3b5', nome: 'Madeira' },
  { cor: '#e2e5ea', nome: 'Cinza' },
  { cor: '#ffffff', nome: 'Branco' },
]

/* as cores do pilar (`corPilar`; sem nenhuma, a cor da parede). E um
   campo so dele: o `cor` do bloco continua guardando a cor do movel, e o
   pilar que veio de um armario nao muda de cor sozinho */
export const CORES_PILAR = [
  { cor: '#9aa1aa', nome: 'Concreto' },
  { cor: '#5b6470', nome: 'Grafite' },
  { cor: '#b5654a', nome: 'Tijolo' },
  ...CORES_MESA,
]

/* o elemento novo, como nasce em cada ferramenta da barra "Incluir"
   (sala e pilar sao blocos com outra variante) */
export const NOVO_ELEMENTO = {
  mesa: { tipo: 'mesa', w: 120, h: 70, cor: '#fce9a4', rotulo: '', forma: 'retangular', lados: 6, qtd: 1, partes: [{ cor: '#fce9a4', setor: '' }] },
  cadeira: { tipo: 'cadeira', w: 50, h: 50, posto: null, apelido: '', usuarioId: null, setor: '', cor: '' },
  posto: { tipo: 'posto', nome: 'Posto', usuarioId: null },
  equipamento: { tipo: 'posto', equipamento: true, nome: 'Equipamento', usuarioId: null },
  bloco: { tipo: 'bloco', variante: 'bloco', w: 120, h: 50, cor: '#e7d3b5', rotulo: 'Armário', guarda: true },
  sala: { tipo: 'bloco', variante: 'sala', w: 300, h: 250, cor: '#ffffff', rotulo: 'Sala', guarda: false },
  pilar: { tipo: 'bloco', variante: 'pilar', w: 40, h: 40, cor: '#ffffff', rotulo: '', guarda: false, forma: 'quadrada', lados: 6 },
  parede: { tipo: 'parede', w: 300, h: 10 },
  porta: { tipo: 'porta', w: 85, h: 85, estilo: 'abertura', rotulo: '' },
  texto: { tipo: 'texto', rotulo: 'Texto', tam: 20 },
}

/* a ordem da barra "Incluir" */
export const FERRAMENTAS = ['mesa', 'cadeira', 'posto', 'equipamento', 'bloco', 'sala', 'pilar', 'parede', 'porta', 'texto']

export const ROTULO_ELEMENTO = {
  mesa: 'Mesa',
  cadeira: 'Cadeira',
  posto: 'Assento avulso',
  equipamento: 'Equipamento',
  bloco: 'Bloco',
  sala: 'Sala',
  pilar: 'Pilar',
  parede: 'Parede',
  porta: 'Porta',
  texto: 'Texto',
}

/** A ferramenta que o elemento e ('sala' e 'pilar' para os blocos dessas variantes, 'equipamento' para o posto avulso dele). */
export const tipoDoElemento = (el) => {
  if (el?.tipo === 'bloco') return VARIANTES_BLOCO.includes(el.variante) ? el.variante : 'bloco'
  if (ehEquipamentoAvulso(el)) return 'equipamento'
  return el?.tipo
}

/** O ponto do equipamento independente (o posto avulso com `equipamento`): sem pessoa, os itens ficam em uso. */
export const ehEquipamentoAvulso = (el) => el?.tipo === 'posto' && Boolean(el.equipamento)

/** O tamanho da mesa ou do pilar novo, pela forma escolhida na barra. */
export function tamanhoDaForma(ferramenta, forma) {
  const mesa = ferramenta === 'mesa'
  if (forma === 'quadrada') return mesa ? { w: 80, h: 80 } : { w: 40, h: 40 }
  if (forma === 'redonda') return mesa ? { w: 110, h: 110 } : { w: 40, h: 40 }
  if (forma === 'poligono') return mesa ? { w: 140, h: 140 } : { w: 50, h: 50 }
  return mesa ? { w: 120, h: 70 } : { w: 60, h: 30 }
}

/** Os que tem largura e altura (o resto e um ponto, ou o texto). */
export const temTamanho = (tipo) => ['mesa', 'bloco', 'parede', 'porta', 'cadeira'].includes(tipo)

/* ---------------- as camadas ----------------
   O que fica por cima de que no desenho. Sem `z`, cada tipo tem a camada
   dele: a sala (comodo) no fundo, a parede, a cadeira, o bloco, a mesa, o
   pilar e o texto. Com `z` (Trazer para a frente, Mandar para tras...),
   vale o numero de cada um. As portas e os pontos dos postos ficam sempre
   por cima de tudo, fora das camadas. */
export function camadaPadrao(el) {
  if (el?.tipo === 'bloco') return el.variante === 'sala' ? 0 : el.variante === 'pilar' ? 2.5 : 1.8
  return { parede: 1, cadeira: 1.6, mesa: 2, texto: 4 }[el?.tipo] ?? 9
}
export const temZ = (el) => typeof el?.z === 'number' && Number.isFinite(el.z)
export const camadaDe = (el) => (temZ(el) ? el.z : camadaPadrao(el))
/** O elemento entra nas camadas? (a porta e o ponto do posto ficam sempre por cima) */
export const temCamada = (el) => Boolean(el) && el.tipo !== 'porta' && el.tipo !== 'posto'

/** Os elementos na ordem do desenho, de baixo para cima (empate: a ordem da lista). */
export function emOrdemDeCamada(elementos) {
  return elementos
    .map((e, i) => ({ e, i }))
    .sort((a, b) => camadaDe(a.e) - camadaDe(b.e) || a.i - b.i)
    .map((x) => x.e)
}

/* a caixa do elemento (ja girado), aproximada: o texto pelo tamanho da letra, o ponto como 30 cm */
function caixaAproximada(el) {
  let w = 30
  let h = 30
  if (temTamanho(el.tipo)) {
    w = el.w
    h = el.h
  } else if (el.tipo === 'texto') {
    w = String(el.rotulo ?? '').length * (el.tam ?? 20) * 0.6
    h = (el.tam ?? 20) * 1.2
  }
  const r = ((el.rot ?? 0) * Math.PI) / 180
  const cw = Math.abs(w * Math.cos(r)) + Math.abs(h * Math.sin(r))
  const ch = Math.abs(w * Math.sin(r)) + Math.abs(h * Math.cos(r))
  return { x0: el.x - cw / 2, x1: el.x + cw / 2, y0: el.y - ch / 2, y1: el.y + ch / 2 }
}
const seTocam = (a, b) => {
  const p = caixaAproximada(a)
  const q = caixaAproximada(b)
  return p.x0 < q.x1 && q.x0 < p.x1 && p.y0 < q.y1 && q.y0 < p.y1
}

/**
 * Muda a camada dos escolhidos (`ids`): 'frente' (por cima de tudo), 'tras'
 * (embaixo de tudo), 'subir' e 'descer' (passa o proximo que esta encostado
 * nele — o que se ve mudar; sem nenhum encostado, passa o vizinho na
 * ordem). Depois, todos os elementos com camada ganham o `z` da posicao
 * nova (0, 1, 2...). A lista volta na mesma ordem; sem mudanca, a mesma
 * lista (o mesmo objeto).
 */
export function mudarCamada(elementos, ids, acao) {
  const sel = new Set(ids)
  const ordem = emOrdemDeCamada(elementos.filter(temCamada))
  if (!ordem.some((e) => sel.has(e.id))) return elementos
  let nova
  if (acao === 'frente') nova = [...ordem.filter((e) => !sel.has(e.id)), ...ordem.filter((e) => sel.has(e.id))]
  else if (acao === 'tras') nova = [...ordem.filter((e) => sel.has(e.id)), ...ordem.filter((e) => !sel.has(e.id))]
  else {
    const passo = acao === 'subir' ? 1 : -1
    nova = [...ordem]
    /* do mais adiantado para o de tras: mexer um nao muda o lugar dos que faltam */
    const lugares = nova.map((e, i) => (sel.has(e.id) ? i : -1)).filter((i) => i >= 0)
    if (passo === 1) lugares.reverse()
    for (const i of lugares) {
      const el = nova[i]
      let alvo = -1
      for (let j = i + passo; j >= 0 && j < nova.length; j += passo) {
        if (!sel.has(nova[j].id) && seTocam(el, nova[j])) {
          alvo = j
          break
        }
      }
      if (alvo < 0) {
        let j = i + passo
        while (j >= 0 && j < nova.length && sel.has(nova[j].id)) j += passo
        if (j < 0 || j >= nova.length) continue
        alvo = j
      }
      nova.splice(i, 1)
      nova.splice(alvo, 0, el)
    }
  }
  const z = new Map(nova.map((e, k) => [e.id, k]))
  if (elementos.every((e) => !z.has(e.id) || e.z === z.get(e.id))) return elementos
  return elementos.map((e) => (z.has(e.id) ? { ...e, z: z.get(e.id) } : e))
}

/**
 * Os elementos novos (incluidos, colados, duplicados) na sala que ja tem
 * camadas escolhidas: ficam por cima de tudo (a sala nova, `fundo`, embaixo
 * de tudo), na ordem que tinham entre si. Na sala sem camadas escolhidas,
 * saem sem `z` e valem as camadas do tipo.
 */
export function comCamadaNova(existentes, novos, { fundo = false } = {}) {
  const comZ = existentes.filter((e) => temCamada(e) && temZ(e))
  if (!comZ.length) {
    return novos.map((e) => {
      if (!temZ(e)) return e
      const { z: _z, ...resto } = e
      return resto
    })
  }
  const camadas = comZ.map((e) => e.z)
  const ordem = emOrdemDeCamada(novos.filter(temCamada))
  const base = fundo ? Math.min(...camadas) - ordem.length : Math.max(...camadas) + 1
  const z = new Map(ordem.map((e, k) => [e.id, base + k]))
  return novos.map((e) => (z.has(e.id) ? { ...e, z: z.get(e.id) } : e))
}

/** O elemento e um posto (cadeira com posto, posto avulso ou o bloco que guarda itens)? */
export const ehPosto = (el) =>
  el?.tipo === 'posto' ||
  (el?.tipo === 'cadeira' && Boolean(el.posto)) ||
  (el?.tipo === 'bloco' && (el.variante ?? 'bloco') === 'bloco' && Boolean(el.guarda))

/**
 * Alguem senta no posto? A pessoa escolhida ou, na cadeira, o nome que
 * veio do PDF ainda sem pessoa. O armario (bloco que guarda) nao tem
 * ninguem. E o que deixa os itens do posto "em uso" (domain/equipamentos).
 */
export const postoTemPessoa = (el) =>
  ehPosto(el) &&
  (Boolean(idPessoa(el.tipo === 'cadeira' && el.posto ? el.posto.usuarioId : el.usuarioId)) ||
    (el.tipo === 'cadeira' && Boolean(textoCurto(el.apelido || el.posto?.apelido, 40))))

/** A pessoa da equipe escolhida para o posto (o id), ou null. */
export const pessoaDoPosto = (el) =>
  ehPosto(el) && el.tipo !== 'bloco' && !ehEquipamentoAvulso(el) ? idPessoa(el.tipo === 'cadeira' ? el.posto.usuarioId : el.usuarioId) : null

/** Quem senta em cada posto da sala: Map do id do posto -> id da pessoa (os `elementos` ja limpos). */
export const pessoasDosPostos = (elementos) =>
  new Map((elementos ?? []).map((el) => [el.id, pessoaDoPosto(el)]).filter(([, pessoa]) => pessoa))

/**
 * O posto deixa os itens dele "em uso"? Com alguem sentado, ou o
 * equipamento independente (ligado, mesmo sem ninguem).
 */
export const postoEmUso = (el) => postoTemPessoa(el) || ehEquipamentoAvulso(el)

/**
 * Os postos em uso de cada sala, como `${salaId}|${postoId}` — para
 * saber de uma vez se o posto de um item deixa ele em uso.
 */
export function postosEmUso(salas) {
  const ocupados = new Set()
  for (const sala of salas ?? []) {
    for (const el of limparElementos(sala?.elementos)) if (postoEmUso(el)) ocupados.add(`${sala.id}|${el.id}`)
  }
  return ocupados
}

/**
 * Quem senta em cada posto com gente, como Map `${salaId}|${postoId}` ->
 * { usuarioId, apelido, setor }: a pessoa escolhida (ou o nome do PDF) e
 * o setor da cadeira. E o que o card do inventario mostra no item que
 * esta no posto de alguem.
 */
export function quemSentaNosPostos(salas) {
  const mapa = new Map()
  for (const sala of salas ?? []) {
    for (const el of limparElementos(sala?.elementos)) {
      if (!postoTemPessoa(el)) continue
      const cadeira = el.tipo === 'cadeira'
      mapa.set(`${sala.id}|${el.id}`, {
        usuarioId: el.usuarioId ?? null,
        apelido: cadeira ? el.apelido ?? '' : '',
        setor: cadeira ? el.setor ?? '' : '',
      })
    }
  }
  return mapa
}

export const SALA_MINIMA = 100
export const SALA_MAXIMA = 10000
export const ELEMENTOS_MAXIMOS = 600

const numero = (valor, padrao, min, max) => {
  const n = Number(valor)
  if (!Number.isFinite(n)) return padrao
  return Math.min(max, Math.max(min, Math.round(n * 10) / 10))
}
const textoCurto = (valor, maximo) => String(valor ?? '').trim().slice(0, maximo)
const corValida = (valor, padrao) => (/^#[0-9a-f]{6}$/i.test(String(valor ?? '')) ? String(valor).toLowerCase() : padrao)
const idPessoa = (valor) => (/^\d{1,15}$/.test(String(valor ?? '')) ? String(valor) : null)
const inteiro = (valor, padrao, min, max) => {
  const n = Math.round(Number(valor))
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao
}
const semAcento = (t) =>
  String(t ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

/* o bloco antigo (sem variante) pelo nome: armario e afins sao moveis que
   guardam itens; pilar e pilar; o resto (Banheiro, Refeitorio...) e sala */
const GUARDA = /armario|inventario|almoxarif|estante|gaveteiro|arquivo/
function varianteDoNome(rotulo) {
  const t = semAcento(rotulo)
  if (/\bpilar/.test(t)) return 'pilar'
  if (GUARDA.test(t) || /televis|\btv\b|rack|balcao|bancada/.test(t)) return 'bloco'
  return 'sala'
}
const angulo = (valor) => {
  const n = Number(valor)
  if (!Number.isFinite(n)) return 0
  return Math.round((((n % 360) + 360) % 360) * 10) / 10
}

/** Um id novo de elemento ("e" + letras e numeros). */
export const novoId = () => `e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

/**
 * A lista de elementos limpa: so tipo conhecido, numeros dentro dos
 * limites, textos curtos, id unico. O que nao serve sai.
 */
export function limparElementos(lista) {
  const vistos = new Set()
  const saida = []
  for (const cru of Array.isArray(lista) ? lista : []) {
    if (saida.length >= ELEMENTOS_MAXIMOS) break
    if (!cru || typeof cru !== 'object' || !TIPOS_ELEMENTO.includes(cru.tipo)) continue
    let id = /^[\w-]{1,40}$/.test(String(cru.id ?? '')) ? String(cru.id) : novoId()
    while (vistos.has(id)) id = novoId()
    vistos.add(id)
    const el = {
      id,
      tipo: cru.tipo,
      x: numero(cru.x, 0, -SALA_MAXIMA, SALA_MAXIMA * 2),
      y: numero(cru.y, 0, -SALA_MAXIMA, SALA_MAXIMA * 2),
      rot: angulo(cru.rot),
      espelho: Boolean(cru.espelho),
    }
    /* a camada escolhida a mao (sem ela, a do tipo) */
    if (temZ(cru) && temCamada(cru)) el.z = Math.max(-100000, Math.min(100000, Math.round(cru.z * 1000) / 1000))
    if (temTamanho(cru.tipo)) {
      el.w = numero(cru.w, NOVO_ELEMENTO[cru.tipo].w, 2, SALA_MAXIMA)
      el.h = numero(cru.h, NOVO_ELEMENTO[cru.tipo].h, 2, SALA_MAXIMA)
    }
    if (cru.tipo === 'mesa' || cru.tipo === 'bloco') {
      el.cor = corValida(cru.cor, NOVO_ELEMENTO[cru.tipo].cor)
      el.rotulo = textoCurto(cru.rotulo, 60)
    }
    if (cru.tipo === 'mesa') {
      el.forma = FORMAS.includes(cru.forma) ? cru.forma : 'retangular'
      el.lados = inteiro(cru.lados, 6, LADOS_MIN, LADOS_MAX)
      el.qtd = el.forma === 'retangular' || el.forma === 'quadrada' ? inteiro(cru.qtd, 1, 1, MESAS_MAX) : 1
      const partes = Array.isArray(cru.partes) ? cru.partes.filter((p) => p && typeof p === 'object') : []
      el.partes = Array.from({ length: el.qtd }, (_, i) => {
        const p = partes[i] ?? partes[partes.length - 1] ?? {}
        return { cor: corValida(p.cor, el.cor), setor: textoCurto(p.setor, 60) }
      })
      /* a cor da mesa inteira, para quem ainda le a planta antiga */
      el.cor = el.partes[0].cor
    }
    if (cru.tipo === 'bloco') {
      el.variante = VARIANTES_BLOCO.includes(cru.variante) ? cru.variante : varianteDoNome(cru.rotulo)
      el.guarda = el.variante === 'bloco' && (typeof cru.guarda === 'boolean' ? cru.guarda : GUARDA.test(semAcento(cru.rotulo)))
      if (el.variante === 'pilar') {
        el.forma = FORMAS.includes(cru.forma) ? cru.forma : Math.abs(el.w - el.h) < 1 ? 'quadrada' : 'retangular'
        el.lados = inteiro(cru.lados, 6, LADOS_MIN, LADOS_MAX)
        /* a cor escolhida para o pilar; sem ela, o da cor da parede */
        const corPilar = corValida(cru.corPilar, '')
        if (corPilar) el.corPilar = corPilar
      }
    }
    if (cru.tipo === 'porta') {
      el.estilo = cru.estilo === 'simples' ? 'simples' : 'abertura'
      el.rotulo = textoCurto(cru.rotulo, 40)
    }
    if (cru.tipo === 'texto') {
      el.rotulo = textoCurto(cru.rotulo, 80) || 'Texto'
      el.tam = numero(cru.tam, 20, 4, 300)
    }
    if (cru.tipo === 'cadeira') {
      /* quem senta mora na cadeira (`usuarioId`, `apelido`); o `posto`
         leva uma copia, para quem ainda le a planta antiga. Na leitura, a
         copia do posto vale (e la que a versao antiga escreve) */
      const postoCru = cru.posto && typeof cru.posto === 'object' ? cru.posto : null
      el.usuarioId = postoCru ? idPessoa(postoCru.usuarioId) : idPessoa(cru.usuarioId)
      el.apelido = textoCurto(cru.apelido, 40) || (postoCru ? textoCurto(postoCru.apelido, 40) : '')
      el.setor = textoCurto(cru.setor, 60)
      el.cor = corValida(cru.cor, '')
      el.posto = postoCru ? { apelido: el.apelido, usuarioId: el.usuarioId } : null
    }
    if (cru.tipo === 'posto') {
      /* o equipamento independente nao tem pessoa */
      if (cru.equipamento) el.equipamento = true
      el.nome = textoCurto(cru.nome, 60) || (el.equipamento ? 'Equipamento' : 'Assento')
      el.usuarioId = el.equipamento ? null : idPessoa(cru.usuarioId)
    }
    saida.push(el)
  }
  return saida
}

/** "17,5 m" a partir de cm. */
export const metros = (cm) => `${(Number(cm) / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} m`

/* ------------------------------------------------------------
   Os ajudantes da edicao (a tela usa; nada aqui grava)
   ------------------------------------------------------------ */

const um = (v) => Math.round(v * 10) / 10
const graus360 = (g) => um((((g % 360) + 360) % 360))

/** Gira (x, y) pelo angulo (graus, sentido do relogio, como o SVG). */
export function girar(x, y, graus) {
  const r = (graus * Math.PI) / 180
  return { x: x * Math.cos(r) - y * Math.sin(r), y: x * Math.sin(r) + y * Math.cos(r) }
}

/** "#7c3aed" a partir da cor do setor (que pode vir com opacidade, #rrggbbaa). */
export const corHex = (cor) => {
  const m = /^#[0-9a-f]{6}/i.exec(String(cor ?? ''))
  return m ? m[0].toLowerCase() : null
}

/** A cor misturada com branco (`quanto` 0 a 1): o tom pastel do tampo da mesa. */
export function clarear(hex, quanto) {
  const c = corHex(hex)
  if (!c) return null
  const n = parseInt(c.slice(1), 16)
  const canal = (d) => Math.round(((n >> d) & 255) + (255 - ((n >> d) & 255)) * quanto)
  return `#${[16, 8, 0].map((d) => canal(d).toString(16).padStart(2, '0')).join('')}`
}

/** As mesas de uma mesa (a parte de cada uma, com a cor e o setor). */
export const partesDaMesa = (el) => (Array.isArray(el?.partes) && el.partes.length ? el.partes : [{ cor: el?.cor ?? '#fce9a4', setor: '' }])

/* deixa a mesa com o comprimento no x (deitada): uma mesa w x h e a mesma
   que uma h x w girada 90 graus, e as mesas juntas crescem no x */
function deitarMesa(el) {
  if (el.h <= el.w || (el.qtd ?? 1) > 1) return el
  return { ...el, w: el.h, h: el.w, rot: graus360((el.rot ?? 0) + 90) }
}

/** A mesa com `qtd` mesas juntas: cresce para a direita (a primeira fica no lugar). */
export function comQuantidade(el, qtd) {
  const base = deitarMesa(el)
  const antes = Math.max(1, base.qtd ?? 1)
  const n = Math.min(MESAS_MAX, Math.max(1, Math.round(qtd)))
  const largura = base.forma === 'quadrada' ? base.h : base.w / antes
  const w = um(largura * n)
  const partes = partesDaMesa(base)
  const desloca = girar((w - base.w) / 2, 0, base.rot ?? 0)
  return {
    ...base,
    qtd: n,
    w,
    x: um(base.x + desloca.x),
    y: um(base.y + desloca.y),
    partes: Array.from({ length: n }, (_, i) => ({ ...(partes[i] ?? partes[partes.length - 1]) })),
  }
}

/** A mesa (ou o pilar) com outra forma: o tamanho se ajusta a ela. */
export function comForma(el, forma) {
  const novo = { ...el, forma }
  if (forma === 'redonda' || forma === 'poligono') {
    const lado = um(Math.max(Math.min(el.w, el.h), Math.min(Math.max(el.w, el.h), el.tipo === 'mesa' ? 110 : 40)))
    return { ...novo, w: lado, h: lado, qtd: 1, partes: partesDaMesa(el).slice(0, 1) }
  }
  if (forma === 'quadrada') {
    const qtd = el.tipo === 'mesa' && (el.forma === 'retangular' || el.forma === 'quadrada') ? el.qtd ?? 1 : 1
    const lado = um(Math.min(el.w / qtd, el.h))
    return { ...novo, h: lado, w: um(lado * qtd), qtd, ...(el.tipo === 'mesa' ? { partes: partesDaMesa(el).slice(0, qtd) } : {}) }
  }
  return novo
}

/* a regra do tamanho: a porta, a redonda e a com pontas sao quadradas;
   a mesa quadrada e uma fila de quadrados */
export function regraDoTamanho(el) {
  const forma = el.forma
  if (el.tipo === 'porta') return 'quadrado'
  const temForma = el.tipo === 'mesa' || (el.tipo === 'bloco' && el.variante === 'pilar')
  if (!temForma) return null
  if (forma === 'redonda' || forma === 'poligono') return 'quadrado'
  if (forma === 'quadrada') return el.tipo === 'mesa' ? 'fila' : 'quadrado'
  return null
}

/**
 * O tamanho novo dentro da regra. `campos` tem w e/ou h. A porta mantem a
 * linha da parede no lugar (o lado de baixo do quadrado).
 */
export function ajustarTamanho(el, campos) {
  let w = campos.w ?? el.w
  let h = campos.h ?? el.h
  const regra = regraDoTamanho(el)
  if (regra === 'quadrado') w = h = campos.w !== undefined ? w : h
  if (regra === 'fila') {
    const qtd = el.qtd ?? 1
    h = campos.w !== undefined && campos.h === undefined ? um(w / qtd) : h
    w = um(h * qtd)
  }
  const saida = { w, h }
  if (el.tipo === 'porta') {
    const d = girar(0, (el.h - h) / 2, el.rot ?? 0)
    saida.x = um(el.x + d.x)
    saida.y = um(el.y + d.y)
  }
  return saida
}

/**
 * Quem senta na cadeira (ou no posto avulso). Sem pessoa ("Ninguem"), o
 * nome que veio do PDF sai junto.
 */
export function comPessoa(el, usuarioId) {
  const id = idPessoa(usuarioId)
  const novo = { ...el, usuarioId: id }
  if (el.tipo === 'cadeira') {
    novo.apelido = id ? el.apelido ?? '' : ''
    novo.posto = el.posto ? { apelido: novo.apelido, usuarioId: id } : null
  }
  return novo
}

/** O bloco em outra variante (bloco, sala ou pilar). */
export function comVariante(el, variante) {
  const novo = { ...el, variante, guarda: variante === 'bloco' ? el.guarda ?? true : false }
  if (variante === 'pilar' && !FORMAS.includes(el.forma)) {
    novo.forma = Math.abs(el.w - el.h) < 1 ? 'quadrada' : 'retangular'
    novo.lados = el.lados ?? 6
  }
  return novo
}

/**
 * As cadeiras em volta da mesa, de frente para ela: nos dois lados
 * compridos (uma por mesa da fila, ou uma a cada ~65 cm), ou uma por
 * lado na redonda e na com pontas. Cada uma leva o setor da mesa dela.
 */
export function cadeirasEmVolta(mesa, tamanho = 50) {
  const T = tamanho
  const giro = mesa.rot ?? 0
  const saida = []
  const incluir = (lx, ly, rotLocal, setor) => {
    const g = girar(lx, ly, giro)
    saida.push({
      ...structuredClone(NOVO_ELEMENTO.cadeira),
      id: novoId(),
      x: um(mesa.x + g.x),
      y: um(mesa.y + g.y),
      rot: graus360(giro + rotLocal),
      espelho: false,
      w: T,
      h: T,
      setor: setor || '',
    })
  }
  const partes = partesDaMesa(mesa)
  const forma = mesa.forma ?? 'retangular'
  if (forma === 'redonda' || forma === 'poligono') {
    const R = Math.min(mesa.w, mesa.h) / 2
    const n = forma === 'poligono' ? mesa.lados ?? 6 : Math.max(3, Math.min(LADOS_MAX, Math.round((2 * Math.PI * R) / (T * 1.5))))
    const dentro = forma === 'poligono' ? R * Math.cos(Math.PI / n) : R
    for (let k = 0; k < n; k++) {
      /* a normal do lado k (o de cima primeiro); a cadeira olha para o centro */
      const phi = -90 + (k * 360) / n
      const r = dentro + T * 0.3
      const a = (phi * Math.PI) / 180
      incluir(r * Math.cos(a), r * Math.sin(a), phi - 90, partes[0].setor)
    }
    return saida
  }
  /* retangular: no eixo comprido (a mesa de pe vira deitada, so na conta) */
  let w = mesa.w
  let h = mesa.h
  let extra = 0
  if (h > w && (mesa.qtd ?? 1) === 1) {
    ;[w, h] = [h, w]
    extra = 90
  }
  const sw = w / partes.length
  const n = Math.max(1, Math.round(w / Math.max(T * 1.3, sw)))
  for (let j = 0; j < n; j++) {
    const lx = -w / 2 + (w / n) * (j + 0.5)
    const parte = partes[Math.min(partes.length - 1, Math.floor((lx + w / 2) / sw))]
    for (const lado of [-1, 1]) {
      const g = girar(lx, lado * (h / 2 + T * 0.3), extra)
      incluir(g.x, g.y, (lado < 0 ? 180 : 0) + extra, parte.setor)
    }
  }
  return saida
}

/* ------------------------------------------------------------
   As tres salas do PDF ("Sala do Willian.pdf"), ja prontas.

   As medidas vieram do desenho de cada pagina, em pixels, convertidas
   para cm pela cadeira (~50 cm): a pagina 1 (Principal) tem 1,2 cm por
   pixel; a 2 (Comercial), desenhada mais de perto, 0,48; a 3 (Sala de
   reuniao), 0,57. As cadeiras com ponto preto viraram postos, com o nome
   que estava escrito no PDF (o `apelido`) ate alguem escolher a pessoa.
   ------------------------------------------------------------ */

const ROXO = '#e3a9ee'
const AMARELO = '#fce9a4'
const AZUL = '#a6dbff'
const VERMELHO = '#e97373'
const BRANCO = '#ffffff'

/** Os construtores de uma pagina: `s` cm por pixel, `dx` desloca o x (em pixels). */
function desenho(prefixo, s, dx = 0) {
  const c = (v) => Math.round(v * s)
  const el = []
  const add = (o) => el.push({ rot: 0, espelho: false, ...o, id: `${prefixo}${el.length + 1}` })
  const ret = (x1, y1, x2, y2) => ({ x: c((x1 + x2) / 2 + dx), y: c((y1 + y2) / 2), w: c(x2 - x1), h: c(y2 - y1) })
  const pt = (x, y) => ({ x: c(x + dx), y: c(y) })
  return {
    el,
    c,
    parede: (x1, y1, x2, y2) => add({ tipo: 'parede', ...ret(x1, y1, x2, y2) }),
    bloco: (x1, y1, x2, y2, rotulo = '') => add({ tipo: 'bloco', ...ret(x1, y1, x2, y2), cor: BRANCO, rotulo }),
    mesa: (x1, y1, x2, y2, cor, rotulo = '') => add({ tipo: 'mesa', ...ret(x1, y1, x2, y2), cor, rotulo }),
    texto: (x, y, rotulo, tam) => add({ tipo: 'texto', ...pt(x, y), rotulo, tam: c(tam) }),
    porta: (x1, y1, x2, y2, rot = 0, espelho = false) => add({ tipo: 'porta', ...ret(x1, y1, x2, y2), rot, espelho }),
    /* `nome`: com posto, o nome do PDF vira o apelido do posto; sem, fica escrito embaixo da cadeira */
    cadeira: (x, y, rot, tamanho, { posto = false, nome = '' } = {}) =>
      add({
        tipo: 'cadeira',
        ...pt(x, y),
        w: c(tamanho),
        h: c(tamanho),
        rot,
        apelido: posto ? '' : nome,
        posto: posto ? { apelido: nome, usuarioId: null } : null,
      }),
    postoAvulso: (x, y, nome) => add({ tipo: 'posto', ...pt(x, y), nome, usuarioId: null }),
  }
}

function salaPrincipal() {
  const d = desenho('sp', 1.2)
  /* as paredes e as portas da esquerda (Comercial e Sala do Willian) */
  d.parede(110, 0, 115, 519)
  d.parede(0, 516, 42, 521)
  d.parede(110, 519, 133, 524)
  d.parede(205, 519, 210, 819)
  d.porta(42, 447, 110, 515, 0, true)
  d.porta(133, 521, 207, 595, 180, false)
  /* a Avanbio, no canto de baixo a direita */
  d.parede(1207, 427, 1212, 819)
  d.parede(1207, 425, 1456, 430)
  /* o que e cômodo ou movel fixo */
  d.bloco(321, 660, 462, 819, 'Banheiro')
  d.bloco(462, 660, 603, 819, 'Banheiro')
  d.bloco(237, 733, 311, 819, 'Porta 823')
  d.bloco(641, 733, 717, 819, 'Porta')
  d.bloco(733, 630, 993, 660, 'Televisão')
  d.bloco(733, 660, 993, 819, 'Inventário')
  d.bloco(993, 743, 1107, 819, 'Almoxarife')
  d.bloco(1107, 743, 1159, 819)
  d.bloco(1159, 743, 1209, 819)
  d.bloco(1310, 0, 1456, 70, 'Banheiro')
  d.bloco(1361, 70, 1456, 130)
  d.bloco(1361, 130, 1456, 198, 'Sala de reunião')
  d.bloco(1361, 198, 1456, 283)
  d.bloco(1361, 283, 1456, 351, 'Refeitório')
  d.bloco(1361, 351, 1456, 427)
  d.bloco(354, 0, 407, 68, 'Pilar')
  d.bloco(171, 345, 279, 425, 'Armários')
  d.mesa(978, 132, 1249, 265, BRANCO, 'Mesa')
  /* as mesas: Excelencia, tres da Qualidade (amarelas) e a roxa da Qualidade */
  d.mesa(199, 68, 252, 199, ROXO)
  d.mesa(199, 199, 252, 343, ROXO)
  for (const x of [354, 514, 663]) {
    d.mesa(x, 68, x + 53, 169, AMARELO)
    d.mesa(x, 169, x + 53, 272, AMARELO)
    d.mesa(x, 272, x + 53, 395, AMARELO)
  }
  d.mesa(808, 68, 861, 199, ROXO)
  d.mesa(808, 199, 861, 343, ROXO)
  d.texto(225, 52, 'Excelência', 15)
  d.texto(380, 411, 'Qualidade', 15)
  d.texto(540, 411, 'Qualidade', 15)
  d.texto(689, 413, 'Qualidade', 15)
  d.texto(834, 359, 'Qualidade', 15)
  d.texto(53, 260, 'Comercial', 17)
  d.texto(106, 682, 'Sala do Willian', 17)
  d.texto(1328, 632, 'Avanbio', 17)
  /* as cadeiras: a esquerda da mesa olham para a direita (90 graus), a
     direita olham para a esquerda (270). Ponto preto = posto */
  const T = 42
  d.cadeira(178, 106, 90, T, { posto: true, nome: 'Parizi' })
  d.cadeira(274, 106, 270, T, { posto: true, nome: 'Luis' })
  d.cadeira(178, 268, 90, T)
  d.cadeira(274, 268, 270, T)
  const coluna = (xEsq, xDir, nomes = {}) => {
    for (const y of [106, 216, 326]) {
      d.cadeira(xEsq, y, 90, T, nomes[`e${y}`] ?? {})
      d.cadeira(xDir, y, 270, T, nomes[`d${y}`] ?? {})
    }
  }
  coluna(333, 428, {
    e326: { posto: true, nome: 'Mariane' },
    d216: { posto: true, nome: 'Bereta' },
    d326: { nome: 'Alessandra' },
  })
  coluna(492, 588, { e326: { nome: 'Micael' }, d106: { nome: 'Maria' }, d326: { nome: 'Mayara' } })
  coluna(641, 737)
  for (const y of [106, 268]) {
    d.cadeira(786, y, 90, T)
    d.cadeira(882, y, 270, T)
  }
  /* as duas do Almoxarife olham para baixo (180) */
  d.cadeira(1021, 712, 180, T, { posto: true, nome: 'Vinicius' })
  d.cadeira(1078, 712, 180, T, { posto: true, nome: 'Marcelo' })
  return { nome: 'Principal', ordem: 1, largura: d.c(1456), altura: d.c(819), elementos: d.el }
}

function salaComercial() {
  /* o desenho comeca na parede da esquerda (x 663 do PDF) */
  const d = desenho('sc', 0.48, -640)
  d.parede(661, 0, 666, 819)
  d.mesa(665, 0, 785, 587, AZUL)
  d.mesa(1323, 0, 1456, 587, VERMELHO)
  d.mesa(665, 739, 1186, 819, VERMELHO)
  d.texto(887, 26, 'Administrativo', 22)
  d.texto(1250, 26, 'Comercial', 22)
  d.texto(944, 722, 'Comercial', 22)
  const T = 105
  d.cadeira(845, 131, 270, T, { posto: true, nome: 'Elisabete' })
  d.cadeira(845, 436, 270, T, { posto: true, nome: 'Marileide' })
  d.cadeira(1265, 131, 90, T, { posto: true, nome: 'Silva' })
  d.cadeira(1265, 436, 90, T, { posto: true, nome: 'Tiago' })
  d.cadeira(821, 690, 180, T, { posto: true, nome: 'Vinicius' })
  d.cadeira(1067, 690, 180, T, { posto: true, nome: 'Augusto' })
  d.porta(1305, 660, 1450, 805, 0, true)
  /* o ponto ao lado da porta: o DECO, o roteador de internet da empresa */
  d.postoAvulso(1235, 799, 'DECO (roteador de internet)')
  return { nome: 'Comercial', ordem: 2, largura: d.c(1456 - 640), altura: d.c(819), elementos: d.el }
}

function salaDeReuniao() {
  const d = desenho('sr', 0.57)
  d.bloco(0, 0, 116, 390, 'Televisão')
  d.mesa(324, 213, 1225, 604, BRANCO)
  d.bloco(450, 387, 607, 431)
  d.bloco(942, 387, 1099, 431)
  const T = 90
  for (const x of [430, 590, 752, 912, 1072]) d.cadeira(x, 150, 180, T)
  for (const x of [451, 612, 773, 933, 1095]) d.cadeira(x, 660, 0, T)
  d.porta(5, 635, 175, 805, 0, false)
  return { nome: 'Sala de reunião', ordem: 3, largura: d.c(1300), altura: d.c(819), elementos: d.el }
}

/** As salas que ja vem prontas na primeira vez (o servidor grava). */
export const SALAS_INICIAIS = () => [salaPrincipal(), salaComercial(), salaDeReuniao()]
