/** Tecnologia e Segurança > Saúde do Site (server/routes/saude.js, atualizacoes 96 e 97). */
import { get, post } from './api'

export const carregarSaude = () => get('/saude')
export const resolverErro = async (id) => (await post(`/saude/erros/${id}/resolvido`)).erros
export const fazerBackup = async () => (await post('/saude/backup')).backup
export const verChaveDoBackup = () => post('/saude/backup/chave')
export const chaveGuardada = async () => (await post('/saude/backup/chave/guardada')).backup
