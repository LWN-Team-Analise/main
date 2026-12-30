import crypto from 'node:crypto'
import { Router } from 'express'
import { query } from '../db.js'
import { cargoPode, exige, exigeSessao, meuCargo } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { nomeDe } from '../avisosSetor.js'
import { sharepointConfigurado } from '../sharepoint.js'
import { chaveDeRecuperacao, comecarBackup, emAndamento } from '../backup.js'
import { Recusa, rota } from '../rota.js'
import { proximaSexta } from '../../src/domain/saudeDoSite.js'

/* ============================================================
   /api/saude — Tecnologia e Segurança > Saúde do Site (atualizacao 96)

     GET    /                       { backup, pode } (`ver_exc_saude_do_site`)
     POST   /backup                 "Fazer backup agora" (`backup_fazer`):
                                    responde na hora, e a tela acompanha
     POST   /backup/chave           { chave }: a chave de recuperacao
                                    (`backup_chave`); anota quem viu
     POST   /backup/chave/guardada  a pessoa ja guardou a chave fora daqui
     GET    /backup/cron            o de toda sexta (CRON_SECRET)
   ============================================================ */

const router = Router()
const VER = 'ver_exc_saude_do_site'
const FAZER = 'backup_fazer'
const CHAVE = 'backup_chave'

const paraBackup = (l) => {
  /* "fazendo" sem ninguem fazendo: o servidor desligou no meio */
  const parou = l.situacao === 'fazendo' && !emAndamento()
  return {
    id: String(l.id),
    inicio: l.inicio,
    situacao: parou ? 'falhou' : l.situacao,
    origem: l.origem,
    por: l.por ?? null,
    tamanho: l.tamanho === null ? null : Number(l.tamanho),
    chave: l.chave,
    noServidor: l.no_servidor,
    url: l.url,
    erro: parou ? 'O servidor desligou no meio.' : l.erro,
  }
}

async function lerBackup() {
  const [{ rows }, { rows: chaves }] = await Promise.all([
    query(
      `SELECT b.*, coalesce(u.name, b.feito_por_nome) AS por FROM backup_site b LEFT JOIN usuario u ON u.id = b.feito_por
        ORDER BY b.id DESC LIMIT 30`,
    ),
    query(
      `SELECT k.impressao, k.guardada_em, u.name AS por FROM backup_chave k LEFT JOIN usuario u ON u.id = k.guardada_por
        ORDER BY k.id DESC LIMIT 1`,
    ),
  ])
  return {
    lista: rows.map(paraBackup),
    proximo: proximaSexta(),
    fazendo: emAndamento(),
    sharepoint: sharepointConfigurado(),
    chave: chaves[0] ? { impressao: chaves[0].impressao, guardadaEm: chaves[0].guardada_em, guardadaPor: chaves[0].por } : null,
  }
}

router.get(
  '/',
  exigeSessao,
  exige(VER),
  rota('saude/ler', async (req, res) => {
    const cargo = await meuCargo(req.dono.sub)
    return res.json({ backup: await lerBackup(), pode: { backup: cargoPode(cargo, FAZER), chave: cargoPode(cargo, CHAVE) } })
  }),
)

router.post(
  '/backup',
  exigeSessao,
  exige(FAZER),
  rota('saude/backup', async (req, res) => {
    const backup = await comecarBackup({ origem: 'manual', usuarioId: req.dono.sub, nome: await nomeDe(req.dono.sub) })
    if (!backup) throw new Recusa(409, 'Já tem um backup sendo feito. Espere ele terminar.')
    await registrarAtividade(req, {
      acao: 'backup.feito',
      categoria: 'saude',
      entidade: ['backup', backup.id],
      descricao: 'Backup do site pedido',
    })
    return res.status(202).json({ backup: await lerBackup() })
  }),
)

router.post(
  '/backup/chave',
  exigeSessao,
  exige(CHAVE),
  rota('saude/chave', async (req, res) => {
    const { id, chave, impressao } = await chaveDeRecuperacao()
    await registrarAtividade(req, {
      acao: 'backup.chave_vista',
      categoria: 'saude',
      entidade: ['backup_chave', id],
      descricao: 'Chave de recuperação do backup vista',
    })
    return res.json({ chave, impressao })
  }),
)

router.post(
  '/backup/chave/guardada',
  exigeSessao,
  exige(CHAVE),
  rota('saude/chave-guardada', async (req, res) => {
    const { id } = await chaveDeRecuperacao()
    await query('UPDATE backup_chave SET guardada_em = now(), guardada_por = $2 WHERE id = $1', [id, req.dono.sub])
    await registrarAtividade(req, {
      acao: 'backup.chave_guardada',
      categoria: 'saude',
      entidade: ['backup_chave', id],
      descricao: 'Chave de recuperação do backup guardada',
    })
    return res.json({ backup: await lerBackup() })
  }),
)

router.get(
  '/backup/cron',
  rota('saude/backup-cron', async (req, res) => {
    const segredo = process.env.CRON_SECRET
    const resumo = (t) => crypto.createHash('sha256').update(String(t ?? '')).digest()
    if (!segredo || !crypto.timingSafeEqual(resumo(req.headers.authorization), resumo(`Bearer ${segredo}`))) {
      throw new Recusa(401, 'Sem permissão.')
    }
    const backup = await comecarBackup({ origem: 'automatico' })
    if (!backup) return res.json({ ok: true, jaEstavaFazendo: true })
    const ok = await backup.pronto
    return res.status(ok ? 200 : 500).json({ ok })
  }),
)

export default router
