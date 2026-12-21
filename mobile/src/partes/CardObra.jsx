/* O cartao da obra no quadro — o CardObra do site. */
import { Pressable, View } from 'react-native'
import { pendenciasAbertas, situacaoDaObra, tituloDaObra, tomPrioridadeObra } from '../../../core/src/domain/obras'
import { RAIO, useTema } from '../tema'
import { Avatar, Pilha, Texto } from './Basicos'
import { Icone } from './Icones'

export default function CardObra({ obra, dados, naFila = 0, estreito = false, aoAbrir }) {
  const c = useTema()
  const roteiro = dados.roteiro(obra)
  const cliente = dados.clientePorId(obra.clienteId)
  const tom = situacaoDaObra(roteiro, obra, dados.hoje)?.tom ?? (obra.tipo === 'emergencia' ? 'emergencia' : 'ok')
  const [fundo, borda, acento] = c.tom[tom] ?? c.tom.ok
  const pessoas = (obra.membros ?? []).map(dados.pessoaPorId).filter(Boolean)
  const setores = pendenciasAbertas(roteiro, obra).map((p) => p.setor)
  const titulo = tituloDaObra(obra, cliente)

  const nome = (
    <Texto t={0.83} p={700} cor={c.forte} numberOfLines={2} style={{ lineHeight: 14 }}>
      {titulo}
    </Texto>
  )
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Abrir a obra ${titulo}`}
      onPress={aoAbrir}
      style={({ pressed }) => ({
        backgroundColor: fundo, borderColor: pressed ? acento : borda, borderWidth: tom === 'vencido' ? 1.5 : 1,
        borderRadius: RAIO.md, overflow: 'hidden', paddingTop: 11, paddingRight: 12, paddingBottom: 10, paddingLeft: 15, gap: 6,
      })}
    >
      <View
        style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: tom === 'vencido' ? 5 : 3, backgroundColor: c.prioridade[tomPrioridadeObra(obra)] ?? acento }}
      />
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        <Avatar nome={cliente?.nome} foto={cliente?.logo} tamanho={26} quadrado />
        <View style={{ flex: 1 }}>{!estreito && nome}</View>
        {pessoas.length > 0 && <Pilha pessoas={pessoas} tamanho={24} limite={3} />}
      </View>
      {estreito && nome}
      {setores.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>
          {setores.map((s) => (
            <View key={s} style={{ borderWidth: 1, borderColor: dados.corDoCargo(s), borderRadius: RAIO.pilula, paddingHorizontal: 6, paddingVertical: 1 }}>
              <Texto t={0.6} p={700} cor={dados.corDoCargo(s)}>{String(dados.cargoPorChave(s)?.curto ?? s.slice(0, 3)).toLowerCase()}</Texto>
            </View>
          ))}
        </View>
      )}
      {naFila > 0 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Icone nome="relogio" cor={c.suave} tamanho={11} grosso={2.2} />
          <Texto t={0.66} p={600} cor={c.suave}>{naFila === 1 ? '1 para enviar' : `${naFila} para enviar`}</Texto>
        </View>
      )}
    </Pressable>
  )
}
