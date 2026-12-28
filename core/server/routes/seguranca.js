import { Router } from 'express'
import { bancoNaNuvem } from '../db.js'
import { exige, exigeSessao } from '../sessao.js'
import { chaveDoRecaptcha } from '../recaptcha.js'
import { sharepointConfigurado } from '../sharepoint.js'
import { temEmail } from '../email.js'
import { configurado as temOutlook } from '../outlook.js'
import { rota } from '../rota.js'

/* GET /api/seguranca — o que da Segurança Digital depende de configuracao do
   servidor, e se esta ligado agora: so sim ou nao, nunca a chave. As outras
   protecoes estao no codigo e valem sempre (src/domain/segurancaDigital.js). */
const router = Router()

router.get(
  '/',
  exigeSessao,
  exige('ver_exc_seguranca_digital'),
  rota('seguranca/ler', async (_req, res) => {
    const recaptcha = Boolean(await chaveDoRecaptcha())
    res.json({
      ligados: {
        recaptcha,
        /* a do rastreio so vale sem a chave do Google (routes/rastreio.js) */
        confirmacaoPropria: !recaptcha,
        vercel: Boolean(process.env.VERCEL),
        bancoNuvem: bancoNaNuvem,
        cloudflare: Boolean(process.env.CABECALHO_DO_IP?.trim()),
        sharepoint: sharepointConfigurado(),
        outlook: Boolean(temOutlook()),
        email: Boolean(temEmail()),
      },
    })
  }),
)

export default router
