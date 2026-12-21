/* A obra sem internet — o ObraDetalhe do site no celular: a capa, a faixa de
   informacoes, as etapas de lado e as observacoes. */
import { useMemo, useRef, useState } from 'react'
import { Pressable, ScrollView, TextInput, View } from 'react-native'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import {
  cardConcluido, cardsAdiantados, cardsQueValem, checksQueFaltamNoFim, corDoSetorDoCard, diasDaExecucao, estadoDaEtapa, estadoDaEtapaPara,
  estadoDoFaturamento, etapaAtual, hospedagensDaObra, nomeDoCard, prazoFinalDaObra, progressoDaObra, progressoExecucao, rotuloDaEtapa,
  rotuloPrioridadeObra, tituloDaObra, tomPrioridadeObra,
} from '../../../core/src/domain/obras'
import { corAdaptada, textoSobre } from '../../../core/src/utils/cor'
import { dataBR, dataExtensa, dataHora } from '../../../core/src/utils/formato'
import { RAIO, rem, useTema } from '../tema'
import { Avatar, Botao, Contagem, Janela, Painel, Pilha, Texto } from '../partes/Basicos'
import { Icone, SinalDaEtapa } from '../partes/Icones'
import CardSetor from '../partes/CardSetor'
import { anotar, mudarCheck } from '../dados/loja'
import { toqueNoCheck } from '../dados/regras'

const LARGURA_ETAPA = 256

function Info({ nome, children }) {
  const c = useTema()
  return (
    <View style={{ gap: 5 }}>
      <Texto t={0.68} p={700} cor={c.apagado} style={{ letterSpacing: 0.4, textTransform: 'uppercase' }}>{nome}</Texto>
      {children}
    </View>
  )
}

function Capa({ obra, cliente, dados, aoVoltar }) {
  const c = useTema()
  const tipo = obra.tipo === 'emergencia' ? 'emergencia' : 'padrao'
  const [de, ate] = c.capa[tipo]
  const titulo = tituloDaObra(obra, cliente)
  const etiquetas = (obra.etiquetas ?? []).map((id) => dados.carga.etiquetas.find((e) => String(e.id) === String(id?.id ?? id))).filter(Boolean)
  return (
    <View style={{ borderRadius: RAIO.lg, overflow: 'hidden', borderWidth: 1, borderColor: c.capaBorda[tipo] }}>
      <Svg style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={`capa-${tipo}`} x1="0" y1="0" x2="0.6" y2="1">
            <Stop offset="0" stopColor={de} />
            <Stop offset="1" stopColor={ate} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#capa-${tipo})`} />
      </Svg>
      <View style={{ paddingHorizontal: 22, paddingTop: 14, paddingBottom: 22 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Voltar para as obras" hitSlop={14} onPress={aoVoltar} style={{ alignSelf: 'flex-start', paddingVertical: 4, marginBottom: 4 }}>
          <Icone nome="voltar" cor="#ffffff" tamanho={19} />
        </Pressable>
        <Texto t={0.78} cor="rgba(255, 255, 255, 0.78)" numberOfLines={1}>Obras/{titulo}</Texto>
        <Texto t={1.5} p={700} cor="#ffffff" style={{ letterSpacing: -0.3, marginTop: 2 }}>{titulo}</Texto>
        <Texto t={0.88} cor="rgba(255, 255, 255, 0.9)" style={{ marginTop: 10, lineHeight: 18.5, fontStyle: obra.descricao ? 'normal' : 'italic' }}>
          {obra.descricao || 'sem descrição'}
        </Texto>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 14 }}>
          <View style={{ backgroundColor: 'rgba(255, 255, 255, 0.32)', borderRadius: RAIO.pilula, paddingHorizontal: 12, paddingVertical: 4 }}>
            <Texto t={0.68} p={800} cor="#ffffff" style={{ letterSpacing: 0.6 }}>{tipo === 'emergencia' ? 'EMERGÊNCIA' : 'PADRÃO'}</Texto>
          </View>
          {etiquetas.map((e) => (
            <View key={e.id} style={{ backgroundColor: corAdaptada(e.cor, c.escuro), borderRadius: RAIO.pilula, paddingHorizontal: 10, paddingVertical: 4 }}>
              <Texto t={0.68} p={700} cor={textoSobre(e.cor, c.escuro)}>{e.nome}</Texto>
            </View>
          ))}
        </View>
      </View>
    </View>
  )
}

function Barrinha({ quanto, style }) {
  const c = useTema()
  return (
    <View style={[{ height: 6, borderRadius: 3, backgroundColor: c.controleForte, overflow: 'hidden' }, style]}>
      <View style={{ height: 6, borderRadius: 3, width: `${quanto}%`, backgroundColor: c.ok }} />
    </View>
  )
}

function BlocoExecucao({ obra }) {
  const c = useTema()
  const dias = diasDaExecucao(obra)
  const [fundo, borda, acento] = obra.execucaoPrazo ? c.tom.ok : c.tom.vermelho
  const andamento = progressoExecucao(obra)
  return (
    <View style={{ gap: 8, paddingHorizontal: 11, paddingVertical: 9, borderRadius: RAIO.md, borderWidth: 1, borderColor: borda, backgroundColor: fundo }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
        <Icone nome="prazo" cor={acento} tamanho={14} />
        <Texto t={0.74} style={{ flex: 1, lineHeight: 14.5 }}>
          {obra.execucaoPrazo ? (
            <>
              Execução: <Texto t={0.74} p={700} cor={c.forte}>{dataBR(dias[0] ?? obra.execucaoInicio ?? obra.dataInicio)}</Texto> →{' '}
              <Texto t={0.74} p={700} cor={c.forte}>{dataBR(obra.execucaoPrazo)}</Texto>
            </>
          ) : (
            <>
              <Texto t={0.74} p={700} cor={c.forte}>Prazo da execução ainda não definido.</Texto> Até lá, os checks desta etapa ficam parados.
            </>
          )}
        </Texto>
      </View>
      {andamento && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Texto t={0.72}>Ensaios</Texto>
          <Barrinha quanto={andamento.geral} style={{ flex: 1 }} />
          <Texto t={0.72} p={700} cor={c.forte}>{andamento.geral}%</Texto>
        </View>
      )}
    </View>
  )
}

function Etapa({ etapa, obra, roteiro, dados, faturamento, aoTocar }) {
  const c = useTema()
  const estado = estadoDaEtapaPara(dados.usuario, estadoDaEtapa(roteiro, obra, etapa.numero))
  const adiantados = estado === 'bloqueada' ? cardsAdiantados(roteiro, obra, etapa.numero) : []
  const emParte = adiantados.length > 0
  const travadaInteira = estado === 'bloqueada' && !emParte
  const valem = cardsQueValem(etapa)
  const faltam = estado === 'concluida' ? checksQueFaltamNoFim(etapa, obra.checks) : []
  const anterior = rotuloDaEtapa(etapa.numero - 1)
  return (
    <Painel style={{ width: LARGURA_ETAPA, padding: 13, gap: 8, borderStyle: travadaInteira ? 'dashed' : 'solid', borderColor: travadaInteira ? c.controleBorda : c.painelBorda }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Texto t={1.02} p={700} cor={c.forte} numberOfLines={1} style={{ flexShrink: 1 }}>{etapa.nome || rotuloDaEtapa(etapa.numero)}</Texto>
        <SinalDaEtapa estado={emParte ? 'atual' : estado} c={c} />
        <Contagem style={{ marginLeft: 'auto' }}>{valem.filter((k) => cardConcluido(k, obra.checks)).length}/{valem.length}</Contagem>
      </View>
      {Boolean(etapa.descricao) && <Texto t={0.76} cor={c.apagado}>{etapa.descricao}</Texto>}
      {etapa.papel === 'execucao' && <BlocoExecucao obra={obra} />}
      <View style={{ gap: 10, opacity: travadaInteira ? 0.42 : 1 }}>
        {etapa.cards.map((card) => {
          const espera = emParte && !adiantados.includes(card)
          return (
            <CardSetor
              key={card.id} card={card} etapa={etapa} obra={obra} dados={dados} faturamento={faturamento}
              travado={travadaInteira || espera} espera={espera}
              aoTocar={(check) => aoTocar({ etapa, card, check, travado: travadaInteira || espera, anterior })}
            />
          )
        })}
      </View>
      {travadaInteira && <Texto t={0.73} cor={c.apagado}>Liberada quando a {anterior} fechar.</Texto>}
      {faltam.length > 0 && <Texto t={0.73} cor={c.apagado}>Para concluir a obra, falta marcar: {faltam.map((k) => k.titulo).join(', ')}.</Texto>}
    </Painel>
  )
}

function Resposta({ pedido, obra, aoFechar }) {
  const c = useTema()
  if (!pedido) return null
  const { check, card, dados, semSim } = pedido
  const marca = obra.checks[check.id]
  const responder = (desejo) => {
    mudarCheck({ obraId: obra.id, checkId: check.id, titulo: check.titulo, desejo })
    aoFechar()
  }
  const opcao = (resposta, rotulo, cor, icone, desligado) => {
    const atual = Boolean(marca) && marca.resposta === resposta
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: atual, disabled: desligado }}
        disabled={desligado}
        onPress={() => responder({ resposta })}
        style={({ pressed }) => ({
          flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 50, borderRadius: RAIO.md, borderWidth: 1.5,
          borderColor: atual ? cor : c.controleBorda, backgroundColor: atual || pressed ? c.controleForte : c.controle, opacity: desligado ? 0.4 : 1,
        })}
      >
        <Icone nome={icone} cor={cor} tamanho={18} grosso={3} />
        <Texto t={0.95} p={700} cor={c.forte}>{rotulo}</Texto>
      </Pressable>
    )
  }
  return (
    <Janela aberta aoFechar={aoFechar} titulo={check.titulo} sub={nomeDoCard(card, dados.nomeDoCargo)}>
      <Texto t={0.9}>
        {marca ? `Respondido: ${marca.resposta === false ? 'Não' : 'Sim'}. Quer trocar a resposta?` : 'Responda para marcar este check:'}
      </Texto>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {opcao(true, 'Sim', c.ok, 'visto', semSim)}
        {opcao(false, 'Não', c.respostaNao, 'xis', false)}
      </View>
      {semSim && <Texto t={0.8} cor={c.suave}>O Sim pede os dias da hospedagem, e isso só dá para fazer com internet.</Texto>}
      {Boolean(marca) && (
        <Pressable accessibilityRole="button" onPress={() => responder(null)} style={{ alignSelf: 'center', padding: 8 }}>
          <Texto t={0.84} p={600} cor={c.perigo}>Desmarcar o check</Texto>
        </Pressable>
      )}
    </Janela>
  )
}

export default function Obra({ obra, dados, aoVoltar, avisar }) {
  const c = useTema()
  const [pedido, setPedido] = useState(null)
  const [escrevendo, setEscrevendo] = useState(false)
  const [texto, setTexto] = useState('')
  const trilho = useRef(null)
  const rolou = useRef(false)

  const roteiro = useMemo(() => dados.roteiro(obra), [dados, obra])
  const cliente = dados.clientePorId(obra.clienteId)
  const numero = etapaAtual(roteiro, obra.checks)
  const corrente = roteiro.find((e) => e.numero === numero)
  const quanto = progressoDaObra(roteiro, obra.checks, hospedagensDaObra(obra))
  const membros = (obra.membros ?? []).map(dados.pessoaPorId).filter(Boolean)
  const tom = tomPrioridadeObra(obra)
  const prazoFinal = prazoFinalDaObra(roteiro, obra)
  const faturamento = estadoDoFaturamento(roteiro, obra)

  const tocar = ({ etapa, card, check, travado, anterior }) => {
    const r = toqueNoCheck({ usuario: dados.usuario, obra, roteiro, etapa, card, check, travado })
    if (r.acao === 'recado') avisar(travado ? `Este card abre quando a ${anterior} fechar.` : r.texto)
    else if (r.acao === 'perguntar') setPedido({ check, card, dados, semSim: r.semSim })
    else mudarCheck({ obraId: obra.id, checkId: check.id, titulo: check.titulo, desejo: r.acao === 'marcar' ? { resposta: null } : null })
  }

  /* abre rolada ate a etapa em que a obra esta, como no site */
  const irParaAtual = () => {
    if (rolou.current) return
    rolou.current = true
    const indice = Math.max(0, roteiro.findIndex((e) => e.numero === numero))
    trilho.current?.scrollTo({ x: indice * (LARGURA_ETAPA + 14), animated: false })
  }

  const salvarObservacao = () => {
    if (!texto.trim()) return
    anotar({ obraId: obra.id, texto })
    setTexto('')
    setEscrevendo(false)
  }

  return (
    <View style={{ gap: 14 }}>
      <Capa obra={obra} cliente={cliente} dados={dados} aoVoltar={aoVoltar} />

      <Painel style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 30, rowGap: 12, paddingHorizontal: 20, paddingVertical: 14 }}>
        <Info nome="Prioridade">
          <View style={{ alignSelf: 'flex-start', backgroundColor: c.prioridade[tom], borderRadius: RAIO.pilula, paddingHorizontal: 12, paddingVertical: 3 }}>
            <Texto t={0.85} p={700} cor={c.prioridadeTexto[tom]}>{rotuloPrioridadeObra(obra)}</Texto>
          </View>
        </Info>
        <Info nome="Data de início"><Texto t={0.85} p={600} cor={c.forte}>{dataExtensa(obra.dataInicio) || '—'}</Texto></Info>
        <Info nome="Prazo final">
          <Texto t={0.85} p={prazoFinal ? 600 : 400} cor={prazoFinal ? c.forte : c.apagado}>{prazoFinal ? dataExtensa(prazoFinal) : 'ao concluir os checks'}</Texto>
        </Info>
        {corrente && (
          <Info nome={`Setores da ${rotuloDaEtapa(numero)}`}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {corrente.cards.map((card) => {
                const feito = cardConcluido(card, obra.checks)
                const cor = corDoSetorDoCard(card, dados.corDoCargo)
                return (
                  <View key={card.id} style={{ borderWidth: 1.5, borderColor: cor, borderRadius: RAIO.pilula, paddingHorizontal: 11, paddingVertical: 2, opacity: feito ? 1 : 0.6 }}>
                    <Texto t={0.72} p={700} cor={cor}>{nomeDoCard(card, dados.nomeDoCargo)}{feito ? '  ✓' : ''}</Texto>
                  </View>
                )
              })}
            </View>
          </Info>
        )}
        <Info nome="Progresso">
          <Barrinha quanto={quanto} style={{ width: 150 }} />
          <Texto t={0.85} p={600} cor={c.forte}>{quanto}%</Texto>
        </Info>
        {membros.length > 0 && <Info nome="Membros"><Pilha pessoas={membros} tamanho={30} limite={5} /></Info>}
      </Painel>

      <ScrollView
        ref={trilho} horizontal showsHorizontalScrollIndicator={false} snapToInterval={LARGURA_ETAPA + 14} decelerationRate="fast"
        onContentSizeChange={irParaAtual} contentContainerStyle={{ gap: 14, alignItems: 'flex-start', paddingBottom: 8 }}
      >
        {roteiro.map((etapa) => (
          <Etapa key={etapa.id} etapa={etapa} obra={obra} roteiro={roteiro} dados={dados} faturamento={faturamento} aoTocar={tocar} />
        ))}
      </ScrollView>

      <View style={{ gap: 10, padding: 13, borderRadius: RAIO.lg, borderWidth: 1, borderColor: c.colunaBorda, backgroundColor: c.colunaFundo }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Texto t={1} p={700} cor={c.forte}>Observações</Texto>
          <Contagem>{(obra.observacoes ?? []).length}</Contagem>
          <Pressable
            accessibilityRole="button" accessibilityLabel="Nova observação" hitSlop={8} onPress={() => setEscrevendo(true)}
            style={{ marginLeft: 'auto', width: 32, height: 32, borderRadius: 16, backgroundColor: c.controle, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icone nome="mais" cor={c.texto} tamanho={16} />
          </Pressable>
        </View>
        {(obra.observacoes ?? []).length === 0 && (
          <Texto t={0.78} cor={c.apagado} style={{ textAlign: 'center', paddingVertical: 18 }}>Nada registrado ainda. Use o + para escrever a primeira.</Texto>
        )}
        {(obra.observacoes ?? []).map((o) => (
          <View key={o.id} style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 12, paddingVertical: 11, borderRadius: RAIO.md, borderWidth: 1, borderColor: c.linha, backgroundColor: c.superficie }}>
            <View style={{ flex: 1 }}>
              <Texto t={0.8} p={600} cor={c.forte} numberOfLines={1}>{o.autorNome}</Texto>
              <Texto t={0.81} selectable style={{ marginTop: 4, marginBottom: 7, lineHeight: 16.5 }}>{o.texto}</Texto>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                {o.naFila && <Icone nome="relogio" cor={c.suave} tamanho={11} grosso={2.2} />}
                <Texto t={0.68} cor={c.apagado}>{dataHora(o.enviadaEm)}{o.naFila ? ' · para enviar' : ''}</Texto>
              </View>
            </View>
            <Avatar nome={o.autorNome} foto={dados.pessoaPorId(o.autorId)?.foto} tamanho={34} style={{ alignSelf: 'center' }} />
          </View>
        ))}
      </View>

      <Resposta pedido={pedido} obra={obra} aoFechar={() => setPedido(null)} />

      <Janela aberta={escrevendo} aoFechar={() => setEscrevendo(false)} titulo="Nova observação" sub={tituloDaObra(obra, cliente)}>
        <TextInput
          value={texto} onChangeText={setTexto} multiline autoFocus placeholder="Escreva aqui" placeholderTextColor={c.apagado} accessibilityLabel="Texto da observação"
          style={{ minHeight: 110, maxHeight: 240, textAlignVertical: 'top', padding: 12, borderRadius: RAIO.md, borderWidth: 1, borderColor: c.controleBorda, backgroundColor: c.controle, color: c.forte, fontFamily: 'Inter', fontSize: rem(1) }}
        />
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
          <Botao fraco rotulo="Cancelar" aoTocar={() => setEscrevendo(false)} />
          <Botao rotulo="Salvar" desligado={!texto.trim()} aoTocar={salvarObservacao} />
        </View>
      </Janela>
    </View>
  )
}
