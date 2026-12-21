/* As pecas pequenas, iguais as do site: texto, avatar, selo, botao, janela. */
import { useState } from 'react'
import { Image, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { corDoNome, iniciaisDe } from '../../../core/src/utils/formato'
import { RAIO, rem, useTema } from '../tema'
import { Icone } from './Icones'

/** `t` em rem do site, `p` o peso da letra. */
export function Texto({ t = 0.86, p = 400, cor, style, children, ...resto }) {
  const c = useTema()
  return (
    <Text
      {...resto}
      style={[{ fontFamily: 'Inter', fontWeight: String(p), fontSize: rem(t), color: cor ?? c.texto, includeFontPadding: false }, style]}
    >
      {children}
    </Text>
  )
}

/* o site escreve hsl(120 62% 46%); aqui vai com as virgulas */
const corDaPessoa = (nome) => corDoNome(nome).replace(/hsl\((\d+) (\d+%) (\d+%)\)/, 'hsl($1, $2, $3)')

export function Avatar({ nome, foto, tamanho = 28, quadrado = false, style }) {
  const c = useTema()
  const [quebrou, setQuebrou] = useState(false)
  const raio = quadrado ? tamanho * 0.3 : tamanho / 2
  const temFoto = Boolean(foto) && !quebrou
  return (
    <View
      accessible
      accessibilityLabel={nome}
      style={[
        {
          width: tamanho + 3, height: tamanho + 3, borderRadius: raio + 1.5, borderWidth: 1.5, borderColor: c.superficie,
          backgroundColor: temFoto ? c.controle : corDaPessoa(nome), alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
        },
        style,
      ]}
    >
      {temFoto ? (
        <Image source={{ uri: foto }} style={{ width: tamanho, height: tamanho }} resizeMode="cover" onError={() => setQuebrou(true)} />
      ) : (
        <Texto p={600} cor="#ffffff" style={{ fontSize: Math.max(9, Math.round(tamanho * 0.38)) }}>
          {iniciaisDe(nome)}
        </Texto>
      )}
    </View>
  )
}

export function Pilha({ pessoas, tamanho = 24, limite = 3 }) {
  const c = useTema()
  const resto = pessoas.length - limite
  return (
    <View style={{ flexDirection: 'row' }}>
      {pessoas.slice(0, limite).map((p, i) => (
        <Avatar key={p.id} nome={p.nome} foto={p.foto} tamanho={tamanho} style={i > 0 && { marginLeft: -10 }} />
      ))}
      {resto > 0 && (
        <View
          style={{
            width: tamanho + 3, height: tamanho + 3, borderRadius: tamanho, marginLeft: -10, borderWidth: 1.5,
            borderColor: c.superficie, backgroundColor: c.escuro ? '#2a2a2a' : '#e6e6e6', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <Texto t={0.62} p={600}>+{resto}</Texto>
        </View>
      )}
    </View>
  )
}

export function Painel({ style, children }) {
  const c = useTema()
  return (
    <View
      style={[
        { backgroundColor: c.painel, borderWidth: 1, borderColor: c.painelBorda, borderRadius: RAIO.lg },
        !c.escuro && { boxShadow: '0px 14px 30px -18px rgba(0, 0, 0, 0.22)' },
        style,
      ]}
    >
      {children}
    </View>
  )
}

export function Contagem({ children, style }) {
  const c = useTema()
  return (
    <View style={[{ backgroundColor: c.controleForte, borderRadius: RAIO.pilula, paddingHorizontal: 9, paddingVertical: 2 }, style]}>
      <Texto t={0.7} p={700}>{children}</Texto>
    </View>
  )
}

export function Botao({ rotulo, aoTocar, fraco = false, perigo = false, desligado = false, style }) {
  const c = useTema()
  return (
    <Pressable
      accessibilityRole="button"
      disabled={desligado}
      onPress={aoTocar}
      style={({ pressed }) => [
        {
          minHeight: 40, paddingHorizontal: 18, borderRadius: RAIO.pilula, alignItems: 'center', justifyContent: 'center',
          backgroundColor: fraco ? c.controle : c.botao, borderWidth: 1, borderColor: fraco ? c.controleBorda : 'transparent',
          opacity: desligado ? 0.45 : pressed ? 0.75 : 1,
        },
        style,
      ]}
    >
      <Texto t={0.86} p={600} cor={perigo ? c.perigo : fraco ? c.forte : '#ffffff'}>{rotulo}</Texto>
    </Pressable>
  )
}

/** O pop-up do site: veu, caixa arredondada, titulo, X e o corpo que rola. */
export function Janela({ aberta, aoFechar, titulo, sub, children }) {
  const c = useTema()
  const borda = useSafeAreaInsets()
  return (
    <Modal visible={aberta} transparent animationType="fade" onRequestClose={aoFechar} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View
          style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 16, paddingTop: borda.top + 16, paddingBottom: borda.bottom + 16 }}
        >
          <Pressable accessibilityLabel="Fechar" onPress={aoFechar} style={[StyleSheet.absoluteFill, { backgroundColor: c.veu }]} />
          <View style={{ maxHeight: '100%', width: '100%', maxWidth: 480, alignSelf: 'center', backgroundColor: c.janela, borderRadius: RAIO.lg, borderWidth: 1, borderColor: c.painelBorda }}>
            <View style={{ flexDirection: 'row', gap: 16, padding: 20, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: c.linha }}>
              <View style={{ flex: 1 }}>
                <Texto t={1.05} p={600} cor={c.forte}>{titulo}</Texto>
                {Boolean(sub) && <Texto t={0.8} cor={c.suave} style={{ marginTop: 4 }}>{sub}</Texto>}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Fechar"
                hitSlop={8}
                onPress={aoFechar}
                style={{ width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: c.controleBorda, backgroundColor: c.controle, alignItems: 'center', justifyContent: 'center' }}
              >
                <Icone nome="fechar" cor={c.suave} tamanho={15} />
              </Pressable>
            </View>
            <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ padding: 20, paddingTop: 18, gap: 14 }} keyboardShouldPersistTaps="handled">
              {children}
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}
