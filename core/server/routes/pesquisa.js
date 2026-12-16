import { query } from '../db.js'
import { comAsEspecificas } from '../sessao.js'
import { logger } from '../logger.js'
import { anotar, estourou, ipDe } from '../limite.js'
import { avisarPessoas, linkDoSite } from '../avisosSetor.js'
import { FORMULARIOS, lerEnvios, marcarManual, SETOR_EXCELENCIA } from '../envioCliente.js'
import {
  abrirFormulario,
  envioPorToken,
  guardarArquivoDaResposta,
  perguntaDeArquivo,
  responderFormulario,
  tirarArquivoDaResposta,
} from '../formularioEquipe.js'
import { FORMULARIOS as CABECALHOS, lerResposta } from '../../src/domain/formularios.js'

/* ============================================================
   /api/pesquisa/:token — o FORMULARIO PUBLICO (atualizacao 67)

     GET   { tipo, titulo, subtitulo, empresa, respondido }
     POST  a resposta (src/domain/formularios.js, lerResposta)

   Sem sessao: quem abre e o cliente, pelo link que recebeu. O token
   (32 caracteres aleatorios) e a unica chave — o resto do envio (quem
   mandou, por onde, o contato) nao sai daqui. As rotas ficam ANTES da
   trava de sessao (server/app.js), com o corpo pequeno e dois limites: por
   IP para ninguem sair testando tokens, e por link para o que existe (a
   equipe toda responde do mesmo IP, o do escritorio).

   O mesmo endereco serve aos formularios da EQUIPE (atualizacao 75,
   server/formularioEquipe.js): o token que nao e de cliente e procurado la.

     GET    { tipo: 'equipe', titulo, perguntas, ... }
     POST   { respostas, segundos }
     POST   /arquivo?pergunta=  os bytes; o nome no cabecalho X-Nome-Arquivo
     DELETE /arquivo/:arquivo   o que a pessoa tirou antes de enviar

   Uma resposta por link: respondido, o link EXPIRA — a pagina so diz
   que ja foi respondido, sem a empresa nem as respostas.
   ============================================================ */

const TOKEN = /^[A-Za-z0-9_-]{20,64}$/
const TENTATIVAS = { maximo: 60, minutos: 10 }

async function acharFormulario(token) {
  if (!TOKEN.test(String(token ?? ''))) return null
  const [envio] = await lerEnvios({ token }, 1)
  return envio && FORMULARIOS.includes(envio.tipo) ? envio : null
}

/**
 * O dono do link: { cliente } ou { equipe } (o envio de cada um). Sem dono,
 * ou com tentativas demais, responde aqui mesmo e devolve null.
 */
async function quemE(req, res) {
  const { token } = req.params
  const doIp = `pesquisa:ip:${ipDe(req) ?? 'sem-ip'}`
  const doLink = TOKEN.test(String(token)) ? `pesquisa:link:${token}` : null
  if (await estourou([{ chave: doIp, ...TENTATIVAS }, { chave: doLink, ...TENTATIVAS }])) {
    res.status(429).json({ erro: 'Muitas tentativas. Espere alguns minutos e tente de novo.' })
    return null
  }
  const cliente = await acharFormulario(token)
  const equipe = cliente || !doLink ? null : await envioPorToken(token)
  await anotar(cliente || equipe ? doLink : doIp)
  if (cliente || equipe) return { cliente, equipe }
  res.status(404).json({ erro: 'Este link não existe ou foi cancelado. Peça um novo à LWN Team Análise.' })
  return null
}

export async function lerPesquisa(req, res) {
  try {
    const dono = await quemE(req, res)
    if (!dono) return undefined
    if (dono.equipe) return res.json(await abrirFormulario(dono.equipe))
    const envio = dono.cliente
    /* a primeira vez que o link abre (a tela de Avaliacoes mostra) */
    if (!envio.abertoEm) {
      await query('UPDATE envio_cliente SET aberto_em = now() WHERE id = $1 AND aberto_em IS NULL', [envio.id])
    }
    /* respondido, o link expira: so o aviso volta — nem a empresa, nem as
       respostas (elas ficam no Atmosfera, para quem tem
       ver_respostas_cliente) */
    if (envio.respondidoEm) return res.json({ tipo: envio.tipo, ...CABECALHOS[envio.tipo], respondido: true })
    return res.json({
      tipo: envio.tipo,
      ...CABECALHOS[envio.tipo],
      empresa: envio.clienteNome,
      respondido: false,
    })
  } catch (erro) {
    logger.error('pesquisa/ler', erro.message)
    return res.status(500).json({ erro: 'Não foi possível abrir o formulário agora. Tente de novo.' })
  }
}

export async function responderPesquisa(req, res) {
  try {
    const dono = await quemE(req, res)
    if (!dono) return undefined
    if (dono.equipe) {
      await responderFormulario(dono.equipe, req.body)
      return res.json({ ok: true })
    }
    const envio = dono.cliente
    if (envio.respondidoEm) return res.status(409).json({ erro: 'Este formulário já foi respondido. Obrigado!' })

    const lida = lerResposta(envio.tipo, req.body)
    if (lida.erro) return res.status(400).json({ erro: lida.erro, campo: lida.campo })

    const { rowCount } = await query(
      `UPDATE envio_cliente SET respostas = $2, nota = $3, respondido_em = now()
        WHERE id = $1 AND respondido_em IS NULL`,
      [envio.id, JSON.stringify(lida.respostas), lida.nota],
    )
    if (rowCount === 0) return res.status(409).json({ erro: 'Este formulário já foi respondido. Obrigado!' })

    /* o formulario da obra respondido sem ter passado pelo envio (o link
       copiado da tela): o check marca agora, ja verde */
    if (envio.obraId && envio.situacao === 'pendente') await marcarManual(envio.id, null)

    /* quem ve as respostas fica sabendo: a Excelencia
       e quem tem ver_respostas_cliente (no setor ou como permissao
       especifica). Some do sino quando alguem abre a resposta em Avaliacoes */
    const { rows } = await query(
      `SELECT u.id FROM usuario u JOIN cargo c ON c.id = u.cargo_id
        WHERE coalesce(u.ativo, true) AND (c.chave = $1 OR $2 = ANY (c.permissoes))`,
      [SETOR_EXCELENCIA, 'ver_respostas_cliente'],
    )
    /* mais as especificas, menos as tiradas (atualizacoes 63 e 74) */
    const ids = await comAsEspecificas(
      rows.map((l) => l.id),
      'ver_respostas_cliente',
    ).catch(() => rows.map((l) => String(l.id)))
    const titulo = `Nova resposta de ${envio.clienteNome}`
    const corpo = `${CABECALHOS[envio.tipo].nome}${envio.obraProposta ? ` (${envio.obraProposta})` : ''}: nota ${lida.nota}.`
    const url = `/core/app/avaliacoes?resposta=${envio.id}`
    await avisarPessoas('aviso_cliente_respondeu', ids, {
      sino: { tipo: 'resposta_cliente', chave: `resposta:${envio.id}`, titulo, corpo, url, detalhes: { envioId: envio.id } },
      mensagem: { titulo, linhas: [corpo], link: linkDoSite(url), rotuloLink: 'Ver a resposta' },
    })
    return res.json({ ok: true })
  } catch (erro) {
    if (erro.status) return res.status(erro.status).json({ erro: erro.message, campo: erro.campo })
    logger.error('pesquisa/responder', erro.message)
    return res.status(500).json({ erro: 'Não foi possível gravar a resposta agora. Tente de novo.' })
  }
}

/* ---------------- o arquivo da resposta (formularios da equipe) ---------------- */

/** Confere o link ANTES de o servidor ler os bytes do arquivo. */
export async function conferirLinkDoArquivo(req, res, next) {
  try {
    const dono = await quemE(req, res)
    if (!dono) return undefined
    const { equipe } = dono
    if (!equipe || equipe.respondido_em || equipe.formulario.encerradoEm) {
      return res.status(409).json({ erro: 'Este formulário não recebe mais arquivos.' })
    }
    req.envio = equipe
    return next()
  } catch (erro) {
    logger.error('pesquisa/arquivo', erro.message)
    return res.status(500).json({ erro: 'Não foi possível enviar o arquivo agora. Tente de novo.' })
  }
}

function nomeDoArquivo(req) {
  try {
    return decodeURIComponent(String(req.headers['x-nome-arquivo'] ?? ''))
  } catch {
    return ''
  }
}

export async function receberArquivo(req, res) {
  try {
    const pergunta = perguntaDeArquivo(req.envio, req.query.pergunta)
    if (!pergunta) return res.status(400).json({ erro: 'Esta pergunta não recebe arquivo.' })
    return res.json({ arquivo: await guardarArquivoDaResposta(req.envio, pergunta, nomeDoArquivo(req), req.body) })
  } catch (erro) {
    if (erro.status && erro.message && erro.status < 500) return res.status(erro.status).json({ erro: erro.message })
    logger.error('pesquisa/arquivo', erro.message)
    return res.status(503).json({ erro: 'Não foi possível guardar o arquivo agora. Tente de novo.' })
  }
}

export async function apagarArquivo(req, res) {
  try {
    await tirarArquivoDaResposta(req.envio, req.params.arquivo)
    return res.json({ ok: true })
  } catch (erro) {
    logger.error('pesquisa/arquivo', erro.message)
    return res.status(500).json({ erro: 'Não foi possível tirar o arquivo agora.' })
  }
}
