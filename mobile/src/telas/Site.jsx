/* O Atmosfera de verdade, dentro do app: o mesmo site, com o login do Outlook,
   os downloads, a camera e o botao de voltar funcionando como num aplicativo. */
import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { ActivityIndicator, Alert, BackHandler, Linking, Modal, PermissionsAndroid, Platform, Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { WebView } from 'react-native-webview'
import Storage from 'expo-sqlite/kv-store'
import { INICIO, SITE, VERSAO } from '../config'
import { baixarDoServidor, salvarDataUrl } from '../dados/arquivos'
import { guardarDaquiAPouco, sair, sincronizar } from '../dados/loja'
import { useTema } from '../tema'
import { Texto } from '../partes/Basicos'
import { Icone } from '../partes/Icones'
import { PONTE } from './ponte'

const ORIGEM = new URL(SITE).origin
const RETORNO = `${ORIGEM}/core/outlook`
const doSite = (url) => url === ORIGEM || String(url).startsWith(`${ORIGEM}/`)
const abrirFora = (url) => Linking.openURL(url).catch(() => Alert.alert('Não foi possível abrir este link'))

/** A janelinha da Microsoft, que no navegador e um pop-up. */
function Outlook({ url, aoTerminar }) {
  const c = useTema()
  const borda = useSafeAreaInsets()
  const terminou = useRef(false)
  const olhar = (endereco) => {
    if (!String(endereco).startsWith(RETORNO)) return false
    if (!terminou.current) {
      terminou.current = true
      const q = new URL(endereco).searchParams
      aoTerminar({ codigo: q.get('code'), erro: q.get('error_description') || q.get('error'), estado: q.get('state') })
    }
    return true
  }
  return (
    <Modal visible animationType="slide" onRequestClose={() => aoTerminar(null)} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, backgroundColor: c.janela, paddingTop: borda.top, paddingBottom: borda.bottom }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12, borderBottomWidth: 1, borderBottomColor: c.linha }}>
          <Texto t={0.95} p={600} cor={c.forte}>Entrar com Outlook</Texto>
          <Pressable accessibilityRole="button" accessibilityLabel="Fechar" hitSlop={10} onPress={() => aoTerminar(null)}>
            <Icone nome="fechar" cor={c.suave} tamanho={20} />
          </Pressable>
        </View>
        <WebView
          source={{ uri: url }}
          startInLoadingState
          onShouldStartLoadWithRequest={(e) => !olhar(e.url)}
          onLoadStart={(e) => olhar(e.nativeEvent.url)}
          onNavigationStateChange={(e) => olhar(e.url)}
        />
      </View>
    </Modal>
  )
}

export default function Site({ ref, visivel, aoTema, aoFalhar, aoAbrir }) {
  const c = useTema()
  const pagina = useRef(null)
  const podeVoltar = useRef(false)
  const falhou = useRef(false)
  const [outlook, setOutlook] = useState(null)
  const [carregando, setCarregando] = useState(true)

  const injetar = (js) => pagina.current?.injectJavaScript(`${js}; true;`)
  useImperativeHandle(ref, () => ({
    recarregar: () => {
      if (falhou.current) {
        falhou.current = false
        setCarregando(true)
      }
      pagina.current?.reload()
    },
  }))

  useEffect(() => {
    if (!visivel) return undefined
    const ouvinte = BackHandler.addEventListener('hardwareBackPress', () => {
      injetar('window.__voltar ? window.__voltar() : window.ReactNativeWebView.postMessage(\'{"tipo":"voltar"}\')')
      return true
    })
    return () => ouvinte.remove()
  }, [visivel])

  /* a pagina so segura a primeira foto quando a permissao ainda nao foi pedida */
  const prepararCamera = async () => {
    if (Platform.OS !== 'android' || Storage.getItemSync('camera') === 'pedida') return
    if (!(await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.CAMERA))) injetar('window.__perguntarCamera = true')
  }
  const pedirCamera = async () => {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA).catch(() => {})
    Storage.setItem('camera', 'pedida').catch(() => {})
    injetar('(function () { var c = window.__campoDaFoto; window.__campoDaFoto = null; if (c) c.click(); })()')
  }

  const aoReceber = (e) => {
    podeVoltar.current = e.nativeEvent.canGoBack
    /* so o Atmosfera fala com o app */
    if (!doSite(e.nativeEvent.url)) return
    let m
    try {
      m = JSON.parse(e.nativeEvent.data)
    } catch {
      return
    }
    if (m.tipo === 'tema') {
      aoTema(m.escuro)
      prepararCamera()
    }
    else if (m.tipo === 'entrou') sincronizar()
    else if (m.tipo === 'saiu') sair()
    else if (m.tipo === 'gravou') guardarDaquiAPouco()
    else if (m.tipo === 'arquivo') salvarDataUrl(m.nome, m.dado)
    else if (m.tipo === 'baixar') baixarDoServidor(m.caminho)
    else if (m.tipo === 'abrir') abrirFora(m.url)
    else if (m.tipo === 'camera') pedirCamera()
    else if (m.tipo === 'outlook') setOutlook(m.url)
    else if (m.tipo === 'fechar-outlook') setOutlook(null)
    else if (m.tipo === 'imprimir') Alert.alert('Imprimir', 'Para imprimir, abra o Atmosfera no navegador do computador.')
    else if (m.tipo === 'voltar') {
      if (podeVoltar.current) pagina.current?.goBack()
      else BackHandler.exitApp()
    }
  }

  const deuErro = () => {
    falhou.current = true
    aoFalhar()
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.pagina }}>
      <WebView
        ref={pagina}
        source={{ uri: INICIO }}
        style={{ flex: 1, backgroundColor: c.pagina }}
        originWhitelist={['*']}
        injectedJavaScriptBeforeContentLoaded={PONTE}
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly={false}
        onMessage={aoReceber}
        applicationNameForUserAgent={`AtmosferaApp/${VERSAO}`}
        /* links para fora abrem no navegador ou no aplicativo certo */
        onShouldStartLoadWithRequest={(e) => {
          if (doSite(e.url) || /^(about|blob|data):/.test(e.url)) return true
          if (e.isTopFrame === false && /^https?:/.test(e.url)) return true
          abrirFora(e.url)
          return false
        }}
        setSupportMultipleWindows={false}
        allowsInlineMediaPlayback
        allowsFullscreenVideo
        mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
        sharedCookiesEnabled
        allowsBackForwardNavigationGestures
        pullToRefreshEnabled={false}
        overScrollMode="never"
        onLoadEnd={() => {
          setCarregando(false)
          if (!falhou.current) aoAbrir()
        }}
        onError={deuErro}
        onHttpError={(e) => {
          if (e.nativeEvent.statusCode >= 500 && doSite(e.nativeEvent.url)) deuErro()
        }}
        /* o Android fechou a pagina para liberar memoria: abre de novo */
        onRenderProcessGone={() => pagina.current?.reload()}
        onContentProcessDidTerminate={() => pagina.current?.reload()}
        /* a pagina de erro do Android nunca aparece: quem assume e a tela sem internet */
        renderError={() => <View style={{ flex: 1, backgroundColor: c.pagina }} />}
      />
      {carregando && (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: c.pagina }}>
          <ActivityIndicator size="large" color={c.botao} />
        </View>
      )}
      {outlook && (
        <Outlook
          url={outlook}
          aoTerminar={(resposta) => {
            setOutlook(null)
            injetar(`window.__outlook(${JSON.stringify(resposta)})`)
          }}
        />
      )}
    </View>
  )
}
