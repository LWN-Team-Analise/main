import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import AppShell from '@/components/AppShell/AppShell'
import Avatar from '@/components/Avatar/Avatar'
import Modal from '@/components/Modal/Modal'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import { CampoArea } from '@/components/Campo/Campo'
import { useDados } from '@/context/DadosContext'
import { useAuth } from '@/context/AuthContext'
import { useTheme } from '@/context/ThemeContext'
import {
  anexoDaProposta,
  avisoDeEtapa,
  cardConcluido,
  cardsAdiantados,
  cardsQueValem,
  checksQueFaltamNoFim,
  chaveDoCargo,
  CHECK_EXECUCAO,
  CHECK_PLANEJAMENTO,
  CHECK_PRAZO_EXECUCAO,
  ETAPA_DA_AVALIACAO,
  CHECK_RESERVA,
  CHECK_RETIRADA,
  CHECK_TIPO_ENSAIO,
  CHECK_FOCAL_POINT,
  CHECK_PESQUISA,
  CHECK_ENVIAR_OS,
  CHECK_LIBERADO_FATURAMENTO,
  CHECK_HOSPEDAGEM,
  hospedagensDoCheck,
  hospedagensPendentes,
  listaDePeriodos,
  RECADO_LIBERACAO_FATURADA,
  estadoDoFaturamento,
  checkAbrePopup,
  checkDoPrazoDaExecucao,
  corDoSetorDoCard,
  destinoDoCheckNoControl,
  diasAte,
  diasDaExecucao,
  ehCheckDaOS,
  ehMembroDaObra,
  ehPropostaTecnica,
  estadoDaEtapaPara,
  janelaDaRetirada,
  motivoDoCancelamento,
  nomeDoCard,
  obraCancelada,
  oQueOCheckPede,
  podeEditarCheck,
  podeReservarCarro,
  prazoFinalDaObra,
  PREFIXO_PROPOSTA,
  resumoDosDias,
  rotuloPrioridadeObra,
  tiposDoComercial,
  tituloDaObra,
  tomPrioridadeObra,
} from '@/domain/obras'
import { nomeDoLink } from '@/domain/anexos'
import { textoSobre } from '@/utils/cor'
import { dataBR, dataExtensa, dataHora, hojeISO } from '@/utils/formato'
import ModalCard from './ModalCard'
import ModalCheck from './ModalCheck'
import ModalCancelarObra from './ModalCancelarObra'
import ModalResposta from './ModalResposta'
import ModalProposta from './ModalProposta'
import ModalReserva from './ModalReserva'
import ModalTipoEnsaio from './ModalTipoEnsaio'
import ModalFocalPoint from './ModalFocalPoint'
import ModalSolicitarOS from './ModalSolicitarOS'
import ModalRegistro from '@/pages/Frotas/ModalRegistro'
import * as frotasApi from '@/services/frotasService'
import { lerArquivo, salvarArquivo } from './arquivos'
import ModalPrazo from './ModalPrazo'
import ModalPlanejamento from './ModalPlanejamento'
import ModalExecucao from './ModalExecucao'
import ModalPeriodo from './ModalPeriodo'
import ModalEtapa from './ModalEtapa'
import ModalFechaEtapa from './ModalFechaEtapa'
import ModalChat from './ModalChat'
import ModalMembrosObra from './ModalMembrosObra'
import ModalHorario from './ModalHorario'
import PedidoInclusao from '@/components/PedidoInclusao/PedidoInclusao'
import Rastreabilidade from './Rastreabilidade'
import ModalEtiquetas from './ModalEtiquetas'
import ModalAnexos from './ModalAnexos'
import { useArquivosLiberados } from './useArquivosLiberados'
import ModalFerramentas from './ModalFerramentas'
import ModalAvaliacoesObra from './ModalAvaliacoesObra'
import ModalObra from './ModalObra'
import CardSetor from './CardSetor'
import ModalEnviarFormulario from '@/components/FormularioCliente/ModalEnviarFormulario'
import { doCliente as avaliacoesDeCliente } from '@/domain/avaliacoesObra'
import { carregarEnvios } from '@/services/enviosService'
import { useArrasteDeChecks } from './arrasteChecks'
import { Icone } from './IconesObra'
import './ObraDetalhe.css'


/**
 * A tela da obra.
 *
 * `somenteLeitura` e o modo que a aba Concluidas usa: a obra aparece
 * INTEIRA — capa, etapas, checks marcados, observacoes, chat, etiquetas,
 * anexos —, so que nada aceita escrita. Nao e "esconder os botoes": os
 * botoes de gravar somem, os campos ficam desabilitados e o servidor
 * recusa igual, porque obra encerrada e registro, e registro que se pode
 * alterar depois de fechado nao serve de registro.
 *
 * A prop e so a PORTA de entrada: quem manda de verdade e `soLeitura`,
 * logo abaixo, que soma a ela o estado da propria obra. Uma obra fechada
 * aberta pela rota de Obras (um link antigo, o botao de voltar do
 * navegador) tem de vir travada do mesmo jeito — a trava e da obra, nao
 * do caminho por onde se chegou nela.
 *
 * `voltarPara` diz de onde a pessoa veio. Aberta pela aba Concluidas, ela
 * volta para la — nao faria sentido cair no quadro de obras abertas.
 */
export default function ObraDetalhe({ somenteLeitura = false, voltarPara = '/app/obras' }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { isDark } = useTheme()
  const {
    obraPorId,
    clientePorId,
    pessoaPorId,
    clientes,
    roteiroDaObra,
    cargoPorChave,
    corSuaveDoCargo,
    nomeDoCargo,
    alternarCheck,
    responderCheck,
    definirHospedagem,
    alternarHospedagem,
    concluirCheck,
    adicionarAnexo,
    baixarAnexo,
    entrarNaObra,
    definirPrazo,
    execucaoDaObra,
    removerObra,
    adicionarObservacao,
    editarObservacao,
    removerObservacao,
    etiquetasDaObra,
    atualizarObra,
    etapaDaObra,
    progresso,
    estadoEtapa,
    concluida,
    prontaParaConcluir,
    concluirObra,
    rotuloEtapa,
    carregando,
    pode,
    ordenarChecks,
    equipe,
    recarregar,
  } = useDados()

  const [novaObs, setNovaObs] = useState(false)
  const [texto, setTexto] = useState('')
  const [editandoObs, setEditandoObs] = useState(null)

  /* Concluir a obra: dois passos de propósito.
     `concluindo` abre o formulário (a observação, que é opcional);
     `confirmandoFim` é o segundo clique, o que grava. */
  const [concluindo, setConcluindo] = useState(false)
  const [obsFinal, setObsFinal] = useState('')
  const [confirmandoFim, setConfirmandoFim] = useState(false)
  const [fechando, setFechando] = useState(false)

  /* pop-ups do roteiro: guardam o alvo (etapa/card/check) e abrem */
  const [editandoEtapa, setEditandoEtapa] = useState(null) // {etapa} | {novo:true}
  const [editandoCard, setEditandoCard] = useState(null) // {etapa, card?}
  const [editandoCheck, setEditandoCheck] = useState(null) // {card, check?}
  /* o recado de "acabei a minha parte desta etapa" — o mesmo do card
     do quadro, para a resposta nao depender de por onde se marcou */
  const [avisoEtapa, setAvisoEtapa] = useState(null)
  const [menuFlutuante, setMenuFlutuante] = useState(false)
  /* a pergunta Sim/Nao de um check de card de pergunta: {card, check} */
  const [respondendo, setRespondendo] = useState(null)
  /* o check que pede informacao, para quem pode concluir sem ela
     (atualizacao 36): {etapa, card, check, pede, marcado} */
  const [semInfo, setSemInfo] = useState(null)
  /* a "Proposta tecnica" da 1a etapa, que pede o documento: {card, check} */
  const [propondo, setPropondo] = useState(null)
  /* abriu a proposta e acabou de entrar na obra por causa disso */
  const [entrouAgora, setEntrouAgora] = useState(false)
  /* o prazo sendo definido: {tipo: 'check', id, nome, prazo} —
     ou, pelo "Prazos dos checks" da etapa, {nome, checks: [...]} para a
     pessoa escolher o check */
  const [prazoAlvo, setPrazoAlvo] = useState(null)
  /* os dois checks dos ensaios abrem pop-up proprio: {card, check} */
  const [planejando, setPlanejando] = useState(null)
  /* o "Tipo de ensaio" do Comercial (atualizacao 54): { card, check } */
  const [tipoEnsaio, setTipoEnsaio] = useState(null)
  /* o "Determinar Focal Point" (atualizacao 55): { card, check } */
  const [focal, setFocal] = useState(null)
  /* a pesquisa de satisfacao (5a etapa, atualizacao 67): o pop-up de envio */
  const [pesquisa, setPesquisa] = useState(false)
  /* o que o site mandou ao cliente desta obra, e as avaliacoes de
     colaborador dela (o botao Avaliações, atualizacao 77) */
  const [enviosCliente, setEnviosCliente] = useState([])
  const [colaboradores, setColaboradores] = useState([])
  const [avaliacoes, setAvaliacoes] = useState(false)
  /* o "Solicitar OS" aberto aqui (a tela do Almoxarife num pop-up) */
  const [solicitandoOS, setSolicitandoOS] = useState(false)
  const [executando, setExecutando] = useState(null)
  /* o periodo de execucao (entrada em campo -> prazo final) */
  const [periodo, setPeriodo] = useState(false)
  /* tentou marcar check da execucao sem o prazo da execucao */
  const [faltaPrazoExecucao, setFaltaPrazoExecucao] = useState(false)
  const [faltaPrazoReserva, setFaltaPrazoReserva] = useState(false)
  /* o carro da obra (atualizacao 23): a reserva (1a etapa) e a
     retirada (3a etapa), que e a saida da aba Frotas aberta aqui */
  const [reservando, setReservando] = useState(null)
  const [retirada, setRetirada] = useState(null)
  const [semFrota, setSemFrota] = useState('')
  /* a liberacao do faturamento nao sai com o "Faturar" marcado (atualizacao 58) */
  const [liberacaoFaturada, setLiberacaoFaturada] = useState(false)

  /* pop-ups da obra */
  const [chat, setChat] = useState(false)
  const [verMembros, setVerMembros] = useState(false)
  /* o check com horario aberto: { card, check } */
  const [horario, setHorario] = useState(null)
  const [etiquetas, setEtiquetas] = useState(false)
  const [anexos, setAnexos] = useState(false)
  /* as ferramentas das O.S. do LWN Control (o botao ao lado do Editar) */
  const [ferramentas, setFerramentas] = useState(false)
  const [editandoObra, setEditandoObra] = useState(false)
  /* a exclusao da obra concluida — o "sim" que abre a caixa de
     confirmacao, que por sua vez pede o segundo */
  const [apagando, setApagando] = useState(false)
  /* o cancelamento da obra aberta, com o motivo (atualizacao 59) */
  const [cancelandoObra, setCancelandoObra] = useState(false)

  const obra = obraPorId(id)
  /* a proposta e os anexos no SharePoint abrem para qualquer pessoa da equipe */
  const arquivos = useArquivosLiberados(obra, anexos || Boolean(propondo))

  /* o recado de um arraste recusado (check do sistema fora da etapa) */
  const [avisoRoteiro, setAvisoRoteiro] = useState(null)
  /* arrastar um check aqui dentro mexe SO nesta obra (os checks
     proprios dela — ver db/atualizacao-18.sql.txt) */
  const arraste = useArrasteDeChecks({
    ordenar: (cardId, checkIds) => ordenarChecks(cardId, checkIds, obra?.id),
    aoRecusar: setAvisoRoteiro,
  })

  /* As etapas ficam lado a lado, e no celular so cabe uma na tela: a obra
     abria na 1a e era preciso arrastar ate a atual. Agora ela abre ja
     rolada ate a etapa em que esta — so quando a atual nao esta inteira
     a vista (no computador, com tres ou quatro na tela, quase nunca
     mexe). Uma vez por obra: depois de arrastar, ou com a etapa fechando
     enquanto a pessoa esta ali, a tela fica onde ela deixou. */
  const trilhoRef = useRef(null)
  const rolouNaObra = useRef(null)
  const obraId = obra?.id ?? null

  /* os envios ao cliente desta obra: relidos a cada check marcado, que e
     quando a 2a ou a 5a etapa podem ter disparado a mensagem */
  const marcasDaObra = obra ? Object.keys(obra.checks ?? {}).length : 0
  const obraDosEnvios = useRef(null)
  const lerEnvios = useCallback(() => {
    if (!obraId) return
    /* a resposta de uma obra que ja nao e a da tela fica para tras */
    if (obraDosEnvios.current !== obraId) {
      obraDosEnvios.current = obraId
      setEnviosCliente([])
      setColaboradores([])
    }
    carregarEnvios({ obraId })
      .then((lidos) => {
        if (obraDosEnvios.current !== obraId) return
        setEnviosCliente(lidos.envios)
        setColaboradores(lidos.colaboradores)
      })
      .catch(() => {
        /* sem permissao de ver (ou sem a atualizacao 67): os checks seguem sem o selo */
      })
  }, [obraId])
  useEffect(() => {
    lerEnvios()
  }, [lerEnvios, marcasDaObra])
  const etapasNaTela = obra ? roteiroDaObra(obra).length : 0
  useEffect(() => {
    const trilho = trilhoRef.current
    if (!trilho || !obraId || rolouNaObra.current === obraId) return
    const atual = trilho.querySelector('.etapa[data-atual]')
    if (!atual) return
    rolouNaObra.current = obraId
    const caixa = trilho.getBoundingClientRect()
    const dela = atual.getBoundingClientRect()
    if (dela.left >= caixa.left - 1 && dela.right <= caixa.right + 1) return
    const recuo = parseFloat(getComputedStyle(trilho).paddingLeft) || 0
    trilho.scrollLeft += dela.left - caixa.left - recuo
  }, [obraId, etapasNaTela])

  if (carregando && !obra) {
    return (
      <AppShell>
        <p className="detalhe__carregando">Carregando obra...</p>
      </AppShell>
    )
  }
  if (!obra) return <Navigate to="/app/obras" replace />

  const cliente = clientePorId(obra.clienteId)
  const nomeDaObra = tituloDaObra(obra, cliente)
  const quantasAvaliacoes = [...colaboradores, ...avaliacoesDeCliente(enviosCliente)].filter((a) => a.respondidoEm).length
  /* o que o Comercial respondeu no cadastro do cliente (atualizacoes 39 e
     59): a refeicao, a hospedagem e o faturamento, para quem toca a obra */
  const doCliente = [
    cliente?.ofereceAlimentacao === true && 'Cliente oferece alimentação',
    cliente?.ofereceAlimentacao === false && 'Cliente não oferece alimentação',
    cliente?.hospedagem && `Colaborador fica em ${cliente.hospedagem === 'airbnb' ? 'Airbnb' : 'hotel'}`,
    cliente?.faturaAposDocumento === true && 'Fatura só após o documento digital liberado',
  ].filter(Boolean)
  /* a trava vale pela ROTA (aba Concluídas) ou pela própria obra estar
     encerrada — o que vier primeiro */
  const soLeitura = somenteLeitura || concluida(obra)
  /* o roteiro que ESTA obra enxerga: o que foi criado depois dela nao
     entra, e o que saiu depois dela continua aqui */
  const roteiro = roteiroDaObra(obra)
  /* onde aparece o "Avaliação de colaborador": junto da pesquisa do cliente;
     sem ela no roteiro, no ultimo card da 5a etapa (ou da ultima que tem card) */
  const cardDasAvaliacoes =
    roteiro.flatMap((e) => e.cards).find((c) => c.checks.some((k) => k.tipo === CHECK_PESQUISA))?.id ??
    roteiro.filter((e) => e.numero <= ETAPA_DA_AVALIACAO && e.cards.length > 0).at(-1)?.cards.at(-1)?.id
  /* o "Faturar" do Administrativo espera o "Liberado para faturamento" do Comercial */
  const faturamento = estadoDoFaturamento(roteiro, obra)

  /**
   * Marcar um check, e — quando for o caso — anunciar o fechamento.
   *
   * A conta do aviso e feita ANTES de gravar, com o mapa de checks que
   * a tela tem agora: depois da gravacao o `recarregar` ja trouxe o
   * estado novo, e nao daria mais para saber se ESTE clique foi o que
   * fechou a sua parte. Desmarcar nunca anuncia nada.
   */
  const marcarCheck = (checkId) => {
    if (!obra.checks?.[checkId]) {
      const novo = avisoDeEtapa(roteiro, obra, checkId, chaveDoCargo(user))
      if (novo) setAvisoEtapa(novo)
    }
    alternarCheck(obra.id, checkId)
  }

  /**
   * O clique num check. Quatro caminhos, conforme o CHECK (e nao o card):
   *
   *   - "Planejamento de ensaios" abre a escolha dos ensaios (arrastar);
   *   - "Execucao dos ensaios" abre a execucao dia a dia;
   *   - check de pergunta (check.simNao) abre o Sim/Nao;
   *   - o resto marca e desmarca no clique, como sempre.
   *
   * Na etapa de EXECUCAO nada se marca sem o prazo DA EXECUCAO (o
   * servidor recusa igual): em vez de deixar o check piscar, a tela ja
   * diz o motivo. Desmarcar continua livre.
   *
   * O "Prazo da execucao" (1a etapa) nao marca no clique: abre o periodo
   * de execucao, e definir o prazo e que marca ele. A "Proposta tecnica"
   * (1a etapa) tambem nao: abre o pop-up do documento, e anexar e que
   * marca ela.
   */
  /* a Retirada do carro: com o carro ja retirado, mostra a reserva; senao
     abre a saida da aba Frotas com o carro e a obra ja escolhidos */
  const abrirRetirada = async (card, check) => {
    if (obra.reserva?.retirada) {
      setReservando({ card, check })
      return
    }
    if (!pode('ver_frotas') || !pode('registrar_frota')) {
      setSemFrota('Registrar a retirada do carro pede as permissões "Frotas" e "Registrar saída e devolução de veículo".')
      return
    }
    /* o carro reservado so sai a partir do primeiro dia da execucao, ou da
       vespera liberada por quem concede o carro (atualizacao 54) */
    const janela = obra.reserva?.veiculoId ? janelaDaRetirada(obra) : null
    if (janela && hojeISO() < janela.aPartirDe) {
      setSemFrota(
        janela.liberada
          ? `A retirada deste carro foi liberada a partir de ${dataBR(janela.aPartirDe)}, a véspera da obra.`
          : `O carro desta obra só sai a partir de ${dataBR(janela.primeiro)}, o primeiro dia da execução. Para retirar na véspera, peça a quem concede o carro para liberar, no check "Reserva de carro".`,
      )
      return
    }
    try {
      const [veiculos, rodizio] = await Promise.all([
        frotasApi.carregarVeiculos(),
        frotasApi.carregarRodizio().catch(() => null),
      ])
      setRetirada({ veiculos, rodizio })
    } catch (e) {
      setSemFrota(e.message)
    }
  }

  const abrirCheck = (etapa, card, check) => {
    if (check.tipo === CHECK_LIBERADO_FATURAMENTO && obra.checks?.[check.id] && faturamento.faturado) {
      setLiberacaoFaturada(true)
      return
    }
    /* os checks da O.S. se preenchem no LWN Control */
    if (ehCheckDaOS(check)) {
      const destino = destinoDoCheckNoControl(user, check, obra)
      /* o "Solicitar OS" abre o pedido aqui, sem sair da obra */
      if (destino && check.tipo === CHECK_ENVIAR_OS) setSolicitandoOS(true)
      else if (destino) window.location.assign(destino)
      return
    }
    if (check.tipo === CHECK_RESERVA) {
      /* a reserva e por periodo: sem o prazo da execucao nao ha dias
         para saber quais carros estao livres (a reserva que ja existe
         continua podendo ser vista) */
      if (!obra.execucaoPrazo && !obra.reserva) {
        setFaltaPrazoReserva(true)
        return
      }
      setReservando({ card, check })
      return
    }
    if (check.tipo === CHECK_RETIRADA) {
      abrirRetirada(card, check)
      return
    }
    if (check.tipo === CHECK_PRAZO_EXECUCAO) {
      setPeriodo(true)
      return
    }
    if (check.tipo === CHECK_PLANEJAMENTO) {
      setPlanejando({ card, check })
      return
    }
    if (check.tipo === CHECK_TIPO_ENSAIO) {
      setTipoEnsaio({ card, check })
      return
    }
    if (check.tipo === CHECK_FOCAL_POINT) {
      setFocal({ card, check })
      return
    }
    /* a pesquisa nao se marca no clique: marca quando o formulario vai ao cliente */
    if (check.tipo === CHECK_PESQUISA) {
      setPesquisa(true)
      return
    }
    if (check.tipo === CHECK_EXECUCAO) {
      setExecutando({ card, check })
      return
    }
    if (ehPropostaTecnica(etapa, check)) {
      setPropondo({ card, check })
      entrarPelaProposta()
      return
    }
    /* o check com horario: as datas, os horarios e quem vai — e e la que
       ele se marca */
    if (check.horario) {
      setHorario({ card, check })
      return
    }
    if (etapa.papel === 'execucao' && !obra.execucaoPrazo && !obra.checks?.[check.id]) {
      setFaltaPrazoExecucao(true)
      return
    }
    if (check.simNao) {
      setRespondendo({ card, check })
      return
    }
    marcarCheck(check.id)
  }

  /**
   * O clique num check passa antes pelo "sem informacao" (atualizacao 36):
   *
   *   - check em aberto que PEDE informacao, e o setor de quem clica tem
   *     `check_sem_informacao`: a pessoa escolhe entre preencher agora
   *     (o caminho de sempre, `abrirCheck`) e concluir sem a informacao;
   *   - check concluido sem a informacao: preencher agora ou desmarcar
   *     — o prazo, a reserva e a retirada nao desmarcam pelo pop-up
   *     deles, e sem isto ficariam marcados para sempre.
   *
   * Fora disso, o clique segue direto para `abrirCheck`.
   */
  const clicarCheck = (etapa, card, check) => {
    const marca = obra.checks?.[check.id]
    const meu = !soLeitura && podeEditarCheck(user, check, card, obra)
    if (meu && marca?.semInformacao) {
      setSemInfo({ etapa, card, check, pede: oQueOCheckPede(etapa, check, obra), marcado: true })
      return
    }
    if (meu && !marca && pode('check_sem_informacao')) {
      const pede = oQueOCheckPede(etapa, check, obra)
      if (pede) {
        setSemInfo({ etapa, card, check, pede, marcado: false })
        return
      }
    }
    abrirCheck(etapa, card, check)
  }

  /* os da O.S. se preenchem no LWN Control, e so quando ha uma OS
     esperando aquele passo que a pessoa possa abrir */
  const temOndePreencher = ({ etapa, check }) =>
    ehCheckDaOS(check) ? Boolean(destinoDoCheckNoControl(user, check, obra)) : checkAbrePopup(etapa, check)

  /* concluir sem a informacao tambem pode fechar a sua parte da etapa: o
     anuncio e o mesmo da marcacao comum */
  const concluirSemInformacao = (checkId) => {
    if (!obra.checks?.[checkId]) {
      const novo = avisoDeEtapa(roteiro, obra, checkId, chaveDoCargo(user))
      if (novo) setAvisoEtapa(novo)
    }
    concluirCheck(obra.id, checkId, { semInformacao: true })
  }

  /* A proposta tecnica: o documento entra nos Anexos da obra (com o
     prefixo pelo qual o check o acha) e, so depois de gravado, o check
     e marcado — se o envio falha, nada fica marcado sem documento.
     Anexar uma nova versao com o check ja marcado so acrescenta o
     arquivo. No lugar do arquivo pode vir o LINK dele (Drive, OneDrive):
     so o endereco vai para o banco. */
  const anexarProposta = async ({ arquivo, link }) => {
    const { check } = propondo
    await adicionarAnexo(
      obra.id,
      link
        ? { link, nome: `${PREFIXO_PROPOSTA}${nomeDoLink(link)}` }
        : {
            nome: `${PREFIXO_PROPOSTA}${arquivo.name}`,
            tipo: arquivo.type || 'application/octet-stream',
            tamanho: arquivo.size,
            conteudo: await lerArquivo(arquivo),
          },
    )
    if (!obra.checks?.[check.id]) marcarCheck(check.id)
    /* concluida antes sem o documento (atualizacao 36): agora ele existe */
    else if (obra.checks[check.id].semInformacao) concluirCheck(obra.id, check.id)
  }

  /* Quem abre a proposta tecnica (o check, ou o documento nos Anexos) entra
     na obra, ja aceito (16/12). Marcar um check tambem inclui, mas isso e
     do servidor (server/membrosObra.js). Falhar aqui nao impede de ver a
     proposta: o aviso de erro da tela ja conta */
  const entrarPelaProposta = () => {
    if (soLeitura || user?.painelTv || ehMembroDaObra(user, obra) || !anexoDaProposta(obra)) return
    entrarNaObra(obra.id).then(
      () => setEntrouAgora(true),
      () => {},
    )
  }

  const baixarProposta = async (anexo) => {
    const { conteudo, nome } = await baixarAnexo(anexo.id)
    salvarArquivo(conteudo, nome)
  }

  /* o Sim do Hospedagem chega com os dias (atualizacao 71): marca o check
     e cria um check por trecho de dias seguidos. Na primeira vez, o
     anuncio da etapa e o mesmo da marcacao comum. O erro volta para o
     pop-up mostrar ali mesmo */
  const salvarDiasHospedagem = async (checkId, dias) => {
    const novo = obra.checks?.[checkId] ? null : avisoDeEtapa(roteiro, obra.checks, checkId, chaveDoCargo(user))
    await definirHospedagem(obra.id, checkId, dias)
    if (novo) setAvisoEtapa(novo)
  }

  /* a resposta tambem pode fechar a sua parte da etapa: o anuncio e o
     mesmo da marcacao comum, so na primeira vez */
  const responder = (checkId, resposta) => {
    if (!obra.checks?.[checkId]) {
      const novo = avisoDeEtapa(roteiro, obra, checkId, chaveDoCargo(user))
      if (novo) setAvisoEtapa(novo)
    }
    responderCheck(obra.id, checkId, resposta)
  }

  /* 'AAAA-MM-DD' de hoje: e com ele que as etiquetas de prazo dizem
     "vencido" ou "perto" */
  const hoje = hojeISO()
  const numeroAtual = etapaDaObra(obra)
  const etapaCorrente = roteiro.find((e) => e.numero === numeroAtual)
  const pct = progresso(obra)
  /* os periodos da hospedagem ainda por marcar (atualizacao 71): nao
     seguram a etapa, mas seguram o "Concluir obra" — e constam aqui */
  const hospedagensAbertas = hospedagensPendentes(obra)
  const membros = obra.membros.map(pessoaPorId).filter(Boolean)
  /* o dia em que o ultimo check foi marcado; null enquanto faltar check */
  const prazoFinal = prazoFinalDaObra(roteiro, obra)
  /* membro parcial (atualizacao 30): os que ainda nao responderam, e a
     solicitacao de quem esta olhando, se for o caso */
  const aguardando = (obra.parciais ?? []).filter((p) => p.status === 'pendente').length
  const meuPedido = (obra.parciais ?? []).find(
    (p) => p.usuarioId === String(user?.id) && p.status === 'pendente',
  )
  const marcas = etiquetasDaObra(obra)
  /* quem ainda nao esta na obra entra sozinho ao abrir a proposta tecnica ou
     marcar um check: o botao Membros conta isso */
  const foraDaObra = !soLeitura && !user?.painelTv && !ehMembroDaObra(user, obra)
  const mensagensNoChat = obra.chatQtd ?? 0


  /* No modo leitura TODA permissao cai junto, num lugar so. Espalhar o
     `!soLeitura` por quinze condicoes e como se esquece uma. */
  const podeEtapa = !soLeitura && pode('editar_etapa')
  const podeCards = !soLeitura && pode('editar_cards')
  const podeChecks = !soLeitura && pode('editar_checks')
  const podeObra = !soLeitura && pode('editar_obras')
  /* prazo de etapa e de check: permissao propria */
  const podePrazos = !soLeitura && pode('definir_prazos')

  /* Onde esta obra define o prazo da execucao. Com o check da 1a etapa
     (obra criada depois da atualizacao 19), a etapa de execucao so
     MOSTRA o prazo: o botao de definir sai dela e do pop-up dos
     ensaios. Sem ele (obra antiga), tudo continua como era. */
  const prazoNaPrimeira = checkDoPrazoDaExecucao(roteiro)
  const podePeriodoNaExecucao = podePrazos && !prazoNaPrimeira
  /**
   * Apagar a obra — DUAS permissoes, porque sao dois gestos:
   *
   *   obra ABERTA    'editar_obras'. Apagar uma obra em andamento e
   *                  parte de tocar o quadro (a obra criada errada, a
   *                  duplicada);
   *   obra CONCLUIDA 'excluir_concluidas'. Ali nao se apaga trabalho
   *                  em andamento, apaga-se o REGISTRO do que a
   *                  empresa entregou.
   *
   * E a mesma divisao que o servidor faz em DELETE /obras/:id — sem
   * ela, o botao apareceria para quem a API vai recusar.
   */
  const podeExcluir = pode(soLeitura ? 'excluir_concluidas' : 'editar_obras')
  const mexeNoRoteiro = podeEtapa || podeCards || podeChecks

  /* O botão "Concluir obra" só existe quando as três valem:
     a obra está aberta, a barra chegou a 100% (nenhum check em
     aberto) e quem está olhando pode editar obra. Antes disso ele
     nem aparece — botão desabilitado só faz perguntar por quê.

     UM argumento, e não dois: este `prontaParaConcluir` é o do
     CONTEXTO, que já resolve sozinho o roteiro que esta obra
     enxerga. O do domínio (src/domain/obras.js) tem o mesmo nome e
     pede (roteiro, obra) — é fácil confundir os dois, e passar o
     roteiro aqui faz o contexto tratá-lo como se fosse a obra: a
     resposta vira false para sempre e o botão some. */
  const podeConcluir = podeObra && prontaParaConcluir(obra)

  const encerrar = async () => {
    setFechando(true)
    try {
      await concluirObra(obra.id, obsFinal.trim())
      setConfirmandoFim(false)
      setConcluindo(false)
      setObsFinal('')
      /* A obra sai do quadro e passa a viver em Concluídas: é para lá que
         a pessoa vai, e não para uma tela que ela acabou de fechar.

         Só que nem todo setor enxerga Concluídas — mandar para lá quem
         não pode abrir a aba daria uma volta pelo login. Nesse caso ela
         volta para o quadro, que é de onde veio. */
      navigate(pode('ver_concluidas') ? `/app/concluidas/${obra.id}` : '/app/obras')
    } catch {
      /* o motivo já aparece na faixa do AppShell */
      setConfirmandoFim(false)
    } finally {
      setFechando(false)
    }
  }

  const enviarObservacao = async (evento) => {
    evento.preventDefault()
    if (!texto.trim()) return
    try {
      if (editandoObs) await editarObservacao(obra.id, editandoObs.id, texto)
      else await adicionarObservacao(obra.id, { texto, autorNome: user?.name })
      setTexto('')
      setNovaObs(false)
      setEditandoObs(null)
    } catch {
      /* o recado do erro ja aparece na faixa do AppShell */
    }
  }

  const abrirEdicaoObs = (o) => {
    setEditandoObs(o)
    setTexto(o.texto)
    setNovaObs(true)
  }

  return (
    /* semChat: dentro da obra o chat que vale e o DELA, no botao flutuante
       proprio desta tela. Dois botoes de chat lado a lado so confundiriam. */
    <AppShell semChat>
      <section className="detalhe">
        {/* ---------------- faixa da obra ----------------
            A foto do cliente fica ao fundo, de 0% de opacidade na
            esquerda a 15% na ponta direita — nunca esticada. */}
        <header className="capa" data-tom={obra.tipo}>
          {/* O recorte de HEADER da logo, quando o cliente tem um: ele
              já vem na proporção desta faixa e aparece exatamente como
              foi enquadrado (Clientes > editar > Ajustar enquadramento).

              Sem ele, a própria logo — do mesmo jeito: ocupando a faixa
              inteira, com o zoom no centro dela (`cover`), sem esticar.
              Para escolher outro ponto, é o mesmo "Ajustar
              enquadramento", que grava o recorte. */}
          {(cliente?.capa || cliente?.logo) && (
            <span
              className="capa__marca"
              style={{ backgroundImage: `url(${cliente.capa ?? cliente.logo})` }}
              aria-hidden="true"
            />
          )}

          <div className="capa__texto">
            {/* o voltar fica ACIMA da trilha e do nome, na propria linha */}
            <button
              type="button"
              className="capa__voltar"
              onClick={() => navigate(voltarPara)}
              aria-label="Voltar"
            >
              <Icone.voltar />
            </button>

            <p className="capa__trilha">
              {/* o rótulo é da ROTA, não do estado da obra: quem chegou
                  aqui pela aba Obras volta para Obras */}
              <Link to={voltarPara}>{somenteLeitura ? 'Concluídas' : 'Obras'}</Link>/
              {nomeDaObra}
            </p>
            {/* "1042/2026 - Acme": a proposta na frente, que é como a obra
                é procurada no resto da empresa */}
            <h1 className="capa__titulo">{nomeDaObra}</h1>

            {/* A descricao mora embaixo do nome, na mesma largura dele.
                Antes ficava no canto direito, numa coluna de 320px: um
                paragrafo de contrato virava oito linhas espremidas e
                empurrava os botoes para baixo. A descricao e opcional;
                sem ela a capa diz isso, em letra apagada. */}
            <p className="capa__desc">
              {obra.descricao || <em className="capa__semdesc">sem descrição</em>}
            </p>

            {obraCancelada(obra) && (
              <p className="capa__cancelada">
                <strong>Cancelada</strong>
                {obra.concluidaEm ? ` em ${dataHora(obra.concluidaEm)}` : ''}
                {obra.concluidaPorNome ? ` por ${obra.concluidaPorNome}` : ''}: {motivoDoCancelamento(obra.cancelamentoMotivo)}
                {obra.conclusaoObs ? ` — ${obra.conclusaoObs}` : ''}
              </p>
            )}

            {doCliente.length > 0 && (
              <p className="capa__docliente">
                {doCliente.map((texto) => (
                  <span key={texto}>{texto}</span>
                ))}
              </p>
            )}

            {marcas.length > 0 && (
              <span className="capa__etiquetas">
                {marcas.map((e) => (
                  <span
                    key={e.id}
                    className="capa__etiqueta"
                    style={{ background: e.cor, color: textoSobre(e.cor, isDark) }}
                  >
                    {e.nome}
                  </span>
                ))}
              </span>
            )}
          </div>

          <div className="capa__lado">
            <span className="capa__selo">{obra.tipo === 'emergencia' ? 'Emergência' : 'Padrão'}</span>

            {/* Etiquetas e Anexos ficam na obra FECHADA também — só que
                em modo consulta. Antes os dois botões sumiam junto com o
                Editar, e o efeito era que tudo o que tinha sido etiquetado
                ou anexado durante a obra desaparecia no dia em que ela era
                concluída: justo quando esse material vira registro e passa
                a ser o que alguém volta para consultar.

                O Editar continua sumindo: aquele grava de verdade. */}
            <span className="capa__acoes">
              <span className="capa__coluna">
                <button
                  type="button"
                  className="capa__acao"
                  onClick={() => setEtiquetas(true)}
                  title={soLeitura ? 'Etiquetas desta obra (consulta)' : 'Etiquetas desta obra'}
                >
                  <Icone.etiqueta tamanho={15} />
                  Etiquetas
                  {marcas.length > 0 && <em>{marcas.length}</em>}
                </button>

                {/* so com alguma avaliacao respondida, do cliente ou de colaborador */}
                {quantasAvaliacoes > 0 && (
                  <button
                    type="button"
                    className="capa__acao"
                    onClick={() => setAvaliacoes(true)}
                    title="O que os colaboradores e o cliente responderam sobre esta obra"
                  >
                    <Icone.estrela />
                    Avaliações
                    <em>{quantasAvaliacoes}</em>
                  </button>
                )}
              </span>

              <button
                type="button"
                className="capa__acao"
                onClick={() => setAnexos(true)}
                title={
                  soLeitura
                    ? 'Documentos desta obra (consulta)'
                    : 'Documentos anexados a esta obra'
                }
              >
                <Icone.clipe tamanho={15} />
                Anexos
                {obra.anexos?.length > 0 && <em>{obra.anexos.length}</em>}
              </button>

              {/* Excluir mora aqui, ao lado de Anexos, aberta ou
                  concluida. Nao numa lista: apagar uma obra e uma
                  decisao que se toma olhando a obra, e nao passando o
                  olho por doze linhas onde um lixo por linha e um
                  clique errado esperando acontecer. */}
              {podeExcluir && (
                <button
                  type="button"
                  className="capa__acao capa__acao--perigo"
                  onClick={() => setApagando(true)}
                  title={soLeitura ? 'Excluir esta obra concluída' : 'Excluir esta obra'}
                >
                  <Icone.lixo />
                  Excluir
                </button>
              )}

              {/* cancelar e so da obra aberta, e so com o motivo */}
              {!soLeitura && pode('cancelar_obras') && (
                <button
                  type="button"
                  className="capa__acao capa__acao--perigo"
                  onClick={() => setCancelandoObra(true)}
                  title="Cancelar esta obra (pede o motivo)"
                >
                  Cancelar obra
                </button>
              )}

              {podeObra && (
                <button
                  type="button"
                  className="capa__acao"
                  onClick={() => setEditandoObra(true)}
                  title="Editar as informações desta obra"
                >
                  <Icone.lapis />
                  Editar
                </button>
              )}

              {/* Ferramentas: aparece com a primeira OS do LWN Control
                  aprovada para esta obra. Mostra o que foi levado — nome e
                  TAG, retirada e devolução com data, hora, baia e quem fez,
                  avaria e o prazo. Aberta ou concluída: é registro. */}
              {(obra.ordensServico ?? []).some((os) => os.aprovada) && (
                <button
                  type="button"
                  className="capa__acao"
                  onClick={() => setFerramentas(true)}
                  title="As ferramentas que as OS do LWN Control levaram para esta obra"
                >
                  <Icone.ferramenta />
                  Ferramentas
                </button>
              )}
            </span>

            {/* o numero do processo (atualizacao 92): com ele o cliente
                acompanha a obra no rastreio publico (/core/rastreio) */}
            {obra.processo && <NumeroDoProcesso numero={obra.processo} />}
          </div>
        </header>

        {/* a solicitacao para ser membro desta obra, para quem foi incluido */}
        {meuPedido && (
          <div className="pedido-obra vidro">
            <PedidoInclusao pedido={{ ...meuPedido, obraId: obra.id }} />
          </div>
        )}

        {/* ---------------- faixa de informacoes ---------------- */}
        <div className="infos vidro">
          <div className="info">
            <span className="info__nome">Prioridade</span>
            {/* só a palavra. O "emergência é sempre alta" que ficava colado
                aqui transformava a pastilha num parágrafo e, de quebra,
                escondia a própria cor da prioridade — que é o que essa
                pastilha existe para mostrar. Quem quiser a regra a lê no
                cadastro, onde ela muda alguma coisa. */}
            <span className="info__valor info__valor--pri" data-pri={tomPrioridadeObra(obra)}>
              {rotuloPrioridadeObra(obra)}
            </span>
          </div>

          <div className="info">
            <span className="info__nome">Data de início</span>
            <span className="info__valor">{dataExtensa(obra.dataInicio) || '—'}</span>
          </div>

          {/* ---------------- Prazo final ----------------

              Não se escolhe mais no cadastro: aparece sozinho quando a
              obra chega à última etapa e o último usuário marca o último
              check que faltava — é o dia desse check. Até lá a faixa só
              diz quando ele vai aparecer. */}
          <div className="info info--conclusao">
            <span className="info__nome">Prazo final</span>
            <span className="info__valor">
              {prazoFinal ? (
                dataExtensa(prazoFinal)
              ) : (
                <em
                  className="info__vazio"
                  title="Aparece quando o último check da obra for marcado"
                >
                  ao concluir os checks
                </em>
              )}
            </span>
          </div>

          <div className="info">
            <span className="info__nome">Setores da {rotuloEtapa(numeroAtual)}</span>
            <span className="info__linha">
              {(etapaCorrente?.cards ?? []).map((card) => {
                const pronto = cardConcluido(card, obra.checks)
                return (
                  <span
                    key={card.id}
                    className={`info__setor ${pronto ? 'is-pronto' : ''}`.trim()}
                    /* contorno e texto na cor suave do setor, sem fundo */
                    style={{ '--setor-cor': corDoSetorDoCard(card, corSuaveDoCargo) }}
                    title={pronto ? 'Concluído' : 'Pendente'}
                  >
                    {nomeDoCard(card, nomeDoCargo)}
                  </span>
                )
              })}
            </span>
          </div>

          <div className="info info--progresso">
            {/* a barra e a porcentagem numa coluna, o botão AO LADO
                dela — e não embaixo, onde ele empurrava a faixa inteira
                para baixo toda vez que a obra ficava pronta */}
            <span className="info__coluna">
              <span className="info__nome">Progresso</span>
              <span className="barrinha" role="img" aria-label={`${pct}% concluído`}>
                <span className="barrinha__cheio" style={{ width: `${pct}%` }} />
              </span>
              <span className="info__valor">{pct}%</span>
            </span>

            {/* À DIREITA do Progresso, e só quando a barra fecha em
                100%. A obra não se encerra mais sozinha ao marcar o
                último check: marcar tudo faz o botão aparecer, encerrar
                é o clique — com uma segunda confirmação depois dele. */}
            {hospedagensAbertas.length > 0 && !concluida(obra) && (
              <span
                className="hospedagem-pendente"
                title={`Hospedagem pendente: ${listaDePeriodos(hospedagensAbertas)}. A obra só é concluída com todas marcadas.`}
              >
                {hospedagensAbertas.length === 1 ? '1 hospedagem pendente' : `${hospedagensAbertas.length} hospedagens pendentes`}
              </span>
            )}

            {podeConcluir && (
              <button
                type="button"
                className="concluir"
                onClick={() => {
                  setObsFinal('')
                  setConcluindo(true)
                }}
                title="Encerrar esta obra e mandá-la para Concluídas"
              >
                <Icone.ok />
                Concluir obra
              </button>
            )}
          </div>

          {/* Membros a esquerda, "Abrir chat" logo a direita deles — os
              dois no mesmo bloco para nunca se separarem na quebra */}
          <div className="infos__fim">
            {/* Membro da obra é quem MARCOU algum check nela, quem abriu
                a proposta técnica, ou quem foi incluído à mão e ACEITOU
                (o membro parcial). Antes,
                obra sem nenhum check marcado mostrava aqui os quatro
                primeiros da equipe como se fossem os participantes:
                gente que nunca tinha encostado naquela obra aparecia
                como responsável por ela. Sem membro, a tela diz que não
                há. O clique abre a lista, com o "Incluir membro". */}
            <button
              type="button"
              className="info info--membros info--botao"
              onClick={() => setVerMembros(true)}
              title={
                foraDaObra
                  ? 'Ver os membros. Você entra na obra ao abrir a proposta técnica ou marcar um check'
                  : 'Ver os membros da obra'
              }
            >
              <span className="info__nome">Membros</span>
              <span className="info__linha">
                {membros.length === 0 ? (
                  <span className="info__vazio">ninguém ainda</span>
                ) : (
                  <span className="info__avatares">
                    {membros.map((p) => (
                      <Avatar key={p.id} nome={p.nome} foto={p.foto} tamanho={30} titulo={p.nome} />
                    ))}
                  </span>
                )}
                {aguardando > 0 && <span className="info__aguardando">{aguardando} aguardando</span>}
              </span>
            </button>

            <button
              type="button"
              className="abrirchat"
              onClick={() => setChat(true)}
              aria-label={mensagensNoChat > 0 ? `Abrir chat (${mensagensNoChat} mensagens)` : 'Abrir chat'}
            >
              <Icone.chat tamanho={17} />
              Abrir chat
              {/* a bolinha: quantas mensagens o chat desta obra ja tem */}
              {mensagensNoChat > 0 && (
                <span className="abrirchat__qtd" aria-hidden="true">
                  {mensagensNoChat > 99 ? '99+' : mensagensNoChat}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* ---------------- quem criou e quem mexeu por ultimo ---------------- */}
        <div className="carimbo vidro">
          <p className="carimbo__item">
            <span className="carimbo__nome">Criada em</span>
            <span className="carimbo__valor">{dataHora(obra.criadoEm)}</span>
          </p>
          <p className="carimbo__item">
            <span className="carimbo__nome">Criada por</span>
            <span className="carimbo__valor">{obra.criadoPorNome ?? '—'}</span>
          </p>
          <p className="carimbo__item">
            <span className="carimbo__nome">Última alteração</span>
            <span className="carimbo__valor">{dataHora(obra.atualizadoEm)}</span>
          </p>
          <p className="carimbo__item">
            <span className="carimbo__nome">Alterada por</span>
            <span className="carimbo__valor">
              {obra.atualizadoPorNome ?? obra.criadoPorNome ?? '—'}
            </span>
          </p>

          {/* "Concluída em" e "Concluída por" só existem na obra fechada —
              é o pedido, e é o que faz sentido: numa obra em andamento os
              dois seriam duas linhas vazias ocupando a faixa. */}
          {soLeitura && obra.concluidaEm && (
            <>
              <p className="carimbo__item">
                <span className="carimbo__nome">Concluída em</span>
                <span className="carimbo__valor">{dataHora(obra.concluidaEm)}</span>
              </p>
              <p className="carimbo__item">
                <span className="carimbo__nome">Concluída por</span>
                <span className="carimbo__valor">{obra.concluidaPorNome ?? '—'}</span>
              </p>
              {obra.conclusaoObs && (
                <p className="carimbo__item carimbo__item--largo">
                  <span className="carimbo__nome">Observação da conclusão</span>
                  <span className="carimbo__valor">{obra.conclusaoObs}</span>
                </p>
              )}
            </>
          )}
        </div>

        {/* ---------------- etapas + observacoes ---------------- */}
        <div className="tabuleiro">
          <div className="trilho" ref={trilhoRef}>
            {roteiro.map((etapa) => {
              /* quem tem "Check em todas as etapas" nao espera a anterior fechar */
              const estado = estadoDaEtapaPara(user, estadoEtapa(obra, etapa.numero))
              /* com a analise de faturamento marcada, o card do Comercial e o do
                 Administrativo ja abrem na etapa seguinte; os outros esperam */
              const adiantados = estado === 'bloqueada' ? cardsAdiantados(roteiro, obra, etapa.numero) : []
              const emParte = adiantados.length > 0
              const esperam = emParte ? etapa.cards.filter((c) => !adiantados.includes(c)) : []
              /* a etapa fechou, mas ganhou check depois: ele so segura a conclusao */
              const faltamNoFim = estado === 'concluida' ? checksQueFaltamNoFim(etapa, obra.checks) : []
              /* o placar conta so os cards que ja tem check: card recem-criado,
                 ainda vazio, nao entra na conta nem trava a etapa */
              const valem = cardsQueValem(etapa)
              const prontos = valem.filter((c) => cardConcluido(c, obra.checks)).length

              const nomeEtapa = etapa.nome || rotuloEtapa(etapa.numero)
              const ehExecucao = etapa.papel === 'execucao'
              /* os checks da etapa, para o "Prazos dos checks" escolher um */
              const checksParaPrazo = etapa.cards.flatMap((card) =>
                card.checks
                  .filter((k) => !obra.checks[k.id])
                  .map((k) => ({
                    id: k.id,
                    rotulo: `${k.titulo} — ${nomeDoCard(card, nomeDoCargo)}`,
                    prazo: obra.prazos?.checks?.[k.id] ?? null,
                  })),
              )

              return (
                <section
                  key={etapa.id}
                  className="etapa vidro"
                  data-estado={emParte ? 'atual' : estado}
                  /* a etapa em que a obra esta: a tela abre rolada ate ela */
                  data-atual={etapa.numero === numeroAtual ? '' : undefined}
                >
                  <header className="etapa__topo">
                    {/* O NOME da etapa é o título ("1° Etapa"); etapa sem
                        nome cai no rótulo automático ("1ª Etapa") */}
                    <h2 className="etapa__titulo" title={rotuloEtapa(etapa.numero)}>
                      {nomeEtapa}
                    </h2>
                    {estado === 'concluida' && <Icone.ok />}
                    {(estado === 'atual' || emParte) && <Icone.atual />}
                    {estado === 'bloqueada' && !emParte && <Icone.travada />}
                    <span className="etapa__contagem">
                      {prontos}/{valem.length}
                    </span>
                    {(mexeNoRoteiro || podePrazos) && (
                      <span className="etapa__ferramentas">
                        {/* escolher UM check da etapa e dar prazo a ele */}
                        {podePrazos && checksParaPrazo.length > 0 && (
                          <button
                            type="button"
                            className="etapa__botao"
                            onClick={() =>
                              setPrazoAlvo({
                                nome: `Prazos dos checks — ${nomeEtapa}`,
                                checks: checksParaPrazo,
                              })
                            }
                            title="Definir o prazo de um check desta etapa"
                            aria-label={`Prazos dos checks de ${nomeEtapa}`}
                          >
                            <Icone.prazo tamanho={14} />
                          </button>
                        )}
                        {podeCards && (
                          <button
                            type="button"
                            className="etapa__botao"
                            onClick={() => setEditandoCard({ etapa })}
                            title="Novo card nesta etapa"
                            aria-label={`Novo card em ${nomeEtapa}`}
                          >
                            <Icone.mais tamanho={15} />
                          </button>
                        )}
                        {podeEtapa && !etapa.fixa && (
                          <button
                            type="button"
                            className="etapa__botao"
                            onClick={() => setEditandoEtapa({ etapa })}
                            title="Editar o nome e a descrição desta etapa"
                            aria-label={`Editar ${nomeEtapa}`}
                          >
                            <Icone.lapis />
                          </button>
                        )}
                      </span>
                    )}
                  </header>

                  {/* a linha de apoio: em que pé a etapa está. Só
                      aparece quando alguém escreveu alguma coisa. */}
                  {etapa.descricao && <p className="etapa__desc">{etapa.descricao}</p>}

                  {/* A EXECUÇÃO: o período dela (entrada em campo -> prazo
                      da execução), obrigatório, e o andamento dos ensaios */}
                  {ehExecucao && (
                    <BlocoExecucao
                      obra={obra}
                      hoje={hoje}
                      fechada={estado === 'concluida'}
                      execucao={execucaoDaObra(obra)}
                      podePeriodo={podePeriodoNaExecucao}
                      aoDefinir={() => setPeriodo(true)}
                      definidoNa={prazoNaPrimeira?.etapa.numero ?? null}
                    />
                  )}

                  <div className="etapa__cards">
                    {etapa.cards.map((card) => (
                      <CardSetor
                        key={card.id}
                        card={card}
                        etapa={etapa}
                        arraste={soLeitura ? null : arraste}
                        obra={obra}
                        /* na obra fechada todo check e so leitura, mesmo
                           os da etapa que estava aberta */
                        travado={soLeitura || (estado === 'bloqueada' && !adiantados.includes(card))}
                        espera={
                          esperam.includes(card) ? `Libera quando a ${rotuloEtapa(etapa.numero - 1)} fechar` : ''
                        }
                        /* a permissao e olhada check a check: um deles
                           pode ter dono proprio, diferente do card */
                        usuario={user}
                        podeCards={podeCards}
                        podeChecks={podeChecks}
                        podePrazos={podePrazos}
                        hoje={hoje}
                        corSuaveDoCargo={corSuaveDoCargo}
                        nomeDoCargo={nomeDoCargo}
                        cargoPorChave={cargoPorChave}
                        pessoaPorId={pessoaPorId}
                        aoMarcar={(check) => clicarCheck(etapa, card, check)}
                        aoMarcarHospedagem={(periodo) => alternarHospedagem(obra.id, periodo)}
                        aoSolicitarOS={() => setSolicitandoOS(true)}
                        faturamento={faturamento}
                        enviosCliente={enviosCliente}
                        colaboradores={card.id === cardDasAvaliacoes ? colaboradores : null}
                        aoAbrirAvaliacoes={() => setAvaliacoes(true)}
                        execucao={execucaoDaObra(obra)}
                        aoEditarCard={() => setEditandoCard({ etapa, card })}
                        aoNovoCheck={() => setEditandoCheck({ card })}
                        aoEditarCheck={(check) => setEditandoCheck({ card, check })}
                        aoPrazoCheck={(check) =>
                          setPrazoAlvo({
                            tipo: 'check',
                            id: check.id,
                            nome: check.titulo,
                            prazo: obra.prazos?.checks?.[check.id] ?? null,
                          })
                        }
                      />
                    ))}
                  </div>

                  {estado === 'bloqueada' && !emParte && (
                    <p className="etapa__aviso">
                      Liberada quando a {rotuloEtapa(etapa.numero - 1)} fechar.
                    </p>
                  )}
                  {faltamNoFim.length > 0 && (
                    <p className="etapa__aviso">
                      Para concluir a obra, falta marcar: {faltamNoFim.map((k) => k.titulo).join(', ')}.
                    </p>
                  )}
                  {esperam.length > 0 && (
                    <p className="etapa__aviso">
                      {esperam.map((c) => nomeDoCard(c, nomeDoCargo)).join(', ')}:{' '}
                      {esperam.length > 1 ? 'liberam' : 'libera'} quando a {rotuloEtapa(etapa.numero - 1)} fechar.
                    </p>
                  )}
                </section>
              )
            })}

            {roteiro.length === 0 && (
              <p className="trilho__vazio">
                Nenhuma etapa no roteiro. Use o botão <strong>+</strong> no canto para criar a
                primeira.
              </p>
            )}
          </div>

          {/* painel fixo a direita: acompanha a rolagem das etapas */}
          <aside className="obs vidro">
            <header className="obs__topo">
              <h2 className="obs__titulo">Observações</h2>
              <span className="obs__contagem">{obra.observacoes.length}</span>
              {!soLeitura && (
              <button
                type="button"
                className="obs__mais"
                onClick={() => {
                  setEditandoObs(null)
                  setTexto('')
                  setNovaObs(true)
                }}
                aria-label="Nova observação"
                title="Nova observação"
              >
                <Icone.mais tamanho={16} />
              </button>
              )}
            </header>

            <div className="obs__lista">
              {obra.observacoes.length === 0 && (
                <p className="obs__vazio">
                  {soLeitura
                    ? 'Nenhuma observação nesta obra.'
                    : 'Nada registrado ainda. Use o + para escrever a primeira.'}
                </p>
              )}

              {obra.observacoes.map((o) => {
                const autor = pessoaPorId(o.autorId)
                /* cada um mexe so na propria observacao — a API confere
                   de novo antes de gravar */
                /* obra fechada: nem a propria observacao se edita mais */
                const minha =
                  !soLeitura && String(o.autorId) === String(user?.id)
                return (
                  <article key={o.id} className="nota">
                    <div className="nota__texto">
                      <p className="nota__quem">
                        <strong>{o.autorNome}</strong>
                      </p>
                      <p className="nota__corpo">{o.texto}</p>
                      <p className="nota__data">
                        {dataHora(o.enviadaEm)}
                        {o.editadaEm && <em className="nota__editada">editada</em>}
                      </p>
                    </div>

                    <div className="nota__lado">
                      <Avatar nome={o.autorNome} foto={autor?.foto} tamanho={34} titulo={o.autorNome} />
                      {minha && (
                        <span className="nota__ferramentas">
                          <button
                            type="button"
                            className="nota__apagar"
                            onClick={() => abrirEdicaoObs(o)}
                            aria-label="Editar observação"
                            title="Editar"
                          >
                            <Icone.lapis />
                          </button>
                          <button
                            type="button"
                            className="nota__apagar"
                            onClick={() => removerObservacao(obra.id, o.id).catch(() => {})}
                            aria-label="Apagar observação"
                            title="Apagar"
                          >
                            <Icone.lixo />
                          </button>
                        </span>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          </aside>
        </div>

        {/* A ficha vale para QUALQUER obra, aberta ou fechada: saber quem
            marcou o que e a que horas serve tanto para conferir o passado
            quanto para acompanhar o que esta acontecendo agora. */}
        <Rastreabilidade obra={obra} roteiro={roteiro} />
      </section>

      {/* ---------------- botao flutuante ----------------
          Some na obra fechada: todas as acoes dele gravam. */}
      {!soLeitura && (
      <BotaoFlutuante
        aberto={menuFlutuante}
        aoAlternar={() => setMenuFlutuante((v) => !v)}
        aoFechar={() => setMenuFlutuante(false)}
        acoes={[
          ...(podeEtapa
            ? [
                {
                  id: 'etapa',
                  rotulo: 'Adicionar etapa',
                  Glifo: Icone.etapa,
                  aoClicar: () => setEditandoEtapa({ novo: true }),
                },
              ]
            : []),
          {
            id: 'obs',
            rotulo: 'Adicionar observação',
            Glifo: Icone.nota,
            aoClicar: () => {
              setEditandoObs(null)
              setTexto('')
              setNovaObs(true)
            },
          },
          /* o mesmo chat do botao la de cima: uma conversa por obra */
          {
            id: 'chat',
            rotulo: 'Chat da obra',
            Glifo: Icone.chat,
            aoClicar: () => setChat(true),
          },
        ]}
      />
      )}

      {/* ---------------- pop-ups ---------------- */}
      <Modal
        aberto={novaObs}
        aoFechar={() => {
          setNovaObs(false)
          setEditandoObs(null)
        }}
        titulo={editandoObs ? 'Editar observação' : 'Nova observação'}
        subtitulo={
          editandoObs
            ? 'Ela vai aparecer com a marca de "editada".'
            : undefined
        }
        largura={470}
      >
        <form className="formobs" onSubmit={enviarObservacao}>
          <div className="formobs__autor">
            <Avatar nome={user?.name} foto={user?.foto} tamanho={38} titulo={user?.name} />
            <p>
              <strong>{user?.name ?? 'Usuário'}</strong>
            </p>
          </div>

          <CampoArea
            rotulo="Observação"
            largo
            linhas={4}
            placeholder="O que precisa ficar registrado nesta obra?"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />

          <footer className="formobra__acoes">
            <Button type="submit" disabled={!texto.trim()}>
              {editandoObs ? 'Salvar observação' : 'Adicionar observação'}
            </Button>
          </footer>
        </form>
      </Modal>

      <ModalFechaEtapa aviso={avisoEtapa} aoFechar={() => setAvisoEtapa(null)} />

      {/* DOIS passos para apagar: o botao abre a caixa, e a caixa so
          libera o "Excluir" depois que a pessoa marca que entendeu o
          que vai junto. Nao ha desfazer, e um clique unico num botao
          de lixo nao e decisao suficiente para isso. */}
      <Confirma
        aberto={apagando}
        titulo={soLeitura ? 'Excluir esta obra concluída?' : 'Excluir esta obra?'}
        mensagem={
          soLeitura
            ? 'O registro da obra sai do sistema e não há como voltar atrás.'
            : 'A obra sai do quadro e do sistema. Não há como voltar atrás.'
        }
        aviso="Vão junto a rastreabilidade dos checks, o chat, as observações, as etiquetas, os anexos e as avaliações desta obra."
        ciencia="Entendi que esta obra e tudo o que está nela serão apagados."
        detalhes={
          <dl className="fechada__resumo">
            <dt>Obra</dt>
            <dd>{tituloDaObra(obra, cliente)}</dd>
            {soLeitura ? (
              <>
                <dt>Concluída em</dt>
                <dd>{dataHora(obra.concluidaEm) || '—'}</dd>
                <dt>Concluída por</dt>
                <dd>{obra.concluidaPorNome ?? '—'}</dd>
              </>
            ) : (
              <>
                <dt>Progresso</dt>
                <dd>{pct}% dos checks marcados</dd>
              </>
            )}
          </dl>
        }
        rotuloConfirmar="Excluir obra"
        aoConfirmar={async () => {
          await removerObra(obra.id)
          navigate(soLeitura ? '/app/concluidas' : '/app/obras')
        }}
        aoFechar={() => setApagando(false)}
      />


      <ModalEtapa
        aberto={Boolean(editandoEtapa)}
        etapa={editandoEtapa?.etapa ?? null}
        obraId={obra.id}
        aoFechar={() => setEditandoEtapa(null)}
      />

      <ModalCard
        aberto={Boolean(editandoCard)}
        etapa={editandoCard?.etapa}
        card={editandoCard?.card ?? null}
        obraId={obra.id}
        aoFechar={() => setEditandoCard(null)}
      />

      <ModalCheck
        aberto={Boolean(editandoCheck)}
        card={editandoCheck?.card}
        check={editandoCheck?.check ?? null}
        obraId={obra.id}
        prazoAtual={
          editandoCheck?.check ? (obra.prazos?.checks?.[editandoCheck.check.id] ?? null) : null
        }
        aoFechar={() => setEditandoCheck(null)}
      />

      <ModalPlanejamento
        aberto={Boolean(planejando)}
        obra={obra}
        podeEditar={
          !soLeitura &&
          Boolean(planejando) &&
          podeEditarCheck(user, planejando.check, planejando.card, obra)
        }
        marcado={Boolean(planejando && obra.checks[planejando.check.id])}
        aoDesmarcar={() => alternarCheck(obra.id, planejando.check.id)}
        aoFechar={() => setPlanejando(null)}
        /* o "Tipo do item" travado nos tipos que o Comercial escolheu */
        tiposDoComercial={tiposDoComercial(obra, roteiro)}
      />

      <ModalTipoEnsaio
        aberto={Boolean(tipoEnsaio)}
        obra={obra}
        check={tipoEnsaio?.check}
        nomeCard={tipoEnsaio?.card ? nomeDoCard(tipoEnsaio.card, nomeDoCargo) : ''}
        podeEditar={
          !soLeitura && Boolean(tipoEnsaio) && podeEditarCheck(user, tipoEnsaio.check, tipoEnsaio.card, obra)
        }
        marcado={Boolean(tipoEnsaio && obra.checks[tipoEnsaio.check.id])}
        aoDesmarcar={() => alternarCheck(obra.id, tipoEnsaio.check.id)}
        aoFechar={() => setTipoEnsaio(null)}
      />

      <ModalSolicitarOS
        aberto={solicitandoOS}
        obraId={obra.id}
        aoEnviada={() => recarregar()}
        aoFechar={() => setSolicitandoOS(false)}
      />

      <ModalEnviarFormulario
        aberto={pesquisa}
        tipo="satisfacao"
        obraId={obra.id}
        autoConfirmar={enviosCliente.some((e) => e.tipo === 'satisfacao')}
        aoFechar={() => setPesquisa(false)}
        aoMudar={(novo) => {
          setEnviosCliente((atual) => [novo, ...atual.filter((e) => e.id !== novo.id)])
          /* enviado (ou com a equipe), o servidor marcou o check: a obra relê */
          if (novo?.situacao === 'enviado' || novo?.situacao === 'manual') recarregar()
        }}
      />

      <ModalFocalPoint
        aberto={Boolean(focal)}
        obra={obra}
        card={focal?.card}
        check={focal?.check}
        nomeCard={focal?.card ? nomeDoCard(focal.card, nomeDoCargo) : ''}
        podeEditar={!soLeitura && Boolean(focal) && podeEditarCheck(user, focal.check, focal.card, obra)}
        marcado={Boolean(focal && obra.checks[focal.check.id])}
        aoDesmarcar={() => alternarCheck(obra.id, focal.check.id)}
        aoFechar={() => setFocal(null)}
      />

      <ModalExecucao
        aberto={Boolean(executando)}
        obra={obra}
        podeEditar={
          !soLeitura &&
          Boolean(executando) &&
          podeEditarCheck(user, executando.check, executando.card, obra)
        }
        marcado={Boolean(executando && obra.checks[executando.check.id])}
        podePeriodo={podePeriodoNaExecucao}
        aoDefinirPeriodo={() => setPeriodo(true)}
        aoConcluir={() => alternarCheck(obra.id, executando.check.id)}
        aoDesmarcar={() => alternarCheck(obra.id, executando.check.id)}
        aoFechar={() => setExecutando(null)}
      />

      <ModalPeriodo
        aberto={periodo}
        obra={obra}
        checkDoPrazo={prazoNaPrimeira?.check ?? null}
        podeDesmarcar={
          !soLeitura && Boolean(prazoNaPrimeira) && podeEditarCheck(user, prazoNaPrimeira.check, prazoNaPrimeira.card, obra)
        }
        aoFechar={() => setPeriodo(false)}
      />

      <Modal
        aberto={Boolean(avisoRoteiro)}
        aoFechar={() => setAvisoRoteiro(null)}
        titulo="Roteiro"
        largura={440}
      >
        <div className="formrot">
          <p className="formrot__sistema" role="note">
            {avisoRoteiro}
          </p>
          <footer className="formobra__acoes">
            <Button type="button" onClick={() => setAvisoRoteiro(null)}>
              Entendi
            </Button>
          </footer>
        </div>
      </Modal>

      <Modal
        aberto={faltaPrazoExecucao}
        aoFechar={() => setFaltaPrazoExecucao(false)}
        titulo="Falta o prazo da execução"
        largura={430}
      >
        <div className="formrot">
          <p className="formrot__sistema" role="note">
            A etapa de execução só anda com o prazo dela definido.{' '}
            {prazoNaPrimeira
              ? `Ele é definido na ${prazoNaPrimeira.etapa.numero}ª etapa, no check "${prazoNaPrimeira.check.titulo}". Defina lá e marque este check de novo.`
              : podePrazos
                ? 'Defina o período de execução e marque o check de novo.'
                : 'Peça a quem pode definir prazos para preenchê-lo.'}
          </p>
          <footer className="formobra__acoes">
            <button
              type="button"
              className="formobra__cancelar"
              onClick={() => setFaltaPrazoExecucao(false)}
            >
              Fechar
            </button>
            {podePeriodoNaExecucao && (
              <Button
                type="button"
                onClick={() => {
                  setFaltaPrazoExecucao(false)
                  setPeriodo(true)
                }}
              >
                Definir período
              </Button>
            )}
          </footer>
        </div>
      </Modal>

      <Modal
        aberto={faltaPrazoReserva}
        aoFechar={() => setFaltaPrazoReserva(false)}
        titulo="Reserva de carro"
        largura={440}
      >
        <div className="formrot">
          <p className="formrot__sistema" role="note">
            A reserva de carro abre depois do prazo da execução: é pelos dias da execução que o sistema mostra só os
            carros livres naquele período.{' '}
            {prazoNaPrimeira
              ? `Ele é o check "${prazoNaPrimeira.check.titulo}", na ${prazoNaPrimeira.etapa.numero}ª etapa.`
              : podePrazos
                ? 'Defina o período de execução e volte aqui.'
                : 'Peça a quem pode definir prazos para preenchê-lo.'}
          </p>
          <footer className="formobra__acoes">
            <button type="button" className="formobra__cancelar" onClick={() => setFaltaPrazoReserva(false)}>
              Fechar
            </button>
            {podePrazos && (
              <Button
                type="button"
                onClick={() => {
                  setFaltaPrazoReserva(false)
                  setPeriodo(true)
                }}
              >
                Definir período
              </Button>
            )}
          </footer>
        </div>
      </Modal>

      {/* o check que pede informacao (atualizacao 36): preencher agora ou
          concluir sem ela — e, ja concluido sem ela, preencher ou desmarcar */}
      <Modal
        aberto={Boolean(semInfo)}
        aoFechar={() => setSemInfo(null)}
        titulo={semInfo?.check.titulo ?? ''}
        subtitulo={semInfo?.card ? nomeDoCard(semInfo.card, nomeDoCargo) : ''}
        largura={460}
      >
        {semInfo && (
          <div className="formrot">
            {semInfo.marcado ? (
              <p className="formrot__sistema" role="note">
                Este check foi concluído sem a informação
                {semInfo.pede ? ` que ele pede (${semInfo.pede})` : ''}
                {pessoaPorId(obra.checks[semInfo.check.id]?.feitoPor)
                  ? `, por ${pessoaPorId(obra.checks[semInfo.check.id].feitoPor).nome}`
                  : ''}
                {obra.checks[semInfo.check.id]?.feitoEm ? `, em ${dataHora(obra.checks[semInfo.check.id].feitoEm)}` : ''}.{' '}
                {temOndePreencher(semInfo)
                  ? 'Preencha agora pelo caminho de sempre ou desmarque o check.'
                  : 'Para desfazer, desmarque o check.'}
              </p>
            ) : (
              <p className="formrot__sistema" role="note">
                Este check pede {semInfo.pede}. Seu setor pode concluí-lo sem preencher: ele fica marcado como “sem
                informação” até alguém preencher pelo caminho de sempre.
              </p>
            )}
            <footer className="formobra__acoes seminfo__acoes">
              {semInfo.marcado && (
                <button
                  type="button"
                  className="formobra__cancelar"
                  onClick={() => {
                    alternarCheck(obra.id, semInfo.check.id)
                    setSemInfo(null)
                  }}
                >
                  Desmarcar
                </button>
              )}
              {(ehCheckDaOS(semInfo.check) ? temOndePreencher(semInfo) : !semInfo.marcado || temOndePreencher(semInfo)) && (
                <Button
                  type="button"
                  variant={semInfo.marcado ? 'primary' : 'ghost'}
                  onClick={() => {
                    const { etapa, card, check } = semInfo
                    setSemInfo(null)
                    abrirCheck(etapa, card, check)
                  }}
                >
                  Preencher agora
                </Button>
              )}
              {!semInfo.marcado && (
                <Button
                  type="button"
                  onClick={() => {
                    concluirSemInformacao(semInfo.check.id)
                    setSemInfo(null)
                  }}
                >
                  Concluir sem informação
                </Button>
              )}
            </footer>
          </div>
        )}
      </Modal>

      <ModalResposta
        aberto={Boolean(respondendo)}
        check={respondendo?.check}
        nomeCard={respondendo?.card ? nomeDoCard(respondendo.card, nomeDoCargo) : ''}
        marcado={Boolean(respondendo && obra.checks[respondendo.check.id])}
        semInformacao={Boolean(respondendo && obra.checks[respondendo.check.id]?.semInformacao)}
        resposta={respondendo ? (obra.checks[respondendo.check.id]?.resposta ?? null) : null}
        hospedagem={respondendo?.check.tipo === CHECK_HOSPEDAGEM}
        periodos={respondendo ? hospedagensDoCheck(obra, respondendo.check.id) : []}
        aoSalvarDias={(dias) => salvarDiasHospedagem(respondendo.check.id, dias)}
        aoResponder={(valor) => responder(respondendo.check.id, valor)}
        aoDesmarcar={() => alternarCheck(obra.id, respondendo.check.id)}
        aoFechar={() => setRespondendo(null)}
      />

      <ModalProposta
        aberto={Boolean(propondo)}
        check={propondo?.check}
        nomeCard={propondo?.card ? nomeDoCard(propondo.card, nomeDoCargo) : ''}
        anexo={anexoDaProposta(obra)}
        arquivos={arquivos}
        marcado={Boolean(propondo && obra.checks[propondo.check.id])}
        podeMarcar={Boolean(propondo) && !soLeitura && podeEditarCheck(user, propondo.check, propondo.card, obra)}
        podeAnexar={pode('editar_obras')}
        aoAnexar={anexarProposta}
        aoMarcar={() => marcarCheck(propondo.check.id)}
        aoBaixar={baixarProposta}
        aoDesmarcar={() => alternarCheck(obra.id, propondo.check.id)}
        entrou={entrouAgora}
        aoFechar={() => {
          setPropondo(null)
          setEntrouAgora(false)
        }}
      />

      <ModalReserva
        aberto={Boolean(reservando)}
        obra={obra}
        check={reservando?.check}
        nomeCard={reservando?.card ? nomeDoCard(reservando.card, nomeDoCargo) : ''}
        podeReservar={
          !soLeitura &&
          podeReservarCarro(user, equipe.find((p) => p.souEu)?.cargoTitulo ?? user?.cargoTitulo)
        }
        podeConceder={!soLeitura && pode('conceder_carro')}
        aoMudou={recarregar}
        aoFechar={() => setReservando(null)}
      />

      <ModalRegistro
        modo={retirada ? 'saida' : null}
        veiculos={retirada?.veiculos ?? []}
        rodizio={retirada?.rodizio ?? null}
        fixo={
          retirada && obra.reserva?.veiculoId
            ? { veiculoId: obra.reserva.veiculoId, obraId: obra.id, obraNome: tituloDaObra(obra, clientePorId(obra.clienteId)) }
            : null
        }
        aoRegistrado={() => recarregar()}
        aoFechar={() => setRetirada(null)}
      />

      <Modal aberto={Boolean(semFrota)} aoFechar={() => setSemFrota('')} titulo="Retirada do carro" largura={430}>
        <div className="formrot">
          <p className="formrot__sistema" role="note">
            {semFrota}
          </p>
          <footer className="formobra__acoes">
            <Button onClick={() => setSemFrota('')}>Entendi</Button>
          </footer>
        </div>
      </Modal>

      <Modal
        aberto={liberacaoFaturada}
        aoFechar={() => setLiberacaoFaturada(false)}
        titulo="Liberado para faturamento"
        largura={430}
      >
        <div className="formrot">
          <p className="formrot__sistema" role="note">
            {RECADO_LIBERACAO_FATURADA}
          </p>
          <footer className="formobra__acoes">
            <Button onClick={() => setLiberacaoFaturada(false)}>Entendi</Button>
          </footer>
        </div>
      </Modal>

      <ModalPrazo
        aberto={Boolean(prazoAlvo)}
        alvo={prazoAlvo}
        aoSalvar={(prazo, alvoId) => definirPrazo(obra.id, { checkId: alvoId, prazo })}
        aoFechar={() => setPrazoAlvo(null)}
      />

      {/* os três em modo consulta quando a obra está fechada: a conversa
          inteira continua à vista, sem a caixa de escrever */}
      <ModalHorario
        aberto={Boolean(horario)}
        obra={obra}
        check={horario?.check}
        somenteLeitura={soLeitura || (horario ? !podeEditarCheck(user, horario.check, horario.card, obra) : true)}
        aoFechar={() => setHorario(null)}
      />

      <ModalMembrosObra
        aberto={verMembros}
        obra={obra}
        titulo={nomeDaObra}
        aoFechar={() => setVerMembros(false)}
      />

      <ModalChat
        aberto={chat}
        obra={obra}
        somenteLeitura={soLeitura}
        aoFechar={() => setChat(false)}
      />

      <ModalEtiquetas
        aberto={etiquetas}
        obra={obra}
        somenteLeitura={soLeitura}
        aoFechar={() => setEtiquetas(false)}
      />

      <ModalAvaliacoesObra
        aberto={avaliacoes}
        obra={nomeDaObra}
        colaboradores={colaboradores}
        clientes={avaliacoesDeCliente(enviosCliente)}
        aoAbrir={lerEnvios}
        aoFechar={() => setAvaliacoes(false)}
      />

      <ModalAnexos
        aberto={anexos}
        obra={obra}
        somenteLeitura={soLeitura}
        aoAbrirProposta={entrarPelaProposta}
        arquivos={arquivos}
        aoFechar={() => setAnexos(false)}
      />

      <ModalFerramentas aberto={ferramentas} obra={obra} aoFechar={() => setFerramentas(false)} />

      {/* ---------------- concluir a obra ----------------
          Passo 1: a observação (opcional).
          Passo 2: a confirmação, que é onde a obra fecha de verdade. */}
      <Modal
        aberto={concluindo}
        aoFechar={() => setConcluindo(false)}
        titulo="Concluir esta obra?"
        largura={470}
      >
        <form
          className="formobs"
          onSubmit={(e) => {
            e.preventDefault()
            setConfirmandoFim(true)
          }}
        >
          <div className="formobs__autor">
            <Avatar nome={user?.name} foto={user?.foto} tamanho={38} titulo={user?.name} />
            <p>
              <strong>{user?.name ?? 'Usuário'}</strong>
            </p>
          </div>

          <CampoArea
            rotulo="Observação da conclusão"
            largo
            linhas={4}
            placeholder="Alguma coisa que precise ficar registrada no encerramento?"
            value={obsFinal}
            onChange={(e) => setObsFinal(e.target.value)}
          />

          <footer className="formobra__acoes">
            <Button type="submit" loading={fechando}>
              Concluir obra
            </Button>
          </footer>
        </form>
      </Modal>

      <Confirma
        aberto={confirmandoFim}
        nivel={1}
        tom="acao"
        titulo="Encerrar a obra agora?"
        mensagem="Depois disso ninguém escreve mais nada nela: nem check, nem chat, nem observação, nem anexo."
        detalhes={
          <dl>
            <dt>Obra</dt>
            <dd>{nomeDaObra}</dd>

            <dt>Concluída por</dt>
            <dd>{user?.name ?? '—'}</dd>

            <dt>Observação</dt>
            <dd>{obsFinal.trim() || <em>sem observação</em>}</dd>
          </dl>
        }
        aviso="A obra continua inteira em Concluídas — etapas, checks, chat, etiquetas e anexos —, mas só para leitura."
        rotuloConfirmar="Concluir obra"
        aoConfirmar={encerrar}
        aoFechar={() => setConfirmandoFim(false)}
      />

      <ModalObra
        aberto={editandoObra}
        obra={obra}
        clientes={clientes}
        aoFechar={() => setEditandoObra(false)}
        aoSalvar={(campos) => atualizarObra(obra.id, campos)}
      />

      <ModalCancelarObra
        aberto={cancelandoObra}
        obra={obra}
        nomeDaObra={nomeDaObra}
        aoFechar={() => setCancelandoObra(false)}
        aoCancelada={() => {
          setCancelandoObra(false)
          /* como no concluir: vai para Concluidas, ou volta ao quadro */
          navigate(pode('ver_concluidas') ? `/app/concluidas/${obra.id}` : '/app/obras')
        }}
      />
    </AppShell>
  )
}

/**
 * O bloco da etapa de EXECUCAO: o periodo DELA (entrada em campo ->
 * prazo da execucao) e o andamento dos ensaios. O prazo final da obra
 * e outro, e fica na faixa de cima da tela.
 *
 * O prazo da execucao e OBRIGATORIO aqui: sem ele a etapa nao anda (os
 * checks dela nao marcam), e o bloco diz isso em vermelho. Com ele, o
 * bloco so informa o periodo e quanto falta: a cor do card da obra vem
 * do prazo final, nunca deste.
 *
 * `definidoNa` e a etapa onde esta obra define o prazo (a 1a, desde a
 * atualizacao 19). Com ela o bloco fica TRAVADO: mostra o prazo e diz de
 * onde ele veio, sem botao. Sem ela (obra antiga), o botao continua aqui.
 */
function BlocoExecucao({ obra, hoje, fechada, execucao, podePeriodo, aoDefinir, definidoNa = null }) {
  /* os dias marcados no periodo; o primeiro e a entrada em campo e o
     ultimo, o prazo da execucao */
  const dias = diasDaExecucao(obra)
  const inicio = dias[0] ?? obra.execucaoInicio ?? obra.dataInicio
  const prazo = obra.execucaoPrazo
  const restam = prazo ? diasAte(prazo, hoje) : null
  const tom = fechada || prazo ? 'ok' : 'vencido'

  const quando =
    fechada
      ? 'concluída'
      : restam === null
      ? null
      : restam < 0
        ? `atrasada há ${-restam} dia${restam < -1 ? 's' : ''}`
        : restam === 0
          ? 'vence hoje'
          : restam === 1
            ? 'vence amanhã'
            : `faltam ${restam} dias`

  return (
    <div className="execbloco" data-tom={tom}>
      <div className="execbloco__linha">
        <Icone.prazo tamanho={14} />
        {prazo ? (
          <span className="execbloco__periodo" title={resumoDosDias(dias)}>
            Execução: <strong>{dataBR(inicio)}</strong> → <strong>{dataBR(prazo)}</strong> ·{' '}
            {dias.length} {dias.length > 1 ? 'dias' : 'dia'}
          </span>
        ) : definidoNa ? (
          <span className="execbloco__periodo">
            <strong>Prazo da execução ainda não definido.</strong> Ele é definido na {definidoNa}ª
            etapa; até lá, os checks desta etapa ficam parados.
          </span>
        ) : (
          <span className="execbloco__periodo">
            <strong>Prazo da execução obrigatório.</strong> Os checks desta etapa ficam parados até
            ele ser definido.
          </span>
        )}
        {quando && <em className="execbloco__selo">{quando}</em>}
        {definidoNa && prazo && (
          <span className="execbloco__origem">definido na {definidoNa}ª etapa</span>
        )}
        {podePeriodo && !fechada && (
          <button type="button" className="execbloco__botao" onClick={aoDefinir}>
            {prazo ? 'Alterar' : 'Definir período'}
          </button>
        )}
      </div>

      {execucao && (
        <div className="execbloco__andamento" title="Média do percentual de cada ensaio planejado">
          <span>Ensaios</span>
          <span className="barrinha" role="img" aria-label={`${execucao.geral}% dos ensaios executados`}>
            <span className="barrinha__cheio" style={{ width: `${execucao.geral}%` }} />
          </span>
          <strong>{execucao.geral}%</strong>
        </div>
      )}
    </div>
  )
}

/**
 * Botao redondo no canto inferior direito. Fechado e um "+"; aberto,
 * abre as acoes acima dele.
 */
function BotaoFlutuante({ aberto, aoAlternar, aoFechar, acoes = [] }) {
  const caixa = useRef(null)

  useEffect(() => {
    if (!aberto) return undefined

    const fora = (e) => {
      if (!caixa.current?.contains(e.target)) aoFechar()
    }
    const tecla = (e) => {
      if (e.key === 'Escape') aoFechar()
    }

    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('mousedown', fora)
      document.removeEventListener('keydown', tecla)
    }
  }, [aberto, aoFechar])

  return (
    <div className="flutua" ref={caixa}>
      {aberto && (
        <div className="flutua__menu" role="menu">
          {acoes.map(({ id, rotulo, Glifo, aoClicar }) => (
            <button
              key={id}
              type="button"
              role="menuitem"
              className="flutua__item"
              onClick={() => {
                aoFechar()
                aoClicar()
              }}
            >
              <Glifo />
              {rotulo}
            </button>
          ))}
        </div>
      )}

      <button
        type="button"
        className={`flutua__botao ${aberto ? 'is-aberto' : ''}`.trim()}
        onClick={aoAlternar}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-label="Adicionar etapa, observação ou abrir o chat"
      >
        <Icone.mais tamanho={22} />
      </button>
    </div>
  )
}

/** O numero do processo no canto da faixa; clicado, vai para a area de transferencia. */
function NumeroDoProcesso({ numero }) {
  const [copiado, setCopiado] = useState(false)
  useEffect(() => {
    if (!copiado) return undefined
    const t = setTimeout(() => setCopiado(false), 1800)
    return () => clearTimeout(t)
  }, [copiado])
  return (
    <button
      type="button"
      className="capa__processo"
      title="Número do processo: o cliente acompanha a obra com ele em /core/rastreio. Clique para copiar."
      onClick={() => navigator.clipboard?.writeText(numero).then(() => setCopiado(true), () => {})}
    >
      <span>{copiado ? 'Copiado' : 'Nº do processo'}</span>
      <strong>{numero}</strong>
    </button>
  )
}
