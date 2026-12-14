import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Modal from '@/components/Modal/Modal'
import { useAuth } from '@/context/AuthContext'
import { tituloDaObra } from '@/domain/obras'
import * as lembretesApi from '@/services/lembretesService'
import { hojeISO } from '@/utils/formato'

/**
 * O LEMBRETE INDIVIDUAL da pagina inicial (14/12).
 *
 * Ninguem cadastra: ele nasce sozinho, para cada pessoa, do que ela tem
 * pendente, e some quando ela resolve. Mora no alto do card "Avisos e
 * Comunicados" (Panorama), como o primeiro aviso — so dela.
 *
 * De onde vem cada linha:
 *
 *   tarefa        os checks do setor dela, na etapa aberta, com o prazo
 *                 vencido ou nos proximos 3 dias (as tarefas que a
 *                 pagina inicial ja calcula, useTarefas);
 *   treinamento   os que ela ainda nao concluiu;
 *   documento     os da Qualidade em que ela e a responsavel, perto do
 *                 prazo;
 *   ponto         a folha dos ultimos meses ainda sem assinatura.
 *
 * Os tres ultimos vem da API (/api/lembretes), cada um com a permissao da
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
 * Os lembretes de quem esta logado: os da API e as tarefas (que a pagina
 * inicial ja tem). Os atrasados primeiro, depois pelo prazo. `ligado`
 * falso (a tela da TV) nao pede nada e devolve a lista vazia.
 */
export function useLembretes(tarefas = [], ligado = true) {
  const { user } = useAuth()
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
    const dasTarefas = tarefas
      .filter((t) => t.minha && t.status === 'andamento' && t.prazo && t.prazo <= limite)
      .map((t) => ({
        id: `tarefa-${t.id}`,
        tipo: 'tarefa',
        titulo: t.titulo,
        texto: `${tituloDaObra(t.obra, t.cliente)}: ${quandoVence(t.prazo, hoje)}.`,
        prazo: t.prazo,
        atrasado: t.prazo < hoje,
        link: `/app/obras/${t.obra.id}`,
      }))
    return [...dasTarefas, ...daApi].sort(
      (a, b) =>
        Number(b.atrasado) - Number(a.atrasado) ||
        String(a.prazo ?? '9999').localeCompare(String(b.prazo ?? '9999')) ||
        String(a.titulo).localeCompare(String(b.titulo)),
    )
  }, [tarefas, daApi, ligado])
}

/** O resumo da linha do card: "Folha de ponto de setembro, Acesso a plataforma e mais 2". */
function resumo(itens) {
  const nomes = itens.slice(0, 2).map((i) => i.titulo)
  const resto = itens.length - nomes.length
  return `${nomes.join(', ')}${resto > 0 ? ` e mais ${resto}` : ''}.`
}

/** A linha do lembrete no alto do card de avisos. */
export function LinhaLembretes({ itens }) {
  const [aberto, setAberto] = useState(false)
  if (itens.length === 0) return null
  const atrasados = itens.filter((i) => i.atrasado).length
  return (
    <>
      <button
        type="button"
        className="paviso paviso--lembrete"
        data-atrasado={atrasados > 0 ? 'sim' : undefined}
        onClick={() => setAberto(true)}
        title="Ver os seus lembretes"
      >
        <span className="paviso__ponto" aria-hidden="true" />
        <span className="paviso__texto">
          <strong>
            {itens.length === 1 ? 'Você tem 1 lembrete' : `Você tem ${itens.length} lembretes`}
            <span className="paviso__novo paviso__so">Só seu</span>
          </strong>
          <span>{resumo(itens)}</span>
        </span>
        <span className="paviso__data">
          {atrasados > 0 ? `${atrasados} atrasado${atrasados === 1 ? '' : 's'}` : 'Ver'}
        </span>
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
      subtitulo="Só você vê. Cada um some sozinho quando você resolve."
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
