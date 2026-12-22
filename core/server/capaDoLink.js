/**
 * A CAPA DE UM LINK (Excelência > Eventos): a imagem que a propria rede
 * mostra para aquele endereco — a miniatura do video do YouTube, a capa
 * do episodio do Spotify, a imagem de previa (og:image) das outras. O
 * formulario do evento usa como banner, no lugar de subir um arquivo.
 *
 * Quem pede e quem pode editar eventos, mas o endereco e qualquer um que
 * se cole ali: o servidor so busca em endereco PUBLICO da internet. Cada
 * conexao confere o IP de verdade (inclusive depois de redirecionar e
 * depois da consulta ao DNS), para ninguem usar esta rota para alcancar
 * o NAS, o roteador ou outra maquina da rede da empresa.
 */
import dns from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import zlib from 'node:zlib'

const LIMITE_PAGINA = 4_000_000
const LIMITE_IMAGEM = 8_000_000
const OCIOSO = 8000
const PRAZO = 15000
const SALTOS = 4
/* um nome honesto: as redes mostram a previa (og:image) para programas de previa de link */
const AGENTE = 'AtmosferaLWN/1.0 (link preview; +capa de evento)'

export class SemCapa extends Error {}

/* ---------------- so a internet publica ---------------- */

function ipv4Publico(ip) {
  const [a, b] = ip.split('.').map(Number)
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false
  if (a === 100 && b >= 64 && b <= 127) return false
  if (a === 169 && b === 254) return false
  if (a === 172 && b >= 16 && b <= 31) return false
  if (a === 192 && (b === 168 || b === 0)) return false
  if (a === 198 && (b === 18 || b === 19)) return false
  return true
}

export function ipPublico(ip) {
  if (net.isIPv4(ip)) return ipv4Publico(ip)
  if (!net.isIPv6(ip)) return false
  const v = ip.toLowerCase()
  if (v === '::' || v === '::1') return false
  if (v.startsWith('::ffff:')) {
    const v4 = v.slice(7)
    return net.isIPv4(v4) && ipv4Publico(v4)
  }
  /* fc00::/7 (rede interna), fe80::/10 (do proprio cabo), ff00::/8, documentacao, NAT64 */
  if (/^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith('ff') || v.startsWith('2001:db8') || v.startsWith('64:ff9b')) return false
  return true
}

/* a consulta ao DNS que a propria conexao usa: o IP conferido e o IP conectado */
function lookupPublico(host, opcoes, pronto) {
  dns.lookup(host, { ...opcoes, all: true }, (erro, enderecos) => {
    if (erro) return pronto(erro)
    if (!enderecos.length || enderecos.some((e) => !ipPublico(e.address))) {
      return pronto(Object.assign(new Error('Endereço fora da internet pública.'), { code: 'ENDERECO_INTERNO' }))
    }
    if (opcoes.all) return pronto(null, enderecos)
    return pronto(null, enderecos[0].address, enderecos[0].family)
  })
}

function conferirEndereco(texto) {
  let url
  try {
    url = new URL(texto)
  } catch {
    throw new SemCapa('Link inválido.')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new SemCapa('Link inválido.')
  if (url.username || url.password) throw new SemCapa('Link inválido.')
  if (url.port && url.port !== '80' && url.port !== '443') throw new SemCapa('Link inválido.')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (net.isIP(host) && !ipPublico(host)) throw new SemCapa('Link inválido.')
  return url
}

function descompressor(codificacao) {
  if (codificacao === 'gzip' || codificacao === 'x-gzip') return zlib.createGunzip()
  if (codificacao === 'br') return zlib.createBrotliDecompress()
  if (codificacao === 'deflate') return zlib.createInflate()
  return null
}

/* a tag de previa: achada, nao precisa ler o resto (a pagina de um canal
   do YouTube passa de 2 MB, e o YouTube poe a tag depois do <head>) */
const TAG_DE_PREVIA = /<meta\b[^>]*(?:og:image|twitter:image)[^>]*>/i

/**
 * GET com limite de tamanho e de tempo, seguindo ate SALTOS
 * redirecionamentos (cada um conferido). `soHead`: para de ler assim que
 * a tag de previa (og:image) aparece.
 */
function baixar(endereco, { limite, aceitar, soHead = false, saltos = SALTOS }) {
  const url = conferirEndereco(endereco)
  const modulo = url.protocol === 'https:' ? https : http
  return new Promise((ok, falha) => {
    let acabou = false
    const fim = (erro, valor) => {
      if (acabou) return
      acabou = true
      clearTimeout(prazo)
      if (erro) falha(erro)
      else ok(valor)
    }
    const pedido = modulo.get(
      url,
      {
        lookup: lookupPublico,
        timeout: OCIOSO,
        headers: { 'user-agent': AGENTE, accept: aceitar, 'accept-language': 'pt-BR,pt;q=0.9,en;q=0.7', 'accept-encoding': 'gzip, br' },
      },
      (resposta) => {
        const { statusCode: status, headers } = resposta
        if (status >= 300 && status < 400 && headers.location) {
          resposta.resume()
          if (saltos <= 0) return fim(new SemCapa('Redirecionamentos demais.'))
          let proximo
          try {
            proximo = new URL(headers.location, url).href
          } catch {
            return fim(new SemCapa('Redirecionamento inválido.'))
          }
          return baixar(proximo, { limite, aceitar, soHead, saltos: saltos - 1 }).then((v) => fim(null, v), fim)
        }
        if (status !== 200) {
          resposta.resume()
          return fim(new SemCapa(`O site respondeu ${status}.`))
        }
        const tipo = String(headers['content-type'] || '').split(';')[0].trim().toLowerCase()
        const abrir = descompressor(String(headers['content-encoding'] || '').toLowerCase())
        const fonte = abrir ? resposta.pipe(abrir) : resposta
        const partes = []
        let total = 0
        let rabo = ''
        const entregar = () => fim(null, { corpo: Buffer.concat(partes), tipo, final: url.href })
        fonte.on('data', (parte) => {
          if (acabou) return
          total += parte.length
          if (total > limite) {
            resposta.destroy()
            fim(new SemCapa('Arquivo grande demais.'))
            return
          }
          partes.push(parte)
          if (soHead && !tipo.startsWith('image/')) {
            const trecho = rabo + parte.toString('latin1')
            if (TAG_DE_PREVIA.test(trecho)) {
              entregar()
              resposta.destroy()
              return
            }
            rabo = trecho.slice(-2048)
          }
        })
        fonte.on('end', entregar)
        fonte.on('error', () => fim(new SemCapa('Resposta ilegível.')))
        resposta.on('error', (erro) => fim(erro))
      },
    )
    const prazo = setTimeout(() => pedido.destroy(new SemCapa('O site demorou demais.')), PRAZO)
    pedido.on('timeout', () => pedido.destroy(new SemCapa('O site demorou demais.')))
    pedido.on('error', (erro) => fim(erro?.code === 'ENDERECO_INTERNO' ? new SemCapa(erro.message) : erro))
  })
}

/* ---------------- onde fica a capa ---------------- */

/** O formato pelos primeiros bytes (o content-type de CDN nem sempre diz). SVG nao entra: pode ter script. */
function formatoDaImagem(corpo) {
  if (corpo.length < 12) return null
  if (corpo[0] === 0xff && corpo[1] === 0xd8 && corpo[2] === 0xff) return 'image/jpeg'
  if (corpo.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (corpo.subarray(0, 4).toString('latin1') === 'GIF8') return 'image/gif'
  if (corpo.subarray(0, 4).toString('latin1') === 'RIFF' && corpo.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp'
  if (corpo.subarray(4, 12).toString('latin1').startsWith('ftypavi')) return 'image/avif'
  return null
}

const ENTIDADES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', '#x2F': '/', '#47': '/', '#x3D': '=', '#61': '=' }
const desfazerEntidades = (texto) =>
  texto.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (inteira, nome) => {
    if (ENTIDADES[nome] !== undefined) return ENTIDADES[nome]
    if (/^#x/i.test(nome)) return String.fromCodePoint(parseInt(nome.slice(2), 16))
    if (/^#/.test(nome)) return String.fromCodePoint(Number(nome.slice(1)))
    return inteira
  })

/** A imagem de previa da pagina: og:image, twitter:image ou <link rel="image_src">. */
export function imagemDaPagina(html, base) {
  const metas = html.match(/<meta\b[^>]*>/gi) ?? []
  const valorDe = (tag, atributo) => {
    const achado = tag.match(new RegExp(`\\b${atributo}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))
    return achado ? (achado[1] ?? achado[2] ?? achado[3]) : null
  }
  const pegar = (nomes) => {
    for (const nome of nomes) {
      for (const tag of metas) {
        const chave = (valorDe(tag, 'property') || valorDe(tag, 'name') || valorDe(tag, 'itemprop') || '').toLowerCase()
        if (chave !== nome) continue
        const conteudo = valorDe(tag, 'content')
        if (conteudo?.trim()) return conteudo.trim()
      }
    }
    return null
  }
  let achada = pegar(['og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src', 'image', 'thumbnailurl'])
  if (!achada) {
    const link = (html.match(/<link\b[^>]*>/gi) ?? []).find((t) => /\brel\s*=\s*["']?image_src/i.test(t))
    achada = link ? valorDe(link, 'href') : null
  }
  if (!achada) return null
  try {
    return new URL(desfazerEntidades(achada), base).href
  } catch {
    return null
  }
}

/** O id do video do YouTube (watch, youtu.be, shorts, live, embed), ou null. */
export function videoDoYoutube(texto) {
  let url
  try {
    url = new URL(texto)
  } catch {
    return null
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '')
  const ID = /^[\w-]{11}$/
  if (host === 'youtu.be') return ID.test(url.pathname.slice(1)) ? url.pathname.slice(1) : null
  if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') return null
  const v = url.searchParams.get('v')
  if (v && ID.test(v)) return v
  const caminho = url.pathname.match(/^\/(?:shorts|live|embed|v)\/([\w-]{11})/)
  return caminho ? caminho[1] : null
}

const OEMBED = [
  { hosts: ['open.spotify.com', 'spotify.link'], endereco: (u) => `https://open.spotify.com/oembed?url=${encodeURIComponent(u)}` },
  { hosts: ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'], endereco: (u) => `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(u)}` },
  { hosts: ['tiktok.com', 'www.tiktok.com', 'vm.tiktok.com'], endereco: (u) => `https://www.tiktok.com/oembed?url=${encodeURIComponent(u)}` },
]

/** Os enderecos de imagem a tentar, do melhor para o pior (cada um so se o anterior falhar). */
async function* candidatas(link) {
  const video = videoDoYoutube(link)
  if (video) {
    yield `https://i.ytimg.com/vi/${video}/maxresdefault.jpg`
    yield `https://i.ytimg.com/vi/${video}/hqdefault.jpg`
  }
  const host = new URL(link).hostname.toLowerCase()
  const oembed = OEMBED.find((o) => o.hosts.includes(host))
  if (oembed) {
    try {
      const { corpo } = await baixar(oembed.endereco(link), { limite: 300_000, aceitar: 'application/json' })
      const miniatura = JSON.parse(corpo.toString('utf8'))?.thumbnail_url
      if (typeof miniatura === 'string' && miniatura) yield miniatura
    } catch {
      /* sem oEmbed: tenta a pagina */
    }
  }
  try {
    const pagina = await baixar(link, { limite: LIMITE_PAGINA, soHead: true, aceitar: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5' })
    if (pagina.tipo.startsWith('image/')) {
      yield pagina.final
      return
    }
    const imagem = imagemDaPagina(pagina.corpo.toString('utf8'), pagina.final)
    if (imagem) yield imagem
  } catch {
    /* a pagina nao abriu: sem mais candidatas */
  }
}

/* ---------------- a busca, com memoria curta ---------------- */

const MEMORIA = new Map()
const DURA = 15 * 60_000
const DURA_SEM = 2 * 60_000
const CABEM = 40

function lembrar(link, valor) {
  MEMORIA.delete(link)
  MEMORIA.set(link, { valor, em: Date.now() })
  while (MEMORIA.size > CABEM) MEMORIA.delete(MEMORIA.keys().next().value)
}

/** { corpo, tipo } da capa do link; SemCapa quando a rede nao mostra nenhuma. */
export async function capaDoLink(link) {
  conferirEndereco(link)
  const guardada = MEMORIA.get(link)
  if (guardada && Date.now() - guardada.em < (guardada.valor ? DURA : DURA_SEM)) {
    if (!guardada.valor) throw new SemCapa('Esse link não tem capa.')
    return guardada.valor
  }
  for await (const endereco of candidatas(link)) {
    try {
      const { corpo } = await baixar(endereco, { limite: LIMITE_IMAGEM, aceitar: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8' })
      const tipo = formatoDaImagem(corpo)
      /* imagem de 1 pixel / icone minusculo nao e capa */
      if (!tipo || corpo.length < 1500) continue
      const valor = { corpo, tipo }
      lembrar(link, valor)
      return valor
    } catch {
      /* a proxima */
    }
  }
  lembrar(link, null)
  throw new SemCapa('Esse link não tem capa.')
}
