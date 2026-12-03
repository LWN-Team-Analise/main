/* ============================================================
   O CACHE DAS IMAGENS NO NAVEGADOR

   As logos e capas dos clientes e as fotos das pessoas moram no banco
   como data URL (~5,7 MB todas juntas). Antes, cada vez que alguem
   abria ou recarregava o site, a primeira carga trazia TODAS de novo do
   banco — o maior gasto de transferencia do Neon.

   Agora cada imagem fica guardada no navegador (IndexedDB), pela chave
   tipo:id:versao (a versao e o md5 que a carga leve ja manda). A tela so
   pede ao servidor as que nao estao aqui ou que mudaram. Guardar uma
   versao nova tira as antigas da mesma imagem.

   Sem IndexedDB (aba anonima de alguns navegadores) ou com ele falhando,
   tudo segue como antes: as imagens vem do servidor.
   ============================================================ */

const BANCO = 'atmosfera-imagens'
const LOJA = 'imagens'

let aberto = null

function abrir() {
  if (aberto) return aberto
  aberto = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('sem IndexedDB'))
      return
    }
    const pedido = indexedDB.open(BANCO, 1)
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(LOJA)
    pedido.onsuccess = () => resolve(pedido.result)
    pedido.onerror = () => reject(pedido.error)
  }).catch((erro) => {
    aberto = null
    throw erro
  })
  return aberto
}

/** 'c' = logo e capa do cliente, 'u' = foto da pessoa. */
export const chaveDaImagem = (tipo, id, versao) => `${tipo}:${id}:${versao}`

const semVersao = (chave) => chave.slice(0, chave.lastIndexOf(':') + 1)

function terminar(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

/** Map chave -> o que foi guardado, so das que estao aqui. Falhando, vazio. */
export async function lerImagens(chaves) {
  const achadas = new Map()
  if (!chaves.length) return achadas
  try {
    const db = await abrir()
    const tx = db.transaction(LOJA, 'readonly')
    const loja = tx.objectStore(LOJA)
    chaves.forEach((chave) => {
      const pedido = loja.get(chave)
      pedido.onsuccess = () => {
        if (pedido.result !== undefined) achadas.set(chave, pedido.result)
      }
    })
    await terminar(tx)
  } catch {
    /* sem cache: o que faltar vem do servidor */
  }
  return achadas
}

/** Guarda [chave, valor] e tira as outras versoes das mesmas imagens. */
export async function guardarImagens(pares) {
  if (!pares.length) return
  try {
    const db = await abrir()
    const novas = new Set(pares.map(([chave]) => chave))
    const prefixos = new Set(pares.map(([chave]) => semVersao(chave)))
    const tx = db.transaction(LOJA, 'readwrite')
    const loja = tx.objectStore(LOJA)
    const cursor = loja.openKeyCursor()
    cursor.onsuccess = () => {
      const atual = cursor.result
      if (!atual) return
      const chave = String(atual.key)
      if (!novas.has(chave) && prefixos.has(semVersao(chave))) loja.delete(atual.key)
      atual.continue()
    }
    pares.forEach(([chave, valor]) => loja.put(valor, chave))
    await terminar(tx)
  } catch {
    /* sem cache: na proxima vez vem do servidor de novo */
  }
}
