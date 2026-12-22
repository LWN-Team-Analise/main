/* O envio com o app FECHADO, da versao 1.0.0 — DESLIGADO.

   A 1.0.0 mandava sozinha, de tempos em tempos, o que a pessoa fazia sem
   internet nas obras. Desde a 1.1.0 o site inteiro funciona sem internet
   (core/src/services/semInternet.js), e o que foi feito sem ela so vai
   para o sistema quando a pessoa confirma, no aviso de tela cheia.

   O Android ainda guarda a tarefa de quem instalou a 1.0.0: ela continua
   definida (sem fazer nada) para nao dar erro, e sai do aparelho na
   primeira abertura da versao nova. */
import * as BackgroundTask from 'expo-background-task'
import * as TaskManager from 'expo-task-manager'

const TAREFA = 'atmosfera-enviar-fila'

TaskManager.defineTask(TAREFA, async () => BackgroundTask.BackgroundTaskResult.Success)

export async function desligarEnvioComAppFechado() {
  try {
    if (await TaskManager.isTaskRegisteredAsync(TAREFA)) await BackgroundTask.unregisterTaskAsync(TAREFA)
  } catch {
    /* nada registrado: nada a desligar */
  }
}
