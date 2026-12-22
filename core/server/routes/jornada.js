import { Router } from 'express'
import { exige, exigeSessao, tratar } from '../sessao.js'
import { jornadaDaObra, listarJornadas } from '../jornada.js'

/* ============================================================
   /api/jornada — EXCELENCIA > JORNADA DO CLIENTE (atualizacao 92)

   Quem ve a tela (`ver_exc_jornada_do_cliente`):
     GET /      todas as obras, cada uma com o resumo da jornada (a
                situacao, o %, a etapa atual e o numero do processo)
     GET /:id   a jornada inteira de uma obra: as etapas e os eventos,
                os mesmos que o cliente ve no rastreio (/core/rastreio)

   A conta mora em server/jornada.js e src/domain/jornada.js.
   ============================================================ */

const router = Router()
const VER = 'ver_exc_jornada_do_cliente'

router.use(exigeSessao)

router.get('/', exige(VER), async (_req, res) => {
  try {
    res.json({ obras: await listarJornadas() })
  } catch (erro) {
    if (erro.code === '42703') {
      return res.status(503).json({ erro: 'O banco ainda não tem o número do processo (atualização 92 em core/db).' })
    }
    return tratar(erro, res, 'jornada/listar')
  }
})

router.get('/:id', exige(VER), async (req, res) => {
  try {
    if (!/^\d{1,15}$/.test(req.params.id)) return res.status(404).json({ erro: 'Obra não encontrada.' })
    const obra = await jornadaDaObra({ id: req.params.id })
    if (!obra) return res.status(404).json({ erro: 'Obra não encontrada.' })
    return res.json({ obra })
  } catch (erro) {
    return tratar(erro, res, 'jornada/abrir')
  }
})

export default router
