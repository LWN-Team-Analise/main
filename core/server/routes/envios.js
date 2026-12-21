import { Router } from 'express'
import { query } from '../db.js'
import { cargoPode, exige, exigeSessao, meuCargo, tratar } from '../sessao.js'
import { concluir } from '../notificacoes.js'
import { registrarAtividade } from '../atividade.js'
import {
  canalLigado,
  contatosDoCliente,
  criarEnvio,
  despachar,
  lerEnvio,
  lerEnvios,
  marcarManual,
  obraNaoEstaNaAvaliacao,
  pendentesDoCliente,
} from '../envioCliente.js'
import { ENCERRADO, avaliacoesDaObra, formularioPorId } from '../formularioEquipe.js'
import { whatsappDeClientesLigado } from '../whatsapp.js'
import { temEmail } from '../email.js'
import { problemasDoFormulario } from '../../src/domain/formularioEquipe.js'

/* ============================================================
   /api/envios — o que o site manda ao cliente (atualizacao 67,
   server/envioCliente.js)

     GET    /?obra=&cliente=    { envios, canais } — a lista (Avaliacoes >
                                Formularios: `ver_avaliacoes`; a de uma
                                obra: `ver_obras`, e vem junto
                                { colaboradores }, as avaliacoes dela)
     GET    /pendentes?cliente= { pendentes } — os que esperam o cadastro
                                do cliente (o pop-up depois de pôr o nome)
     POST   /                   { tipo, clienteId, obraId?, formularioId? } —
                                gera o link do formulario. A pesquisa
                                automatica da obra e uma so: volta a que ja
                                existe. Os outros (o 'experiencia' e o
                                'formulario', montado no site) podem ser de
                                uma obra na 5a etapa
     POST   /:id/enviar         { contatoId } — manda pelo contato escolhido
     POST   /:id/manual         "nos mesmos entraremos em contato"
     POST   /pendentes/enviar   { ids } — manda os pendentes (o "Sim" do
                                pop-up e o "Enviar agora" da lista)
     POST   /:id/vista          a resposta foi aberta: sai do sino
     DELETE /:id                apaga o envio (o link deixa de abrir)

   Gerar, mandar e apagar e `editar_avaliacoes`; o "Sim" do pop-up do
   cadastro tambem vale para quem edita cliente (`editar_clientes`).
   As RESPOSTAS e a nota so saem para quem tem `ver_respostas_cliente`
   (a Excelencia, atualizacao 69): para os outros elas vem vazias, e o
   envio diz so em que pe esta (respondido ou nao).
   ============================================================ */

const router = Router()

const idValido = (valor) => /^\d{1,15}$/.test(String(valor ?? ''))

function falhou(erro, res, onde) {
  if (erro.code === '42P01' || erro.code === '42703') {
    return res.status(503).json({
      erro: 'O banco ainda não tem os formulários ao cliente (atualizações 67 e 80 em core/db). Rode npm run db:atualizar.',
    })
  }
  if (erro.status === 400) return res.status(400).json({ erro: erro.message })
  return tratar(erro, res, onde)
}

/** Quem ve o que o cliente respondeu (e a nota). */
async function veRespostas(req) {
  return cargoPode(await meuCargo(req.dono.sub), 'ver_respostas_cliente')
}

/** O envio sem as respostas, para quem nao as ve. */
const semRespostas = (envio) => (envio ? { ...envio, respostas: null, nota: null } : envio)

/** O que funciona neste servidor: a tela avisa antes de a pessoa escolher. */
const canais = () => ({ email: temEmail(), whatsapp: whatsappDeClientesLigado() })

router.get('/', exigeSessao, async (req, res) => {
  try {
    const cargo = await meuCargo(req.dono.sub)
    const obraId = idValido(req.query.obra) ? String(req.query.obra) : null
    const clienteId = idValido(req.query.cliente) ? String(req.query.cliente) : null
    const pode = obraId ? cargoPode(cargo, 'ver_obras') || cargoPode(cargo, 'ver_avaliacoes') : cargoPode(cargo, 'ver_avaliacoes')
    if (!pode) return res.status(403).json({ erro: 'Seu setor não tem permissão para ver os formulários.' })
    const envios = await lerEnvios({ obraId, clienteId })
    const ve = cargoPode(cargo, 'ver_respostas_cliente')
    return res.json({
      envios: ve ? envios : envios.map(semRespostas),
      canais: canais(),
      ...(obraId && {
        colaboradores: await avaliacoesDaObra(obraId, { comRespostas: cargoPode(cargo, 'formularios_equipe') }),
      }),
    })
  } catch (erro) {
    return falhou(erro, res, 'envios/listar')
  }
})

async function podeMandarPendentes(req) {
  const cargo = await meuCargo(req.dono.sub)
  return cargoPode(cargo, 'editar_avaliacoes') || cargoPode(cargo, 'editar_clientes')
}

router.get('/pendentes', exigeSessao, async (req, res) => {
  try {
    if (!(await podeMandarPendentes(req))) return res.json({ pendentes: [] })
    if (!idValido(req.query.cliente)) return res.status(400).json({ erro: 'Diga o cliente.' })
    return res.json({ pendentes: await pendentesDoCliente(String(req.query.cliente)) })
  } catch (erro) {
    if (erro.code === '42P01' || erro.code === '42703') return res.json({ pendentes: [] })
    return falhou(erro, res, 'envios/pendentes')
  }
})

router.post('/pendentes/enviar', exigeSessao, async (req, res) => {
  try {
    if (!(await podeMandarPendentes(req))) {
      return res.status(403).json({ erro: 'Seu setor não tem permissão para enviar as mensagens.' })
    }
    const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).filter(idValido).slice(0, 50)
    if (ids.length === 0) return res.status(400).json({ erro: 'Nenhum envio escolhido.' })
    const resultados = []
    const ve = await veRespostas(req)
    for (const id of ids) {
      const envio = await lerEnvio(id)
      if (!envio || envio.respondidoEm || envio.situacao === 'enviado') continue
      const r = await despachar(id, { quem: req.dono.sub })
      resultados.push({
        id: String(id),
        ok: r.ok,
        motivo: r.motivo ?? null,
        pendencia: r.pendencia ?? null,
        envio: ve ? r.envio : semRespostas(r.envio),
      })
    }
    return res.json({ resultados })
  } catch (erro) {
    return falhou(erro, res, 'envios/pendentes-enviar')
  }
})

/** Por que o formulario montado no site nao pode ir ao cliente (ou null). */
async function formularioNaoServe(id) {
  const f = await formularioPorId(id)
  if (!f || f.publico !== 'cliente') return 'Este formulário não existe mais.'
  if (f.encerradoEm) return `${ENCERRADO} Reabra para enviar.`
  return problemasDoFormulario(f)[0]?.texto ?? null
}

router.post('/', exigeSessao, exige('editar_avaliacoes'), async (req, res) => {
  try {
    const tipo = req.body?.tipo
    if (!['experiencia', 'satisfacao', 'formulario'].includes(tipo)) return res.status(400).json({ erro: 'Escolha o formulário.' })
    let formularioId = null
    if (tipo === 'formulario') {
      if (!idValido(req.body?.formularioId)) return res.status(400).json({ erro: 'Escolha o formulário.' })
      formularioId = String(req.body.formularioId)
      const porque = await formularioNaoServe(formularioId)
      if (porque) return res.status(409).json({ erro: porque })
    }
    let clienteId = idValido(req.body?.clienteId) ? String(req.body.clienteId) : null
    const obraId = idValido(req.body?.obraId) ? String(req.body.obraId) : null
    if (tipo === 'satisfacao' && !obraId) return res.status(400).json({ erro: 'A pesquisa de satisfação é de uma obra.' })
    if (obraId) {
      const { rows } = await query('SELECT cliente_id FROM obra WHERE id = $1', [obraId])
      if (!rows[0]) return res.status(404).json({ erro: 'Obra não encontrada.' })
      clienteId = String(rows[0].cliente_id)
      const porque = tipo === 'satisfacao' ? null : await obraNaoEstaNaAvaliacao(obraId)
      if (porque) return res.status(409).json({ erro: porque })
    }
    if (!clienteId) return res.status(400).json({ erro: 'Escolha a empresa.' })
    const existe = await query('SELECT 1 FROM cliente WHERE id = $1', [clienteId])
    if (!existe.rows[0]) return res.status(404).json({ erro: 'Cliente não encontrado.' })

    const { envio, novo } = await criarEnvio({ tipo, clienteId, obraId, formularioId, criadoPor: req.dono.sub })
    if (novo) {
      await registrarAtividade(req, {
        acao: 'cliente.formulario_gerado',
        categoria: 'cliente',
        entidade: obraId ? ['obra', obraId] : ['cliente', clienteId],
        descricao: 'Link de formulário gerado para o cliente',
        detalhes: { cliente: envio.clienteNome, formulario: envio.formularioTitulo ?? tipo },
      })
    }
    const contatos = await contatosDoCliente(clienteId)
    return res.status(novo ? 201 : 200).json({
      envio: (await veRespostas(req)) ? envio : semRespostas(envio),
      contatos: contatos.map((k) => ({ ...k, canalLigado: canalLigado(k.meio) })),
      canais: canais(),
    })
  } catch (erro) {
    return falhou(erro, res, 'envios/criar')
  }
})

router.post('/:id/enviar', exigeSessao, exige('editar_avaliacoes'), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).json({ erro: 'Envio não encontrado.' })
  try {
    if (!idValido(req.body?.contatoId)) return res.status(400).json({ erro: 'Escolha o contato.' })
    const r = await despachar(req.params.id, { contatoId: String(req.body.contatoId), quem: req.dono.sub })
    if (!r.envio) return res.status(404).json({ erro: 'Envio não encontrado.' })
    const ve = await veRespostas(req)
    if (!r.ok) return res.status(409).json({ erro: r.motivo ?? 'Não foi possível enviar.', envio: ve ? r.envio : semRespostas(r.envio) })
    return res.json({ envio: ve ? r.envio : semRespostas(r.envio) })
  } catch (erro) {
    return falhou(erro, res, 'envios/enviar')
  }
})

router.post('/:id/manual', exigeSessao, exige('editar_avaliacoes'), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).json({ erro: 'Envio não encontrado.' })
  try {
    const envio = await marcarManual(req.params.id, req.dono.sub)
    if (!envio) return res.status(404).json({ erro: 'Envio não encontrado.' })
    return res.json({ envio: (await veRespostas(req)) ? envio : semRespostas(envio) })
  } catch (erro) {
    return falhou(erro, res, 'envios/manual')
  }
})

router.post('/:id/vista', exigeSessao, exige('ver_respostas_cliente'), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).json({ erro: 'Envio não encontrado.' })
  await concluir(`resposta:${req.params.id}`)
  return res.json({ ok: true })
})

router.delete('/:id', exigeSessao, exige('editar_avaliacoes'), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).json({ erro: 'Envio não encontrado.' })
  try {
    const envio = await lerEnvio(req.params.id)
    if (!envio) return res.status(404).json({ erro: 'Envio não encontrado.' })
    await query('DELETE FROM envio_cliente WHERE id = $1', [req.params.id])
    await concluir(`envio:${req.params.id}`)
    await concluir(`resposta:${req.params.id}`)
    await registrarAtividade(req, {
      acao: 'cliente.envio_excluido',
      categoria: 'cliente',
      entidade: envio.obraId ? ['obra', envio.obraId] : ['cliente', envio.clienteId],
      descricao: 'Envio ao cliente excluído',
      detalhes: { cliente: envio.clienteNome, tipo: envio.tipo, respondido: envio.respondidoEm ? 'sim' : 'não' },
    })
    return res.json({ ok: true })
  } catch (erro) {
    return falhou(erro, res, 'envios/excluir')
  }
})

export default router
