/* O card de um setor dentro da etapa, com os checks — o CardSetor do site,
   sem o que so existe com internet (editar, arrastar, prazos). */
import { Pressable, View } from 'react-native'
import {
  CHECK_ANALISE_FATURAMENTO, CHECK_DEVOLUCAO_OS, CHECK_ENVIAR_OS, CHECK_EXECUCAO, CHECK_FATURAR, CHECK_FOCAL_POINT, CHECK_GASES,
  CHECK_HOSPEDAGEM, CHECK_PLANEJAMENTO, CHECK_PRAZO_EXECUCAO, CHECK_RESERVA, CHECK_RETIRADA, CHECK_RETIRADA_OS, CHECK_SEPARAR_OS,
  CHECK_TIPO_ENSAIO, anexoDaProposta, checkTemDonoProprio, checksExigidos, corDoSetorDoCard, ehCheckDaOS, ehPropostaTecnica,
  estadoDasFerramentasDaOS, estadoDoPrazo, estadoDoSolicitarOS, hospedagensDoCheck, nomeDaProposta, nomeDoCard,
  numeroDaOSAprovada, progressoExecucao, textoDoPeriodo, travaDoCheck,
} from '../../../core/src/domain/obras'
import { dataBR } from '../../../core/src/utils/formato'
import { RAIO, fraca, useTema } from '../tema'
import { Pilha, Texto } from './Basicos'
import { Icone } from './Icones'

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`

/** Os selos do fim da linha: [{ texto, os?, jeito? }] — os mesmos do site. */
function selosDoCheck({ obra, etapa, check, marca, faturamento }) {
  const feito = Boolean(marca)
  if (feito && marca.semInformacao) return [{ texto: 'sem informação', jeito: 'tracejado' }]
  const selos = []
  if (check.simNao && feito && typeof marca.resposta === 'boolean') {
    selos.push({ texto: marca.resposta ? 'Sim' : 'Não', jeito: marca.resposta ? 'sim' : 'nao' })
  }
  if (check.simNao && !feito) selos.push({ texto: 'Sim/Não', jeito: 'contorno' })
  if (check.tipo === CHECK_HOSPEDAGEM && marca?.resposta === true && hospedagensDoCheck(obra, check.id).length === 0) {
    selos.push({ texto: 'escolher os dias', os: 'aguardando' })
  }
  if (check.horario) {
    const horarios = obra.horarios?.[check.id] ?? []
    const dias = new Set(horarios.map((h) => h.dia)).size
    selos.push({
      texto:
        horarios.length === 0 ? 'definir horário' : horarios.length === 1 ? horarios[0].hora : dias === 1 ? `${horarios.length} pontos no dia` : `${dias} datas`,
    })
  }
  if (check.tipo === CHECK_FOCAL_POINT) {
    if (!feito) selos.push({ texto: 'escolher' })
    else if (marca.escolhidoNome) selos.push({ texto: marca.escolhidoNome.split(' ')[0] })
  }
  if (check.tipo === CHECK_TIPO_ENSAIO && !feito) selos.push({ texto: 'escolher' })
  if (check.tipo === CHECK_PLANEJAMENTO) {
    const itens = obra.itens ?? []
    const ensaios = obra.ensaios ?? []
    selos.push({ texto: itens.length > 0 ? plural(itens.length, 'item', 'itens') : ensaios.length === 0 ? 'escolher' : plural(ensaios.length, 'ensaio', 'ensaios') })
  }
  if (check.tipo === CHECK_EXECUCAO) {
    const andamento = progressoExecucao(obra)
    selos.push({ texto: andamento ? `${andamento.geral}%` : 'sem ensaios' })
  }
  if (check.tipo === CHECK_PRAZO_EXECUCAO) selos.push({ texto: obra.execucaoPrazo ? `até ${dataBR(obra.execucaoPrazo)}` : 'definir' })
  if (check.tipo === CHECK_RESERVA) {
    selos.push({ texto: obra.reserva?.veiculoId ? obra.reserva.veiculoNome : obra.reserva ? 'sem carro' : obra.execucaoPrazo ? 'reservar' : 'defina o prazo' })
  }
  if (check.tipo === CHECK_RETIRADA) selos.push({ texto: obra.reserva?.retirada ? 'retirado' : `retirar ${obra.reserva?.veiculoNome ?? ''}`.trim() })
  if (ehPropostaTecnica(etapa, check)) {
    const documento = anexoDaProposta(obra)
    selos.push(documento ? { texto: nomeDaProposta(documento), clipe: true } : { texto: 'anexar' })
  }
  if (ehCheckDaOS(check)) {
    const os = estadoDasFerramentasDaOS(obra)
    if (check.tipo === CHECK_ENVIAR_OS) {
      const pedido = estadoDoSolicitarOS(obra)
      selos.push(
        feito
          ? { texto: numeroDaOSAprovada(obra) ?? 'aprovada', os: 'aprovada' }
          : pedido === 'aguardando'
            ? { texto: 'aguardando aprovação', os: 'aguardando' }
            : pedido === 'reprovada'
              ? { texto: 'reprovada', os: 'reprovada' }
              : { texto: 'sem OS' },
      )
    } else if (check.tipo === CHECK_SEPARAR_OS) {
      selos.push(feito ? { texto: 'TAGs separadas', os: 'aprovada' } : os?.separacao ? { texto: 'aguardando separação', os: 'aguardando' } : { texto: 'sem OS aprovada' })
    } else if (check.tipo === CHECK_RETIRADA_OS) {
      selos.push(
        feito
          ? { texto: 'retirada', os: 'aprovada' }
          : !os?.retirada
            ? { texto: 'sem OS aprovada' }
            : os.retirada === 'bloqueada'
              ? { texto: 'após a separação', travado: true }
              : { texto: 'aguardando retirada', os: 'aguardando' },
      )
    } else if (check.tipo === CHECK_DEVOLUCAO_OS) {
      selos.push(feito ? { texto: 'devolvida', os: 'aprovada' } : os?.devolucao === 'bloqueada' ? { texto: 'após a retirada', travado: true } : { texto: 'aguardando devolução', os: 'aguardando' })
    }
  }
  if (!feito && check.tipo === CHECK_FATURAR && faturamento?.liberado === false) selos.push({ texto: 'após a liberação', travado: true })
  if (!feito && check.tipo === CHECK_ANALISE_FATURAMENTO && faturamento?.aprovado === false) selos.push({ texto: 'após os protocolos', travado: true })
  if (check.tipo === CHECK_GASES) selos.push(check.opcional ? { texto: 'opcional', jeito: 'neutro' } : { texto: 'obrigatório', jeito: 'alerta' })
  return selos
}

function Selo({ selo, cor }) {
  const c = useTema()
  const { texto, os, jeito, travado, clipe } = selo
  let letra = cor
  let fundo = fraca(cor, 0.16)
  let borda = 'transparent'
  let tracejado = false
  if (os) [letra, fundo] = [c.os[os], fraca(c.os[os], 0.16)]
  else if (travado || jeito === 'neutro') [letra, fundo] = [c.suave, c.controleForte]
  else if (jeito === 'sim') [letra, fundo] = [c.ok, fraca(c.ok, 0.16)]
  else if (jeito === 'nao') [letra, fundo] = [c.respostaNao, fraca(c.respostaNao, 0.18)]
  else if (jeito === 'alerta') [letra, fundo] = [c.prazoPerto, fraca(c.prazoPerto, 0.18)]
  else if (jeito === 'vencido') [letra, fundo] = [c.prazoVencido, fraca(c.prazoVencido, 0.16)]
  else if (jeito === 'contorno') [fundo, borda] = ['transparent', fraca(cor, 0.55)]
  else if (jeito === 'tracejado') [letra, fundo, borda, tracejado] = [c.prazoPerto, 'transparent', fraca(c.prazoPerto, 0.7), true]
  return (
    <View
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 3, maxWidth: 150, paddingHorizontal: 7, paddingVertical: 1.5, borderRadius: RAIO.pilula,
        backgroundColor: fundo, borderWidth: 1, borderColor: borda, borderStyle: tracejado ? 'dashed' : 'solid',
      }}
    >
      {travado && <Icone nome="cadeado" cor={letra} tamanho={10} grosso={2.6} />}
      {clipe && <Icone nome="clipe" cor={letra} tamanho={10} grosso={2.6} />}
      <Texto t={0.62} p={800} cor={letra} numberOfLines={1} style={{ flexShrink: 1 }}>{texto}</Texto>
    </View>
  )
}

function Caixinha({ cor, feito, nao, deOutro }) {
  const c = useTema()
  const cheia = nao ? c.respostaNao : cor
  return (
    <View
      style={{
        width: 15, height: 15, marginTop: 1, borderRadius: 4, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
        borderColor: feito ? cheia : deOutro ? c.apagado : cor, borderStyle: deOutro && !feito ? 'dashed' : 'solid', backgroundColor: feito ? cheia : 'transparent',
      }}
    >
      {feito && <Icone nome={nao ? 'xis' : 'visto'} cor={c.superficie} tamanho={11} grosso={3.4} />}
    </View>
  )
}

export default function CardSetor({ card, etapa, obra, dados, faturamento, travado, espera, aoTocar }) {
  const c = useTema()
  const { usuario } = dados
  const exigidos = checksExigidos(card)
  const feitas = exigidos.filter((k) => obra.checks[k.id]).length
  const pronto = exigidos.length > 0 && feitas === exigidos.length
  const travas = card.checks.filter((k) => !ehCheckDaOS(k)).map((k) => travaDoCheck(usuario, k, card, obra))
  const deOutro = travas.length > 0 && travas.every(Boolean)
  const cor = corDoSetorDoCard(card, dados.corDoCargo)

  const vistos = new Set()
  const gente = card.checks
    .map((k) => obra.checks[k.id])
    .filter(Boolean)
    .sort((a, b) => String(b.feitoEm).localeCompare(String(a.feitoEm)))
    .map((m) => String(m.feitoPor ?? ''))
    .filter((id) => id && !vistos.has(id) && vistos.add(id))
    .map(dados.pessoaPorId)
    .filter(Boolean)

  return (
    <View
      style={[
        { borderWidth: 1.5, borderColor: cor, borderRadius: RAIO.md, borderStyle: espera ? 'dashed' : 'solid', paddingHorizontal: 12, paddingVertical: 11, opacity: espera ? 0.42 : deOutro && !travado ? 0.62 : 1 },
        pronto && { boxShadow: `0px 0px 0px 2px ${c.ok}` },
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <Texto t={0.86} p={700} cor={cor} numberOfLines={1} style={{ flex: 1 }}>{nomeDoCard(card, dados.nomeDoCargo)}</Texto>
        {(Boolean(espera) || (deOutro && !travado)) && (
          <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: c.controleForte, alignItems: 'center', justifyContent: 'center' }}>
            <Icone nome="cadeado" cor={c.suave} tamanho={13} />
          </View>
        )}
        <View style={{ backgroundColor: fraca(cor, 0.14), borderRadius: RAIO.pilula, paddingHorizontal: 8, paddingVertical: 2 }}>
          <Texto t={0.66} p={700} cor={cor}>{feitas}/{exigidos.length}</Texto>
        </View>
        {gente.length > 0 && <Pilha pessoas={gente} tamanho={20} limite={4} />}
      </View>

      {(card.etiquetas ?? []).length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
          {card.etiquetas.map((e) => (
            <View key={e.id} style={{ backgroundColor: e.cor, borderRadius: RAIO.pilula, paddingHorizontal: 9, paddingVertical: 2 }}>
              <Texto t={0.66} p={700} cor="#ffffff">{e.nome}</Texto>
            </View>
          ))}
        </View>
      )}

      <View style={{ gap: 2 }}>
        {card.checks.map((check) => {
          const marca = obra.checks[check.id]
          const feito = Boolean(marca)
          const trava = travaDoCheck(usuario, check, card, obra)
          const alheio = Boolean(trava) && !ehCheckDaOS(check)
          const prazo = obra.prazos?.checks?.[check.id] ?? null
          const situacao = estadoDoPrazo(prazo, dados.hoje, { feito })
          const selos = selosDoCheck({ obra, etapa, check, marca, faturamento })
          if (prazo && !feito) {
            selos.push({ texto: dataBR(prazo).slice(0, 5), jeito: situacao === 'vencido' ? 'vencido' : situacao === 'perto' ? 'alerta' : 'neutro' })
          }
          if (checkTemDonoProprio(check)) {
            selos.push(...check.cargos.map((s) => ({ texto: String(dados.cargoPorChave(s)?.curto ?? s).toUpperCase() })))
          }
          const periodos = check.tipo === CHECK_HOSPEDAGEM ? hospedagensDoCheck(obra, check.id) : []
          return (
            <View key={check.id}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: feito }}
                accessibilityLabel={check.titulo}
                accessibilityHint={marca?.naFila ? 'Guardado no aparelho, ainda não enviado' : undefined}
                onPress={() => aoTocar(check)}
                style={({ pressed }) => ({
                  flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 7, rowGap: 3, minHeight: 30, paddingHorizontal: 5, paddingVertical: 6,
                  borderRadius: RAIO.sm, backgroundColor: pressed ? c.controleForte : 'transparent', opacity: feito ? 0.78 : alheio && !deOutro ? 0.55 : 1,
                })}
              >
                <Caixinha cor={cor} feito={feito} nao={marca?.resposta === false && check.simNao} deOutro={alheio} />
                <Texto t={0.76} style={{ flex: 1, minWidth: 90, lineHeight: 15, textDecorationLine: feito ? 'line-through' : 'none' }}>{check.titulo}</Texto>
                {marca?.naFila && (
                  <View style={{ marginTop: 1 }}>
                    <Icone nome="relogio" cor={c.suave} tamanho={13} grosso={2.2} />
                  </View>
                )}
                {selos.length > 0 && (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 4, marginLeft: 'auto' }}>
                    {selos.map((s, i) => (
                      <Selo key={i} selo={s} cor={cor} />
                    ))}
                  </View>
                )}
              </Pressable>
              {periodos.map((p) => (
                <View key={p.id} style={{ flexDirection: 'row', gap: 7, paddingLeft: 23, paddingRight: 5, paddingVertical: 4, opacity: p.feito || p.feitoEm ? 0.78 : 1 }}>
                  <Caixinha cor={cor} feito={Boolean(p.feito || p.feitoEm)} />
                  <Texto t={0.76} style={{ flex: 1 }}>{textoDoPeriodo(p)}</Texto>
                </View>
              ))}
            </View>
          )
        })}
      </View>
    </View>
  )
}
