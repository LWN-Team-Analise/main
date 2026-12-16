import crypto from 'node:crypto'
import { Router } from 'express'
import { query } from '../db.js'
import { exigeSessao, meuCargo, tratar } from '../sessao.js'
import { logger } from '../logger.js'
import { registrarAtividade } from '../atividade.js'
import { TIPO_LINK } from '../../src/domain/anexos.js'
import {
  PASTA_ANEXOS,
  PASTA_REEMBOLSO,
  PLANILHA_REEMBOLSO,
  bytesDoDataUrl,
  guardarAnexoDaObra,
  nomeDaPastaDaObra,
  sharepointConfigurado,
} from '../sharepoint.js'
import { acertarTodas, registrarAnexoNoSharePoint } from '../acessoSharePoint.js'
import { atualizarPlanilhaNoSharePoint } from './despesas.js'

/* ============================================================
   /api/sharepoint — os arquivos do sistema no SharePoint
   (server/sharepoint.js)

     GET    /               { configurado, anexosNoBanco, pastas }
     POST   /anexos         leva para o SharePoint os anexos de obra que
                            ainda estao no banco (os de antes), e cada um
                            vira o link do arquivo (so acesso total)
     POST   /reembolso      grava agora a planilha do reembolso (so acesso
                            total) — ela ja se atualiza sozinha a cada envio
     POST   /acessos        acerta agora quem ve as pastas das obras e as
                            propostas tecnicas (so acesso total; ate 9 min
                            por vez, 45 s na Vercel; devolve quantas obras
                            restam)
     GET    /acessos/cron   o mesmo, pelo cron da Vercel (CRON_SECRET)
   ============================================================ */

const router = Router()

/* mover arquivos e regravar a planilha e decisao da diretoria */
async function soAcessoTotal(req, res, next) {
  const meu = await meuCargo(req.dono.sub).catch(() => null)
  if (!meu?.acessoTotal) return res.status(403).json({ erro: 'Só quem tem acesso total mexe nos arquivos do SharePoint.' })
  return next()
}

/* os anexos de obra que ainda sao arquivo no banco (o link nao conta) */
const noBanco = (t = '') => `${t}tipo IS DISTINCT FROM $1 AND ${t}conteudo LIKE 'data:%'`

router.get('/', exigeSessao, async (_req, res) => {
  try {
    const { rows } = await query(`SELECT count(*)::int AS n FROM obra_anexo WHERE ${noBanco()}`, [TIPO_LINK])
    return res.json({
      configurado: sharepointConfigurado(),
      anexosNoBanco: rows[0].n,
      pastas: { anexos: PASTA_ANEXOS, reembolso: `${PASTA_REEMBOLSO} / ${PLANILHA_REEMBOLSO}` },
    })
  } catch (e) {
    return tratar(e, res, 'sharepoint/estado')
  }
})

/* poucos por vez: cada um sobe inteiro, e a Vercel corta a chamada em 60s */
const POR_VEZ = 15

router.post('/anexos', exigeSessao, soAcessoTotal, async (req, res) => {
  if (!sharepointConfigurado()) return res.status(503).json({ erro: 'O SharePoint ainda não foi configurado no servidor.' })
  try {
    const { rows } = await query(
      `SELECT a.id, a.obra_id, a.nome, a.tipo, a.conteudo, o.criado_em, o.proposta, c.nome AS cliente
         FROM obra_anexo a
         JOIN obra o      ON o.id = a.obra_id
         LEFT JOIN cliente c ON c.id = o.cliente_id
        WHERE ${noBanco('a.')}
        ORDER BY a.id
        LIMIT ${POR_VEZ}`,
      [TIPO_LINK],
    )
    let movidos = 0
    const falhas = []
    for (const a of rows) {
      const arquivo = bytesDoDataUrl(a.conteudo)
      if (!arquivo) continue
      try {
        const salvo = await guardarAnexoDaObra({
          obraNome: nomeDaPastaDaObra(a.cliente, a.proposta, a.obra_id),
          obraCriadaEm: a.criado_em,
          nome: a.nome,
          tipo: a.tipo || arquivo.tipo,
          bytes: arquivo.bytes,
        })
        await query('UPDATE obra_anexo SET tipo = $2, conteudo = $3, tamanho = $4 WHERE id = $1', [
          a.id,
          TIPO_LINK,
          salvo.webUrl,
          salvo.tamanho,
        ])
        /* o acesso a pasta vem no proximo acerto (cron ou /acessos) */
        await registrarAnexoNoSharePoint(a.obra_id, { ...salvo, nomeNoBanco: a.nome })
        movidos += 1
      } catch (erro) {
        logger.error('sharepoint/mover', `anexo ${a.id}: ${erro.message}`)
        falhas.push(`${a.nome}: ${erro.message}`)
      }
    }
    if (movidos > 0) {
      await registrarAtividade(req, {
        acao: 'anexo.sharepoint',
        categoria: 'documento',
        entidade: ['sharepoint', 'anexos'],
        descricao: 'Anexos de obra levados para o SharePoint',
        detalhes: { arquivo: `${movidos} arquivo(s)` },
      })
    }
    const { rows: resto } = await query(`SELECT count(*)::int AS n FROM obra_anexo WHERE ${noBanco()}`, [TIPO_LINK])
    return res.json({ movidos, falhas, restam: resto[0].n })
  } catch (e) {
    return tratar(e, res, 'sharepoint/anexos')
  }
})

router.post('/reembolso', exigeSessao, soAcessoTotal, async (_req, res) => {
  if (!sharepointConfigurado()) return res.status(503).json({ erro: 'O SharePoint ainda não foi configurado no servidor.' })
  const url = await atualizarPlanilhaNoSharePoint()
  if (!url) return res.status(502).json({ erro: 'Não foi possível gravar a planilha no SharePoint. Tente de novo em instantes.' })
  return res.json({ url })
})

/* ------------------------------------------------------------
   Quem ve as pastas das obras e as propostas tecnicas
   (server/acessoSharePoint.js, atualizacao 64)

   O anexo que sobe ja acerta a pasta da obra. Isto e o resto: quem entrou
   e quem saiu da equipe e as pastas de antes da atualizacao. A Vercel corta
   em 60 s e, no NAS, a tarefa do dia espera 10 minutos (server/tarefas.js):
   cada chamada anda o que cabe e diz quantas obras restam (o cron continua
   no dia seguinte; o npm run sharepoint:acessos faz tudo de uma vez).
   ------------------------------------------------------------ */
const PRAZO_DOS_ACESSOS = (process.env.VERCEL ? 45 : 9 * 60) * 1000

async function responderAcessos(res) {
  if (!sharepointConfigurado()) return res.status(503).json({ erro: 'O SharePoint ainda não foi configurado no servidor.' })
  try {
    const resumo = await acertarTodas({ prazo: PRAZO_DOS_ACESSOS })
    if (resumo.semAtualizacao) {
      return res.status(503).json({ erro: 'Falta rodar a atualização 64 no banco (npm run db:atualizar).' })
    }
    return res.json(resumo)
  } catch (e) {
    return tratar(e, res, 'sharepoint/acessos')
  }
}

router.post('/acessos', exigeSessao, soAcessoTotal, (_req, res) => responderAcessos(res))

router.get('/acessos/cron', (req, res) => {
  if (!cronConfere(req.headers.authorization)) return res.status(401).json({ erro: 'Sem permissão.' })
  return responderAcessos(res)
})

/* o cron da Vercel manda o CRON_SECRET no cabecalho */
function cronConfere(cabecalho) {
  const segredo = process.env.CRON_SECRET
  if (!segredo) return false
  const a = crypto.createHash('sha256').update(String(cabecalho ?? '')).digest()
  const b = crypto.createHash('sha256').update(`Bearer ${segredo}`).digest()
  return crypto.timingSafeEqual(a, b)
}

export default router
