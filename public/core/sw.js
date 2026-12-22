/* ============================================================
   Service worker do Atmosfera LWN — as notificacoes no celular e,
   SO dentro do app do celular, o site sem internet.

   No navegador ele nao guarda pagina nenhuma: o site continua sempre
   buscando a versao nova no servidor. O que ele faz:

     push               chega uma notificacao do servidor
                        (core/server/push.js) e ela aparece na tela,
                        mesmo com o app fechado; as abas abertas ficam
                        sabendo (para o contador do chat andar na hora)
     notificationclick  o toque na notificacao abre o app na tela dela
                        (o chat, a obra...) ou traz para frente a aba
                        que ja estava aberta

   Dentro do app do celular (registrado como sw.js?app=1), tambem:

     guardar-telas      a pagina pede, a cada abertura com internet: o
                        site inteiro (a lista core/telas.json, que o build
                        escreve) fica guardado no aparelho
     fetch              sem internet, as telas abrem do que esta guardado.
                        A pagina tenta sempre o servidor primeiro; os
                        arquivos com hash no nome nunca mudam e saem
                        direto do aparelho. A API (/api) nao passa por
                        aqui: os dados sem internet sao com a pagina
                        (core/src/services/semInternet.js)

   Escopo: /core/ (registrado em core/src/main.jsx).
   ============================================================ */

const ICONE = '/core/icone-app-192.png'
const SELO = '/core/icone-notificacao.png'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (evento) => evento.waitUntil(self.clients.claim()))

self.addEventListener('push', (evento) => {
  let dados = {}
  try {
    dados = evento.data ? evento.data.json() : {}
  } catch {
    dados = { corpo: evento.data ? evento.data.text() : '' }
  }
  const titulo = dados.titulo || 'Atmosfera LWN'
  evento.waitUntil(
    (async () => {
      await self.registration.showNotification(titulo, {
        body: dados.corpo || '',
        icon: ICONE,
        badge: SELO,
        tag: dados.tag || undefined,
        /* a mesma conversa substitui a notificacao anterior, mas avisa de novo */
        renotify: Boolean(dados.tag),
        data: { url: dados.url || '/core/app' },
      })
      const abertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      abertas.forEach((aba) => aba.postMessage({ tipo: 'push', tag: dados.tag || null }))
    })(),
  )
})

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close()
  const url = new URL(evento.notification.data?.url || '/core/app', self.location.origin).href
  evento.waitUntil(
    (async () => {
      const abertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const doApp = abertas.find((aba) => new URL(aba.url).pathname.startsWith('/core/'))
      if (doApp) {
        await doApp.focus()
        /* a aba aberta troca de tela sozinha, sem recarregar o app */
        doApp.postMessage({ tipo: 'abrir', url })
        return
      }
      await self.clients.openWindow(url)
    })(),
  )
})

/* ============================================================
   O site sem internet — so dentro do app do celular
   ============================================================ */
const NO_APP = new URL(self.location.href).searchParams.has('app')
const TELAS = 'atmosfera-telas'
const LISTA = '/core/__telas.json'
const PAGINA = '/core/index.html'
/* quanto a pagina espera o servidor antes de abrir a guardada */
const ESPERA = 4000

/** Guarda o site inteiro; o que saiu da versao nova sai do aparelho. */
async function guardarTelas() {
  const cache = await caches.open(TELAS)
  const resposta = await fetch('/core/telas.json', { cache: 'no-store' })
  if (!resposta.ok) return
  const texto = await resposta.text()
  const antes = await cache.match(LISTA)
  const { arquivos = [] } = JSON.parse(texto)
  const precisa = new Set([PAGINA, ...arquivos])
  if (antes && (await antes.text()) === texto && (await cache.match(PAGINA))) {
    /* a mesma versao: so o que faltar */
    for (const url of precisa) if (!(await cache.match(url))) await cache.add(url).catch(() => {})
    return
  }
  /* de poucos em poucos: o celular nao trava e um arquivo ruim nao para o resto */
  const lista = [...precisa]
  for (let i = 0; i < lista.length; i += 6) {
    await Promise.all(
      lista.slice(i, i + 6).map(async (url) => {
        const r = await fetch(url, { cache: url === PAGINA ? 'no-store' : 'default' }).catch(() => null)
        if (r && r.ok) await cache.put(url, r)
      }),
    )
  }
  await cache.put(LISTA, new Response(texto, { headers: { 'Content-Type': 'application/json' } }))
  /* os arquivos da versao velha (as telas abertas ja carregaram o que usam) */
  for (const pedido of await cache.keys()) {
    const caminho = new URL(pedido.url).pathname
    if (caminho.startsWith('/assets/') && !precisa.has(caminho) && /-[\w-]{8,}\.\w+$/.test(caminho)) await cache.delete(pedido)
  }
}

const comPrazo = (promessa, ms) =>
  Promise.race([promessa, new Promise((_, falhou) => setTimeout(() => falhou(new Error('prazo')), ms))])

/** A tela: o servidor primeiro; sem resposta logo, a guardada. */
async function abrirPagina(evento) {
  const cache = await caches.open(TELAS)
  const servidor = fetch(evento.request)
  const guardada = await cache.match(PAGINA)
  try {
    const r = await (guardada ? comPrazo(servidor, ESPERA) : servidor)
    if (r.ok && r.type === 'basic' && (r.headers.get('content-type') || '').includes('text/html')) {
      evento.waitUntil(cache.put(PAGINA, r.clone()))
    }
    /* o servidor fora do ar responde erro: a guardada e melhor que a pagina de erro */
    if (r.status >= 500 && guardada) return guardada
    return r
  } catch (erro) {
    if (guardada) return guardada
    throw erro
  }
}

/** Arquivo com hash no nome nunca muda: o do aparelho, ou o servidor (e guarda). */
async function arquivoFixo(pedido) {
  const cache = await caches.open(TELAS)
  const guardado = await cache.match(pedido, { ignoreSearch: true })
  if (guardado) return guardado
  const r = await fetch(pedido)
  if (r.ok) cache.put(pedido, r.clone()).catch(() => {})
  return r
}

/** O resto do site (icones, fontes, manifest): o servidor, e o guardado sem ele. */
async function arquivoComum(pedido) {
  const cache = await caches.open(TELAS)
  try {
    const r = await fetch(pedido)
    if (r.ok && r.type === 'basic') cache.put(pedido, r.clone()).catch(() => {})
    return r
  } catch (erro) {
    const guardado = await cache.match(pedido, { ignoreSearch: true })
    if (guardado) return guardado
    throw erro
  }
}

if (NO_APP) {
  self.addEventListener('message', (evento) => {
    if (evento.data && evento.data.tipo === 'guardar-telas') evento.waitUntil(guardarTelas().catch(() => {}))
  })

  self.addEventListener('fetch', (evento) => {
    const pedido = evento.request
    if (pedido.method !== 'GET') return
    const url = new URL(pedido.url)
    if (url.origin !== self.location.origin) return
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/almoxarife') || url.pathname.startsWith('/core/pesquisa')) return
    if (pedido.mode === 'navigate') {
      if (url.pathname === '/core' || url.pathname.startsWith('/core/')) evento.respondWith(abrirPagina(evento))
      return
    }
    if (/^\/assets\/.+-[\w-]{8,}\.\w+$/.test(url.pathname)) evento.respondWith(arquivoFixo(pedido))
    else if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/core/')) evento.respondWith(arquivoComum(pedido))
  })
}
