/* O envio com o app FECHADO.

   O Android acorda o app de tempos em tempos (15 minutos ou mais, ele e que
   escolhe) e so quando ha internet. Se ficou alguma coisa na fila, ela sobe
   ali mesmo. Com o app aberto isto nao faz falta: a fila sai assim que a
   conexao volta (ver App.js). */
import * as BackgroundTask from 'expo-background-task'
import * as TaskManager from 'expo-task-manager'
import { esperando, iniciar, sincronizar } from './loja'

const TAREFA = 'atmosfera-enviar-fila'

TaskManager.defineTask(TAREFA, async () => {
  try {
    await iniciar()
    if (esperando().length > 0) await sincronizar()
    return BackgroundTask.BackgroundTaskResult.Success
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed
  }
})

export async function ligarEnvioComAppFechado() {
  try {
    if (await TaskManager.isTaskRegisteredAsync(TAREFA)) return
    await BackgroundTask.registerTaskAsync(TAREFA, { minimumInterval: 15 })
  } catch {
    /* aparelho com economia de bateria que proibe: a fila sai ao abrir o app */
  }
}
