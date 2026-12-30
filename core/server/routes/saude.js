import crypto from 'node:crypto'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { Router } from 'express'
import { query } from '../db.js'
import { cargoPode, exige, exigeSessao, meuCargo } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { nomeDe } from '../avisosSetor.js'
import { sharepointConfigurado } from '../sharepoint.js'
import { chaveDeRecuperacao, comecarBackup, emAndamento } from '../backup.js'
import { anotarErro, resolverErros } from '../erros.js'
import { Recusa, idDaRota, lerTexto, rota } from '../rota.js'
import { proximaSexta } from '../../src/domain/saudeDoSite.js'

/* ============================================================
   /api/saude — Tecnologia e Segurança > Saúde do Site (atualizacoes 96 e 97)

     GET    /                       { erros, versao, backup, pode }
                                    (`ver_exc_saude_do_site`)
     POST   /erro                   { tela, mensagem, detalhe }: o navegador
                                    conta o que quebrou (qualquer logado)
     POST   /erros/:id/resolvido    (`erros_resolver`)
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
const RESOLVER = 'erros_resolver'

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

/* a versao que este processo esta rodando: nao muda ate ele reiniciar */
const RAIZ = fileURLToPath(new URL('../../../', import.meta.url))
let lendoVersao = null
const versaoNoAr = () =>
  (lendoVersao ??= promisify(execFile)('git', ['log', '-1', '--format=%h%n%cI%n%s'], { cwd: RAIZ, timeout: 10_000 })
    .then(({ stdout }) => {
      const [codigo, data, titulo] = stdout.trim().split('\n')
      return { codigo, data, titulo }
    })
    .catch(() => null))

async function lerErros() {
  try {
    const { rows } = await query(
      `SELECT e.*, u.name AS pessoa FROM erro_site e LEFT JOIN usuario u ON u.id = e.pessoa_id
        WHERE e.resolvido_em IS NULL ORDER BY e.ultima_em DESC LIMIT 100`,
    )
    return rows.map((l) => ({
      id: String(l.id),
      origem: l.origem,
      onde: l.onde,
      mensagem: l.mensagem,
      detalhe: l.detalhe,
      vezes: l.vezes,
      primeira: l.primeira_em,
      ultima: l.ultima_em,
      pessoa: l.pessoa,
      navegador: l.navegador,
    }))
  } catch (erro) {
    /* a 97 ainda nao entrou: o backup aparece assim mesmo */
    if (erro.code === '42P01') return []
    throw erro
  }
}

router.get(
  '/',
  exigeSessao,
  exige(VER),
  rota('saude/ler', async (req, res) => {
    const cargo = await meuCargo(req.dono.sub)
    const [erros, versao, backup] = await Promise.all([lerErros(), versaoNoAr(), lerBackup()])
    return res.json({
      erros,
      versao,
      backup,
      pode: { backup: cargoPode(cargo, FAZER), chave: cargoPode(cargo, CHAVE), resolver: cargoPode(cargo, RESOLVER) },
    })
  }),
)

/* cada pessoa manda ate tantos por janela: uma tela em laco nao enche a lista */
const POR_JANELA = 20
const JANELA = 10 * 60_000
let mandados = new Map()
let desde = Date.now()
function passou(pessoaId) {
  if (Date.now() - desde > JANELA) {
    mandados = new Map()
    desde = Date.now()
  }
  const n = (mandados.get(pessoaId) ?? 0) + 1
  mandados.set(pessoaId, n)
  return n > POR_JANELA
}

/** "Chrome no Windows": o que ajuda a repetir o erro, sem guardar o user agent inteiro. */
function navegadorDe(agente) {
  const t = String(agente ?? '')
  const nome = [['Edg/', 'Edge'], ['OPR/', 'Opera'], ['Firefox/', 'Firefox'], ['Chrome/', 'Chrome'], ['Safari/', 'Safari']].find(([m]) => t.includes(m))
  const onde = [['Android', 'Android'], ['iPhone', 'iPhone'], ['iPad', 'iPad'], ['Windows', 'Windows'], ['Mac OS', 'Mac'], ['Linux', 'Linux']].find(([m]) => t.includes(m))
  return [nome?.[1], onde?.[1]].filter(Boolean).join(' no ') || null
}

router.post(
  '/erro',
  exigeSessao,
  rota('saude/erro', async (req, res) => {
    if (!passou(String(req.dono.sub))) {
      const corta = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '')
      const mensagem = lerTexto(corta(req.body?.mensagem, 500), 'Erro', 500, { obrigatorio: true })
      anotarErro({
        origem: 'tela',
        onde: corta(req.body?.tela, 200),
        mensagem,
        detalhe: corta(req.body?.detalhe, 6000),
        pessoaId: req.dono.sub,
        navegador: navegadorDe(req.headers['user-agent']),
      })
    }
    return res.status(204).end()
  }),
)

router.post(
  '/erros/:id/resolvido',
  exigeSessao,
  exige(RESOLVER),
  rota('saude/resolver', async (req, res) => {
    const id = idDaRota(req)
    const { rows } = await query('SELECT onde FROM erro_site WHERE id = $1', [id])
    if (!rows[0]) throw new Recusa(404, 'Este erro não está mais na lista.')
    if (await resolverErros([id], req.dono.sub)) {
      await registrarAtividade(req, {
        acao: 'erro.resolvido',
        categoria: 'saude',
        entidade: ['erro_site', id],
        descricao: `Erro do site marcado como resolvido: ${rows[0].onde}`,
      })
    }
    return res.json({ erros: await lerErros() })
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
