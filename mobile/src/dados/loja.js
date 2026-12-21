/* ============================================================
   A LOJA: o estado do app fora das telas.

   Fica fora do React de proposito: o envio com o app fechado
   (segundoPlano.js) usa as mesmas funcoes, sem tela nenhuma.

     carga    o que veio do servidor pela ultima vez (a verdade)
     fila     o que a pessoa mudou e ainda nao subiu
   A tela mostra a soma das duas (somarFila, em regras.js).
   ============================================================ */
import { useSyncExternalStore } from 'react'
import * as banco from './banco'
import { Recusado, SemRede, SemSessao, chamar, servidorResponde } from './api'
import { chaveDaImagem, decidirEnvio, planejarCheck, resumirCarga, resumirUsuario } from './regras'

let estado = {
  pronto: false,
  rede: null, // true | false | null (ainda nao se sabe)
  usuario: null,
  carga: null,
  guardadoEm: null,
  imagens: {},
  fila: [],
  sessaoVencida: false,
  sincronizando: false,
  /* o que o ultimo envio fez, para a tela contar: { enviados, notas } */
  ultimoEnvio: null,
}

const ouvintes = new Set()
export const ver = () => estado
function por(mudanca) {
  estado = { ...estado, ...mudanca }
  ouvintes.forEach((f) => f())
}
const assinar = (f) => {
  ouvintes.add(f)
  return () => ouvintes.delete(f)
}
export const useLoja = () => useSyncExternalStore(assinar, ver)

/** Os itens da fila de quem esta usando o app. */
export const minhaFila = (e = estado) => e.fila.filter((op) => op.usuario === String(e.usuario?.id))
export const esperando = (e = estado) => minhaFila(e).filter((op) => op.situacao === 'espera')

/* ---------------- abrir ---------------- */

let abrindo = null
export function iniciar() {
  abrindo ??= (async () => {
    try {
      const [usuario, carga, guardadoEm, fila, imagens] = await Promise.all([
        banco.ler('usuario'),
        banco.ler('carga'),
        banco.ler('guardadoEm'),
        banco.lerFila(),
        banco.lerImagens(),
      ])
      por({ usuario, carga, guardadoEm, fila: fila.map((op) => ({ ...op, enviando: false })), imagens })
    } finally {
      por({ pronto: true })
    }
  })()
  return abrindo
}

export async function conferirRede() {
  let rede = await servidorResponde()
  /* um tropeco so nao e "sem internet": confere de novo antes de dizer isso */
  if (!rede && estado.rede !== false) {
    await new Promise((pronto) => setTimeout(pronto, 1200))
    rede = await servidorResponde()
  }
  if (rede !== estado.rede) por({ rede })
  return rede
}
export const avisarSemRede = () => estado.rede !== false && por({ rede: false })

/* ---------------- baixar ---------------- */

const DE_NOVO_EM = 2 * 60_000

async function baixar() {
  const { user } = await chamar('/auth/me')
  /* a TV do painel nao trabalha sem internet: nada para guardar */
  if (!user || user.painelTv) return null
  const usuario = resumirUsuario(user)
  const carga = resumirCarga(await chamar('/carga?imagens=0', { espera: 60_000 }), usuario)
  const guardadoEm = new Date().toISOString()
  await Promise.all([
    banco.guardar('usuario', usuario),
    banco.guardar('carga', carga),
    banco.guardar('guardadoEm', guardadoEm),
  ])
  por({ usuario, carga, guardadoEm, rede: true, sessaoVencida: false })
  return carga
}

/** Baixa as logos e fotos que faltam e joga fora as que ninguem usa mais. */
async function baixarImagens() {
  const { carga, imagens } = estado
  if (!carga) return
  const precisa = new Map()
  carga.clientes.forEach((c) => chaveDaImagem('cliente', c) && precisa.set(chaveDaImagem('cliente', c), ['clientes', c.id]))
  carga.pessoas.forEach((p) => chaveDaImagem('pessoa', p) && precisa.set(chaveDaImagem('pessoa', p), ['usuarios', p.id]))
  const faltam = [...precisa].filter(([chave]) => imagens[chave] === undefined)
  const novas = {}
  /* de poucas em poucas: a conexao da obra costuma ser ruim, e o que ja veio fica */
  for (let i = 0; i < faltam.length; i += 12) {
    const lote = faltam.slice(i, i + 12)
    const ids = (tipo) => lote.filter(([, [t]]) => t === tipo).map(([, [, id]]) => id).join(',')
    const veio = await chamar(`/carga/imagens?clientes=${ids('clientes')}&usuarios=${ids('usuarios')}`, { espera: 60_000 })
    /* sem imagem tambem se guarda (vazio): nao pedir de novo toda vez */
    lote.forEach(([chave]) => (novas[chave] = ''))
    ;(veio?.clientes ?? []).forEach((c) => {
      const chave = chaveDaImagem('cliente', c)
      if (chave) novas[chave] = c.logo ?? ''
    })
    ;(veio?.usuarios ?? []).forEach((p) => {
      const chave = chaveDaImagem('pessoa', p)
      if (chave) novas[chave] = p.foto ?? ''
    })
  }
  const usadas = new Set(precisa.keys())
  const sobra = Object.keys(imagens).some((chave) => !usadas.has(chave))
  if (faltam.length === 0 && !sobra) return
  await banco.guardarImagens(novas, usadas)
  por({ imagens: Object.fromEntries(Object.entries({ ...imagens, ...novas }).filter(([chave]) => usadas.has(chave))) })
}

/* ---------------- enviar ---------------- */

const trocarNaTela = (id, mudanca) =>
  por({ fila: estado.fila.map((op) => (op.id === id ? { ...op, ...mudanca } : op)) })

async function tirar(id) {
  await banco.tirarDaFila(id)
  por({ fila: estado.fila.filter((op) => op.id !== id) })
}

async function parar(op, situacao, motivo) {
  const atual = { ...op, situacao, motivo, enviando: false }
  await banco.mudarNaFila(atual)
  trocarNaTela(op.id, atual)
}

function enviar(op) {
  const obra = `/dados/obras/${encodeURIComponent(op.obraId)}`
  if (op.tipo === 'observacao') return chamar(`${obra}/observacoes`, { metodo: 'POST', corpo: { texto: op.texto } })
  const check = `${obra}/checks/${encodeURIComponent(op.checkId)}`
  if (op.tipo === 'desmarcar') return chamar(check, { metodo: 'DELETE' })
  return chamar(check, { metodo: 'PUT', corpo: typeof op.resposta === 'boolean' ? { resposta: op.resposta } : {} })
}

const nomeDe = (carga) => (id) => carga?.pessoas.find((p) => String(p.id) === String(id))?.nome ?? 'outra pessoa'

async function esvaziarFila() {
  let enviados = 0
  const notas = []
  /* na ordem em que a pessoa fez: marcar a 2a etapa depende da 1a ter fechado */
  for (const { id } of esperando()) {
    const op = estado.fila.find((o) => o.id === id)
    if (!op || op.situacao !== 'espera') continue
    const obra = estado.carga?.obras.find((o) => String(o.id) === String(op.obraId))
    const plano = decidirEnvio(op, obra, estado.usuario, nomeDe(estado.carga))
    if (plano.faca === 'pronto') {
      if (plano.nota) notas.push(`${op.titulo}: ${plano.nota}`)
      await tirar(id)
      continue
    }
    if (plano.faca !== 'enviar') {
      await parar(op, plano.faca, plano.motivo)
      continue
    }
    const saindo = {
      ...op,
      enviando: true,
      ...(op.tipo === 'observacao' ? { tentou: op.tentou ?? (obra.observacoes ?? []).map((n) => String(n.id)) } : {}),
    }
    if (op.tipo === 'observacao') await banco.mudarNaFila(saindo)
    trocarNaTela(id, saindo)
    try {
      await enviar(saindo)
      enviados += 1
      await tirar(id)
    } catch (e) {
      if (e instanceof Recusado) await parar(saindo, 'recusado', e.message)
      else {
        trocarNaTela(id, { enviando: false })
        throw e
      }
    }
  }
  return { enviados, notas }
}

let correndo = null
let deNovo = false

/**
 * O caminho inteiro: baixa o que ha de novo, manda a fila e baixa de novo.
 * Um de cada vez: quem chama no meio espera o mesmo, e o que entrou na fila
 * nesse meio tempo sai na volta seguinte.
 */
export function sincronizar({ forcar = true } = {}) {
  if (correndo) {
    deNovo = true
    return correndo
  }
  const recente = estado.guardadoEm && Date.now() - Date.parse(estado.guardadoEm) < DE_NOVO_EM
  if (!forcar && recente && esperando().length === 0) return Promise.resolve(false)
  correndo = (async () => {
    por({ sincronizando: true })
    let mudou = false
    try {
      do {
        deNovo = false
        if (!(await baixar())) return false
        if (esperando().length > 0) {
          const envio = await esvaziarFila()
          if (envio.enviados > 0 || envio.notas.length > 0) {
            por({ ultimoEnvio: { ...envio, em: Date.now() } })
            mudou = mudou || envio.enviados > 0
          }
          await baixar()
        }
      } while (deNovo && esperando().length > 0)
      await baixarImagens()
    } catch (e) {
      if (e instanceof SemSessao) por({ sessaoVencida: true, rede: true })
      else if (e instanceof SemRede) por({ rede: false })
      else throw e
    } finally {
      por({ sincronizando: false })
      correndo = null
    }
    return mudou
  })()
  return correndo
}

/* A pessoa gravou alguma coisa no site: o que esta guardado ficou velho. Espera
   ela parar de mexer, para nao baixar tudo a cada clique. Se ela sair do app
   antes disso, baixa na hora (ver App.js). */
let guardandoEm = null
export function guardarDaquiAPouco() {
  clearTimeout(guardandoEm)
  guardandoEm = setTimeout(guardarJa, 15_000)
}
export function guardarJa() {
  if (guardandoEm === null) return
  clearTimeout(guardandoEm)
  guardandoEm = null
  if (estado.rede !== false) sincronizar()
}

/* ---------------- o que a pessoa faz sem internet ---------------- */

const carimbo = () => new Date().toISOString()

/* uma gravacao de cada vez: dois toques rapidos no mesmo check nao se atropelam */
let vez = Promise.resolve()
const naVez = (f) => {
  const r = vez.then(f, f)
  vez = r.catch(() => {})
  return r
}

/** desejo: null desmarca; { resposta } marca (resposta null no check comum). */
export const mudarCheck = ({ obraId, checkId, titulo, desejo }) =>
  naVez(async () => {
    const { usuario, carga, fila } = estado
    const noSite = carga.obras.find((o) => String(o.id) === String(obraId))?.checks?.[checkId] ?? null
    const plano = planejarCheck({ fila, usuario, obraId, checkId, noSite, desejo, titulo, agora: carimbo() })
    const nova = plano.por ? await banco.porNaFila(plano.por) : null
    if (plano.tirar !== null) await banco.tirarDaFila(plano.tirar)
    por({ fila: [...estado.fila.filter((op) => op.id !== plano.tirar), ...(nova ? [nova] : [])] })
    if (estado.rede) sincronizar()
  })

export const anotar = ({ obraId, texto }) =>
  naVez(async () => {
    const nova = await banco.porNaFila({
      usuario: String(estado.usuario.id),
      situacao: 'espera',
      tipo: 'observacao',
      obraId: String(obraId),
      titulo: 'Observação',
      texto: texto.trim(),
      criadoEm: carimbo(),
    })
    por({ fila: [...estado.fila, nova] })
    if (estado.rede) sincronizar()
  })

export const descartar = (id) => naVez(() => tirar(id))

/** "Usar a minha" num conflito, ou "tentar de novo" num recusado. */
export const insistir = (id) =>
  naVez(async () => {
    const op = estado.fila.find((o) => o.id === id)
    if (!op) return
    const nova = { ...op, situacao: 'espera', motivo: null, forcar: true }
    await banco.mudarNaFila(nova)
    trocarNaTela(id, nova)
    if (estado.rede) sincronizar()
  })

/** A pessoa saiu da conta no site: os dados da empresa saem do aparelho. */
export async function sair() {
  await banco.esvaziar()
  por({ usuario: null, carga: null, guardadoEm: null, imagens: {}, sessaoVencida: false, ultimoEnvio: null })
}
