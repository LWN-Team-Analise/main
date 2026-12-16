import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Modal from '@/components/Modal/Modal'
import { useAuth } from '@/context/AuthContext'
import { useDados } from '@/context/DadosContext'
import { CHECK_HOSPEDAGEM, hospedagensDoCheck } from '@/domain/hospedagem'
import { cargosDoCheck, chaveDoCargo, tituloDaObra } from '@/domain/obras'
import * as lembretesApi from '@/services/lembretesService'
import { hojeISO } from '@/utils/formato'

/**
 * O LEMBRETE INDIVIDUAL da pagina inicial (14/12).
 *
 * Ninguem cadastra: ele nasce sozinho, para cada pessoa, do que ela tem
 * pendente, e some quando ela resolve. Mora no alto do card "Avisos e
 * Comunicados" (Panorama), num botao no canto de cima do card (ao lado
 * do "Ver todos"), para nao tirar espaco dos avisos. Junta os da pessoa e
 * os do setor dela (as tarefas sao do setor).
 *
 * De onde vem cada linha:
 *
 *   tarefa        os checks do setor dela, na etapa aberta, com o prazo
 *                 vencido ou nos proximos 3 dias (as tarefas que a
 *                 pagina inicial ja calcula, useTarefas);
 *   hospedagem    o check "Hospedagem" das obras abertas, para o setor
 *                 dono dele, desde que o prazo da execucao foi marcado
 *                 ate o check ficar concluido: respondido Nao, ou
 *                 respondido Sim com todos os periodos marcados;
 *   treinamento   os que ela ainda nao concluiu;
 *   documento     os da Qualidade em que ela e a responsavel, perto do
 *                 prazo;
 *   qualidade     as tarefas da Qualidade dadas a ela, perto do prazo;
 *   ponto         a folha dos ultimos meses ainda sem assinatura.
 *
 * Os quatro ultimos vem da API (/api/lembretes), cada um com a permissao da
 * tela dele. Relê ao voltar para a aba do navegador (no maximo a cada 5
 * minutos), para o lembrete sumir depois de resolvido.
 */

/* a tarefa entra quando o prazo esta a esta distancia (ou passou) */
const DIAS_TAREFA = 3
/* o minimo entre duas releituras ao voltar para a aba */
const RELER_DEPOIS = 5 * 60 * 1000

const ROTULO_DO_TIPO = {
  tarefa: 'Tarefa',
  treinamento: 'Treinamento',
  documento: 'Documento',
  qualidade: 'Qualidade',
  hospedagem: 'Hospedagem',
  ponto: 'Ponto',
}

function somarDias(iso, dias) {
  const d = new Date(`${iso}T12:00:00`)
  d.setDate(d.getDate() + dias)
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  return `${d.getFullYear()}-${mes}-${String(d.getDate()).padStart(2, '0')}`
}

const dataBr = (iso) => String(iso).slice(0, 10).split('-').reverse().join('/')

/** "vence hoje", "venceu há 2 dias", "vence amanhã", "vence em 3 dias" */
function quandoVence(prazo, hoje) {
  const dias = Math.round((new Date(`${prazo}T12:00:00`) - new Date(`${hoje}T12:00:00`)) / 86400000)
  if (dias === 0) return 'vence hoje'
  if (dias === 1) return 'vence amanhã'
  if (dias === -1) return 'venceu ontem'
  if (dias < 0) return `venceu há ${-dias} dias`
  return `vence em ${dias} dias (${dataBr(prazo)})`
}

/**
 * O lembrete da HOSPEDAGEM: para o setor dono do check "Hospedagem", em
 * cada obra aberta que ja tem o prazo da execucao marcado. Sai quando o
 * check fica concluido: respondido Nao, ou Sim com todos os periodos
 * (os checks que nascem dos dias escolhidos) marcados.
 */
function lembretesDeHospedagem({ obras, roteiroDaObra, concluida, clientePorId }, meuSetor, hoje) {
  if (!meuSetor) return []
  const itens = []
  for (const obra of obras ?? []) {
    if (!obra.execucaoPrazo || concluida(obra)) continue
    for (const etapa of roteiroDaObra(obra)) {
      for (const card of etapa.cards ?? []) {
        for (const check of card.checks ?? []) {
          if (check.tipo !== CHECK_HOSPEDAGEM || !cargosDoCheck(check, card).includes(meuSetor)) continue
          const marca = obra.checks?.[check.id]
          const faltam = marca ? hospedagensDoCheck(obra, check.id).filter((h) => !h.feitoEm).length : 0
          if (marca && faltam === 0) continue
          const inicio = obra.execucaoInicio ?? obra.execucaoPrazo
          const periodo = inicio === obra.execucaoPrazo ? dataBr(inicio) : `${dataBr(inicio)} a ${dataBr(obra.execucaoPrazo)}`
          itens.push({
            id: `hospedagem-${obra.id}:${check.id}`,
            tarefaId: `${obra.id}:${check.id}`,
            tipo: 'hospedagem',
            titulo: tituloDaObra(obra, clientePorId(obra.clienteId)),
            texto: marca
              ? `Execução ${periodo}: falta marcar ${faltam === 1 ? '1 período' : `${faltam} períodos`} da hospedagem.`
              : `Execução ${periodo}: responda a hospedagem e escolha os dias.`,
            prazo: inicio,
            atrasado: inicio < hoje,
            link: `/app/obras/${obra.id}`,
          })
        }
      }
    }
  }
  return itens
}

/**
 * Os lembretes de quem esta logado: os da API e as tarefas (que a pagina
 * inicial ja tem). Os atrasados primeiro, depois pelo prazo. `ligado`
 * falso (a tela da TV) nao pede nada e devolve a lista vazia.
 */
export function useLembretes(tarefas = [], ligado = true) {
  const { user } = useAuth()
  const { obras, roteiroDaObra, concluida, clientePorId } = useDados()
  const meuSetor = chaveDoCargo(user)
  const [daApi, setDaApi] = useState([])

  useEffect(() => {
    if (!user || !ligado) return undefined
    let vivo = true
    let ultima = 0
    const ler = () => {
      ultima = Date.now()
      lembretesApi
        .carregarLembretes()
        .then(({ itens }) => vivo && setDaApi(itens))
        /* sem a API os lembretes das tarefas continuam: o que nao chegou
           nao derruba a pagina inicial */
        .catch(() => {})
    }
    const voltou = () => {
      if (document.visibilityState === 'visible' && Date.now() - ultima > RELER_DEPOIS) ler()
    }
    ler()
    document.addEventListener('visibilitychange', voltou)
    return () => {
      vivo = false
      document.removeEventListener('visibilitychange', voltou)
    }
  }, [user, ligado])

  return useMemo(() => {
    if (!ligado) return []
    const hoje = hojeISO()
    const limite = somarDias(hoje, DIAS_TAREFA)
    const daHospedagem = lembretesDeHospedagem({ obras, roteiroDaObra, concluida, clientePorId }, meuSetor, hoje)
    /* o check Hospedagem com prazo proprio nao aparece duas vezes */
    const jaLembrados = new Set(daHospedagem.map((l) => l.tarefaId))
    const dasTarefas = tarefas
      .filter((t) => t.minha && t.status === 'andamento' && t.prazo && t.prazo <= limite && !jaLembrados.has(t.id))
      .map((t) => ({
        id: `tarefa-${t.id}`,
        tipo: 'tarefa',
        titulo: t.titulo,
        texto: `${tituloDaObra(t.obra, t.cliente)}: ${quandoVence(t.prazo, hoje)}.`,
        prazo: t.prazo,
        atrasado: t.prazo < hoje,
        link: `/app/obras/${t.obra.id}`,
      }))
    return [...dasTarefas, ...daHospedagem, ...daApi].sort(
      (a, b) =>
        Number(b.atrasado) - Number(a.atrasado) ||
        String(a.prazo ?? '9999').localeCompare(String(b.prazo ?? '9999')) ||
        String(a.titulo).localeCompare(String(b.titulo)),
    )
  }, [tarefas, daApi, ligado, obras, roteiroDaObra, concluida, clientePorId, meuSetor])
}

/**
 * O botao dos lembretes no canto de cima do card de avisos (ao lado do
 * "Ver todos"): o sino com quantos sao, vermelho com algo atrasado. Nao
 * ocupa linha nenhuma da lista de avisos; o clique abre a lista inteira.
 */
export function BotaoLembretes({ itens }) {
  const [aberto, setAberto] = useState(false)
  if (itens.length === 0) return null
  const atrasados = itens.filter((i) => i.atrasado).length
  const titulo = `${itens.length === 1 ? '1 lembrete' : `${itens.length} lembretes`}${
    atrasados > 0 ? ` (${atrasados} atrasado${atrasados === 1 ? '' : 's'})` : ''
  }: ${itens.slice(0, 3).map((i) => i.titulo).join(', ')}${itens.length > 3 ? '…' : ''}`
  return (
    <>
      <button
        type="button"
        className="plembretes"
        data-atrasado={atrasados > 0 ? 'sim' : undefined}
        onClick={() => setAberto(true)}
        title={titulo}
        aria-label={`Ver os lembretes: ${titulo}`}
      >
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="13" r="7.5" />
          <path d="M12 9.5V13l2.3 1.6M5 4.5 3 6.5M19 4.5l2 2" />
        </svg>
        <span className="plembretes__texto">Lembretes</span>
        <b className="plembretes__conta">{itens.length}</b>
      </button>
      <ModalLembretes aberto={aberto} itens={itens} aoFechar={() => setAberto(false)} />
    </>
  )
}

function ModalLembretes({ aberto, itens, aoFechar }) {
  const navigate = useNavigate()
  const ir = (link) => {
    aoFechar()
    navigate(link)
  }
  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo="Seus lembretes"
      subtitulo="Os seus e os do seu setor. Cada um some sozinho quando é resolvido."
      largura={520}
    >
      <ul className="lembretes">
        {itens.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className="lembrete"
              data-tipo={item.tipo}
              data-atrasado={item.atrasado ? 'sim' : undefined}
              onClick={() => ir(item.link)}
            >
              <span className="lembrete__tipo">{ROTULO_DO_TIPO[item.tipo] ?? 'Lembrete'}</span>
              <span className="lembrete__texto">
                <strong>{item.titulo}</strong>
                <span>{item.texto}</span>
              </span>
              <span className="lembrete__ir" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12h13M13 6.5l5.5 5.5-5.5 5.5" />
                </svg>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  )
}
