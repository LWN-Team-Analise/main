/* ============================================================
   As contas do modo sem internet — funcoes puras, sem tela, sem
   banco e sem rede.

   As regras das obras vem do SITE (core/src/domain); aqui mora so
   o que e do aplicativo: o que guardar, como somar o que esta na
   fila ao que veio do servidor, e o que fazer com cada item da
   fila quando a internet volta.
   ============================================================ */
import {
  CHECK_HOSPEDAGEM,
  CHECK_LIBERADO_FATURAMENTO,
  CHECK_FATURAR,
  CHECK_ANALISE_FATURAMENTO,
  MOTIVO_DA_TRAVA,
  RECADO_FATURAR_TRAVADO,
  aplicarRegraDaReserva,
  aplicarRegraDosGases,
  checkAbrePopup,
  ehCheckDaOS,
  ensaiosDeGases,
  estadoDoFaturamento,
  hospedagensDoCheck,
  obraFechada,
  oQueOCheckPede,
  podeFazer,
  roteiroVigente,
  travaDoCheck,
} from '../../../core/src/domain/obras'

const so = (o, campos) => Object.fromEntries(campos.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]))

/* ------------------------------------------------------------
   O que fica guardado no aparelho: so o que a tela sem internet
   usa. CPF, telefone, e-mail e o resto do cadastro nao entram.
   ------------------------------------------------------------ */

const DA_OBRA = [
  'id', 'clienteId', 'proposta', 'descricao', 'tipo', 'prioridade', 'dataInicio', 'dataConclusao',
  'execucaoInicio', 'execucaoPrazo', 'execucaoDias', 'checksProprios', 'criadoEm', 'criadoPorNome',
  'concluidaEm', 'checks', 'prazos', 'ensaios', 'execucao', 'tiposEnsaio', 'itens', 'membros',
  'horarios', 'hospedagens', 'observacoes', 'etiquetas', 'reserva', 'ordensServico',
]
const DO_ANEXO = ['id', 'nome', 'link', 'checkId', 'criadoEm']
const DO_CARGO = ['id', 'chave', 'nome', 'curto', 'cor', 'ordem', 'acessoTotal']
const DA_PESSOA = [
  'id', 'name', 'cargo', 'cargoId', 'cargoChave', 'cargoNome', 'cargoCor', 'permissoes', 'permissoesPessoais',
  'cargoPermissoes', 'regraCheck', 'acessoTotal', 'painelTv',
]

export const resumirUsuario = (user) => ({ ...so(user, DA_PESSOA), id: String(user.id) })

export function resumirCarga(carga, usuario) {
  const quadro = carga?.quadro ?? {}
  const equipe = carga?.equipe ?? {}
  /* o site so abre a tela de obras para quem tem a permissao: aqui tambem */
  const ve = podeFazer(usuario, 'ver_obras')
  const abertas = ve ? (quadro.obras ?? []).filter((o) => !obraFechada(o)) : []
  const clientes = new Set(abertas.map((o) => String(o.clienteId)))
  const gente = new Set(
    abertas.flatMap((o) => [
      ...(o.membros ?? []),
      ...Object.values(o.checks ?? {}).map((m) => m.feitoPor),
      ...(o.observacoes ?? []).map((n) => n.autorId),
    ].map(String)),
  )
  gente.add(String(usuario.id))
  return {
    obras: abertas.map((o) => ({ ...so(o, DA_OBRA), anexos: (o.anexos ?? []).map((a) => so(a, DO_ANEXO)) })),
    clientes: (quadro.clientes ?? [])
      .filter((c) => clientes.has(String(c.id)))
      .map((c) => so(c, ['id', 'nome', 'ordemPrioridade', 'imagemVersao'])),
    ensaios: (quadro.ensaios ?? []).map((e) => so(e, ['id', 'nome', 'classificacao'])),
    etiquetas: quadro.etiquetas ?? [],
    cargos: (equipe.cargos ?? []).map((c) => so(c, DO_CARGO)),
    pessoas: [...(equipe.usuarios ?? []), ...(equipe.antigos ?? [])]
      .filter((p) => gente.has(String(p.id)))
      .map((p) => so(p, ['id', 'nome', 'fotoVersao'])),
    roteiro: ve ? (carga?.roteiro ?? []) : [],
  }
}

export const chaveDaImagem = (tipo, item) => {
  const versao = tipo === 'cliente' ? item?.imagemVersao : item?.fotoVersao
  return versao ? `${tipo}:${item.id}:${versao}` : null
}

/* ------------------------------------------------------------
   O que a tela mostra: o que veio do servidor + o que esta na fila
   ------------------------------------------------------------ */

/** Soma a fila as obras. Item recusado ou em conflito nao entra: ali vale o site. */
export function somarFila(obras, fila, eu) {
  const espera = fila.filter((op) => op.situacao === 'espera')
  if (espera.length === 0) return obras
  return obras.map((obra) => {
    const minhas = espera.filter((op) => String(op.obraId) === String(obra.id))
    if (minhas.length === 0) return obra
    const checks = { ...obra.checks }
    const observacoes = [...(obra.observacoes ?? [])]
    for (const op of minhas) {
      if (op.tipo === 'marcar') {
        checks[op.checkId] = {
          feitoPor: String(eu.id),
          feitoEm: op.criadoEm,
          resposta: op.resposta ?? null,
          naFila: true,
        }
      } else if (op.tipo === 'desmarcar') {
        delete checks[op.checkId]
      } else if (op.tipo === 'observacao') {
        observacoes.unshift({
          id: `fila-${op.id}`,
          autorId: String(eu.id),
          autorNome: eu.name,
          texto: op.texto,
          enviadaEm: op.criadoEm,
          naFila: true,
        })
      }
    }
    return { ...obra, checks, observacoes }
  })
}

/** O roteiro que ESTA obra enxerga — a mesma conta de roteiroDaObra (DadosContext do site). */
export function roteiroDaObra(carga, obra) {
  const ensaio = (id) => carga.ensaios.find((e) => String(e.id) === String(id)) ?? null
  return aplicarRegraDaReserva(
    aplicarRegraDosGases(roteiroVigente(carga.roteiro, obra?.criadoEm, obra), ensaiosDeGases(obra, ensaio)),
    obra,
  )
}

/* ------------------------------------------------------------
   O toque num check, sem internet

   Devolve o que a tela faz:
     { acao: 'marcar' | 'desmarcar' }   vai para a fila na hora
     { acao: 'perguntar' }              abre o Sim/Nao
     { acao: 'recado', texto }          so explica
   ------------------------------------------------------------ */

const SO_COM_INTERNET = 'Isso só dá para fazer com internet.'

export function toqueNoCheck({ usuario, obra, roteiro, etapa, card, check, travado }) {
  const recado = (texto) => ({ acao: 'recado', texto })
  const marca = obra.checks?.[check.id]
  const trava = travaDoCheck(usuario, check, card, obra)

  if (travado) return recado('Esta etapa ainda não abriu.')
  if (ehCheckDaOS(check)) return recado(`Este check é marcado pelo LWN Control. ${SO_COM_INTERNET}`)
  if (trava) return recado(MOTIVO_DA_TRAVA[trava] ?? 'Você não marca este check.')
  if (marca?.semInformacao) {
    return recado(`Este check foi concluído sem a informação que ele pede. Preencher ou desmarcar: ${SO_COM_INTERNET.toLowerCase()}`)
  }

  const faturamento = estadoDoFaturamento(roteiro, obra)
  if (!marca && check.tipo === CHECK_FATURAR && faturamento?.liberado === false) return recado(RECADO_FATURAR_TRAVADO)
  if (!marca && check.tipo === CHECK_ANALISE_FATURAMENTO && faturamento?.aprovado === false) {
    return recado('A análise para liberar o faturamento só abre depois da aprovação dos protocolos.')
  }
  if (marca && check.tipo === CHECK_LIBERADO_FATURAMENTO && faturamento?.faturado) {
    return recado('Esta obra já foi faturada: a liberação não sai com o "Faturar" marcado.')
  }

  /* a hospedagem com dias escolhidos: o Nao e o desmarcar apagam os dias.
     Isso se decide no site, vendo os dias */
  if (check.tipo === CHECK_HOSPEDAGEM && hospedagensDoCheck(obra, check.id).length > 0) {
    return recado(`Esta hospedagem já tem dias escolhidos. Mudar: ${SO_COM_INTERNET.toLowerCase()}`)
  }
  if (check.simNao && !check.horario) {
    if (!marca && etapa.papel === 'execucao' && !obra.execucaoPrazo) return recado(FALTA_O_PRAZO)
    return { acao: 'perguntar', semSim: check.tipo === CHECK_HOSPEDAGEM }
  }
  if (checkAbrePopup(etapa, check)) {
    const pede = marca ? null : oQueOCheckPede(etapa, check, obra)
    return recado(pede ? `Este check pede ${pede}. ${SO_COM_INTERNET}` : `Este check abre uma janela própria. ${SO_COM_INTERNET}`)
  }
  if (!marca && etapa.papel === 'execucao' && !obra.execucaoPrazo) return recado(FALTA_O_PRAZO)
  return { acao: marca ? 'desmarcar' : 'marcar' }
}

const FALTA_O_PRAZO = `Falta definir o prazo da execução desta obra. ${SO_COM_INTERNET}`

/* ------------------------------------------------------------
   Entrar na fila

   Um check tem no maximo UM item esperando: marcar e desmarcar antes
   de a internet voltar se anula, e trocar o Sim pelo Nao fica so com
   o ultimo. `base` e como o check estava no site quando a pessoa
   mexeu: e com ela que se descobre, na volta, se alguem mexeu antes.
   ------------------------------------------------------------ */

const resumoDaMarca = (m) => (m ? { feitoPor: String(m.feitoPor ?? ''), feitoEm: m.feitoEm, resposta: m.resposta ?? null } : null)

/** { tirar: id | null, por: op | null } — o que mudar na fila. */
export function planejarCheck({ fila, usuario, obraId, checkId, noSite, desejo, agora, titulo }) {
  const mesmo = (op) =>
    op.usuario === String(usuario.id) &&
    op.tipo !== 'observacao' &&
    String(op.obraId) === String(obraId) &&
    String(op.checkId) === String(checkId)
  const antes = fila.find((op) => mesmo(op) && op.situacao === 'espera' && !op.enviando)
  const saindo = fila.some((op) => mesmo(op) && op.enviando)
  const base = saindo ? { minha: true } : antes ? antes.base : resumoDaMarca(noSite)

  /* voltou ao que o site ja tem: nao ha o que enviar */
  const igualAoSite =
    !saindo &&
    (desejo === null ? base === null : base !== null && (desejo.resposta ?? null) === (base.resposta ?? null))
  return {
    tirar: antes?.id ?? null,
    por: igualAoSite
      ? null
      : {
          usuario: String(usuario.id),
          situacao: 'espera',
          tipo: desejo === null ? 'desmarcar' : 'marcar',
          obraId: String(obraId),
          checkId: String(checkId),
          titulo,
          resposta: desejo?.resposta ?? null,
          base,
          criadoEm: agora,
        },
  }
}

/* ------------------------------------------------------------
   Sair da fila: o que fazer com CADA item, olhando a carga nova

     { faca: 'enviar' }
     { faca: 'pronto', nota }        o site ja esta como a pessoa queria
     { faca: 'conflito', motivo }    alguem mexeu no mesmo check
     { faca: 'recusado', motivo }    a obra fechou ou sumiu
   ------------------------------------------------------------ */

export function decidirEnvio(op, obra, eu, nomeDe = () => 'outra pessoa') {
  if (!obra) return { faca: 'recusado', motivo: 'Esta obra foi concluída, cancelada ou excluída enquanto você estava sem internet.' }

  if (op.tipo === 'observacao') {
    /* a resposta do envio anterior se perdeu no caminho: ela ja chegou?
       `tentou` sao as observacoes que a obra ja tinha antes daquele envio
       (e nao a hora: o relogio do aparelho pode estar errado) */
    const jaFoi =
      Array.isArray(op.tentou) &&
      (obra.observacoes ?? []).some(
        (n) => String(n.autorId) === String(eu.id) && n.texto === op.texto && !op.tentou.includes(String(n.id)),
      )
    return jaFoi ? { faca: 'pronto' } : { faca: 'enviar' }
  }

  const agora = resumoDaMarca(obra.checks?.[op.checkId])
  const base = op.base ?? null
  const minha = Boolean(agora) && agora.feitoPor === String(eu.id)
  const intocado = base?.minha
    ? minha || !agora
    : base === null
      ? agora === null
      : agora !== null && agora.feitoEm === base.feitoEm && agora.resposta === base.resposta && agora.feitoPor === base.feitoPor
  const quem = agora ? nomeDe(agora.feitoPor) : ''

  if (op.tipo === 'desmarcar') {
    if (!agora) return { faca: 'pronto' }
    if (intocado || op.forcar) return { faca: 'enviar' }
    return { faca: 'conflito', motivo: `Você desmarcou, mas ${quem} marcou de novo depois.` }
  }

  if (!agora) {
    if (base === null || base.minha || op.forcar) return { faca: 'enviar' }
    return { faca: 'conflito', motivo: 'Você trocou a resposta, mas alguém desmarcou este check depois.' }
  }
  if ((op.resposta ?? null) === agora.resposta) {
    return { faca: 'pronto', nota: minha ? null : `Já estava marcado por ${quem}.` }
  }
  if (op.resposta === null) return { faca: 'pronto', nota: `Já estava marcado por ${quem}.` }
  if (intocado || op.forcar) return { faca: 'enviar' }
  return {
    faca: 'conflito',
    motivo: `Você respondeu ${op.resposta ? 'Sim' : 'Não'}, mas ${quem} respondeu ${agora.resposta === false ? 'Não' : 'Sim'}.`,
  }
}
