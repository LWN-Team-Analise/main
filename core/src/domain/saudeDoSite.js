/* ============================================================
   SAUDE DO SITE (Tecnologia e Segurança, atualizacoes 96 e 97): o que a tela
   (pages/Tecnologia/SaudeDoSite.jsx) e o servidor (server/backup.js,
   server/routes/saude.js) dividem. Sem React e sem imports.
   ============================================================ */

/** O automatico: toda sexta as 17:00 de Brasilia. No tarefas.json, em UTC. */
export const DIA_DO_BACKUP = 5
export const HORA_DO_BACKUP = 17

/** De onde veio o erro (tabela erro_site, atualizacao 97). */
export const ORIGENS_ERRO = {
  tela: 'Tela',
  servidor: 'Servidor',
  publicacao: 'Publicação',
}

export const SITUACOES_BACKUP = {
  fazendo: { rotulo: 'Fazendo agora', tom: 'azul' },
  pronto: { rotulo: 'Pronto', tom: 'verde' },
  falhou: { rotulo: 'Falhou', tom: 'vermelho' },
}

/* Brasilia e UTC-3 o ano inteiro (sem horario de verao desde 2019) */
const FUSO = 3 * 60 * 60_000
const DIA = 24 * 60 * 60_000

/** A ultima sexta as 17:00 que ja passou (Date). */
export function ultimaSexta(agora = new Date()) {
  const aqui = new Date(agora.getTime() - FUSO)
  const sexta = Date.UTC(
    aqui.getUTCFullYear(),
    aqui.getUTCMonth(),
    aqui.getUTCDate() - ((aqui.getUTCDay() - DIA_DO_BACKUP + 7) % 7),
    HORA_DO_BACKUP,
  )
  return new Date((sexta > aqui.getTime() ? sexta - 7 * DIA : sexta) + FUSO)
}

/** A proxima sexta as 17:00. */
export const proximaSexta = (agora = new Date()) => new Date(ultimaSexta(agora).getTime() + 7 * DIA)

/** 67037 -> "65,5 KB" */
export function tamanhoBR(bytes) {
  if (bytes === null || bytes === undefined) return ''
  let n = Number(bytes)
  const unidades = ['B', 'KB', 'MB', 'GB']
  let i = 0
  while (n >= 1024 && i < unidades.length - 1) {
    n /= 1024
    i += 1
  }
  return `${n.toLocaleString('pt-BR', { maximumFractionDigits: i ? 1 : 0 })} ${unidades[i]}`
}
