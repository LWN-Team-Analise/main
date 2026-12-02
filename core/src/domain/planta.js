/* ============================================================
   A PLANTA DO ESCRITORIO (atualizacao 65) — Area da excelencia >
   Inventario > Planta.

   Uma sala por vez (planta_sala), cada uma com o tamanho (em cm) e a
   lista de ELEMENTOS desenhados nela (planta_sala.elementos, jsonb).
   Todo elemento tem o centro (x, y) em cm, a rotacao (graus, sentido do
   relogio) e se esta espelhado:

     mesa     retangulo colorido (as mesas do PDF: roxo, amarelo...)
     bloco    retangulo branco com nome (Banheiro, Armarios, Pilar)
     parede   retangulo cheio, fino
     porta    a folha e o arco de abrir (espelhar troca o lado)
     texto    um nome solto ("Comercial", "Sala do Willian")
     cadeira  a cadeira vista de cima; a frente aponta para CIMA sem
              rotacao. Com `posto`, ela e um POSTO: o ponto preto do
              PDF, com quem senta ali e os itens do inventario
     posto    o posto AVULSO, que nao e cadeira (o DECO, o roteador ao
              lado da porta do Comercial)

   Os itens do inventario ficam no posto pelo proprio item
   (equipamento_ti.planta_sala_id + planta_posto = o id do elemento).

   Sem React e sem imports: a tela e a API (server/routes/planta.js)
   limpam a lista com o mesmo `limparElementos`.
   ============================================================ */

export const TIPOS_ELEMENTO = ['mesa', 'bloco', 'parede', 'porta', 'texto', 'cadeira', 'posto']

/* as cores das mesas do PDF, e mais algumas */
export const CORES_MESA = [
  { cor: '#e3a9ee', nome: 'Roxo' },
  { cor: '#fce9a4', nome: 'Amarelo' },
  { cor: '#a6dbff', nome: 'Azul' },
  { cor: '#e97373', nome: 'Vermelho' },
  { cor: '#b9e8c4', nome: 'Verde' },
  { cor: '#ffc896', nome: 'Laranja' },
  { cor: '#e2e5ea', nome: 'Cinza' },
  { cor: '#ffffff', nome: 'Branco' },
]

/* o elemento novo, como nasce no "+ Mesa", "+ Cadeira"... */
export const NOVO_ELEMENTO = {
  mesa: { w: 160, h: 70, cor: '#fce9a4', rotulo: '' },
  bloco: { w: 120, h: 90, cor: '#ffffff', rotulo: 'Bloco' },
  parede: { w: 300, h: 6 },
  porta: { w: 85, h: 85 },
  texto: { rotulo: 'Texto', tam: 20 },
  cadeira: { w: 50, h: 50, posto: null, apelido: '' },
  posto: { nome: 'Posto' },
}

export const ROTULO_ELEMENTO = {
  mesa: 'Mesa',
  bloco: 'Bloco',
  parede: 'Parede',
  porta: 'Porta',
  texto: 'Texto',
  cadeira: 'Cadeira',
  posto: 'Posto avulso',
}

/** Os que tem largura e altura (o resto e um ponto, ou o texto). */
export const temTamanho = (tipo) => ['mesa', 'bloco', 'parede', 'porta', 'cadeira'].includes(tipo)

/** O elemento e um posto (cadeira com posto ou posto avulso)? */
export const ehPosto = (el) => el?.tipo === 'posto' || (el?.tipo === 'cadeira' && Boolean(el.posto))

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
    if (temTamanho(cru.tipo)) {
      el.w = numero(cru.w, NOVO_ELEMENTO[cru.tipo].w, 2, SALA_MAXIMA)
      el.h = numero(cru.h, NOVO_ELEMENTO[cru.tipo].h, 2, SALA_MAXIMA)
    }
    if (cru.tipo === 'mesa' || cru.tipo === 'bloco') {
      el.cor = corValida(cru.cor, NOVO_ELEMENTO[cru.tipo].cor)
      el.rotulo = textoCurto(cru.rotulo, 60)
    }
    if (cru.tipo === 'texto') {
      el.rotulo = textoCurto(cru.rotulo, 80) || 'Texto'
      el.tam = numero(cru.tam, 20, 4, 300)
    }
    if (cru.tipo === 'cadeira') {
      el.apelido = textoCurto(cru.apelido, 40)
      el.posto =
        cru.posto && typeof cru.posto === 'object'
          ? {
              apelido: textoCurto(cru.posto.apelido, 40),
              usuarioId: /^\d{1,15}$/.test(String(cru.posto.usuarioId ?? '')) ? String(cru.posto.usuarioId) : null,
            }
          : null
    }
    if (cru.tipo === 'posto') {
      el.nome = textoCurto(cru.nome, 60) || 'Posto'
      el.usuarioId = /^\d{1,15}$/.test(String(cru.usuarioId ?? '')) ? String(cru.usuarioId) : null
    }
    saida.push(el)
  }
  return saida
}

/** "17,5 m" a partir de cm. */
export const metros = (cm) => `${(Number(cm) / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} m`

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
