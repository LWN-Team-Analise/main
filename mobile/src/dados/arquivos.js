/* Os downloads do site. Dentro do app nao existe a pasta de downloads do
   navegador: o arquivo vai para a area do app, e a pessoa abre ou compartilha. */
import { Alert, Platform } from 'react-native'
import { File, Paths } from 'expo-file-system'
import * as IntentLauncher from 'expo-intent-launcher'
import * as Sharing from 'expo-sharing'
import { SITE } from '../config'

const TIPOS = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', txt: 'text/plain', csv: 'text/csv',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword', zip: 'application/zip', mp4: 'video/mp4',
}

const nomeSeguro = (nome) => String(nome || 'arquivo').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/^\.+/, '').slice(-120) || 'arquivo'

async function oferecer(nome, conteudo, opcoes) {
  const limpo = nomeSeguro(nome)
  const arquivo = new File(Paths.cache, limpo)
  if (arquivo.exists) arquivo.delete()
  arquivo.create()
  await arquivo.write(conteudo, opcoes)
  const mimeType = TIPOS[limpo.split('.').pop().toLowerCase()] ?? 'application/octet-stream'
  const compartilhar = () => Sharing.shareAsync(arquivo.uri, { mimeType, dialogTitle: limpo }).catch(() => {})
  if (Platform.OS !== 'android') return compartilhar()
  Alert.alert(limpo, 'O arquivo foi baixado.', [
    { text: 'Fechar', style: 'cancel' },
    { text: 'Salvar ou enviar', onPress: compartilhar },
    {
      text: 'Abrir',
      onPress: () =>
        /* 1 = FLAG_GRANT_READ_URI_PERMISSION: o leitor de PDF pode ler este arquivo */
        IntentLauncher.startActivityAsync('android.intent.action.VIEW', { data: arquivo.contentUri, type: mimeType, flags: 1 }).catch(() =>
          Alert.alert('Nenhum aplicativo abre este arquivo', 'Use "Salvar ou enviar" para mandá-lo a outro lugar.'),
        ),
    },
  ])
}

const falhou = () => Alert.alert('Não foi possível baixar o arquivo', 'Confira a internet e tente de novo.')

/** O arquivo que a pagina montou: chega como data URL. */
export async function salvarDataUrl(nome, dado) {
  try {
    const virgula = String(dado).indexOf(',')
    const emBase64 = /;base64/i.test(dado.slice(0, virgula))
    const corpo = dado.slice(virgula + 1)
    if (emBase64) await oferecer(nome, corpo.replace(/\s+/g, ''), { encoding: 'base64' })
    else await oferecer(nome, decodeURIComponent(corpo))
  } catch {
    falhou()
  }
}

/** O arquivo que so o servidor tem (o PDF da Frotas): baixa com a sessao da pessoa. */
export async function baixarDoServidor(caminho) {
  try {
    const resposta = await fetch(`${SITE}${caminho}`, { credentials: 'include' })
    if (!resposta.ok) return falhou()
    const cabecalho = resposta.headers.get('content-disposition') ?? ''
    const nome = decodeURIComponent(/filename\*=UTF-8''([^;]+)/i.exec(cabecalho)?.[1] ?? /filename="?([^";]+)/i.exec(cabecalho)?.[1] ?? 'documento.pdf')
    await oferecer(nome, new Uint8Array(await resposta.arrayBuffer()))
  } catch {
    falhou()
  }
}
