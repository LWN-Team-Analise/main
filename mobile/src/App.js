/* ============================================================
   O APLICATIVO ATMOSFERA

   O proprio site (Site.jsx), com tudo o que ele tem — e, sem internet,
   o site inteiro tambem: as telas ficam guardadas no aparelho (o service
   worker do site, public/core/sw.js), os dados que a pessoa ja abriu
   tambem, e o que ela muda sem internet espera numa fila ate ela
   confirmar o envio (core/src/services/semInternet.js e o aviso de tela
   cheia, core/src/components/SemInternet/AvisoSemInternet.jsx).

   O app so aparece por conta propria quando o site nunca foi aberto com
   internet neste aparelho: a tela "Sem internet", com o tentar de novo.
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
import { desligarEnvioComAppFechado } from './dados/segundoPlano'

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

/** O site nunca foi aberto com internet neste aparelho: nao ha o que mostrar ainda. */
function SemSite({ aoTentar, tentando }) {
  const c = useTema()
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14, backgroundColor: c.pagina }}>
      <Icone nome="semrede" cor={c.suave} tamanho={44} />
      <Texto t={1.25} p={800} cor={c.forte} style={{ textAlign: 'center' }}>Sem internet</Texto>
      <Texto t={0.95} cor={c.texto} style={{ textAlign: 'center', lineHeight: 22 }}>
        Abra o Atmosfera com internet uma vez neste aparelho. Depois disso ele abre sem internet também, com as telas que você já usou.
      </Texto>
      <Pressable
        accessibilityRole="button"
        disabled={tentando}
        onPress={aoTentar}
        style={({ pressed }) => ({ marginTop: 6, paddingHorizontal: 26, paddingVertical: 13, borderRadius: 999, backgroundColor: c.botao, opacity: pressed || tentando ? 0.7 : 1 })}
      >
        <Texto t={0.95} p={700} cor="#ffffff">{tentando ? 'Tentando...' : 'Tentar de novo'}</Texto>
      </Pressable>
    </View>
  )
}

function Conteudo({ aoTema }) {
  const borda = useSafeAreaInsets()
  const teclado = useTeclado()
  const site = useRef(null)
  const [semSite, setSemSite] = useState(false)
  const [tentando, setTentando] = useState(false)

  const tentar = useCallback(() => {
    setTentando(true)
    site.current?.recarregar()
  }, [])

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {})
    /* a tarefa da 1.0.0 (o envio sozinho, com o app fechado) sai do aparelho */
    desligarEnvioComAppFechado()
  }, [])

  /* a internet voltou com a tela "Sem internet" na frente: tenta sozinho */
  useEffect(() => {
    if (!semSite) return undefined
    const rede = Network.addNetworkStateListener((r) => {
      if (r.isConnected !== false) tentar()
    })
    const app = AppState.addEventListener('change', (como) => {
      if (como === 'active') tentar()
    })
    return () => {
      rede.remove()
      app.remove()
    }
  }, [semSite, tentar])

  return (
    <View style={{ flex: 1, paddingTop: borda.top, paddingBottom: teclado > 0 ? teclado : borda.bottom }}>
      <Site
        ref={site}
        visivel={!semSite}
        aoTema={aoTema}
        aoAbrir={() => {
          setSemSite(false)
          setTentando(false)
        }}
        aoFalhar={() => {
          setSemSite(true)
          setTentando(false)
        }}
      />
      {semSite && <SemSite aoTentar={tentar} tentando={tentando} />}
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
