import { logger } from './logger.js'
import { tratar } from './sessao.js'

/** As pecas pequenas das rotas da atualizacao 93 em diante. */

/** Recusa com status e recado para a tela. */
export class Recusa extends Error {
  constructor(status, recado) {
    super(recado)
    this.status = status
  }
}

/** O handler com a Recusa virando resposta, e o resto indo ao log. */
export const rota = (onde, fazer) => async (req, res) => {
  try {
    return await fazer(req, res)
  } catch (erro) {
    if (erro instanceof Recusa) return res.status(erro.status).json({ erro: erro.message })
    if (erro.code === '42P01' || erro.code === '42703') {
      /* a tabela (ou a coluna) nova chega sozinha quando o servidor do NAS
         liga (server/atualizacoes.js) */
      logger.warn(onde, erro.message)
      return res.status(503).json({ erro: 'Esta tela ainda está sendo ativada no banco. Tente de novo em alguns minutos.' })
    }
    /* a pessoa (ou o item) escolhida nao existe mais */
    if (erro.code === '23503') return res.status(400).json({ erro: 'Um dos itens escolhidos não existe mais. Atualize a página.' })
    return tratar(erro, res, onde)
  }
}

/** O id da rota; 404 quando nao e um numero. */
export function idDaRota(req, nome = 'id') {
  const valor = String(req.params[nome] ?? '')
  if (!/^\d{1,15}$/.test(valor)) throw new Recusa(404, 'Não encontrado.')
  return valor
}

/** O texto limpo; recusa o vazio obrigatorio e o que passa do tamanho. */
export function lerTexto(valor, rotulo, maximo, { obrigatorio = false } = {}) {
  const texto = String(valor ?? '').trim()
  if (!texto && obrigatorio) throw new Recusa(400, `Preencha: ${rotulo}.`)
  if (texto.length > maximo) throw new Recusa(400, `${rotulo}: até ${maximo} caracteres.`)
  return texto || null
}

/** Um dos ids da lista de opcoes ([{ id }]). */
export function lerOpcao(valor, opcoes, rotulo) {
  if (!opcoes.some((o) => o.id === valor)) throw new Recusa(400, `Escolha uma opção em ${rotulo}.`)
  return valor
}

export function lerData(valor, rotulo) {
  const dia = String(valor ?? '').trim()
  if (!dia) return null
  const data = new Date(`${dia}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || Number.isNaN(data.getTime()) || data.toISOString().slice(0, 10) !== dia) {
    throw new Recusa(400, `Confira a data: ${rotulo}.`)
  }
  return dia
}

export function lerId(valor) {
  const id = String(valor ?? '').trim()
  if (!id) return null
  if (!/^\d{1,15}$/.test(id)) throw new Recusa(400, 'Escolha a pessoa da lista.')
  return id
}

export const hojeNoBrasil = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
