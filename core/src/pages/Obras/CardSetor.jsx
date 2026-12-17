import { Fragment, useMemo } from 'react'
import { PilhaAvatares } from '@/components/Avatar/Avatar'
import Dica from '@/components/Dica/Dica'
import {
  CHECK_EXECUCAO,
  CHECK_GASES,
  CHECK_PLANEJAMENTO,
  CHECK_PRAZO_EXECUCAO,
  CHECK_RESERVA,
  CHECK_RETIRADA,
  CHECK_TIPO_ENSAIO,
  CHECK_FOCAL_POINT,
  CHECK_CONTATO_CLIENTE,
  CHECK_PESQUISA,
  CHECK_ENVIAR_OS,
  CHECK_SEPARAR_OS,
  CHECK_RETIRADA_OS,
  CHECK_DEVOLUCAO_OS,
  CHECK_ANALISE_FATURAMENTO,
  CHECK_FATURAR,
  CHECK_HOSPEDAGEM,
  hospedagensDoCheck,
  textoDoPeriodo,
  RECADO_FATURAR_TRAVADO,
  DICA_ANALISE_FATURAMENTO,
  DICA_TARDIO,
  DICA_ENVIAR_OS,
  DICA_SEPARAR_OS,
  DICA_RETIRADA_OS,
  DICA_DEVOLUCAO_OS,
  destinoDoCheckNoControl,
  ehCheckDaOS,
  enderecoSolicitarOS,
  estadoDasFerramentasDaOS,
  estadoDoSolicitarOS,
  numeroDaOSAprovada,
  podeFazer,
  checksExigidos,
  checkTemDonoProprio,
  anexoDaProposta,
  corDoSetorDoCard,
  ehPropostaTecnica,
  estadoDoPrazo,
  nomeDaProposta,
  nomeDoCard,
  travaDoCheck,
} from '@/domain/obras'
import { avaliacoesDoCliente, doCliente, resumoDasAvaliacoes } from '@/domain/avaliacoesObra'
import { notaEmTexto } from '@/domain/formularioEquipe'
import { dataBR } from '@/utils/formato'
import { Icone } from './IconesObra'

/* o que o site mandou ao cliente, do lado do check (atualizacao 67): a
   mensagem da 2a etapa ("Contato com o cliente") e a pesquisa da 5a */
const SELO_PENDENCIA = {
  escolher: 'escolher o envio',
  sem_contato: 'cliente sem contato',
  sem_nome: 'contato sem nome',
  ligacao: 'contato por ligação',
  contato_manual: 'contato manual',
  canal_desligado: 'WhatsApp desligado',
}
function seloDoEnvio(envio) {
  /* ainda nao saiu: o sistema manda sozinho quando a etapa abrir */
  if (!envio) {
    return {
      texto: 'automático',
      os: 'nenhuma',
      dica: 'O sistema envia sozinho ao cliente quando esta etapa começar. Se o cliente não tiver contato cadastrado, a Excelência é avisada.',
    }
  }
  const apresentacao = envio.tipo === 'apresentacao'
  if (envio.respondidoEm) return { texto: envio.nota !== null ? `respondida · nota ${envio.nota}` : 'respondida', os: 'aprovada' }
  if (envio.situacao === 'enviado') return { texto: apresentacao ? 'mensagem enviada' : 'aguardando resposta', os: apresentacao ? 'aprovada' : 'aguardando' }
  if (envio.situacao === 'manual') return { texto: apresentacao ? 'feito pela equipe' : 'com a equipe', os: apresentacao ? 'aprovada' : 'aguardando' }
  if (envio.situacao === 'falhou') return { texto: 'envio falhou', os: 'reprovada' }
  return { texto: SELO_PENDENCIA[envio.pendencia] ?? 'pendente', os: 'aguardando' }
}

/**
 * O selo do check da pesquisa. O cliente pode ter respondido mais de um
 * formulario da obra (o automatico da 5a etapa e os de Avaliacoes): com
 * alguma resposta, vale a nota — a media, quando sao varias; sem nenhuma,
 * em que pe esta o envio mais novo que saiu.
 */
function pesquisaDaObra(envios) {
  const { respondidas, nota } = resumoDasAvaliacoes(doCliente(envios))
  if (respondidas > 0) {
    const quantas = respondidas > 1 ? `${respondidas} respostas` : 'respondida'
    return {
      respondida: true,
      selo: { texto: nota ? `${quantas} · ${respondidas > 1 ? 'média' : 'nota'} ${String(nota.valor).replace('.', ',')}` : quantas, os: 'aprovada' },
    }
  }
  const lista = avaliacoesDoCliente(envios)
  const envio = lista.find((e) => e.enviadoEm) ?? lista[0] ?? null
  return { respondida: false, enviada: Boolean(envio?.enviadoEm), existe: Boolean(envio), selo: seloDoEnvio(envio) }
}

/**
 * Card de um setor dentro da etapa: contorno e nome na cor SUAVE do
 * setor, fundo transparente, e a lista de checks. O card e de um setor
 * so — o gradiente de varios setores saiu.
 *
 * Tres travas diferentes, e o cadeado diz qual e:
 *  - `travado`: a etapa ainda nao abriu (so em obra padrao);
 *  - `espera`: a etapa abriu so para alguns cards (a analise de faturamento
 *    libera o Comercial e o Administrativo antes), e este ainda espera. E o
 *    texto do cadeado: "Libera quando a 4ª Etapa fechar";
 *  - `semPermissao`: a etapa abriu, mas o card e de outro setor.
 *
 * Tudo o que diz como cada check se comporta e DO CHECK:
 *  - check de pergunta (check.simNao): o respondido "nao" aparece com um
 *    X e a palavra "Nao"; o "sim", com o tique e "Sim";
 *  - os dois do sistema (Planejamento e Execucao dos ensaios) abrem o
 *    proprio pop-up e mostram quantos ensaios / quanto ja foi executado;
 *  - a "Proposta tecnica" da 1a etapa abre o pop-up do documento e
 *    mostra o arquivo anexado;
 *  - o check concluido SEM a informacao que pede (atualizacao 36) mostra
 *    "sem informação" no lugar do que ele mostraria (o "escolher", o
 *    "reservar", o "definir horário"...);
 *  - as informacoes do check aparecem ao passar o mouse nele.
 *
 * As informacoes do card (card.informacoes) aparecem ao passar o mouse
 * no card.
 *
 * Com `arraste` (useArrasteDeChecks), o proprio check se arrasta para
 * mudar de ordem ou de card — sem pegador. Com `modelo`, o card e o do MODELO da obra
 * (ModalModeloObra): sem obra, sem placar e sem marcar — so editar.
 */
export default function CardSetor({
  card,
  etapa,
  obra,
  modelo = false,
  arraste = null,
  travado,
  espera = '',
  usuario,
  podeCards,
  podeChecks,
  podePrazos,
  hoje,
  execucao,
  corSuaveDoCargo,
  nomeDoCargo,
  cargoPorChave,
  pessoaPorId,
  aoMarcar,
  /* marca ou desmarca um periodo da hospedagem (atualizacao 71) */
  aoMarcarHospedagem = null,
  /* o "Solicitar OS" aberto na propria obra (sem ela, vai ao Almoxarife) */
  aoSolicitarOS,
  /* { aprovado, liberado, faturado } da obra (estadoDoFaturamento): a analise
     do Comercial espera os protocolos aprovados, e o "Faturar" espera o
     "Liberado para faturamento" */
  faturamento = null,
  /* tudo o que o site mandou ao cliente desta obra, o mais novo primeiro
     (atualizacao 67) */
  enviosCliente = null,
  /* as avaliacoes de colaborador da obra, so no card que as mostra (o da
     pesquisa, na 5a etapa), e o clique que abre a lista (atualizacao 77) */
  colaboradores = null,
  aoAbrirAvaliacoes = null,
  aoEditarCard,
  aoNovoCheck,
  aoEditarCheck,
  aoPrazoCheck,
}) {
  /* o placar conta so o que a obra cobra: o check opcional (Material de
     gases sem ensaio de gases) aparece, mas fica fora do "2/3" */
  const exigidos = checksExigidos(card)
  const feitas = exigidos.filter((c) => obra.checks[c.id]).length
  const pronto = exigidos.length > 0 && feitas === exigidos.length
  /* "de outro" e quando NENHUM check do card abre para a pessoa: o card
     e de outro setor, ou o cargo dela nao marca estes (atualizacao 37).
     O cadeado diz qual dos dois */
  /* os da O.S. ficam de fora: eles nao abrem para ninguem (so o LWN Control marca) */
  const travas = card.checks.filter((c) => !ehCheckDaOS(c)).map((c) => travaDoCheck(usuario, c, card, obra))
  /* a Gestao dos instrumentos (separacao), a Retirada e a Devolucao das
     ferramentas: em que pe esta cada uma */
  const ferramentasDaOS = modelo ? null : estadoDasFerramentasDaOS(obra)
  const semPermissao = travas.length > 0 && travas.every(Boolean)
  const motivoDoCard = travas.includes('setor') ? 'setor' : 'cargo'
  const cor = corDoSetorDoCard(card, corSuaveDoCargo)
  const titulo = nomeDoCard(card, nomeDoCargo)

  /**
   * Os rostos de quem marcou algum check DESTE card.
   *
   * Antes aparecia so o ultimo. Mas um card costuma ser trabalho de mais
   * de uma pessoa — o tecnico marca um check, o GQ marca outro — e mostrar
   * so quem chegou por ultimo apagava o outro da tela. Agora aparecem os
   * dois, do mais recente para o mais antigo.
   *
   * Sem repetir: quem marcou tres checks aparece uma vez so.
   */
  const responsaveis = useMemo(() => {
    const marcas = card.checks
      .map((c) => obra.checks[c.id])
      .filter(Boolean)
      .sort((a, b) => String(b.feitoEm).localeCompare(String(a.feitoEm)))

    const vistos = new Set()
    const gente = []
    marcas.forEach((marca) => {
      const id = String(marca.feitoPor ?? "")
      if (!id || vistos.has(id)) return
      vistos.add(id)
      const pessoa = pessoaPorId(id)
      if (pessoa) gente.push(pessoa)
    })
    return gente
  }, [card.checks, obra.checks, pessoaPorId])

  const donos = card.cargos.map((c) => cargoPorChave(c)?.nome ?? c).join(', ')

  /* o "Avaliação de colaborador": quantos responderam, dos que receberam */
  const doColaborador = colaboradores ? resumoDasAvaliacoes(colaboradores) : null
  const todosAvaliaram = doColaborador?.respondidas === doColaborador?.total

  return (
    /* a dica (card.informacoes) abre ao passar o mouse no card; num check
       que tem as proprias informacoes, a do check toma o lugar enquanto o
       mouse esta nele (ver Dica) */
    <Dica
      as="article"
      texto={card.informacoes}
      titulo={titulo}
      className={`setorcard ${pronto ? 'is-pronto' : ''} ${
        espera ? 'is-espera' : semPermissao && !travado ? 'is-deoutro' : ''
      }`.trim()}
      style={{ '--setor-cor': cor }}
    >
      <header className="setorcard__topo">
        {/* o nome inteiro na dica: o titulo corta com reticencias para
            a fila do cabecalho caber sempre */}
        <h3 className="setorcard__titulo" title={card.informacoes ? undefined : titulo}>
          {titulo}
        </h3>
        {card.informacoes && (
          <span className="setorcard__info" aria-label={`Informações: ${card.informacoes}`}>
            <Icone.info />
          </span>
        )}
        {(espera || (semPermissao && !travado && !modelo)) && (
          <span
            className="setorcard__cadeado"
            title={
              espera ||
              (motivoDoCard === 'cargo' ? 'O seu cargo não marca estes checks' : `Só ${donos} marca estes checks`)
            }
          >
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
              <path d="M8.4 10.5V7.8a3.6 3.6 0 0 1 7.2 0v2.7" />
            </svg>
          </span>
        )}
        {!modelo && (
          <span className="setorcard__placar">
            {feitas}/{exigidos.length}
          </span>
        )}
        {responsaveis.length > 0 && (
          <PilhaAvatares pessoas={responsaveis} tamanho={20} limite={4} />
        )}

        {(podeChecks || podeCards) && (
          <span className="setorcard__ferramentas">
            {podeChecks && (
              <button
                type="button"
                onClick={aoNovoCheck}
                title="Novo check neste card"
                aria-label={`Novo check em ${titulo}`}
              >
                <Icone.mais tamanho={14} />
              </button>
            )}
            {podeCards && (
              <button
                type="button"
                onClick={aoEditarCard}
                title="Editar ou excluir o card"
                aria-label={`Editar o card ${titulo}`}
              >
                <Icone.lapis />
              </button>
            )}
          </span>
        )}
      </header>

      {/* as etiquetas DESTE card. Nada a ver com as da obra: outro
          catalogo, outra caixa, e nenhuma das duas puxa a outra. */}
      {(card.etiquetas ?? []).length > 0 && (
        <ul className="setorcard__etiquetas">
          {card.etiquetas.map((e) => (
            <li key={e.id} style={{ background: e.cor }}>
              {e.nome}
            </li>
          ))}
        </ul>
      )}

      <ul
        className={`setorcard__tarefas ${
          arraste?.alvo?.cardId === card.id && arraste.alvo.antesDe === null ? 'is-alvo-fim' : ''
        }`.trim()}
        /* onde o arraste solta (ver arrasteChecks.js) */
        data-card={card.id}
        data-etapa={etapa?.id}
      >
        {card.checks.map((check) => {
          const marca = obra.checks[check.id]
          const feito = Boolean(marca)
          /* concluido sem a informacao que pede (atualizacao 36): o selo
             toma o lugar do convite ("escolher", "reservar"...) */
          const semInformacao = feito && marca.semInformacao === true
          /* so em check de pergunta: true = sim, false = nao. Check
             marcado antes de virar pergunta fica sem resposta, e
             aparece como um check comum feito. */
          const resposta = check.simNao && feito ? (marca.resposta ?? null) : null
          const trava = travaDoCheck(usuario, check, card, obra)
          const meu = trava === null
          const proprio = checkTemDonoProprio(check)
          const donosDoCheck = proprio
            ? check.cargos.map((c) => cargoPorChave(c)?.nome ?? c).join(', ')
            : donos
          const prazo = obra.prazos?.checks?.[check.id] ?? null
          const situacaoPrazo = estadoDoPrazo(prazo, hoje, { feito })
          const planejamento = check.tipo === CHECK_PLANEJAMENTO
          const execucaoDosEnsaios = check.tipo === CHECK_EXECUCAO
          /* o "Tipo de ensaio" do Comercial (atualizacao 54) abre o pop-up dele */
          const tipoDeEnsaio = check.tipo === CHECK_TIPO_ENSAIO
          /* o "Determinar Focal Point" (atualizacao 55): o pop-up de escolher a pessoa */
          const focalPoint = check.tipo === CHECK_FOCAL_POINT
          const doSistema = planejamento || execucaoDosEnsaios || tipoDeEnsaio || focalPoint
          /* os dois da Excelencia (atualizacao 67): a pesquisa abre o pop-up de
             envio (para quem envia formulario); amarela enviada sem resposta,
             verde respondida. O contato mostra o que saiu da mensagem */
          const pesquisa = check.tipo === CHECK_PESQUISA
          const contatoCliente = check.tipo === CHECK_CONTATO_CLIENTE
          const daPesquisa = pesquisa && !modelo ? pesquisaDaObra(enviosCliente) : null
          const apresentacao = contatoCliente && !modelo ? (enviosCliente?.find((e) => e.tipo === 'apresentacao') ?? null) : null
          /* o feito sem envio (marcado a mao) nao precisa de selo */
          const seloEnvio = daPesquisa
            ? daPesquisa.respondida || daPesquisa.existe || !feito
              ? daPesquisa.selo
              : null
            : contatoCliente && (apresentacao || !feito)
              ? seloDoEnvio(apresentacao)
              : null
          const corPesquisa = !daPesquisa ? null : daPesquisa.respondida ? 'verde' : feito || daPesquisa.enviada ? 'amarela' : null
          const abrePesquisa = pesquisa && !modelo && podeFazer(usuario, 'editar_avaliacoes')
          /* a proposta tecnica (1a etapa) abre o pop-up do documento */
          const proposta = !modelo && ehPropostaTecnica(etapa, check)
          const documento = proposta ? anexoDaProposta(obra) : null
          /* os dois do sistema e a proposta abrem o pop-up mesmo para quem
             nao marca: la a pessoa VE os ensaios ou o documento, so nao mexe */
          /* o carro da obra (atualizacao 23): quem nao reserva ve a reserva,
             e a retirada pede so a permissao de registrar saida na Frotas */
          const reservaCarro = !modelo && check.tipo === CHECK_RESERVA
          const retiradaCarro = !modelo && check.tipo === CHECK_RETIRADA
          const doCarro = reservaCarro || retiradaCarro
          /* o check com horario (atualizacao 31) abre as datas mesmo para
             quem nao marca: la ele ve os horarios e quem vai */
          const comHorario = Boolean(check.horario)
          const horarios = comHorario && !modelo ? (obra.horarios?.[check.id] ?? []) : []
          /* o mesmo dia pode ter mais de um ponto (o grupo, atualizacao
             60): o selo conta as DATAS, e avisa quando ha pontos a mais */
          const diasMarcados = new Set(horarios.map((h) => h.dia)).size
          const abreSemPermissao = (doSistema || proposta || doCarro || abrePesquisa || (comHorario && !modelo)) && !travado
          /* "Material de gases": obrigatorio so com ensaio de GASES na obra.
             O porque vai na dica, antes das informacoes do check. */
          const gases = check.tipo === CHECK_GASES
          const prazoDaExecucao = check.tipo === CHECK_PRAZO_EXECUCAO
          const porqueGases = !gases
            ? ''
            : modelo
              ? 'Obrigatório na obra que tiver ensaio de GASES planejado; nas outras, opcional.'
              : check.opcional
                ? 'Opcional: esta obra não tem ensaio de GASES.'
                : `Obrigatório: esta obra tem ensaio de GASES atribuído (${check.exigidoPor.join(', ')}).`
          /* o "Solicitar OS" (atualizacoes 38 e 40): marcado pelo LWN Control
             quando a OS e aprovada, nunca no clique. O clique, enquanto ele
             nao esta marcado, leva ao Solicitar OS do Control com a obra —
             para quem ve o Almoxarife e pode solicitar */
          const enviarOS = check.tipo === CHECK_ENVIAR_OS
          const estadoOS = enviarOS && !modelo ? estadoDoSolicitarOS(obra) : null
          const vaiSolicitar =
            !meu &&
            enviarOS &&
            !modelo &&
            !feito &&
            !travado &&
            podeFazer(usuario, 'ver_almoxarife') &&
            podeFazer(usuario, 'almox_solicitacoes')
          /* a Gestao dos instrumentos (a separacao das TAGs, atualizacao 43),
             a Retirada e a Devolucao das ferramentas (atualizacao 42): como o
             "Solicitar OS", so o LWN Control marca. O clique leva a aba do
             Control com a OS da obra em destaque (a separacao, ja aberta).
             Um passo so libera depois do outro: separar, retirar, devolver */
          const separarOS = check.tipo === CHECK_SEPARAR_OS
          const retiradaOS = check.tipo === CHECK_RETIRADA_OS
          const devolucaoOS = check.tipo === CHECK_DEVOLUCAO_OS
          const retiradaBloqueada = retiradaOS && !feito && ferramentasDaOS?.retirada === 'bloqueada'
          const devolucaoBloqueada = devolucaoOS && !feito && ferramentasDaOS?.devolucao === 'bloqueada'
          /* o "Faturar" (atualizacao 58): travado para todos ate o
             "Liberado para faturamento" ser marcado. E a analise do Comercial
             (atualizacao 50), ate a Qualidade aprovar os protocolos */
          const faturarBloqueado =
            !modelo && !feito && check.tipo === CHECK_FATURAR && faturamento?.liberado === false
          const analiseBloqueada =
            !modelo && !feito && check.tipo === CHECK_ANALISE_FATURAMENTO && faturamento?.aprovado === false
          const esperaOutro = faturarBloqueado
            ? 'após a liberação'
            : analiseBloqueada
              ? 'após os protocolos'
              : ''
          const destinoNoControl =
            modelo || feito || travado ? null : destinoDoCheckNoControl(usuario, check, obra)
          /* Quem conclui check sem a informacao (`meu`, nestes checks) nao vai
             direto ao Control: o clique abre a escolha entre ir para la e
             concluir aqui. Para os outros, segue o atalho de sempre */
          const vaiAoControl = Boolean(destinoNoControl) && !(ehCheckDaOS(check) && meu)
          const dicaDoCheck = [
            faturarBloqueado ? RECADO_FATURAR_TRAVADO : '',
            check.tipo === CHECK_ANALISE_FATURAMENTO ? DICA_ANALISE_FATURAMENTO : '',
            check.tardio && !feito ? DICA_TARDIO : '',
            porqueGases,
            enviarOS
              ? DICA_ENVIAR_OS
              : separarOS
                ? DICA_SEPARAR_OS
                : retiradaOS
                  ? DICA_RETIRADA_OS
                  : devolucaoOS
                    ? DICA_DEVOLUCAO_OS
                    : '',
            check.informacoes,
          ]
            .filter(Boolean)
            .join('\n\n')
          /* so o check que ainda vale tem ordem: o que ja saiu do roteiro
             (e uma obra antiga ainda mostra) nao se arrasta */
          const arrastavel = Boolean(arraste) && podeChecks && !check.vigenteAte
          /* o da O.S. marcado de verdade nao tem o que abrir: so sai com a OS */
          const travadoAqui =
            (modelo || travado || (!meu && !abreSemPermissao) || (ehCheckDaOS(check) && feito && !semInformacao)) &&
            !vaiSolicitar &&
            !destinoNoControl
          const travadoDeVez = travadoAqui || Boolean(esperaOutro)
          /* o Hospedagem (atualizacao 71): os periodos escolhidos no
             calendario viram checks logo abaixo dele. Nao contam no placar
             do card nem na etapa — so na conclusao da obra. Quem marca e
             quem marca o Hospedagem */
          const hospedagem = check.tipo === CHECK_HOSPEDAGEM
          const periodos = hospedagem && !modelo ? hospedagensDoCheck(obra, check.id) : []
          const marcaPeriodo = Boolean(aoMarcarHospedagem) && meu && !travado && !modelo
          return (
            <Fragment key={check.id}>
            <Dica
              as="li"
              key={check.id}
              texto={dicaDoCheck}
              titulo={check.titulo}
              data-check={check.id}
              data-vivo={check.vigenteAte ? undefined : ''}
              className={[
                arrastavel ? 'is-arrastavel' : '',
                arraste?.arrastando?.checkId === check.id ? 'is-arrastando' : '',
                arraste?.alvo?.cardId === card.id && arraste.alvo.antesDe === check.id ? 'is-alvo' : '',
              ]
                .filter(Boolean)
                .join(' ') || undefined}
              onPointerDown={arrastavel ? arraste.pegar(check, card, etapa) : undefined}
            >
              {/* `aria-disabled`, e nao `disabled`: botao desabilitado engole o
                  ponteiro, e o check travado (de outro setor, etapa fechada)
                  tambem precisa ser arrastado por quem edita o roteiro */}
              <button
                type="button"
                className={`tarefa ${feito ? 'is-feita' : ''} ${resposta === false ? 'is-nao' : ''} ${
                  /* os da O.S. nao sao "de outro setor": ninguem marca, so o sistema */
                  !modelo && !meu && !abreSemPermissao && !ehCheckDaOS(check) ? 'is-deoutro' : ''
                } ${doSistema || proposta || doCarro || pesquisa || ehCheckDaOS(check) ? 'is-sistema' : ''} ${
                  corPesquisa ? `is-pesquisa-${corPesquisa}` : ''
                } ${
                  ((retiradaBloqueada || devolucaoBloqueada) && !meu) || esperaOutro ? 'is-bloqueada' : ''
                } ${modelo ? 'is-modelo' : ''}`.trim()}
                onClick={() => {
                  if (travadoDeVez) return
                  /* o "Solicitar OS" abre o pedido aqui mesmo, num pop-up por
                     cima da obra, e nao leva mais ao Almoxarife */
                  if (vaiSolicitar || (vaiAoControl && enviarOS && aoSolicitarOS)) {
                    if (aoSolicitarOS) aoSolicitarOS()
                    else window.location.assign(enderecoSolicitarOS(obra.id))
                    return
                  }
                  if (vaiAoControl) {
                    window.location.assign(destinoNoControl)
                    return
                  }
                  aoMarcar(check)
                }}
                aria-disabled={travadoDeVez || undefined}
                title={
                  modelo || travado || dicaDoCheck
                    ? undefined
                    : proposta
                      ? documento
                        ? `Proposta técnica: ${nomeDaProposta(documento)}`
                        : 'Anexar a proposta técnica'
                      : reservaCarro
                      ? 'Reservar o carro da obra'
                      : retiradaCarro
                      ? 'Registrar a retirada do carro reservado'
                      : pesquisa && abrePesquisa
                      ? 'Enviar a pesquisa de satisfação ao cliente'
                      : planejamento
                      ? 'Escolher os ensaios desta obra'
                      : execucaoDosEnsaios
                        ? 'Registrar a execução dos ensaios'
                        : meu
                          ? check.simNao
                            ? 'Responder Sim ou Não'
                            : undefined
                          : trava === 'cargo'
                            ? 'O seu cargo não marca este check'
                            : `Somente ${donosDoCheck} marca este check`
                }
                aria-pressed={feito}
              >
                <span className="tarefa__marca" aria-hidden="true">
                  {feito &&
                    (resposta === false ? (
                      <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round">
                        <path d="M7 7l10 10M17 7 7 17" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
                        <path d="m5 12.5 4.5 4.5L19 7" />
                      </svg>
                    ))}
                </span>
                <span className="tarefa__texto">{check.titulo}</span>
                {semInformacao && (
                  <span
                    className="tarefa__seminfo"
                    title="Concluído sem a informação que este check pede. Clique para preencher ou desmarcar."
                  >
                    sem informação
                  </span>
                )}
                {/* a resposta escrita do lado: "Hospedagem  Não" */}
                {resposta !== null && (
                  <span className="tarefa__resposta" data-resposta={resposta ? 'sim' : 'nao'}>
                    {resposta ? 'Sim' : 'Não'}
                  </span>
                )}
                {/* o check que ainda pede resposta: o selo avisa antes do clique */}
                {check.simNao && !feito && <span className="tarefa__pergunta">Sim/Não</span>}
                {/* o Sim de antes do calendario (ou que perdeu os dias): falta escolher */}
                {hospedagem && !modelo && feito && resposta === true && periodos.length === 0 && !semInformacao && (
                  <span className="tarefa__ensaios" data-os="aguardando">
                    escolher os dias
                  </span>
                )}
                {/* o check com horario: o horario (um so), quantas datas, ou o convite */}
                {comHorario && !semInformacao && (
                  <span className="tarefa__ensaios">
                    {modelo
                      ? 'horário'
                      : horarios.length === 0
                        ? 'definir horário'
                        : horarios.length === 1
                          ? horarios[0].hora
                          : diasMarcados === 1
                            ? `${horarios.length} pontos no dia`
                            : `${diasMarcados} datas`}
                  </span>
                )}
                {/* o focal point escolhido, do lado do check */}
                {focalPoint && !modelo && feito && marca?.escolhidoNome && (
                  <span className="tarefa__ensaios" title={`Focal point: ${marca.escolhidoNome}`}>
                    {marca.escolhidoNome.split(' ')[0]}
                  </span>
                )}
                {focalPoint && !modelo && !feito && <span className="tarefa__ensaios">escolher</span>}
                {/* a pesquisa e a mensagem ao cliente: em que pe esta o envio */}
                {seloEnvio && !modelo && !semInformacao && (
                  <span className="tarefa__ensaios" data-os={seloEnvio.os} title={seloEnvio.dica}>
                    {seloEnvio.texto}
                  </span>
                )}
                {/* os do sistema dizem em que pe estao */}
                {planejamento && !modelo && !semInformacao && (
                  <span className="tarefa__ensaios">
                    {(obra.itens ?? []).length > 0
                      ? `${obra.itens.length} ${obra.itens.length > 1 ? 'itens' : 'item'}`
                      : (obra.ensaios ?? []).length === 0
                        ? 'escolher'
                        : `${obra.ensaios.length} ensaio${obra.ensaios.length > 1 ? 's' : ''}`}
                  </span>
                )}
                {/* o "Solicitar OS": o convite, a OS esperando o aval, a reprovada
                    (pedir de novo) ou o numero da OS aprovada */}
                {enviarOS && !modelo && !semInformacao && (
                  <span className="tarefa__ensaios" data-os={feito ? 'aprovada' : (estadoOS ?? 'nenhuma')}>
                    {feito
                      ? (numeroDaOSAprovada(obra) ?? 'aprovada')
                      : estadoOS === 'aguardando'
                        ? 'aguardando aprovação'
                        : estadoOS === 'reprovada'
                          ? 'reprovada — solicitar de novo'
                          : destinoNoControl
                            ? 'solicitar'
                            : 'sem OS'}
                  </span>
                )}
                {/* a Gestao dos instrumentos: separada, o convite (ou a espera) ou sem OS aprovada */}
                {separarOS && !modelo && !semInformacao && (
                  <span
                    className="tarefa__ensaios"
                    data-os={feito ? 'aprovada' : ferramentasDaOS?.separacao ? 'aguardando' : 'nenhuma'}
                  >
                    {feito
                      ? 'TAGs separadas'
                      : !ferramentasDaOS?.separacao
                        ? 'sem OS aprovada'
                        : destinoNoControl
                          ? 'separar TAGs'
                          : 'aguardando separação'}
                  </span>
                )}
                {/* a Retirada: travada ate a separacao, depois o convite (ou a espera) */}
                {retiradaOS && !modelo && !semInformacao && (
                  <span
                    className="tarefa__ensaios"
                    data-os={
                      feito ? 'aprovada' : retiradaBloqueada ? 'bloqueada' : ferramentasDaOS?.retirada ? 'aguardando' : 'nenhuma'
                    }
                  >
                    {retiradaBloqueada && (
                      <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
                        <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
                        <path d="M8.4 10.5V7.8a3.6 3.6 0 0 1 7.2 0v2.7" />
                      </svg>
                    )}
                    {feito
                      ? 'retirada'
                      : !ferramentasDaOS?.retirada
                        ? 'sem OS aprovada'
                        : retiradaBloqueada
                          ? 'após a separação'
                          : destinoNoControl
                            ? 'retirar'
                            : 'aguardando retirada'}
                  </span>
                )}
                {/* a Devolucao: travada ate a retirada, depois o convite (ou a espera) */}
                {devolucaoOS && !modelo && !semInformacao && (
                  <span
                    className="tarefa__ensaios"
                    data-os={feito ? 'aprovada' : devolucaoBloqueada ? 'bloqueada' : 'aguardando'}
                  >
                    {devolucaoBloqueada && (
                      <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
                        <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
                        <path d="M8.4 10.5V7.8a3.6 3.6 0 0 1 7.2 0v2.7" />
                      </svg>
                    )}
                    {feito
                      ? 'devolvida'
                      : devolucaoBloqueada
                        ? 'após a retirada'
                        : destinoNoControl
                          ? 'devolver'
                          : 'aguardando devolução'}
                  </span>
                )}
                {/* o Faturar e a analise do Comercial: o cadeado ate a vez deles */}
                {esperaOutro && (
                  <span className="tarefa__ensaios" data-os="bloqueada">
                    <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
                      <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
                      <path d="M8.4 10.5V7.8a3.6 3.6 0 0 1 7.2 0v2.7" />
                    </svg>
                    {esperaOutro}
                  </span>
                )}
                {execucaoDosEnsaios && !modelo && !semInformacao && (
                  <span className="tarefa__ensaios">{execucao ? `${execucao.geral}%` : 'sem ensaios'}</span>
                )}
                {/* a proposta tecnica: o documento anexado, ou o convite a anexar */}
                {proposta && !semInformacao && (
                  <span className="tarefa__ensaios tarefa__anexo">
                    {documento ? (
                      <>
                        <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="m20.5 11.5-8.6 8.6a5.3 5.3 0 0 1-7.5-7.5l8.6-8.6a3.5 3.5 0 0 1 5 5l-8.6 8.6a1.8 1.8 0 0 1-2.5-2.5l7.9-7.9" />
                        </svg>
                        <span>{nomeDaProposta(documento)}</span>
                      </>
                    ) : (
                      'anexar'
                    )}
                  </span>
                )}
                {/* o carro da obra: o reservado, ou o convite a reservar / retirar */}
                {reservaCarro && !semInformacao && (
                  <span className="tarefa__ensaios tarefa__anexo">
                    <span>
                      {obra.reserva?.veiculoId
                        ? obra.reserva.veiculoNome
                        : obra.reserva
                          ? 'sem carro'
                          : obra.execucaoPrazo
                            ? 'reservar'
                            : 'defina o prazo'}
                    </span>
                  </span>
                )}
                {retiradaCarro && !semInformacao && (
                  <span className="tarefa__ensaios tarefa__anexo">
                    <span>{obra.reserva?.retirada ? 'retirado' : `retirar ${obra.reserva?.veiculoNome ?? ''}`.trim()}</span>
                  </span>
                )}
                {/* o prazo da execucao, que vale para a etapa de execucao */}
                {prazoDaExecucao && !modelo && !semInformacao && (
                  <span className="tarefa__ensaios">
                    {obra.execucaoPrazo ? `até ${dataBR(obra.execucaoPrazo)}` : 'definir'}
                  </span>
                )}
                {gases && (
                  <span className="tarefa__gases" data-exigido={!modelo && !check.opcional ? 'sim' : undefined}>
                    {modelo ? 'gases' : check.opcional ? 'opcional' : 'obrigatório'}
                  </span>
                )}
                {/* dono diferente do card: a etiqueta diz de quem e */}
                {proprio && (
                  <span className="tarefa__dono" title={`Check de ${donosDoCheck}`}>
                    {check.cargos
                      .map((c) => cargoPorChave(c)?.curto ?? c.slice(0, 3))
                      .join('·')}
                  </span>
                )}
                {/* o prazo DESTE check nesta obra; some depois de feito */}
                {prazo && !feito && (
                  <span
                    className="tarefa__prazo"
                    data-estado={situacaoPrazo}
                    title={situacaoPrazo === 'vencido' ? 'Prazo vencido' : 'Prazo'}
                  >
                    até {dataBR(prazo).slice(0, 5)}
                  </span>
                )}
              </button>

              {((podePrazos && !feito) || podeChecks) && (
                <span className="tarefa__acoes">
                  {podePrazos && !feito && (
                    <button
                      type="button"
                      className="tarefa__editar"
                      onClick={() => aoPrazoCheck(check)}
                      title={prazo ? 'Alterar ou tirar o prazo deste check' : 'Definir um prazo para este check'}
                      aria-label={`Prazo do check ${check.titulo}`}
                    >
                      <Icone.prazo />
                    </button>
                  )}

                  {podeChecks && (
                    <button
                      type="button"
                      className="tarefa__editar"
                      onClick={() => aoEditarCheck(check)}
                      title="Editar ou excluir o check"
                      aria-label={`Editar o check ${check.titulo}`}
                    >
                      <Icone.lapis />
                    </button>
                  )}
                </span>
              )}
            </Dica>
            {periodos.map((periodo) => (
              <li key={`hospedagem-${periodo.id}`} className="tarefa-periodo">
                <button
                  type="button"
                  className={`tarefa ${periodo.feitoEm ? 'is-feita' : ''} ${!meu ? 'is-deoutro' : ''}`.trim()}
                  aria-pressed={Boolean(periodo.feitoEm)}
                  aria-disabled={!marcaPeriodo || undefined}
                  onClick={() => {
                    if (marcaPeriodo) aoMarcarHospedagem(periodo)
                  }}
                  title={
                    !meu
                      ? `Somente ${donosDoCheck} marca este check`
                      : travado
                        ? undefined
                        : periodo.feitoEm
                          ? 'Desmarcar esta hospedagem'
                          : 'Marcar esta hospedagem — a obra só é concluída com todas marcadas'
                  }
                >
                  <span className="tarefa__marca" aria-hidden="true">
                    {periodo.feitoEm && (
                      <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
                        <path d="m5 12.5 4.5 4.5L19 7" />
                      </svg>
                    )}
                  </span>
                  <span className="tarefa__texto">Hospedagem {textoDoPeriodo(periodo)}</span>
                  {!periodo.feitoEm && (
                    <span className="tarefa__ensaios" data-os="aguardando">
                      pendente
                    </span>
                  )}
                </button>
              </li>
            ))}
            </Fragment>
          )
        })}

        {card.checks.length === 0 && (
          <li className="setorcard__semcheck">Sem check ainda.</li>
        )}

        {/* nasce do primeiro formulario enviado a um colaborador com esta
            obra, em qualquer etapa. Anda sozinho (amarelo, faltando alguem;
            verde, todos responderam) e nao conta no placar da etapa */}
        {doColaborador?.total > 0 && (
          <li>
            <button
              type="button"
              className={`tarefa is-sistema ${todosAvaliaram ? 'is-feita is-pesquisa-verde' : 'is-pesquisa-amarela'}`}
              onClick={aoAbrirAvaliacoes}
              title="Ver as avaliações dos colaboradores"
            >
              <span className="tarefa__marca" aria-hidden="true">
                {todosAvaliaram && (
                  <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m5 12.5 4.5 4.5L19 7" />
                  </svg>
                )}
              </span>
              <span className="tarefa__texto">Avaliação de colaborador</span>
              <span className="tarefa__ensaios" data-os={todosAvaliaram ? 'aprovada' : 'aguardando'}>
                {doColaborador.respondidas} de {doColaborador.total}
                {doColaborador.nota && ` · nota ${notaEmTexto(doColaborador.nota)}`}
              </span>
            </button>
          </li>
        )}
      </ul>
    </Dica>
  )
}
