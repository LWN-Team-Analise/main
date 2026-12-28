/**
 * O ATMOSFERA SEM INTERNET — so dentro do app do celular.
 *
 * O app (mobile/) abre o proprio site. Para ele funcionar sem internet em
 * TODAS as telas, e nao so nas obras:
 *
 *   as telas    o service worker (public/core/sw.js) guarda o site no
 *               aparelho; sem rede, a pagina abre de la;
 *   os dados    cada leitura que deu certo (GET) fica guardada aqui, por
 *               pessoa; sem rede, a tela recebe a ultima que veio;
 *   o que muda  sem rede, a gravacao (POST, PUT, PATCH, DELETE) nao se
 *               perde: entra numa FILA, com a hora e o nome da alteracao,
 *               e a tela segue como se tivesse gravado.
 *
 * Quando a internet volta, a fila NAO sobe sozinha: o aviso de tela cheia
 * (components/SemInternet/AvisoSemInternet.jsx) mostra a lista e pergunta,
 * duas vezes, se manda para o sistema. A decisao (e a lista) vai para o
 * historico da pessoa.
 *
 * No navegador do computador nada disto liga: o site segue como sempre.
 * Para testar no navegador: localStorage 'atmosfera.modoApp' = 'sim'.
 */
import { descreverPedido, FORA_DO_HISTORICO } from '@/domain/historico'

const BANCO = 'atmosfera-sem-internet'
const RESPOSTAS = 'respostas'
const FILA = 'fila'

export const MUDOU_A_FILA = 'atmosfera:fila'
export const MUDOU_A_REDE = 'atmosfera:rede'

/** Dentro do app (o nome que ele poe no navegador) ou no teste. */
export const noApp = (() => {
  try {
    return /AtmosferaApp\//.test(navigator.userAgent) || localStorage.getItem('atmosfera.modoApp') === 'sim'
  } catch {
    return false
  }
})()

/* ------------------------------------------------------------
   Quem esta usando: as respostas e a fila sao de cada pessoa
   ------------------------------------------------------------ */
export function quemUsa() {
  try {
    const sessao = JSON.parse(localStorage.getItem('customers.session') ?? 'null')
    return sessao?.user?.id ? String(sessao.user.id) : null
  } catch {
    return null
  }
}

/* ------------------------------------------------------------
   O banco do aparelho (IndexedDB)
   ------------------------------------------------------------ */
let abrindo = null
function banco() {
  if (!abrindo) {
    abrindo = new Promise((pronto, falhou) => {
      const pedido = indexedDB.open(BANCO, 1)
      pedido.onupgradeneeded = () => {
        const db = pedido.result
        if (!db.objectStoreNames.contains(RESPOSTAS)) db.createObjectStore(RESPOSTAS)
        if (!db.objectStoreNames.contains(FILA)) db.createObjectStore(FILA, { keyPath: 'id', autoIncrement: true })
      }
      pedido.onsuccess = () => pronto(pedido.result)
      pedido.onerror = () => falhou(pedido.error)
    })
    abrindo.catch(() => {
      abrindo = null
    })
  }
  return abrindo
}

async function mexer(loja, modo, fazer) {
  const db = await banco()
  return new Promise((pronto, falhou) => {
    const t = db.transaction(loja, modo)
    let resultado
    const pedido = fazer(t.objectStore(loja))
    if (pedido) pedido.onsuccess = () => (resultado = pedido.result)
    t.oncomplete = () => pronto(resultado)
    t.onerror = () => falhou(t.error)
    t.onabort = () => falhou(t.error)
  })
}

/* ------------------------------------------------------------
   A rede: o que se sabe dela
   ------------------------------------------------------------ */
let semRede = false

export const estaSemRede = () => semRede || (typeof navigator !== 'undefined' && navigator.onLine === false)

export function marcarRede(temRede) {
  const antes = estaSemRede()
  semRede = !temRede
  if (antes !== estaSemRede()) window.dispatchEvent(new CustomEvent(MUDOU_A_REDE, { detail: { semRede: estaSemRede() } }))
}

/* ------------------------------------------------------------
   As leituras guardadas
   ------------------------------------------------------------ */
const chaveDe = (usuario, caminho) => `${usuario}|${caminho}`

/* o que nao faz sentido ler do aparelho: quem esta online, a conta, os avisos do celular */
const NAO_GUARDAR = new Set(['presenca', 'push', 'auth'])

/** Guarda a resposta de uma leitura que deu certo (sem esperar). */
export function guardarResposta(caminho, dado) {
  const usuario = quemUsa()
  if (!usuario || dado === undefined) return
  if (NAO_GUARDAR.has(String(caminho).split('?')[0].split('/').filter(Boolean)[0])) return
  mexer(RESPOSTAS, 'readwrite', (l) => l.put({ dado, em: Date.now() }, chaveDe(usuario, caminho))).catch(() => {})
}

/** A ultima resposta guardada desta leitura, ou undefined. */
export async function lerResposta(caminho) {
  const usuario = quemUsa()
  if (!usuario) return undefined
  try {
    const guardada = await mexer(RESPOSTAS, 'readonly', (l) => l.get(chaveDe(usuario, caminho)))
    return guardada?.dado
  } catch {
    return undefined
  }
}

/** Saiu da conta: o que ela leu sai do aparelho (a fila fica, e volta quando ela entrar). */
export async function esquecerRespostas(usuario = quemUsa()) {
  if (!usuario) return
  try {
    await mexer(RESPOSTAS, 'readwrite', (l) => l.delete(IDBKeyRange.bound(`${usuario}|`, `${usuario}|\uffff`)))
  } catch {
    /* sem o banco do aparelho nao ha o que apagar */
  }
}

/* ------------------------------------------------------------
   A fila do que foi feito sem internet
   ------------------------------------------------------------ */
let naFila = 0

/** Quantas alteracoes da pessoa esperam a decisao (o numero da ultima leitura). */
export const quantasNaFila = () => naFila

const avisarFila = () => window.dispatchEvent(new CustomEvent(MUDOU_A_FILA, { detail: { quantas: naFila } }))

/** A fila da pessoa, na ordem em que foi feita. */
export async function lerFila(usuario = quemUsa()) {
  if (!usuario) return []
  try {
    const todas = (await mexer(FILA, 'readonly', (l) => l.getAll())) ?? []
    const minhas = todas.filter((i) => i.usuario === usuario).sort((a, b) => a.id - b.id)
    naFila = minhas.length
    return minhas
  } catch {
    return []
  }
}

/** Atualiza a contagem e avisa a tela. */
export async function conferirFila(usuario = quemUsa()) {
  const antes = naFila
  await lerFila(usuario)
  if (antes !== naFila) avisarFila()
  return naFila
}

/* a prova tem relogio e a licenca pode ter senha: as duas so com internet, e a
   senha nao fica guardada na fila do aparelho */
const SO_COM_INTERNET = new Set(['desempenho', 'licencas'])

/**
 * Pode esperar na fila? So o que e alteracao do site e vai em JSON: foto,
 * arquivo e o entrar e sair da conta precisam de internet na hora.
 */
export function podeEsperar(metodo, caminho, opcoes) {
  if (opcoes.body !== undefined && opcoes.corpo === undefined) return false
  const area = String(caminho).split('?')[0].split('/').filter(Boolean)[0]
  if (!area || FORA_DO_HISTORICO.has(area) || SO_COM_INTERNET.has(area)) return false
  return Boolean(descreverPedido(metodo, caminho))
}

/** So marca como lido ou visto: sem internet, nao precisa ir depois. */
export const soLeitura = (metodo, caminho) => Boolean(descreverPedido(metodo, caminho)?.soLeitura)

/* o nome do que foi mexido, quando a tela mandou um: "Aviso de ferias" */
function nomeNoCorpo(corpo) {
  if (!corpo || typeof corpo !== 'object') return ''
  for (const campo of ['titulo', 'nome', 'texto', 'descricao', 'assunto']) {
    const valor = corpo[campo]
    if (typeof valor === 'string' && valor.trim()) {
      const limpo = valor.trim().replace(/\s+/g, ' ')
      return limpo.length > 60 ? `${limpo.slice(0, 57)}...` : limpo
    }
  }
  return ''
}

/** Poe a alteracao na fila e devolve a "resposta" que a tela recebe. */
export async function guardarNaFila(metodo, caminho, corpo) {
  const usuario = quemUsa()
  if (!usuario) throw new Error('Sem internet. Entre na sua conta com internet para usar o app sem ela.')
  const item = {
    usuario,
    metodo,
    caminho,
    corpo: corpo === undefined ? null : corpo,
    descricao: [descreverPedido(metodo, caminho)?.descricao ?? 'Alteração', nomeNoCorpo(corpo)]
      .filter(Boolean)
      .join(' — ')
      .slice(0, 200),
    /* a tela em que a pessoa estava: ajuda a lembrar o que foi */
    tela: typeof location !== 'undefined' ? location.pathname.replace(/^\/core\/?/, '/') : '',
    feitoEm: new Date().toISOString(),
  }
  await mexer(FILA, 'readwrite', (l) => l.add(item))
  naFila += 1
  avisarFila()
  return { __semInternet: true }
}

/** Tira itens da fila (enviados ou descartados). */
export async function tirarDaFila(ids) {
  if (!ids.length) return
  await mexer(FILA, 'readwrite', (l) => {
    ids.forEach((id) => l.delete(id))
  })
  await conferirFila()
  avisarFila()
}

/* le a contagem ao abrir, para o aviso ja nascer certo */
if (noApp && typeof indexedDB !== 'undefined') {
  conferirFila().catch(() => {})
}
