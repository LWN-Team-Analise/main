/* A lista de obras sem internet: o quadro do site no celular. */
import { useMemo, useState } from 'react'
import { Pressable, ScrollView, TextInput, View } from 'react-native'
import { PRIORIDADES, PRIORIDADE_PESO, cargosDoCheck, etapaAtual, pendenciasAbertas, rotuloDaEtapa, roteiroVigente } from '../../../core/src/domain/obras'
import { RAIO, fraca, rem, useTema } from '../tema'
import { Contagem, Painel, Texto } from '../partes/Basicos'
import { Icone } from '../partes/Icones'
import CardObra from '../partes/CardObra'

function Pastilha({ rotulo, cor, escolhida, aoTocar, larga }) {
  const c = useTema()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: escolhida }}
      onPress={aoTocar}
      style={{
        flexGrow: larga ? 1 : 0, alignItems: 'center', paddingHorizontal: 12, paddingVertical: 5, borderRadius: RAIO.pilula, borderWidth: 1,
        borderColor: cor ? fraca(cor, 0.5) : c.controleBorda,
        backgroundColor: escolhida ? (cor ?? c.acento) : cor ? fraca(cor, 0.1) : c.controle,
      }}
    >
      <Texto t={0.76} p={600} cor={escolhida ? '#ffffff' : (cor ?? c.suave)}>{rotulo}</Texto>
    </Pressable>
  )
}

function Coluna({ titulo, sub, quantas, tom, style, children }) {
  const c = useTema()
  const [fundo, borda, letra] = tom ? c.tom[tom] : [c.controleForte, 'transparent', c.forte]
  return (
    <View style={[{ gap: 10, paddingHorizontal: 9, paddingVertical: 10, borderRadius: RAIO.lg, borderWidth: 1, borderColor: c.colunaBorda, backgroundColor: c.colunaFundo }, style]}>
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ backgroundColor: fundo, borderWidth: 1, borderColor: borda, borderRadius: RAIO.pilula, paddingHorizontal: 12, paddingVertical: 4, flexShrink: 1 }}>
            <Texto t={0.76} p={700} cor={letra} numberOfLines={1}>{titulo}</Texto>
          </View>
          <Contagem style={{ paddingHorizontal: 7 }}>{quantas}</Contagem>
        </View>
        {Boolean(sub) && <Texto t={0.72} p={600} cor={c.suave} numberOfLines={1} style={{ paddingLeft: 2 }}>{sub}</Texto>}
      </View>
      <View style={{ gap: 10, minHeight: 128 }}>{children}</View>
    </View>
  )
}

export default function Obras({ dados, fila, aoAbrir }) {
  const c = useTema()
  const [prioridade, setPrioridade] = useState(null)
  const [setor, setSetor] = useState(null)
  const [busca, setBusca] = useState('')

  /* os setores do filtro: so os que sao donos de algum check, como no site */
  const setores = useMemo(() => {
    const donos = new Set(
      dados.obras.flatMap((o) => dados.roteiro(o)).flatMap((e) => e.cards.flatMap((k) => (k.checks ?? []).flatMap((h) => cargosDoCheck(h, k)))),
    )
    return dados.carga.cargos.filter((k) => donos.has(k.chave))
  }, [dados])

  const visiveis = useMemo(() => {
    const alvo = busca.trim().toLowerCase()
    return dados.obras
      .filter((o) => {
        if (prioridade && o.prioridade !== prioridade) return false
        if (setor && !pendenciasAbertas(dados.roteiro(o), o).some((p) => p.setor === setor)) return false
        if (!alvo) return true
        return `${o.proposta ?? ''} ${dados.clientePorId(o.clienteId)?.nome ?? ''} ${o.descricao ?? ''}`.toLowerCase().includes(alvo)
      })
      .sort((a, b) => PRIORIDADE_PESO[b.prioridade] - PRIORIDADE_PESO[a.prioridade])
  }, [dados, prioridade, setor, busca])

  const colunas = useMemo(() => {
    const etapas = roteiroVigente(dados.carga.roteiro)
    const base = (etapas.length > 0 ? etapas : [{ id: 'sem-etapa', numero: 1 }]).map((e) => ({
      id: e.id, rotulo: e.nome || rotuloDaEtapa(e.numero), descricao: e.descricao ?? '', obras: [],
    }))
    visiveis
      .filter((o) => o.tipo !== 'emergencia')
      .forEach((o) => base[Math.min(Math.max(etapaAtual(dados.roteiro(o), o.checks), 1), base.length) - 1].obras.push(o))
    return base
  }, [dados, visiveis])

  const emergencias = visiveis.filter((o) => o.tipo === 'emergencia')
  const naFila = (obra) => fila.filter((op) => op.situacao === 'espera' && String(op.obraId) === String(obra.id)).length
  const cartao = (obra, estreito) => (
    <CardObra key={obra.id} obra={obra} dados={dados} naFila={naFila(obra)} estreito={estreito} aoAbrir={() => aoAbrir(obra.id)} />
  )

  return (
    <View style={{ gap: 14 }}>
      <Painel style={{ padding: 14, gap: 14 }}>
        <View style={{ gap: 8 }}>
          <Texto t={0.74} p={700} cor={c.forte}>Prioridade</Texto>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {PRIORIDADES.map((p) => (
              <Pastilha
                key={p.id} larga rotulo={p.rotulo} cor={c.prioridade[p.id]} escolhida={prioridade === p.id}
                aoTocar={() => setPrioridade((v) => (v === p.id ? null : p.id))}
              />
            ))}
          </View>
        </View>
        {setores.length > 0 && (
          <View style={{ gap: 8 }}>
            <Texto t={0.74} p={700} cor={c.forte}>Setor pendente</Texto>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {setores.map((s) => (
                <Pastilha key={s.chave} rotulo={s.nome} escolhida={setor === s.chave} aoTocar={() => setSetor((v) => (v === s.chave ? null : s.chave))} />
              ))}
            </ScrollView>
          </View>
        )}
      </Painel>

      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, paddingHorizontal: 2 }}>
        <Texto t={1.05} p={700} cor={c.forte}>{visiveis.length}</Texto>
        <Texto t={0.88} cor={c.suave}>{visiveis.length === 1 ? 'Obra' : 'Obras'}</Texto>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 38, paddingHorizontal: 14, borderRadius: RAIO.pilula, borderWidth: 1, borderColor: c.controleBorda, backgroundColor: c.controle }}>
        <Icone nome="busca" cor={c.suave} tamanho={15} />
        <TextInput
          value={busca}
          onChangeText={setBusca}
          placeholder="Buscar proposta, obra ou empresa..."
          placeholderTextColor={c.suave}
          accessibilityLabel="Buscar obra"
          autoCorrect={false}
          returnKeyType="search"
          style={{ flex: 1, padding: 0, fontFamily: 'Inter', fontSize: rem(0.93), color: c.forte }}
        />
        {busca !== '' && (
          <Pressable accessibilityLabel="Limpar a busca" hitSlop={12} onPress={() => setBusca('')}>
            <Icone nome="fechar" cor={c.suave} tamanho={14} />
          </Pressable>
        )}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
        {colunas.map((col) => (
          <Coluna key={col.id} titulo={col.rotulo} sub={col.descricao} quantas={col.obras.length} style={{ width: 164 }}>
            {col.obras.map((o) => cartao(o, true))}
          </Coluna>
        ))}
      </ScrollView>

      <Coluna titulo="Obras emergenciais" quantas={emergencias.length} tom="emergencia">
        {emergencias.map((o) => cartao(o, false))}
      </Coluna>
    </View>
  )
}
