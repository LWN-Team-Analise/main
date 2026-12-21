/* O que esta guardado no aparelho esperando a internet, e o que o site nao
   aceitou. Nada sai daqui sem a pessoa saber. */
import { Alert, View } from 'react-native'
import { tituloDaObra } from '../../../core/src/domain/obras'
import { dataHora } from '../../../core/src/utils/formato'
import { RAIO, useTema } from '../tema'
import { Botao, Painel, Texto } from '../partes/Basicos'
import { Icone } from '../partes/Icones'
import { descartar, insistir } from '../dados/loja'

const oQueFoi = (op) => {
  if (op.tipo === 'observacao') return 'Nova observação'
  if (op.tipo === 'desmarcar') return `Desmarcar "${op.titulo}"`
  if (typeof op.resposta === 'boolean') return `Responder ${op.resposta ? 'Sim' : 'Não'} em "${op.titulo}"`
  return `Marcar "${op.titulo}"`
}

function Item({ op, dados }) {
  const c = useTema()
  const obra = dados?.obras.find((o) => String(o.id) === String(op.obraId))
  const problema = op.situacao !== 'espera'
  const largar = () =>
    Alert.alert('Descartar esta alteração?', 'Ela sai do aparelho e não vai para o site.', [
      { text: 'Voltar', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: () => descartar(op.id) },
    ])
  return (
    <View style={{ gap: 6, padding: 13, borderRadius: RAIO.md, borderWidth: 1, borderColor: problema ? c.tom.atraso[1] : c.linha, backgroundColor: problema ? c.tom.atraso[0] : c.superficie }}>
      <Texto t={0.88} p={600} cor={c.forte}>{oQueFoi(op)}</Texto>
      {op.tipo === 'observacao' && <Texto t={0.84} selectable>{op.texto}</Texto>}
      <Texto t={0.74} cor={c.suave}>
        {obra ? `${tituloDaObra(obra, dados.clientePorId(obra.clienteId))} · ` : ''}{dataHora(op.criadoEm)}
      </Texto>
      {problema && <Texto t={0.82} cor={c.forte}>{op.motivo}</Texto>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
        {op.situacao === 'conflito' && (
          <>
            <Botao rotulo="Usar a minha" aoTocar={() => insistir(op.id)} />
            <Botao fraco rotulo="Deixar como está no site" aoTocar={() => descartar(op.id)} />
          </>
        )}
        {op.situacao === 'recusado' && <Botao fraco rotulo="Tentar de novo" aoTocar={() => insistir(op.id)} />}
        {op.situacao !== 'conflito' && <Botao fraco perigo rotulo="Descartar" aoTocar={largar} />}
      </View>
    </View>
  )
}

export default function Pendencias({ fila, dados }) {
  const c = useTema()
  const parados = fila.filter((op) => op.situacao !== 'espera')
  const esperando = fila.filter((op) => op.situacao === 'espera')
  if (fila.length === 0) {
    return (
      <Painel style={{ padding: 26, alignItems: 'center', gap: 10 }}>
        <Icone nome="visto" cor={c.ok} tamanho={30} grosso={2.4} />
        <Texto t={0.95} p={600} cor={c.forte}>Nada para enviar</Texto>
        <Texto t={0.84} cor={c.suave} style={{ textAlign: 'center' }}>O que você marcar sem internet aparece aqui até chegar ao site.</Texto>
      </Painel>
    )
  }
  const bloco = (titulo, lista) =>
    lista.length > 0 && (
      <View style={{ gap: 10 }}>
        <Texto t={1} p={700} cor={c.forte}>{titulo}</Texto>
        {lista.map((op) => <Item key={op.id} op={op} dados={dados} />)}
      </View>
    )
  return (
    <View style={{ gap: 18 }}>
      {bloco('Precisam da sua decisão', parados)}
      {bloco('Esperando a internet', esperando)}
    </View>
  )
}
