/**
 * Tecnologia e Segurança e o Suporte de TI (server/routes/licencas.js,
 * chamados.js, desenvolvimento.js e seguranca.js, atualizacao 93).
 */
import { chamar, del, get, patch, post, put } from './api'

const id = encodeURIComponent

export const carregarLicencas = () => get('/licencas')
export const salvarLicenca = async (licenca, campos) =>
  (licenca ? await patch(`/licencas/${id(licenca)}`, campos) : await post('/licencas', campos)).licenca
export const excluirLicenca = (licenca) => del(`/licencas/${id(licenca)}`)
export const verSenhaDaLicenca = async (licenca) => (await post(`/licencas/${id(licenca)}/senha`)).senha
export const enderecoDoArquivo = (licenca) => `/api/licencas/${id(licenca)}/arquivo`
/** Envia o arquivo cru, no lugar do atual. */
export const enviarArquivoDaLicenca = async (licenca, arquivo) =>
  (
    await chamar(`/licencas/${id(licenca)}/arquivo`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream', 'X-Nome-Arquivo': encodeURIComponent(arquivo.name) },
      body: arquivo,
    })
  ).licenca
export const excluirArquivoDaLicenca = async (licenca) => (await del(`/licencas/${id(licenca)}/arquivo`)).licenca

export const carregarChamados = (meus) => get(meus ? '/chamados/meus' : '/chamados')
export const carregarChamado = async (chamado) => (await get(`/chamados/${id(chamado)}`)).chamado
export const abrirChamado = async (campos) => (await post('/chamados', campos)).chamado
export const mudarChamado = async (chamado, campos) => (await patch(`/chamados/${id(chamado)}`, campos)).chamado
export const escreverNoChamado = async (chamado, texto, interna) =>
  (await post(`/chamados/${id(chamado)}/mensagens`, { texto, interna })).chamado
export const cancelarChamado = async (chamado) => (await post(`/chamados/${id(chamado)}/cancelar`)).chamado

export const carregarDesenvolvimento = () => get('/desenvolvimento')
export const salvarItem = async (item, campos) =>
  (item ? await patch(`/desenvolvimento/${id(item)}`, campos) : await post('/desenvolvimento', campos)).item
export const excluirItem = (item) => del(`/desenvolvimento/${id(item)}`)

export const carregarSeguranca = () => get('/seguranca')
/** Liga ou desliga o codigo em aparelho novo: { ligado, valendo }. */
export const ligarCodigoDeEntrada = (ligado) => put('/seguranca/codigo', { ligado })
