/**
 * As TAREFAS DO DIA fora da Vercel — no NAS da empresa (server/servidor.js).
 *
 * Na Vercel quem chama as rotas de cron e a propria Vercel, nos horarios
 * do vercel.json (`crons`). Aqui o mesmo processo chama as mesmas rotas,
 * nos mesmos horarios, com o CRON_SECRET no cabecalho — como a Vercel faz.
 * Uma lista so (o vercel.json) para os dois lugares.
 *
 * Os horarios do vercel.json sao em UTC ("0 11 * * *" = 08:00 em
 * Brasilia). So dois formatos sao entendidos, os que usamos: "minuto hora
 * * * *" (uma vez por dia) e, com um numero no fim, uma vez por semana
 * ("0 20 * * 5" = sexta as 17:00 em Brasilia; 0 e o domingo). Outro
 * formato sai no log e fica de fora.
 */
import { logger } from './logger.js'

/* o logger esconde INFO em producao; o que o processo do NAS conta tem que
   aparecer no log do container, entao vai direto para a saida */
const contar = (modulo, texto) => console.log(`[${new Date().toISOString()}] [${modulo}] ${texto}`)

/** "0 11 * * *" -> { minuto: 0, hora: 11, dia: null }; "0 20 * * 5" -> dia: 5. Outro formato: null. */
export function horarioDiario(agenda) {
  const partes = String(agenda ?? '').trim().split(/\s+/)
  if (partes.length !== 5 || partes[2] !== '*' || partes[3] !== '*' || !/^([0-6]|\*)$/.test(partes[4])) return null
  const [minuto, hora] = partes.map(Number)
  if (!Number.isInteger(minuto) || !Number.isInteger(hora) || minuto < 0 || minuto > 59 || hora < 0 || hora > 23) {
    return null
  }
  return { minuto, hora, dia: partes[4] === '*' ? null : Number(partes[4]) }
}

/** O proximo instante (em UTC) depois de `agora` com aquela hora e minuto (e dia da semana). */
export function proximaVez({ minuto, hora, dia = null }, agora = new Date()) {
  const vez = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), agora.getUTCDate(), hora, minuto))
  if (vez <= agora) vez.setUTCDate(vez.getUTCDate() + 1)
  if (dia !== null) vez.setUTCDate(vez.getUTCDate() + ((dia - vez.getUTCDay() + 7) % 7))
  return vez
}

/**
 * Agenda cada cron do vercel.json para chamar `http://127.0.0.1:porta/rota`.
 * Devolve a lista do que ficou agendado ([{ rota, horario }]).
 */
export function agendarTarefas(crons, porta) {
  const agendadas = []
  for (const { path: rota, schedule } of crons ?? []) {
    const horario = horarioDiario(schedule)
    if (!horario || !String(rota ?? '').startsWith('/api/')) {
      logger.warn('tarefas', `cron fora do formato, ficou de fora: ${rota} (${schedule})`)
      continue
    }
    const rodar = async () => {
      const inicio = Date.now()
      try {
        const resposta = await fetch(`http://127.0.0.1:${porta}${rota}`, {
          headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
          signal: AbortSignal.timeout(10 * 60_000),
        })
        const corpo = (await resposta.text()).slice(0, 300)
        const segundos = ((Date.now() - inicio) / 1000).toFixed(1)
        const linha = `${rota}: ${resposta.status} em ${segundos}s ${corpo}`
        if (resposta.ok) contar('tarefas', linha)
        else logger.warn('tarefas', linha)
      } catch (erro) {
        logger.error('tarefas', `${rota}: falhou — ${erro.message}`)
      } finally {
        agendar()
      }
    }
    const agendar = () => {
      const vez = proximaVez(horario)
      setTimeout(rodar, vez.getTime() - Date.now()).unref?.()
    }
    agendar()
    agendadas.push({ rota, horario, proxima: proximaVez(horario) })
  }
  return agendadas
}
