import 'dotenv/config'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import express from 'express'
import api from './app.js'
import { aplicarPendentes } from './atualizacoes.js'
import { checarConexao } from './db.js'
import { agendarTarefas } from './tarefas.js'
import { conferirAoLigar } from './backup.js'
import { anotarErro, ligarErros, publicacaoEmDia } from './erros.js'
import { processarAvisosDoChat } from './avisosObra.js'
import { sincronizarSeVelho } from './turnosTeams.js'
import { enviarPendentes } from './turnosParaTeams.js'
import { somarDias } from '../src/domain/turnos.js'
import { logger } from './logger.js'

/* o logger esconde INFO em producao; o que o processo do NAS conta tem que
   aparecer no log do container, entao vai direto para a saida */
const contar = (modulo, texto) => console.log(`[${new Date().toISOString()}] [${modulo}] ${texto}`)

/* o que vai ao log como erro aparece tambem na Saúde do Site */
ligarErros()

/**
 * O ATMOSFERA INTEIRO NUM PROCESSO SO — o jeito de rodar no NAS da empresa
 * (o container chama o nas/iniciar.sh):
 *
 *   npm run build && npm start
 *
 * Faz aqui o que a Vercel fazia la:
 *
 *   - a API (server/app.js, a mesma de sempre) em /api;
 *   - as telas ja montadas (dist/, do `npm run build`), com os desvios e
 *     os cabecalhos de seguranca do vercel.json — lidos de la, para os
 *     dois lugares nao ficarem diferentes;
 *   - as tarefas do dia (server/tarefas.json, server/tarefas.js) e a fila
 *     dos avisos do chat no Teams, so com TAREFAS_DIARIAS=sim: enquanto a
 *     Vercel ainda roda as dela, ligar aqui mandaria cada aviso duas vezes
 *     (e com uma copia de teste do banco, avisos que ja sairam);
 *   - com ATUALIZAR_A_CADA_MIN, olha o GitHub de tempos em tempos e, se o
 *     ramo (RAMO) tiver commit novo, sai — o container sobe de novo, e o
 *     nas/iniciar.sh traz o codigo novo, monta e liga. E o "deploy";
 *   - antes de abrir a porta, aplica no banco as atualizacoes que faltam
 *     (server/atualizacoes.js): o banco so e alcancado daqui de dentro.
 *
 * So o Atmosfera mora aqui (/core, /almoxarife e /api). A vitrine continua
 * na Vercel: endereco dela que chegar aqui vai para o SITE_PRINCIPAL.
 */

const RAIZ = fileURLToPath(new URL('../../', import.meta.url))
const DIST = path.join(RAIZ, 'dist')
const PORTA = Number(process.env.PORT ?? 8080)
const SITE_PRINCIPAL = (process.env.SITE_PRINCIPAL || 'https://www.lwnengenharia.com.br').replace(/\/+$/, '')
const vercel = JSON.parse(fs.readFileSync(path.join(RAIZ, 'vercel.json'), 'utf8'))

/* as tarefas do dia moram em server/tarefas.json: na virada elas saem do
   vercel.json (senao a Vercel tambem rodaria, no banco antigo). Sem o
   arquivo, os crons do vercel.json */
const TAREFAS = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(RAIZ, 'core', 'server', 'tarefas.json'), 'utf8'))
  } catch {
    return vercel.crons ?? []
  }
})()
/* a queda do processo: nao da tempo de falar com o banco, entao fica num
   arquivo, e quem ligar de novo conta (o container religa sozinho) */
const QUEDA = path.join(RAIZ, '.queda')
process.on('uncaughtExceptionMonitor', (erro) => {
  try {
    fs.writeFileSync(QUEDA, JSON.stringify({ mensagem: String(erro?.message ?? erro), detalhe: String(erro?.stack ?? '') }))
  } catch {
    /* sem onde escrever: o log do container ainda tem o erro */
  }
})
function contarAQueda() {
  if (!fs.existsSync(QUEDA)) return
  try {
    const { mensagem, detalhe } = JSON.parse(fs.readFileSync(QUEDA, 'utf8'))
    anotarErro({ origem: 'servidor', onde: 'O servidor caiu e ligou de novo', mensagem, detalhe })
  } catch {
    /* o arquivo pela metade: nada a contar */
  }
  fs.rmSync(QUEDA, { force: true })
}

const TAREFAS_LIGADAS = process.env.TAREFAS_DIARIAS === 'sim'
const DIAS_DA_SEMANA = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado']

if (!fs.existsSync(path.join(DIST, 'core', 'index.html'))) {
  logger.error('servidor', `nao achei as telas em ${DIST}: rode "npm run build" antes`)
  process.exit(1)
}

/* as rotas de cron conferem o CRON_SECRET; sem um configurado, um
   sorteado agora serve — so este processo precisa saber */
if (!process.env.CRON_SECRET) process.env.CRON_SECRET = crypto.randomBytes(24).toString('hex')

/* ------------------------------------------------------------
   O vercel.json lido aqui

   `source` e um caminho com trechos de expressao regular ("/core/(.*)")
   ou parametros (":path*"); vira uma RegExp do caminho inteiro.
   ------------------------------------------------------------ */
export function regraDoCaminho(source) {
  const corpo = String(source)
    /* "/core/:path*" vale tambem para "/core" (a barra vai junto com o parametro) */
    .replace(/\/:[A-Za-z_]\w*\*/g, '(?:/(.*))?')
    .replace(/:[A-Za-z_]\w*\*/g, '(.*)')
    .replace(/:[A-Za-z_]\w*\+/g, '(.+)')
    .replace(/:[A-Za-z_]\w*/g, '([^/]+)')
  return new RegExp(`^${corpo}$`)
}

/* has / missing so com { type: 'query', key } — o unico que usamos */
const condicaoConfere = (req, { has = [], missing = [] }) =>
  has.every((c) => c.type === 'query' && req.query[c.key] !== undefined) &&
  missing.every((c) => c.type === 'query' && req.query[c.key] === undefined)

const regrasDeCabecalho = (vercel.headers ?? []).map((r) => ({ ...r, regra: regraDoCaminho(r.source) }))
/* (o que a Vercel entrega a outro endereco — o /api dela, depois da virada,
   vem para ca — nao vale aqui) */
const desvios = (vercel.rewrites ?? [])
  .filter((r) => !String(r.destination).startsWith('/api') && !/^https?:/i.test(String(r.destination)))
  .map((r) => ({ ...r, regra: regraDoCaminho(r.source) }))

/** Os cabecalhos do vercel.json, pelo caminho que chegou (antes de qualquer desvio). */
function cabecalhos(req, res, next) {
  for (const r of regrasDeCabecalho) {
    if (r.regra.test(req.path) && condicaoConfere(req, r)) {
      for (const { key, value } of r.headers) res.setHeader(key, value)
    }
  }
  next()
}

/* arquivo com o hash no nome (dist/assets) nunca muda: guarda por um ano.
   O resto (as paginas, o sw.js, o manifest) confere a cada visita. */
const comCache = (res, arquivo) => {
  const relativo = path.relative(DIST, arquivo).split(path.sep).join('/')
  res.setHeader('Cache-Control', /(^|\/)assets\/.+-[\w-]{8,}\./.test(relativo) ? 'public, max-age=31536000, immutable' : 'no-cache')
}

const site = express()
site.disable('x-powered-by')

/* (o healthcheck do container usa o /api/health da API) */
site.use(cabecalhos)
site.use(api)
site.use('/api', (_req, res) => res.status(404).json({ erro: 'Rota não encontrada.' }))

/* a raiz do endereco do Atmosfera e o proprio Atmosfera */
site.get('/', (_req, res) => res.redirect(302, '/core'))

site.use(express.static(DIST, { index: false, redirect: false, setHeaders: comCache }))

/* os desvios do vercel.json: /core/... abre o Atmosfera, /core/app/control o
   Almoxarife. O que la cai na vitrine (/index.html) aqui vai para ela. */
site.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next()
  const desvio = desvios.find((r) => r.regra.test(req.path) && condicaoConfere(req, r))
  if (!desvio) return next()
  if (desvio.destination === '/index.html') return res.redirect(302, `${SITE_PRINCIPAL}${req.originalUrl}`)
  const arquivo = path.join(DIST, desvio.destination)
  if (!arquivo.startsWith(DIST) || !fs.existsSync(arquivo)) return next()
  res.setHeader('Cache-Control', 'no-cache')
  return res.sendFile(arquivo)
})

site.use((_req, res) => res.status(404).type('text').send('Página não encontrada.'))

/* ------------------------------------------------------------
   A atualizacao sozinha (o "deploy" do NAS)
   ------------------------------------------------------------ */
const git = promisify(execFile)
/** A versao que nao montou da ultima vez (nas/iniciar.sh), ou ''. */
const versaoQueFalhou = () => {
  try {
    return fs.readFileSync(path.join(RAIZ, '.falhou'), 'utf8').trim()
  } catch {
    return ''
  }
}

async function vigiarAtualizacoes() {
  const minutos = Number(process.env.ATUALIZAR_A_CADA_MIN ?? 0)
  if (!minutos) return
  const ramo = process.env.RAMO || 'main'
  let atual
  try {
    atual = (await git('git', ['rev-parse', 'HEAD'], { cwd: RAIZ })).stdout.trim()
  } catch {
    logger.warn('atualizacao', 'esta pasta nao e um clone do git: a atualizacao sozinha fica desligada')
    return
  }
  contar('atualizacao', `versao ${atual.slice(0, 7)}; olhando o ramo ${ramo} a cada ${minutos} min`)
  let avisada = ''
  let conferiu = false
  const olhar = async () => {
    try {
      const { stdout } = await git('git', ['ls-remote', 'origin', `refs/heads/${ramo}`], { cwd: RAIZ, timeout: 60_000 })
      const remoto = stdout.split(/\s+/)[0]
      /* a versao que ja falhou ao montar (nas/iniciar.sh) nao e tentada de novo */
      const falhou = versaoQueFalhou()
      if (remoto === atual && !conferiu) {
        await publicacaoEmDia()
        conferiu = true
      }
      if (remoto && remoto === falhou && remoto !== avisada) {
        avisada = remoto
        anotarErro({
          origem: 'publicacao',
          onde: remoto.slice(0, 7),
          mensagem: `A versão ${remoto.slice(0, 7)} não montou no servidor. O site continua na versão anterior (${atual.slice(0, 7)}).`,
        })
      }
      if (remoto && remoto !== atual && remoto !== falhou) {
        contar('atualizacao', `versao nova no GitHub (${remoto.slice(0, 7)}): reiniciando para atualizar`)
        servidor.close()
        setTimeout(() => process.exit(0), 3000).unref()
      }
    } catch (erro) {
      logger.warn('atualizacao', `nao consegui conferir a versao agora: ${erro.message}`)
    }
  }
  /* logo ao ligar tambem: se voltou para a anterior, o aviso sai ja */
  setTimeout(olhar, 15_000).unref()
  setInterval(olhar, minutos * 60_000).unref()
}

/* ------------------------------------------------------------
   O banco na versao do codigo

   Antes de abrir a porta: a tela nova ja encontra as tabelas dela. Se uma
   atualizacao falhar, o site liga assim mesmo (as telas que dependem dela
   avisam) e ela e tentada de novo na proxima vez que o servidor ligar.
   ------------------------------------------------------------ */
async function atualizarBanco() {
  try {
    const { aplicadas, erro } = await aplicarPendentes()
    if (aplicadas.length) contar('banco', `atualizacoes aplicadas: ${aplicadas.join(', ')}`)
    if (erro) logger.error('banco', `a atualizacao ${erro.numero} NAO entrou: ${erro.message}`)
    return true
  } catch (erro) {
    logger.error('banco', `sem falar com o banco para atualizar: ${erro.message}`)
    return false
  }
}

if (!(await atualizarBanco())) {
  /* o NAS acabou de ligar e o banco ainda esta subindo: tenta a cada 30 s */
  const deNovo = setInterval(async () => {
    if (await atualizarBanco()) clearInterval(deNovo)
  }, 30_000)
  deNovo.unref()
}

const servidor = site.listen(PORTA, async () => {
  contar('servidor', `Atmosfera ouvindo na porta ${PORTA}`)
  try {
    const info = await checarConexao()
    contar('servidor', `banco "${info.banco}" conectado${info.tem_tabela ? '' : ' — mas VAZIO (sem a tabela usuario)'}`)
  } catch (erro) {
    logger.error('servidor', `o banco nao respondeu: ${erro.message}`)
  }
  if (TAREFAS_LIGADAS) {
    for (const t of agendarTarefas(TAREFAS, PORTA)) {
      const quando = t.horario.dia === null ? 'todo dia' : `toda ${DIAS_DA_SEMANA[t.horario.dia]}`
      contar('tarefas', `${t.rota} ${quando} as ${String(t.horario.hora).padStart(2, '0')}:${String(t.horario.minuto).padStart(2, '0')} UTC`)
    }
  } else {
    contar('tarefas', 'tarefas do dia DESLIGADAS (TAREFAS_DIARIAS=sim liga, so depois da virada)')
  }
  /* a sexta que passou sem backup (o NAS desligado) e feita agora, depois de
     o site ja estar atendendo */
  if (TAREFAS_LIGADAS) {
    setTimeout(() => {
      conferirAoLigar()
        .then((feito) => feito && contar('backup', 'backup da semana feito ao ligar'))
        .catch((erro) => logger.error('backup', erro.message))
    }, 2 * 60_000).unref()
  }
  contarAQueda()
  vigiarAtualizacoes()
  /* os turnos do Teams: as semanas em volta de hoje, a cada 3 minutos, nos dois
     sentidos; e ao subir, o periodo largo — o que mudou com o servidor parado */
  if (TAREFAS_LIGADAS) {
    const volta = async (antes, depois) => {
      const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
      await sincronizarSeVelho(somarDias(hoje, -antes), somarDias(hoje, depois))
      await enviarPendentes()
    }
    const semDerrubar = (erro) => logger.error('servidor/turnos-teams', erro.message)
    setTimeout(() => volta(45, 240).catch(semDerrubar), 20_000).unref()
    setInterval(() => volta(7, 56).catch(semDerrubar), 3 * 60_000 + 5_000).unref()
  }
  /* o aviso do chat da obra no Teams espera 5 minutos pelas proximas
     mensagens (server/avisosObra.js): aqui ha um processo de pe, entao
     um relogio confere a fila a cada minuto, sem depender de tela aberta.
     So depois da virada: antes, a fila e a de uma copia do banco */
  if (TAREFAS_LIGADAS) {
    setInterval(() => {
      processarAvisosDoChat({ forcar: true }).catch((erro) => logger.error('servidor/avisos-chat', erro.message))
    }, 60_000).unref()
  }
})

/* o container para com SIGTERM: fecha as conexoes antes de sair */
process.on('SIGTERM', () => {
  servidor.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 5000).unref()
})
