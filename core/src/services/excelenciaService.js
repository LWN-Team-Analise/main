/** As telas de registros da Area da excelencia (server/routes/excelencia.js, atualizacao 95). */
import { chamar, del, get, patch, post } from './api'

const id = encodeURIComponent
const base = (r) => `/excelencia/${id(r.modulo)}/${id(r.id)}`

export const carregarPainel = () => get('/excelencia/painel')
export const carregarEquipe = () => get('/excelencia/equipe')
export const carregarTela = (modulo) => get(`/excelencia/${id(modulo)}`)
/** { registro, ligados, notas } */
export const carregarRegistro = (r) => get(base(r))
export const criarRegistro = async (modulo, campos) => (await post(`/excelencia/${id(modulo)}`, campos)).registro
export const mudarRegistro = async (r, campos) => (await patch(base(r), campos)).registro
export const excluirRegistro = (r) => del(base(r))
export const comentar = (r, texto) => post(`${base(r)}/notas`, { texto })
/** O voto ({ resposta, comentario }), o "li" ou o apoio. */
export const responder = async (r, corpo = {}) => (await post(`${base(r)}/resposta`, corpo)).registro
export const lancarValor = async (r, corpo) => (await post(`${base(r)}/valores`, corpo)).registro
export const excluirValor = async (r, valor) => (await del(`${base(r)}/valores/${id(valor)}`)).registro
export const publicarComunicado = async (r) => (await post(`${base(r)}/publicar`)).registro
export const enderecoDoArquivo = (r, arquivo) => `/api${base(r)}/arquivos/${id(arquivo)}`
export const excluirArquivo = async (r, arquivo) => (await del(`${base(r)}/arquivos/${id(arquivo)}`)).registro
/** Envia o arquivo cru. */
export const enviarArquivo = async (r, arquivo) =>
  (
    await chamar(`${base(r)}/arquivos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', 'X-Nome-Arquivo': encodeURIComponent(arquivo.name) },
      body: arquivo,
    })
  ).registro
