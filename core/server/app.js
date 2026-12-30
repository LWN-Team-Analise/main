import 'dotenv/config'
import crypto from 'node:crypto'
import express from 'express'
import { checarConexao } from './db.js'
import authRouter from './routes/auth.js'
import equipeRouter from './routes/equipe.js'
import dadosRouter from './routes/dados.js'
import roteiroRouter from './routes/roteiro.js'
import botRouter from './routes/bot.js'
import despesasRouter from './routes/despesas.js'
import frotasRouter from './routes/frotas.js'
import frotaManutencaoRouter from './routes/frotaManutencao.js'
import equipamentosRouter from './routes/equipamentos.js'
import plantaRouter from './routes/planta.js'
import atividadesRouter from './routes/atividades.js'
import pushRouter from './routes/push.js'
import comercialRouter from './routes/comercial.js'
import presencaRouter from './routes/presenca.js'
import { servirImagemDoChat } from './chatObra.js'
import turnosRouter from './routes/turnos.js'
import agendaRouter from './routes/agenda.js'
import avisosRouter from './routes/avisos.js'
import sharepointRouter from './routes/sharepoint.js'
import pontoRouter from './routes/ponto.js'
import insumosRouter from './routes/insumos.js'
import estoqueRouter from './routes/estoque.js'
import demandasRouter from './routes/demandas.js'
import projetosRouter from './routes/projetos.js'
import notificacoesRouter from './routes/notificacoes.js'
import qualidadeRouter from './routes/qualidade.js'
import enviosRouter from './routes/envios.js'
import formulariosRouter from './routes/formularios.js'
import treinamentosRouter from './routes/treinamentos.js'
import trilhasRouter from './routes/trilhas.js'
import eventosRouter from './routes/eventos.js'
import lembretesRouter from './routes/lembretes.js'
import meuPainelRouter from './routes/meuPainel.js'
import integracaoRouter from './routes/integracao.js'
import licencasRouter from './routes/licencas.js'
import chamadosRouter from './routes/chamados.js'
import excelenciaRouter from './routes/excelencia.js'
import desenvolvimentoRouter from './routes/desenvolvimento.js'
import saudeRouter from './routes/saude.js'
import segurancaRouter from './routes/seguranca.js'
import desempenhoRouter from './routes/desempenho.js'
import culturaRouter from './routes/cultura.js'
import jornadaRouter from './routes/jornada.js'
import { configDoRastreio, consultarRastreio, desafioDoRastreio } from './routes/rastreio.js'
import { apagarArquivo, conferirLinkDoArquivo, lerPesquisa, receberArquivo, responderPesquisa } from './routes/pesquisa.js'
import { LIMITES } from '../src/domain/formularioEquipe.js'
import almoxarifeRouter, { notificacoesDiarias } from './almoxarife/index.js'
import cargaRouter, { cargaJunto } from './carga.js'
import { receberAvisosDoTeams } from './respostasTeams.js'
import { logger } from './logger.js'
import { historicoDoPedido } from './atividade.js'
import { donoDoToken, exige, exigeSessao, meuCargo, PRODUCAO, tokenAssinado, tokenDo } from './sessao.js'

/**
 * A API — so as rotas, sem servidor nenhum em volta.
 *
 * A separacao existe por causa da hospedagem. Na maquina local um
 * processo fica ouvindo a porta 3001 e atende tudo; na Vercel nao ha
 * processo nenhum parado esperando — cada chamada acorda uma funcao,
 * que recebe o pedido pronto e devolve a resposta.
 *
 * Os dois caminhos montam ESTE mesmo `app`:
 *
 *   server/index.js -> da um listen nele (desenvolvimento);
 *   api/index.js    -> entrega ele para a Vercel (producao).
 *
 * Como as rotas sao as mesmas, o que funciona num funciona no outro —
 * e nao ha uma "versao de producao" do comportamento para ninguem
 * descobrir quebrada depois do deploy.
 */

const app = express()

/* compara em tempo constante: o tempo da resposta nao conta quantos
   caracteres do segredo ja estavam certos */
function segredoConfere(recebido, segredo) {
  const a = crypto.createHash('sha256').update(String(recebido ?? '')).digest()
  const b = crypto.createHash('sha256').update(`Bearer ${segredo}`).digest()
  return crypto.timingSafeEqual(a, b)
}

/* o "X-Powered-By: Express" so conta a quem procura brecha o que esta
   rodando aqui */
app.disable('x-powered-by')

/* Cabecalhos de seguranca de toda resposta da API:
     nosniff      o navegador nao "adivinha" que um JSON e HTML;
     no-store     resposta com dado da empresa nao fica no cache do
                  navegador nem de proxy no caminho;
     DENY         a API nao abre dentro de moldura de outro site.
   Os da PAGINA (CSP, HSTS...) ficam no vercel.json. */
app.use('/api', (_req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
  })
  next()
})

/* A sessao viaja sozinha no cookie, entao uma gravacao que nasce em outro
   site nao pode ser atendida. O SameSite=Strict ja segura; isto aqui e a
   segunda trava, e vale tambem para o login. Fora do navegador nao ha
   Origin nem cookie da vitima para aproveitar. */
const LEITURAS = new Set(['GET', 'HEAD', 'OPTIONS'])

function origemConfere(req) {
  const origem = req.headers.origin
  if (!origem) return true
  let endereco
  try {
    endereco = new URL(origem)
  } catch {
    return false
  }
  /* na maquina o Vite repassa o pedido e troca o Host */
  if (!PRODUCAO) return ['localhost', '127.0.0.1'].includes(endereco.hostname)
  return [req.headers.host, req.headers['x-forwarded-host']].includes(endereco.host)
}

app.use('/api', (req, res, next) => {
  if (LEITURAS.has(req.method)) return next()
  const site = req.headers['sec-fetch-site']
  if ((site && site !== 'same-origin') || !origemConfere(req)) {
    return res.status(403).json({ erro: 'Pedido recusado: ele não veio do próprio site.' })
  }
  return next()
})

/* As respostas pelo Teams (server/respostasTeams.js): quem chama e o
   Graph, sem sessao nem Origin — por isso a rota fica antes da trava de
   sessao, com corpo pequeno. O aviso traz so ONDE esta a mensagem nova; o
   servidor busca ela com o proprio token e confere o clientState, entao um
   aviso forjado nao grava nada. */
app.post('/api/teams/notificacoes', express.json({ limit: '256kb' }), receberAvisosDoTeams)
/* a imagem do chat da obra no cartao do aviso: quem busca e o Teams, sem
   sessao — so abre com a assinatura (server/chatObra.js) */
app.get('/api/teams/imagem/:id/:assinatura', servirImagemDoChat)

/* O RASTREIO PUBLICO DA OBRA (atualizacao 92, routes/rastreio.js): o
   cliente consulta a jornada da obra pelo numero do processo, sem sessao.
   O "Nao sou um robo" (o reCAPTCHA do Google) e o limite por IP seguram
   quem tentaria adivinhar numeros. */
app.get('/api/rastreio/config', configDoRastreio)
app.get('/api/rastreio/desafio', desafioDoRastreio)
app.post('/api/rastreio', express.json({ limit: '8kb' }), consultarRastreio)

/* O FORMULARIO PUBLICO (atualizacao 67, routes/pesquisa.js): quem responde
   e o cliente, pelo link que recebeu — sem sessao. O token e a chave, o
   corpo e pequeno e ha limite por IP. O link dos formularios da equipe
   (atualizacao 75) e o mesmo: la um questionario comprido cabe em 512kb, e
   o arquivo anexado so e lido depois de o link ser conferido. */
app.get('/api/pesquisa/:token', lerPesquisa)
app.post('/api/pesquisa/:token', express.json({ limit: '512kb' }), responderPesquisa)
app.post(
  '/api/pesquisa/:token/arquivo',
  conferirLinkDoArquivo,
  express.raw({ type: () => true, limit: LIMITES.bytesDoArquivo }),
  receberArquivo,
)
app.delete('/api/pesquisa/:token/arquivo/:arquivo', conferirLinkDoArquivo, apagarArquivo)

/* O login e o "esqueci minha senha" abrem sem sessao: ali o corpo fica
   pequeno, para ninguem fazer o servidor ler 8 MB por tentativa. (O
   parser de baixo ve o corpo ja lido e nao le de novo.) */
app.use('/api/auth', express.json({ limit: '32kb' }))

/* Fora do /api/auth toda gravacao pede sessao: sem cookie assinado, a
   resposta sai antes de o servidor ler o corpo de ate 8 MB */
app.use('/api', (req, res, next) => {
  if (LEITURAS.has(req.method) || req.path.startsWith('/auth') || tokenAssinado(tokenDo(req))) return next()
  return res.status(401).json({ erro: 'Sessão expirada. Entre de novo.', sessao: false })
})

// foto de perfil e logo de cliente viajam como data URL: o limite
// padrao do express (100kb) barraria qualquer imagem de verdade
app.use(express.json({ limit: '8mb' }))

app.get('/api/health', async (_req, res) => {
  try {
    /* a rota e publica: o nome do banco e o estado das tabelas ficam aqui */
    await checarConexao()
    res.json({ ok: true })
  } catch (erro) {
    /* o motivo fica no log: a resposta e publica, e o texto do erro do
       banco conta host, usuario e versao a quem perguntar */
    logger.error('api/health', erro.message)
    res.status(503).json({ ok: false })
  }
})

/* a gravacao que pede (X-Carga: leve) volta com a carga junto — ver
   server/carga.js. Fica antes das rotas para valer em todas elas. */
app.use(cargaJunto)

/* o historico de cada pessoa: toda alteracao feita no site entra, a que a
   rota nao registrou do jeito dela ganha uma linha no fim (server/atividade.js) */
app.use('/api', historicoDoPedido)

app.use('/api/carga', cargaRouter)
app.use('/api/auth', authRouter)
app.use('/api/equipe', equipeRouter)
app.use('/api/dados', dadosRouter)
app.use('/api/roteiro', roteiroRouter)
app.use('/api/bot', botRouter)
app.use('/api/despesas', despesasRouter)
app.use('/api/frotas', frotasRouter)
/* os problemas relatados e as manutencoes dos carros (atualizacao 59) */
app.use('/api/frotas', frotaManutencaoRouter)
/* os notebooks e PCs da empresa (atualizacao 59) */
app.use('/api/equipamentos', equipamentosRouter)
/* a planta do escritorio, dentro do Inventario (atualizacao 65) */
app.use('/api/planta', plantaRouter)
app.use('/api/atividades', atividadesRouter)
app.use('/api/push', pushRouter)
app.use('/api/comercial', comercialRouter)
app.use('/api/presenca', presencaRouter)
app.use('/api/turnos', turnosRouter)
/* a agenda da empresa, o card da aba Panorama (atualizacao 44) */
app.use('/api/agenda', agendaRouter)
/* o aviso geral, o "Enviar aviso" do botao + (atualizacao 46) */
app.use('/api/avisos', avisosRouter)
app.use('/api/sharepoint', sharepointRouter)
/* a folha de ponto, a aba Ponto (atualizacao 51) */
app.use('/api/ponto', pontoRouter)
/* os pedidos de insumos (atualizacao 57) */
app.use('/api/insumos/estoque', estoqueRouter)
app.use('/api/insumos', insumosRouter)
/* as solicitacoes a Excelencia e a Central de Demandas (atualizacao 82) */
app.use('/api/demandas', demandasRouter)
/* os Projetos da Excelencia: os tipos e o % de avanco (atualizacao 88) */
app.use('/api/projetos', projetosRouter)
/* o sino do site e o pop-up de novas notificacoes (atualizacao 60) */
app.use('/api/notificacoes', notificacoesRouter)
/* a Area da qualidade: o acompanhamento dos documentos e o correio (atualizacao 58) */
app.use('/api/qualidade', qualidadeRouter)
/* o que o site manda ao cliente: a apresentacao da 2a etapa e os
   formularios (atualizacao 67) */
app.use('/api/envios', enviosRouter)
/* os questionarios que a equipe monta e responde (atualizacao 75) */
app.use('/api/formularios', formulariosRouter)
/* Seu espaco > Treinamentos (atualizacao 67) */
app.use('/api/treinamentos/trilhas', trilhasRouter)
app.use('/api/treinamentos', treinamentosRouter)
/* Excelência > Eventos e LWN Cast (atualizacao 87) */
app.use('/api/eventos', eventosRouter)
/* o lembrete individual da pagina inicial (14/12) */
app.use('/api/lembretes', lembretesRouter)
/* a aba "Atualizações" da pagina inicial: as tarefas e as notas de quem esta
   logado (28/12) */
app.use('/api/meu-painel', meuPainelRouter)
/* Excelencia > Integracao e Desligamento: as etapas de quem chegou e o POP
   (atualizacao 90) */
app.use('/api/integracao', integracaoRouter)
/* Tecnologia e Seguranca, Avaliacao de Desempenho e Desenvolvimento e Cultura
   (atualizacao 93) */
app.use('/api/licencas', licencasRouter)
app.use('/api/chamados', chamadosRouter)
app.use('/api/excelencia', excelenciaRouter)
app.use('/api/desenvolvimento', desenvolvimentoRouter)
app.use('/api/seguranca', segurancaRouter)
/* o backup do banco (atualizacao 96) */
app.use('/api/saude', saudeRouter)
app.use('/api/desempenho', desempenhoRouter)
app.use('/api/cultura', culturaRouter)
/* a Jornada do Cliente (atualizacao 92) */
app.use('/api/jornada', jornadaRouter)

/* O ALMOXARIFE (o antigo lwncontrol, server/almoxarife). Os avisos do dia
   (ultimo dia da obra, certificado vencendo) nao tem clique que os
   dispare: quem chama e o cron da Vercel (vercel.json), uma vez por dia,
   com o CRON_SECRET no cabecalho — ou alguem do acesso total, a mao.
   O resto e do colaborador logado com a aba Almoxarife. */
app.get('/api/almox/notificacoes/diarias', async (req, res, next) => {
  const segredo = process.env.CRON_SECRET
  if (segredo && segredoConfere(req.headers.authorization, segredo)) return notificacoesDiarias(req, res)
  try {
    const dono = await donoDoToken(tokenDo(req))
    if (dono && (await meuCargo(dono.sub)).acessoTotal) return notificacoesDiarias(req, res)
  } catch (erro) {
    return next(erro)
  }
  return res.status(401).json({ erro: 'Sem permissão.' })
})
app.use('/api/almox', exigeSessao, exige('ver_almoxarife'), almoxarifeRouter)

app.use((erro, req, res, _next) => {
  /* imagem grande demais chegava aqui como 500 sem explicacao, e a tela
     so dizia "nao foi possivel". Agora o recado diz o que houve. */
  if (erro.type === 'entity.too.large') {
    return res.status(413).json({
      erro: req.path.startsWith('/api/auth')
        ? 'O pedido veio grande demais.'
        : req.path.endsWith('/arquivo')
          ? 'O arquivo passa de 10 MB.'
          : 'A imagem é grande demais para ser salva. Escolha uma menor.',
    })
  }
  if (erro.type === 'entity.parse.failed') {
    return res.status(400).json({ erro: 'O conteúdo enviado veio corrompido.' })
  }
  logger.error('api', erro.message, { type: erro.type })
  return res.status(500).json({ erro: 'Erro interno no servidor.' })
})

export default app
