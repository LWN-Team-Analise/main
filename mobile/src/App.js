/* ============================================================
   O APLICATIVO ATMOSFERA

   Duas metades:
     com internet   o proprio site (Site.jsx), com tudo o que ele tem;
     sem internet   as obras guardadas no aparelho (SemInternet.jsx), para
                    ver, marcar checks e escrever observacoes.
   O que foi feito sem internet fica numa fila e sobe sozinho quando a
   conexao volta (dados/loja.js).
   ============================================================ */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Appearance, AppState, Keyboard, Platform, Pressable, View } from 'react-native'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import { StatusBar } from 'expo-status-bar'
import * as Network from 'expo-network'
import * as SplashScreen from 'expo-splash-screen'
import Storage from 'expo-sqlite/kv-store'
import { Tema, coresDo, useTema } from './tema'
import { Texto } from './partes/Basicos'
import { Icone } from './partes/Icones'
import Site from './telas/Site'
import SemInternet from './telas/SemInternet'
import { avisarSemRede, conferirRede, esperando, guardarJa, iniciar, minhaFila, sincronizar, useLoja, ver } from './dados/loja'
import { ligarEnvioComAppFechado } from './dados/segundoPlano'

SplashScreen.preventAutoHideAsync().catch(() => {})

const temaGuardado = () => {
  try {
    const v = Storage.getItemSync('tema')
    if (v) return v === 'escuro'
  } catch {
    /* segue o do aparelho */
  }
  return Appearance.getColorScheme() === 'dark'
}

/* a altura do teclado: a pagina do site encolhe para o campo ficar a vista */
function useTeclado() {
  const [altura, setAltura] = useState(0)
  useEffect(() => {
    const abre = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => setAltura(e.endCoordinates.height))
    const fecha = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setAltura(0))
    return () => {
      abre.remove()
      fecha.remove()
    }
  }, [])
  return altura
}

/** O recado do app por cima do site: um de cada vez, o mais importante primeiro. */
function Faixa({ loja, enviadas, aoGuardadas, aoFila, aoAtualizar }) {
  const c = useTema()
  const parados = minhaFila(loja).filter((op) => op.situacao !== 'espera').length
  const quantas = (n) => (n === 1 ? '1 alteração feita sem internet' : `${n} alterações feitas sem internet`)
  const pendentes = esperando(loja).length

  let recado = null
  if (loja.rede === false) {
    recado = { icone: 'semrede', fundo: c.acento, aoTocar: aoGuardadas, texto: loja.carga ? 'Sem internet. Toque para usar as obras guardadas' : 'Sem internet' }
  } else if (parados > 0) {
    recado = { icone: 'enviar', fundo: '#a35f00', aoTocar: aoFila, texto: `${quantas(parados)} ${parados === 1 ? 'precisa' : 'precisam'} da sua decisão. Toque para ver` }
  } else if (loja.sessaoVencida && pendentes > 0) {
    recado = { icone: 'relogio', fundo: c.acento, texto: `Entre na sua conta para enviar ${quantas(pendentes)}` }
  } else if (enviadas > 0) {
    recado = { icone: 'visto', fundo: '#23734a', aoTocar: aoAtualizar, texto: `${quantas(enviadas)}: ${enviadas === 1 ? 'enviada' : 'enviadas'}. Toque para atualizar a tela` }
  }
  if (!recado) return null
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLiveRegion="polite"
      disabled={!recado.aoTocar}
      onPress={recado.aoTocar}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: recado.fundo, opacity: pressed ? 0.8 : 1,
      })}
    >
      <Icone nome={recado.icone} cor="#ffffff" tamanho={18} />
      <Texto t={0.88} p={600} cor="#ffffff" style={{ flex: 1 }}>{recado.texto}</Texto>
    </Pressable>
  )
}

function Conteudo({ aoTema }) {
  const loja = useLoja()
  const borda = useSafeAreaInsets()
  const teclado = useTeclado()
  /* o site so e montado quando houver internet pela primeira vez, e dai em
     diante continua aberto por tras: voltar a ele nao perde onde a pessoa estava */
  const [lugar, setLugar] = useState(null) // 'site' | 'guardadas'
  const [montado, setMontado] = useState(false)
  const site = useRef(null)
  const abriu = useRef(false)
  const velho = useRef(false)

  /* qual aba a tela sem internet abre, e quantas alteracoes acabaram de subir */
  const aba = useRef('obras')
  const [enviadas, setEnviadas] = useState(0)

  const irParaGuardadas = (qual) => {
    aba.current = qual
    setLugar('guardadas')
  }
  const atualizarSite = useCallback(() => {
    velho.current = false
    setEnviadas(0)
    site.current?.recarregar()
  }, [])

  /** Tenta voltar ao site. Devolve false quando a internet ainda nao voltou. */
  const irParaSite = useCallback(async () => {
    if (!(await conferirRede())) return false
    await sincronizar()
    /* o site por tras ainda mostra o de antes, ou precisa pedir a senha de novo */
    if (montado && (!abriu.current || velho.current || ver().sessaoVencida)) atualizarSite()
    velho.current = false
    setEnviadas(0)
    setMontado(true)
    setLugar('site')
    return true
  }, [montado, atualizarSite])

  /* ---- abrir ---- */
  useEffect(() => {
    let vivo = true
    ;(async () => {
      const [, rede] = await Promise.all([iniciar().catch(() => {}), Network.getNetworkStateAsync().catch(() => ({ isConnected: true }))])
      if (!vivo) return
      if (rede.isConnected === false) {
        avisarSemRede()
        setLugar('guardadas')
      } else {
        setMontado(true)
        setLugar('site')
        /* Wi-Fi ligado sem internet: nao deixa a pessoa olhando a tela carregar */
        conferirRede().then((ok) => {
          if (!vivo) return
          if (!ok && !abriu.current) setLugar('guardadas')
          if (ok) sincronizar()
        })
      }
      SplashScreen.hideAsync().catch(() => {})
      ligarEnvioComAppFechado()
    })()
    return () => {
      vivo = false
    }
  }, [])

  /* ---- a conexao vai e volta ---- */
  useEffect(() => {
    const olhar = async () => {
      if (await conferirRede()) {
        await sincronizar({ forcar: false })
      }
    }
    const rede = Network.addNetworkStateListener((r) => {
      if (r.isConnected === false) avisarSemRede()
      else olhar()
    })
    const app = AppState.addEventListener('change', (como) => {
      if (como === 'active') olhar()
      else guardarJa()
    })
    /* a rede nem sempre avisa que voltou. Com algo esperando, ou sem conexao,
       olha a cada 30 s; no resto do tempo, a cada 3 min para guardar o que mudou */
    let vez = 0
    const relogio = setInterval(() => {
      vez += 1
      if (AppState.currentState !== 'active') return
      if (vez % 6 === 0 || ver().rede === false || esperando().length > 0) olhar()
    }, 30_000)
    return () => {
      rede.remove()
      app.remove()
      clearInterval(relogio)
    }
  }, [])

  /* subiu alguma coisa: a pagina aberta por tras ficou velha. Quem esta nela
     decide a hora de atualizar — pode ter um formulario pela metade */
  const contado = useRef(0)
  useEffect(() => {
    const envio = loja.ultimoEnvio
    if (!envio || envio.em === contado.current) return
    contado.current = envio.em
    if (envio.enviados > 0) {
      velho.current = true
      setEnviadas(envio.enviados)
    }
  }, [loja.ultimoEnvio])

  const noSite = lugar === 'site'
  return (
    <View style={{ flex: 1 }}>
      {montado && (
        <View
          style={{ flex: 1, display: noSite ? 'flex' : 'none', paddingTop: borda.top, paddingBottom: teclado > 0 ? teclado : borda.bottom }}
        >
          <Faixa loja={loja} enviadas={enviadas} aoGuardadas={() => irParaGuardadas('obras')} aoFila={() => irParaGuardadas('fila')} aoAtualizar={atualizarSite} />
          <Site
            ref={site}
            visivel={noSite}
            aoTema={aoTema}
            aoAbrir={() => {
              abriu.current = true
            }}
            aoFalhar={() => {
              abriu.current = false
              avisarSemRede()
              irParaGuardadas('obras')
            }}
          />
        </View>
      )}
      {lugar === 'guardadas' && <SemInternet abaInicial={aba.current} aoSite={irParaSite} />}
    </View>
  )
}

export default function App() {
  const [escuro, setEscuro] = useState(temaGuardado)
  const cores = useMemo(() => coresDo(escuro), [escuro])
  const aoTema = useCallback((novo) => {
    setEscuro(novo)
    Storage.setItem('tema', novo ? 'escuro' : 'claro').catch(() => {})
  }, [])
  return (
    <SafeAreaProvider style={{ backgroundColor: cores.pagina }}>
      <StatusBar style={escuro ? 'light' : 'dark'} />
      <Tema.Provider value={cores}>
        <Conteudo aoTema={aoTema} />
      </Tema.Provider>
    </SafeAreaProvider>
  )
}
