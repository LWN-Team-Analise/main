/**
 * Os arquivos do sistema no SharePoint da empresa.
 *
 * Tudo mora na pasta do Atmosfera, na biblioteca "Documentos
 * Compartilhados" do site TimeCSeCX:
 *
 *   Principal / Departamento da Excelência / 00 - LWN / 05 - Atmosfera /
 *     01 - Anexos de obra / 2026 / Outubro / Agener União - LWN-888-01 / arquivo.pdf
 *     02 - Reembolso / Reembolso - Atmosfera LWN.xlsx
 *     Backups / Atmosfera 2026-12-30 17h00 (12).atmosfera  (cifrado: server/backup.js)
 *
 * O ano e o mes sao os da CRIACAO da obra (no fuso de Sao Paulo): todos
 * os anexos de uma obra ficam juntos. As pastas que faltam (o ano, o mes,
 * a obra) nascem no proprio envio — o Graph cria o caminho inteiro.
 *
 * Quem entra e o APLICATIVO (credenciais de cliente), e nao uma pessoa:
 * o anexo nao pode parar se a senha de alguem mudar. O registro no Entra
 * ID e o do login com Outlook, com a permissao de aplicativo
 * Sites.ReadWrite.All (consentida pelo administrador).
 *
 * O .env pode trocar o lugar (os padroes sao os de hoje):
 *
 *   SHAREPOINT_SITE=lwnengenhariacombr.sharepoint.com:/sites/TimeCSeCX
 *   SHAREPOINT_PASTA=Principal/Departamento da Excelência/00 - LWN/05 - Atmosfera
 *
 * Sem as credenciais, `sharepointConfigurado()` e false e o anexo volta a
 * ser gravado no banco, como antes.
 */
import fs from 'node:fs/promises'
import { logger } from './logger.js'

const CLIENTE = process.env.OUTLOOK_CLIENT_ID || process.env.GRAPH_CLIENT_ID
const SEGREDO = process.env.OUTLOOK_CLIENT_SECRET || process.env.GRAPH_CLIENT_SECRET
/* credenciais de cliente pedem o diretorio de verdade ('organizations' nao
   serve); sem nenhum no .env, vale o dominio inicial do tenant da LWN */
const generico = (t) => !t || ['organizations', 'common', 'consumers'].includes(t)
const INQUILINO =
  process.env.GRAPH_TENANT_ID ||
  (generico(process.env.OUTLOOK_TENANT) ? 'lwnengenhariacombr.onmicrosoft.com' : process.env.OUTLOOK_TENANT)

const SITE = process.env.SHAREPOINT_SITE || 'lwnengenhariacombr.sharepoint.com:/sites/TimeCSeCX'
const PASTA = process.env.SHAREPOINT_PASTA || 'Principal/Departamento da Excelência/00 - LWN/05 - Atmosfera'
export const PASTA_ANEXOS = '01 - Anexos de obra'
export const PASTA_REEMBOLSO = '02 - Reembolso'
export const PLANILHA_REEMBOLSO = 'Reembolso - Atmosfera LWN.xlsx'
const GRAPH = 'https://graph.microsoft.com/v1.0'

const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
]

export const sharepointConfigurado = () => Boolean(CLIENTE && SEGREDO)

/* ---------------- o token do aplicativo ---------------- */

let guardado = { token: null, vence: 0 }

async function tokenDoAplicativo() {
  if (guardado.token && Date.now() < guardado.vence) return guardado.token
  const resposta = await fetch(`https://login.microsoftonline.com/${INQUILINO}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: CLIENTE,
      client_secret: SEGREDO,
      grant_type: 'client_credentials',
      scope: 'https://graph.microsoft.com/.default',
    }),
    signal: AbortSignal.timeout(10000),
  })
  const corpo = await resposta.json().catch(() => null)
  if (!resposta.ok || !corpo?.access_token) {
    throw new Error(corpo?.error_description?.split('\r\n')[0] ?? 'A Microsoft recusou as credenciais do aplicativo.')
  }
  guardado = { token: corpo.access_token, vence: Date.now() + (Number(corpo.expires_in ?? 3600) - 60) * 1000 }
  return guardado.token
}

/** Uma chamada ao Graph com a credencial do aplicativo. Erro traz o `status`. */
export async function graph(caminho, { metodo = 'GET', corpo, tipo, cabecalhos = {} } = {}) {
  const token = await tokenDoAplicativo()
  const resposta = await fetch(`${GRAPH}${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, ...(tipo ? { 'Content-Type': tipo } : {}), ...cabecalhos },
    body: corpo,
    signal: AbortSignal.timeout(30000),
  })
  const json = await resposta.json().catch(() => null)
  if (!resposta.ok) {
    const erro = new Error(`${resposta.status} ${json?.error?.code ?? ''} ${json?.error?.message ?? ''}`.trim())
    erro.status = resposta.status
    throw erro
  }
  return json
}

/* ---------------- onde gravar ---------------- */

/* a biblioteca "Documentos Compartilhados" do site: guardada, e uma ida so */
let biblioteca = null
/* o endereco da biblioteca: o link de um arquivo dela comeca por ele */
let enderecoDaBiblioteca = null
export async function idDaBiblioteca() {
  if (biblioteca) return biblioteca
  const site = await graph(`/sites/${SITE}?$select=id`)
  const { value: drives } = await graph(`/sites/${site.id}/drives?$select=id,name,webUrl`)
  const achada =
    drives.find((d) => decodeURIComponent(d.webUrl ?? '').endsWith('/Documentos Compartilhados')) ??
    drives.find((d) => decodeURIComponent(d.webUrl ?? '').endsWith('/Shared Documents')) ??
    (await graph(`/sites/${site.id}/drive?$select=id,webUrl`))
  biblioteca = achada.id
  enderecoDaBiblioteca = achada.webUrl ?? null
  return biblioteca
}

/** O nome que o SharePoint aceita: sem " * : < > ? / \ | e sem ponto ou espaco no fim. */
export function nomeLimpo(texto, maximo = 120) {
  const limpo = String(texto ?? '')
    .replace(/["*:<>?/\\|\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maximo)
    .replace(/[. ]+$/, '')
  return limpo || 'sem nome'
}

/* o caminho inteiro, cada pedaco codificado */
const caminhoDe = (...partes) =>
  [...PASTA.split('/'), ...partes].filter(Boolean).map((p) => encodeURIComponent(p)).join('/')

/** Grava os bytes no caminho; as pastas que faltam nascem junto. Devolve o item. */
async function gravar(partes, nome, bytes, tipo, substituir) {
  const drive = await idDaBiblioteca()
  const conflito = substituir ? 'replace' : 'rename'
  return graph(
    `/drives/${drive}/root:/${caminhoDe(...partes, nomeLimpo(nome))}:/content?@microsoft.graph.conflictBehavior=${conflito}`,
    { metodo: 'PUT', corpo: bytes, tipo: tipo || 'application/octet-stream' },
  )
}

/* ---------------- o que o sistema grava ---------------- */

/** "2026" e "Outubro": o ano e o mes da criacao da obra, em Sao Paulo. */
export function anoEMesDaObra(criadaEm) {
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' })
    .formatToParts(new Date(criadaEm ?? Date.now()))
  const ano = partes.find((p) => p.type === 'year').value
  const mes = Number(partes.find((p) => p.type === 'month').value)
  return { ano, mes: MESES[mes - 1] }
}

/** O nome da pasta da obra: "Agener União - LWN-888-01" (a empresa primeiro). */
export const nomeDaPastaDaObra = (cliente, proposta, obraId) =>
  [cliente, proposta].filter(Boolean).join(' - ') || `Obra ${obraId}`

/** Os pedacos do caminho da pasta da obra, a partir da pasta do Atmosfera. */
export function caminhoDaPastaDaObra(obraNome, obraCriadaEm) {
  const { ano, mes } = anoEMesDaObra(obraCriadaEm)
  return [PASTA_ANEXOS, ano, mes, nomeLimpo(obraNome, 100)]
}

/**
 * Um anexo da obra: 01 - Anexos de obra / ano / Mês / obra / arquivo.
 * Nome repetido na pasta ganha um numero (o SharePoint renomeia).
 * Devolve { webUrl, tamanho, nome, id, pastaId } — os ids sao os do
 * arquivo e da pasta da obra, para dar acesso (acessoSharePoint.js).
 */
export async function guardarAnexoDaObra({ obraNome, obraCriadaEm, nome, tipo, bytes }) {
  const item = await gravar(caminhoDaPastaDaObra(obraNome, obraCriadaEm), nome, bytes, tipo, false)
  logger.info('sharepoint', `anexo gravado: ${item.name}`)
  return {
    webUrl: item.webUrl,
    tamanho: item.size ?? bytes.length,
    nome: item.name,
    id: item.id ?? null,
    pastaId: item.parentReference?.id ?? null,
  }
}

/* ---------------- quem ve o que (acessoSharePoint.js) ----------------

   O acesso e dado pelo "invite" do Graph sem mandar e-mail: a pessoa
   (da LWN, logada na Microsoft) passa a abrir o item direto, sem o
   "pedir acesso". Dar acesso a um item quebra a heranca dele (o
   SharePoint copia o que vinha da pasta de cima): os grupos do site
   continuam como estavam. */

/** O item no caminho (pedacos a partir da pasta do Atmosfera), ou null se nao existe. */
export async function itemNoCaminho(partes) {
  const drive = await idDaBiblioteca()
  try {
    return await graph(`/drives/${drive}/root:/${caminhoDe(...partes)}?$select=id,name,folder,file`)
  } catch (erro) {
    if (erro.status === 404) return null
    throw erro
  }
}

/** Os arquivos de dentro de uma pasta: [{ id, name }]. */
export async function arquivosDaPasta(pastaId) {
  const drive = await idDaBiblioteca()
  const lista = []
  let proxima = `/drives/${drive}/items/${pastaId}/children?$select=id,name,file&$top=200`
  while (proxima) {
    const pagina = await graph(proxima)
    lista.push(...(pagina.value ?? []).filter((i) => i.file))
    const link = pagina['@odata.nextLink']
    proxima = link ? link.replace(GRAPH, '') : null
  }
  return lista
}

/**
 * O endereco de baixar de cada arquivo da pasta: Map webUrl -> endereco.
 * Vale por cerca de uma hora e nao pede a conta Microsoft — so vai para
 * quem ja pode ver a obra no site.
 */
export async function downloadsDaPasta(pastaId) {
  const drive = await idDaBiblioteca()
  const { value = [] } = await graph(`/drives/${drive}/items/${pastaId}/children?$top=200`)
  return new Map(value.filter((i) => i.file).map((i) => [i.webUrl, i['@microsoft.graph.downloadUrl']]))
}

/* as pessoas que o convite cria (um por e-mail) */
const corpoDoConvite = (emails) =>
  JSON.stringify({
    recipients: emails.map((email) => ({ email })),
    requireSignIn: true,
    sendInvitation: false,
    roles: ['read'],
  })

/**
 * Da leitura no item a cada e-mail, sem mandar convite. Tenta todos de uma
 * vez; se a Microsoft recusar (um e-mail que nao e da empresa derruba o
 * lote), tenta cada metade, ate sobrar so o recusado. Devolve { dados: [emails], falhas: [{ email, erro }] }.
 * Item que nao existe mais sobe o erro (status 404).
 */
export async function darLeitura(itemId, emails) {
  if (!emails.length) return { dados: [], falhas: [] }
  const drive = await idDaBiblioteca()
  try {
    await graph(`/drives/${drive}/items/${itemId}/invite`, {
      metodo: 'POST',
      corpo: corpoDoConvite(emails),
      tipo: 'application/json',
    })
    return { dados: emails, falhas: [] }
  } catch (erro) {
    if (erro.status === 404) throw erro
    if (emails.length === 1) return { dados: [], falhas: [{ email: emails[0], erro: erro.message }] }
  }
  const meio = Math.ceil(emails.length / 2)
  const a = await darLeitura(itemId, emails.slice(0, meio))
  const b = await darLeitura(itemId, emails.slice(meio))
  return { dados: [...a.dados, ...b.dados], falhas: [...a.falhas, ...b.falhas] }
}

/* os e-mails de uma permissao do item, em minusculas (o Graph espalha o
   e-mail por varios campos, conforme o tipo de conta) */
function emailsDaPermissao(p) {
  const achados = new Set()
  const juntar = (valor) => {
    const texto = String(valor ?? '').trim().toLowerCase()
    if (!texto) return
    /* "i:0#.f|membership|fulano@lwn..." */
    const login = texto.includes('|') ? texto.split('|').pop() : texto
    if (login.includes('@')) achados.add(login)
  }
  for (const quem of [p.grantedToV2, p.grantedTo, ...(p.grantedToIdentitiesV2 ?? []), ...(p.grantedToIdentities ?? [])]) {
    if (!quem) continue
    juntar(quem.user?.email)
    juntar(quem.user?.userPrincipalName)
    juntar(quem.siteUser?.email)
    juntar(quem.siteUser?.loginName)
  }
  juntar(p.invitation?.email)
  return achados
}

/**
 * Tira do item a leitura que foi dada a estes e-mails: so as permissoes
 * DIRETAS do item (a herdada vem de cima e nao e daqui), de uma pessoa so
 * (um link com varias pessoas fica) e nunca a de dono. Devolve quantas
 * permissoes saíram. Item que nao existe mais sobe o erro (status 404).
 */
export async function tirarLeitura(itemId, emails) {
  if (!emails.length) return 0
  const drive = await idDaBiblioteca()
  const alvo = new Set(emails.map((e) => e.toLowerCase()))
  const { value: permissoes = [] } = await graph(`/drives/${drive}/items/${itemId}/permissions`)
  let tiradas = 0
  for (const p of permissoes) {
    if (p.inheritedFrom || (p.roles ?? []).includes('owner')) continue
    /* link com mais de uma pessoa: apagar tiraria as outras junto */
    if ((p.grantedToIdentitiesV2 ?? p.grantedToIdentities ?? []).length > 1) continue
    if (![...emailsDaPermissao(p)].some((e) => alvo.has(e))) continue
    try {
      await graph(`/drives/${drive}/items/${itemId}/permissions/${p.id}`, { metodo: 'DELETE' })
      tiradas += 1
    } catch (erro) {
      if (erro.status === 404) continue
      throw erro
    }
  }
  return tiradas
}

/** A planilha do reembolso: um arquivo so, trocado a cada mudanca. Devolve o webUrl. */
export async function guardarPlanilhaDoReembolso(bytes) {
  const item = await gravar(
    [PASTA_REEMBOLSO],
    PLANILHA_REEMBOLSO,
    bytes,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    true,
  )
  return item.webUrl
}

/**
 * Um arquivo em qualquer pasta da do Atmosfera (`partes` a partir dela;
 * as que faltam nascem junto). Nome repetido ganha um numero. Devolve
 * { webUrl, tamanho, nome, id, pastaId }.
 */
export async function guardarArquivo(partes, nome, bytes, tipo) {
  const item = await gravar(partes, nome, bytes, tipo, false)
  return {
    webUrl: item.webUrl,
    tamanho: item.size ?? bytes.length,
    nome: item.name,
    id: item.id ?? null,
    pastaId: item.parentReference?.id ?? null,
  }
}

/* o Graph pede pedacos multiplos de 320 KiB */
const PEDACO = 32 * 320 * 1024

/**
 * Um arquivo do disco, do tamanho que for (o backup do banco): vai aos
 * pedacos, sem caber inteiro na memoria. Nome repetido ganha um numero.
 * Devolve { webUrl, nome }.
 */
export async function guardarArquivoGrande(partes, nome, caminho) {
  const drive = await idDaBiblioteca()
  const { uploadUrl } = await graph(`/drives/${drive}/root:/${caminhoDe(...partes, nomeLimpo(nome))}:/createUploadSession`, {
    metodo: 'POST',
    tipo: 'application/json',
    corpo: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': 'rename' } }),
  })
  const arquivo = await fs.open(caminho)
  try {
    const { size: total } = await arquivo.stat()
    const pedaco = Buffer.alloc(Math.min(PEDACO, total))
    for (let inicio = 0; inicio < total; ) {
      const { bytesRead } = await arquivo.read(pedaco, 0, pedaco.length, inicio)
      const fim = inicio + bytesRead - 1
      /* o endereco ja vem assinado: aqui nao vai o token */
      const resposta = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Range': `bytes ${inicio}-${fim}/${total}` },
        body: pedaco.subarray(0, bytesRead),
        signal: AbortSignal.timeout(5 * 60_000),
      })
      if (!resposta.ok) throw new Error(`${resposta.status} ao enviar ao SharePoint`)
      if (resposta.status !== 202) {
        const item = await resposta.json()
        return { webUrl: item.webUrl, nome: item.name }
      }
      inicio = fim + 1
    }
    throw new Error('o SharePoint não confirmou o arquivo')
  } catch (erro) {
    await fetch(uploadUrl, { method: 'DELETE', signal: AbortSignal.timeout(10_000) }).catch(() => {})
    throw erro
  } finally {
    await arquivo.close()
  }
}

/* ---------------- pelo link (o webUrl guardado no banco) ---------------- */

/**
 * O item de um link do SharePoint: { id, driveId, name }, ou null quando
 * nao existe mais. Primeiro pelo caminho dentro da biblioteca (o link de
 * um PDF e o proprio caminho); se nao der, pelo /shares do Graph.
 */
export async function itemDoLink(webUrl) {
  const drive = await idDaBiblioteca()
  let caminho
  try {
    caminho = decodeURIComponent(new URL(webUrl).pathname)
  } catch {
    return null
  }
  const raiz = enderecoDaBiblioteca ? decodeURIComponent(new URL(enderecoDaBiblioteca).pathname).replace(/\/+$/, '') : null
  if (raiz && caminho.startsWith(`${raiz}/`)) {
    const partes = caminho.slice(raiz.length + 1).split('/').map((p) => encodeURIComponent(p)).join('/')
    try {
      const item = await graph(`/drives/${drive}/root:/${partes}?$select=id,name`)
      return { id: item.id, driveId: drive, name: item.name }
    } catch (erro) {
      if (erro.status !== 404) throw erro
    }
  }
  const codigo = `u!${Buffer.from(webUrl).toString('base64').replace(/=+$/, '').replace(/\//g, '_').replace(/\+/g, '-')}`
  try {
    const item = await graph(`/shares/${codigo}/driveItem?$select=id,name,parentReference`)
    return { id: item.id, driveId: item.parentReference?.driveId ?? drive, name: item.name }
  } catch (erro) {
    if (erro.status === 404 || erro.status === 400) return null
    throw erro
  }
}

/** Os bytes do arquivo do link: { bytes, nome }, ou null quando ele nao existe mais. */
export async function baixarDoLink(webUrl) {
  const item = await itemDoLink(webUrl)
  if (!item) return null
  const token = await tokenDoAplicativo()
  /* o Graph responde com o endereco de download (302), ja assinado */
  const resposta = await fetch(`${GRAPH}/drives/${item.driveId}/items/${item.id}/content`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30000),
  })
  if (resposta.status === 404) return null
  if (!resposta.ok) {
    const erro = new Error(`${resposta.status} ao baixar do SharePoint`)
    erro.status = resposta.status
    throw erro
  }
  return { bytes: Buffer.from(await resposta.arrayBuffer()), nome: item.name }
}

/** Manda o arquivo do link para a lixeira do SharePoint (volta por la). false = ja nao existia. */
export async function apagarDoLink(webUrl) {
  const item = await itemDoLink(webUrl)
  if (!item) return false
  await graph(`/drives/${item.driveId}/items/${item.id}`, { metodo: 'DELETE' })
  return true
}

/** "data:application/pdf;base64,JVBER..." -> { tipo, bytes } */
export function bytesDoDataUrl(dataUrl) {
  const m = String(dataUrl ?? '').match(/^data:([^;,]*)(;base64)?,(.*)$/s)
  if (!m) return null
  const bytes = m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]), 'utf8')
  return { tipo: m[1] || 'application/octet-stream', bytes }
}
