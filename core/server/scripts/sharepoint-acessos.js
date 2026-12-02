/**
 * Acerta de uma vez quem ve as pastas das obras e as propostas tecnicas
 * no SharePoint (server/acessoSharePoint.js, atualizacao 64).
 *
 *   npm run sharepoint:acessos
 *
 * O cron do dia faz o mesmo aos poucos (a Vercel corta em 60 s); este
 * roda ate o fim, sem prazo — e o jeito de dar acesso, num dia so, as
 * pastas criadas antes da atualizacao. Usa a conexao e as credenciais do
 * Graph do .env (as mesmas da API): para o banco de producao, rode com o
 * DATABASE_URL dele no ambiente.
 */
import 'dotenv/config'
import { pool } from '../db.js'
import { acertarTodas } from '../acessoSharePoint.js'

try {
  const resumo = await acertarTodas()
  if (resumo.configurado === false) {
    console.error('O SharePoint não está configurado no .env (OUTLOOK_CLIENT_ID / OUTLOOK_CLIENT_SECRET).')
    process.exitCode = 1
  } else if (resumo.semAtualizacao) {
    console.error('Falta rodar a atualização 64 no banco: npm run db:atualizar -- 64')
    process.exitCode = 1
  } else {
    console.log(
      `${resumo.feitas} de ${resumo.obras} obras: ${resumo.dados} acesso(s) dado(s), ${resumo.tirados} tirado(s), ${resumo.falhas} falha(s) (o log diz quais).`,
    )
  }
} catch (erro) {
  console.error(erro.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
