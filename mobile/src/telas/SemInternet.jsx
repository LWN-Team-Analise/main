/* A casca das telas sem internet: o topo e a barra de baixo do site. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Defs, Path, Pattern, Rect } from 'react-native-svg'
import { dataHora, hojeISO } from '../../../core/src/utils/formato'
import { primeiroNome, saudacao } from '../../../core/src/utils/pessoa'
import { minhaFila, useLoja } from '../dados/loja'
import { useObras } from '../dados/tela'
import { RAIO, useTema } from '../tema'
import { Avatar, Botao, Painel, Texto } from '../partes/Basicos'
import { Icone } from '../partes/Icones'
import Obras from './Obras'
import Obra from './Obra'
import Pendencias from './Pendencias'

/* a malha fina do fundo do site */
function Malha() {
  const c = useTema()
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <Pattern id="malha" width="26" height="26" patternUnits="userSpaceOnUse">
          <Path d="M26 0H0V26" stroke={c.malha} strokeWidth="1" fill="none" />
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#malha)" />
    </Svg>
  )
}

/** "hoje às 14:30" ou "20/12/2026 às 08:10". */
const desde = (iso) => {
  const texto = dataHora(iso)
  const [ano, mes, dia] = hojeISO().split('-')
  return texto.startsWith(`${dia}/${mes}/${ano}`) ? `hoje ${texto.slice(11)}` : texto
}

function Topo({ loja, dados, aoTentar, tentando }) {
  const c = useTema()
  const nome = loja.usuario?.name
  const foto = loja.usuario && dados?.pessoaPorId(loja.usuario.id)?.foto
  const conectado = loja.rede === true
  const recado = loja.sincronizando
    ? 'Enviando e atualizando...'
    : loja.sessaoVencida
      ? 'Internet de volta. Toque para entrar de novo'
      : conectado
        ? 'Internet de volta. Toque para abrir o site'
        : 'Sem internet. Toque para tentar de novo'
  return (
    <Painel style={{ backgroundColor: c.barra, paddingHorizontal: 9, paddingVertical: 7, gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 40, paddingHorizontal: 2 }}>
        <Texto t={0.86} numberOfLines={1} style={{ flex: 1 }}>
          {saudacao()}{nome ? ', ' : ''}<Texto t={0.86} p={700} cor={c.forte}>{primeiroNome(nome)}</Texto>!
        </Texto>
        {nome && <Avatar nome={nome} foto={foto} tamanho={32} />}
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={aoTentar}
        disabled={tentando || loja.sincronizando}
        style={({ pressed }) => ({
          flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40, paddingHorizontal: 14, paddingVertical: 6, borderRadius: RAIO.pilula, borderWidth: 1,
          borderColor: conectado ? c.tom.ok[1] : c.tom.atraso[1], backgroundColor: conectado ? c.tom.ok[0] : c.tom.atraso[0], opacity: pressed ? 0.7 : 1,
        })}
      >
        {tentando || loja.sincronizando ? (
          <ActivityIndicator size="small" color={c.suave} />
        ) : (
          <Icone nome={conectado ? 'site' : 'semrede'} cor={conectado ? c.tom.ok[2] : c.tom.atraso[2]} tamanho={18} />
        )}
        <View style={{ flex: 1 }}>
          <Texto t={0.86} p={600} cor={c.forte}>{recado}</Texto>
          {Boolean(loja.guardadoEm) && <Texto t={0.72} cor={c.suave}>Dados de {desde(loja.guardadoEm)}</Texto>}
        </View>
      </Pressable>
    </Painel>
  )
}

function Barra({ aba, aoMudar, quantos, aoSite }) {
  const c = useTema()
  const borda = useSafeAreaInsets()
  const item = (id, rotulo, icone, aoTocar, numero = 0) => {
    const atual = aba === id
    return (
      <Pressable
        key={id} accessibilityRole="tab" accessibilityState={{ selected: atual }} onPress={aoTocar}
        style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: 60, paddingBottom: 3 }}
      >
        {/* a key troca junto: sem ela o Android pinta o fundo novo sem o canto redondo */}
        <View
          key={atual ? 'atual' : 'outro'}
          style={{
            width: atual ? 56 : 42, height: atual ? 56 : 42, borderRadius: 28, marginBottom: atual ? 4 : 0, alignItems: 'center', justifyContent: 'center',
            backgroundColor: atual ? c.barra : 'transparent',
          }}
        >
          <View style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: atual ? c.acento : 'transparent' }}>
            <Icone nome={icone} cor={atual ? '#ffffff' : c.texto} tamanho={21} grosso={1.6} />
          </View>
          {numero > 0 && (
            <View style={{ position: 'absolute', top: atual ? 4 : 0, right: atual ? 2 : 0, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 4, backgroundColor: '#d93a34', alignItems: 'center', justifyContent: 'center' }}>
              <Texto t={0.66} p={700} cor="#ffffff">{numero > 99 ? '99+' : numero}</Texto>
            </View>
          )}
        </View>
        <Texto t={0.62} p={600} cor={atual ? c.forte : c.texto} numberOfLines={1}>{rotulo}</Texto>
      </Pressable>
    )
  }
  return (
    <View
      style={[
        { position: 'absolute', left: 8, right: 8, bottom: borda.bottom + 8, flexDirection: 'row', paddingHorizontal: 18, paddingVertical: 6, borderRadius: 22, backgroundColor: c.barra, borderWidth: 1, borderColor: c.painelBorda },
        { boxShadow: '0px 10px 30px -8px rgba(0, 0, 0, 0.35)' },
      ]}
    >
      {item('obras', 'Obras', 'obras', () => aoMudar('obras'))}
      {item('fila', 'Para enviar', 'enviar', () => aoMudar('fila'), quantos)}
      {item('site', 'Abrir o site', 'site', aoSite)}
    </View>
  )
}

export default function SemInternet({ abaInicial = 'obras', aoSite }) {
  const c = useTema()
  const borda = useSafeAreaInsets()
  const loja = useLoja()
  const dados = useObras()
  const [aba, setAba] = useState(abaInicial)
  const [obraId, setObraId] = useState(null)
  const [tentando, setTentando] = useState(false)
  const [recado, setRecado] = useState(null)
  const rolagem = useRef(null)
  const alturaDaLista = useRef(0)

  const fila = minhaFila(loja)
  const obra = obraId ? dados?.obras.find((o) => String(o.id) === String(obraId)) : null

  const abrirObra = (id) => {
    setObraId(id)
    rolagem.current?.scrollTo({ y: 0, animated: false })
  }
  const voltar = useCallback(() => {
    setObraId(null)
    /* volta para onde a lista estava */
    requestAnimationFrame(() => rolagem.current?.scrollTo({ y: alturaDaLista.current, animated: false }))
  }, [])
  const mudar = (qual) => {
    setAba(qual)
    setObraId(null)
    rolagem.current?.scrollTo({ y: 0, animated: false })
  }

  /* a obra aberta fechou no site enquanto a tela estava nela */
  useEffect(() => {
    if (obraId && dados && !obra) setObraId(null)
  }, [obraId, dados, obra])

  useEffect(() => {
    const ouvinte = BackHandler.addEventListener('hardwareBackPress', () => {
      if (obraId) voltar()
      else if (aba !== 'obras') setAba('obras')
      else return false
      return true
    })
    return () => ouvinte.remove()
  }, [obraId, aba, voltar])

  const avisar = useCallback((texto) => setRecado({ texto, vez: Date.now() }), [])
  useEffect(() => {
    if (!recado) return undefined
    const relogio = setTimeout(() => setRecado(null), 4500)
    return () => clearTimeout(relogio)
  }, [recado])

  /* o que o ultimo envio fez */
  const contado = useRef(loja.ultimoEnvio?.em ?? 0)
  useEffect(() => {
    const envio = loja.ultimoEnvio
    if (!envio || envio.em === contado.current) return
    contado.current = envio.em
    const partes = []
    if (envio.enviados > 0) partes.push(envio.enviados === 1 ? '1 alteração enviada ao site.' : `${envio.enviados} alterações enviadas ao site.`)
    avisar([...partes, ...envio.notas].join('\n'))
  }, [loja.ultimoEnvio, avisar])

  /* a internet voltou, mas a sessao venceu: quem esta no meio da obra nao ve o topo */
  const presos = fila.filter((op) => op.situacao === 'espera').length
  const precisaEntrar = loja.sessaoVencida && loja.rede === true && presos > 0
  useEffect(() => {
    if (precisaEntrar) avisar('A internet voltou. Abra o site e entre na sua conta: o que está esperando é enviado em seguida.')
  }, [precisaEntrar, avisar])

  const irAoSite = async () => {
    setTentando(true)
    const foi = await aoSite()
    setTentando(false)
    if (!foi) avisar('Ainda sem internet. As obras guardadas continuam aqui.')
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.pagina }}>
      <Malha />
      <ScrollView
        ref={rolagem}
        scrollEventThrottle={64}
        onScroll={(e) => {
          if (!obraId && aba === 'obras') alturaDaLista.current = e.nativeEvent.contentOffset.y
        }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: borda.top + 10, paddingHorizontal: 14, paddingBottom: borda.bottom + 110, gap: 18, width: '100%', maxWidth: 760, alignSelf: 'center' }}
      >
        <Topo loja={loja} dados={dados} aoTentar={irAoSite} tentando={tentando} />
        {!dados ? (
          <Painel style={{ padding: 24, gap: 12, alignItems: 'center' }}>
            <Icone nome="semrede" cor={c.suave} tamanho={34} />
            <Texto t={1} p={600} cor={c.forte} style={{ textAlign: 'center' }}>Ainda não há obras guardadas neste aparelho</Texto>
            <Texto t={0.86} cor={c.suave} style={{ textAlign: 'center', lineHeight: 18 }}>
              Conecte-se uma vez e entre na sua conta. A partir daí as obras ficam guardadas e abrem sem internet.
            </Texto>
            <Botao rotulo="Tentar de novo" desligado={tentando} aoTocar={irAoSite} />
          </Painel>
        ) : aba === 'fila' ? (
          <Pendencias fila={fila} dados={dados} />
        ) : obra ? (
          <Obra key={obra.id} obra={obra} dados={dados} aoVoltar={voltar} avisar={avisar} />
        ) : (
          <Obras dados={dados} fila={fila} aoAbrir={abrirObra} />
        )}
      </ScrollView>

      {/* o relogio e a bateria nao ficam por cima do que rola */}
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: borda.top, backgroundColor: c.pagina, opacity: 0.9 }} />

      <Barra aba={aba} aoMudar={mudar} quantos={fila.length} aoSite={irAoSite} />

      {recado && (
        <Pressable
          onPress={() => setRecado(null)} accessibilityLiveRegion="polite"
          style={{ position: 'absolute', left: 20, right: 20, bottom: borda.bottom + 98, paddingHorizontal: 16, paddingVertical: 12, borderRadius: RAIO.md, backgroundColor: c.escuro ? '#2b2f3a' : '#1c2430' }}
        >
          <Texto t={0.88} p={600} cor="#ffffff" style={{ lineHeight: 18 }}>{recado.texto}</Texto>
        </Pressable>
      )}
    </View>
  )
}
