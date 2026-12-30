/** Tecnologia e Segurança > Saúde do Site (server/routes/saude.js, atualizacao 96). */
import { get, post } from './api'

export const carregarSaude = () => get('/saude')
export const fazerBackup = async () => (await post('/saude/backup')).backup
export const verChaveDoBackup = () => post('/saude/backup/chave')
export const chaveGuardada = async () => (await post('/saude/backup/chave/guardada')).backup
