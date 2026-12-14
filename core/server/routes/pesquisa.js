import { query } from '../db.js'
import { comAsEspecificas } from '../sessao.js'
import { logger } from '../logger.js'
import { anotar, estourou, ipDe } from '../limite.js'
import { avisar } from '../notificacoes.js'
import { CHECK_DO_TIPO, FORMULARIOS, lerEnvios, marcarManual, SETOR_EXCELENCIA } from '../envioCliente.js'
import { FORMULARIOS as CABECALHOS, lerResposta } from '../../src/domain/formularios.js'

/* ============================================================
   /api/pesquisa/:token — o FORMULARIO PUBLICO (atualizacao 67)

     GET   { tipo, titulo, subtitulo, empresa, respondido }
     POST  a resposta (src/domain/formularios.js, lerResposta)

   Sem sessao: quem abre e o cliente, pelo link que recebeu. O token
   (32 caracteres aleatorios) e a unica chave — o resto do envio (quem
   mandou, por onde, o contato) nao sai daqui. As duas rotas ficam ANTES
   da trava de sessao (server/app.js), com o corpo pequeno e um limite por
   IP para ninguem sair testando tokens.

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

async function barrado(req, res) {
  const chave = `pesquisa:ip:${ipDe(req) ?? 'sem-ip'}`
  if (await estourou([{ chave, ...TENTATIVAS }])) {
    res.status(429).json({ erro: 'Muitas tentativas. Espere alguns minutos e tente de novo.' })
    return true
  }
  await anotar(chave)
  return false
}

const naoAchou = (res) =>
  res.status(404).json({ erro: 'Este link não existe ou foi cancelado. Peça um novo à LWN Team Análise.' })

export async function lerPesquisa(req, res) {
  try {
    if (await barrado(req, res)) return
    const envio = await acharFormulario(req.params.token)
    if (!envio) return naoAchou(res)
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
    if (await barrado(req, res)) return
    const envio = await acharFormulario(req.params.token)
    if (!envio) return naoAchou(res)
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
    if (envio.obraId && CHECK_DO_TIPO[envio.tipo] && envio.situacao === 'pendente') await marcarManual(envio.id, null)

    /* quem ve as respostas fica sabendo (o sino e o celular): a Excelencia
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
    await avisar(
      ids,
      {
        tipo: 'resposta_cliente',
        chave: `resposta:${envio.id}`,
        titulo: `Nova resposta de ${envio.clienteNome}`,
        corpo: `${CABECALHOS[envio.tipo].nome}${envio.obraProposta ? ` (${envio.obraProposta})` : ''}: nota ${lida.nota}.`,
        url: `/core/app/avaliacoes?resposta=${envio.id}`,
        detalhes: { envioId: envio.id },
      },
    )
    return res.json({ ok: true })
  } catch (erro) {
    logger.error('pesquisa/responder', erro.message)
    return res.status(500).json({ erro: 'Não foi possível gravar a resposta agora. Tente de novo.' })
  }
}
