import { Router } from 'express'
import { bancoNaNuvem } from '../db.js'
import { cargoPode, exige, exigeSessao, meuCargo } from '../sessao.js'
import { ligarCodigo, situacaoDoCodigo } from '../aparelho.js'
import { registrarAtividade } from '../atividade.js'
import { chaveDoRecaptcha } from '../recaptcha.js'
import { sharepointConfigurado } from '../sharepoint.js'
import { temEmail } from '../email.js'
import { configurado as temOutlook } from '../outlook.js'
import { Recusa, rota } from '../rota.js'

/* GET /api/seguranca — o que da Segurança Digital depende de configuracao do
   servidor, e se esta ligado agora: so sim ou nao, nunca a chave. As outras
   protecoes estao no codigo e valem sempre (src/domain/segurancaDigital.js).

   PUT /api/seguranca/codigo { ligado } — o codigo em aparelho novo
   (server/aparelho.js), a unica que se liga e desliga pela tela. */
const router = Router()
const VER = 'ver_exc_seguranca_digital'
const LIGAR = 'login_codigo_ligar'

router.get(
  '/',
  exigeSessao,
  exige(VER),
  rota('seguranca/ler', async (req, res) => {
    const [recaptcha, codigo, cargo] = await Promise.all([
      chaveDoRecaptcha().then(Boolean),
      situacaoDoCodigo(),
      meuCargo(req.dono.sub),
    ])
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
        /* sem e-mail no servidor o codigo nao sai */
        codigoEntrada: codigo.ligado && Boolean(temEmail()),
      },
      codigo: { ...codigo, pode: cargoPode(cargo, LIGAR) },
    })
  }),
)

router.put(
  '/codigo',
  exigeSessao,
  exige(LIGAR),
  rota('seguranca/codigo', async (req, res) => {
    const ligado = req.body?.ligado
    if (typeof ligado !== 'boolean') throw new Recusa(400, 'Diga se é para ligar ou desligar.')
    await ligarCodigo(ligado)
    await registrarAtividade(req, {
      acao: ligado ? 'seguranca.codigo_ligado' : 'seguranca.codigo_desligado',
      categoria: 'seguranca',
      entidade: ['configuracao', 'login_codigo'],
      descricao: `Código em aparelho novo ${ligado ? 'ligado' : 'desligado'}`,
    })
    return res.json({ ligado, valendo: ligado && Boolean(temEmail()) })
  }),
)

export default router
