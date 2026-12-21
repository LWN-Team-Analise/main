/**
 * O envio pelo WhatsApp (as mensagens automaticas ao cliente: a
 * apresentacao da 2a etapa e os links dos formularios).
 *
 * AINDA NAO ESTA LIGADO: a API do WhatsApp entra depois. Enquanto as
 * variaveis abaixo nao existem, `whatsappLigado()` devolve false e o
 * envio pelo WhatsApp fica PENDENTE (envio_cliente.pendencia =
 * 'canal_desligado') — ou sai pelo e-mail do cliente, quando ele tem um
 * (server/envioCliente.js). Nada se perde: ligado o WhatsApp, os
 * pendentes saem pelo "Enviar agora" de Avaliacoes > Formularios.
 *
 * O caminho preparado e o da API oficial da Meta (WhatsApp Cloud API):
 *
 *   WHATSAPP_TOKEN       o token de acesso (permanente, do usuario do
 *                        sistema no Meta Business)
 *   WHATSAPP_NUMERO_ID   o "Phone number ID" do numero que envia
 *   WHATSAPP_MODELO      (opcional) o nome do modelo de mensagem aprovado
 *                        para abrir a conversa; WHATSAPP_IDIOMA (pt_BR).
 *                        Sem ele, nada vai aos CLIENTES pelo WhatsApp
 *   WHATSAPP_MODELO_AVISO (opcional) o modelo das notificacoes da equipe
 *                        (a aba Notificações do setor, atualizacao 73);
 *                        sem ele, vale o WHATSAPP_MODELO
 *
 * A Meta so deixa a EMPRESA comecar a conversa com um modelo aprovado
 * (template). Sem WHATSAPP_MODELO, a mensagem vai como texto livre — que
 * so entrega quando o cliente escreveu nas ultimas 24 h. Com o modelo,
 * ele vai com um parametro so, {{1}}: o texto inteiro da mensagem.
 * Se a API escolhida for outra (Z-API, Twilio...), so esta funcao muda.
 */
import { logger } from './logger.js'

const TOKEN = process.env.WHATSAPP_TOKEN
const NUMERO_ID = process.env.WHATSAPP_NUMERO_ID
const MODELO = process.env.WHATSAPP_MODELO
/* o modelo das NOTIFICACOES da equipe (atualizacao 73: obra nova, reembolso
   enviado...). Sem ele, vale o WHATSAPP_MODELO */
export const MODELO_AVISO = process.env.WHATSAPP_MODELO_AVISO || MODELO
const IDIOMA = process.env.WHATSAPP_IDIOMA || 'pt_BR'
const VERSAO = process.env.WHATSAPP_VERSAO || 'v26.0'

/** true quando o envio pelo WhatsApp esta configurado no servidor. */
export const whatsappLigado = () => Boolean(TOKEN && NUMERO_ID)

/**
 * true quando o site pode mandar WhatsApp aos CLIENTES: so com o modelo
 * deles (WHATSAPP_MODELO). So com o WHATSAPP_MODELO_AVISO, o canal serve a
 * equipe e o cliente segue pelo e-mail — sem modelo, a Meta aceita o texto
 * livre e depois nao entrega, e o envio ficaria como "enviado".
 */
export const whatsappDeClientesLigado = () => whatsappLigado() && Boolean(MODELO)

/**
 * O numero no formato da API: so digitos, com o 55 do Brasil quando veio
 * so com o DDD ("(11) 91234-5678" -> "5511912345678"). null quando nao
 * parece um celular.
 */
export function numeroDoWhatsApp(valor) {
  let digitos = String(valor ?? '').replace(/\D/g, '')
  if (digitos.startsWith('00')) digitos = digitos.slice(2)
  if (digitos.length === 10 || digitos.length === 11) digitos = `55${digitos}`
  return digitos.length >= 12 && digitos.length <= 15 ? digitos : null
}

/**
 * O texto que cabe no {{1}} do modelo: a Meta recusa o parametro com
 * quebra de linha, tabulacao ou mais de 4 espacos seguidos (erro 132018).
 * As linhas viram uma so, separadas por " · ".
 */
function textoDoModelo(texto) {
  return String(texto ?? '')
    .split(/\n+/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' · ')
    .slice(0, 1000)
}

/**
 * Manda `texto` para `numero`. Devolve { ok: true } ou { ok: false, motivo }
 * — nunca estoura, para quem chamou decidir o que gravar.
 */
export async function mandarWhatsApp({ numero, texto, modelo = MODELO }) {
  if (!whatsappLigado()) return { ok: false, motivo: 'O WhatsApp ainda não está conectado ao site.' }
  const para = numeroDoWhatsApp(numero)
  if (!para) return { ok: false, motivo: 'O número do WhatsApp não parece certo.' }

  const corpo = modelo
    ? {
        messaging_product: 'whatsapp',
        to: para,
        type: 'template',
        template: {
          name: modelo,
          language: { code: IDIOMA },
          components: [{ type: 'body', parameters: [{ type: 'text', text: textoDoModelo(texto) }] }],
        },
      }
    : { messaging_product: 'whatsapp', to: para, type: 'text', text: { body: String(texto).slice(0, 4096), preview_url: true } }

  try {
    const resposta = await fetch(`https://graph.facebook.com/${VERSAO}/${encodeURIComponent(NUMERO_ID)}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
    })
    if (resposta.ok) return { ok: true }
    const erro = await resposta.json().catch(() => null)
    const recado = erro?.error?.message ?? `O WhatsApp recusou o envio (HTTP ${resposta.status}).`
    logger.error('whatsapp', recado, { status: resposta.status })
    return { ok: false, motivo: recado }
  } catch (erro) {
    logger.error('whatsapp', erro.message)
    return { ok: false, motivo: 'Não foi possível falar com o WhatsApp agora.' }
  }
}
