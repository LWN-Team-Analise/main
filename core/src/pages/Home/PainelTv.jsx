import { useEffect, useMemo, useRef, useState } from 'react'
import { useDados } from '@/context/DadosContext'
import * as agendaApi from '@/services/agendaService'
import { carregarChecksRecentes } from '@/services/atividadesService'
import * as avisosApi from '@/services/avisosService'
import { AVISO_ANTES_DIAS, somarDias } from '@/domain/obras'
import { CardAgenda, CardAniversarios, CardAvisos, Cartao } from './Panorama'
import Rolante from './Rolante'
import { CartaoObra, agruparPorObra } from './TarefasObra'
import './Panorama.css'
import './PainelTv.css'

/* ============================================================
   A TELA DA TV (setor "Painel TV", cargo.painel_tv)

   Uma tela so, sem abas, sem menu, sem a busca e sem o botao +: o
   Panorama da empresa e as tarefas, em duas linhas de tres cards, na
   altura da televisao:

     Tarefas em Atencao   | Tarefas em Atraso | Tarefas em andamento
     Avisos e comunicados | Agenda da empresa | Aniversariantes do mes

   O card que tem mais do que cabe DESCE sozinho, em laco (Rolante): ate
   o fim, uma pausa, volta ao comeco. A agenda mostra so os proximos 30
   dias. Nao ha Historico.

   Quando alguem conclui um check, aparece o AVISO VERDE "Fulano concluiu
   uma tarefa" por 30 segundos (GET /api/atividades/checks-recentes, a
   cada 15 s) — e os dados sao lidos de novo na hora, para o card das
   tarefas ja sair sem ela.

   A tela fica ligada o dia inteiro: as obras e as tarefas sao lidas de
   novo a cada 10 minutos (o check concluido ja rele na hora, pelo aviso
   verde), e os avisos e a agenda a cada 5 minutos. Era a cada minuto, e
   a carga inteira 1.440 vezes por dia era o maior gasto de transferencia
   do banco.
   ============================================================ */

const RECARREGAR = 10 * 60_000
const AVISOS_E_AGENDA = 5 * 60_000
const CONFERIR_CHECKS = 15_000
const AVISO_MS = 30_000
/* no maximo tantos avisos verdes empilhados na tela */
const AVISOS_NA_TELA = 4

const Glifo = {
  relogio: () => (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 1.8" />
    </svg>
  ),
  alerta: () => (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4 2.8 19.5h18.4L12 4Z" />
      <path d="M12 10v4.2M12 17h.01" />
    </svg>
  ),
  ok: () => (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="m5 12.5 4.5 4.5L19 7" />
    </svg>
  ),
}

/** "Luis Gustavo da Silva Porto" -> "Luis Porto" */
function nomeCurto(nome) {
  const partes = String(nome ?? '').trim().split(/\s+/).filter(Boolean)
  if (partes.length <= 2) return partes.join(' ')
  return `${partes[0]} ${partes[partes.length - 1]}`
}

/**
 * Os checks que acabaram de ser concluidos, cada um por AVISO_MS na
 * tela. A primeira pergunta so marca o ponto de partida: o que ja tinha
 * acontecido antes de a TV abrir nao e anunciado. `aoChegar` roda a
 * cada leva nova (a TV le os dados de novo).
 */
function useChecksConcluidos(aoChegar) {
  const [lista, setLista] = useState([])
  const ultimo = useRef(null)
  const chegou = useRef(aoChegar)

  useEffect(() => {
    chegou.current = aoChegar
  }, [aoChegar])

  useEffect(() => {
    let vivo = true
    const relogios = new Set()

    const conferir = async () => {
      try {
        const resposta = await carregarChecksRecentes(ultimo.current)
        if (!vivo) return
        const primeira = ultimo.current === null
        ultimo.current = resposta.ultimo ?? ultimo.current
        if (primeira || !resposta.checks?.length) return
        const novos = resposta.checks
        setLista((atual) => [...atual, ...novos].slice(-AVISOS_NA_TELA))
        novos.forEach((n) => {
          const relogio = setTimeout(() => {
            relogios.delete(relogio)
            setLista((atual) => atual.filter((x) => x.id !== n.id))
          }, AVISO_MS)
          relogios.add(relogio)
        })
        chegou.current?.()
      } catch {
        /* sem resposta agora: tenta de novo na proxima volta */
      }
    }

    conferir()
    const volta = setInterval(conferir, CONFERIR_CHECKS)
    return () => {
      vivo = false
      clearInterval(volta)
      relogios.forEach(clearTimeout)
    }
  }, [])

  return lista
}

const TIPOS = {
  atencao: { tom: 'ambar', Icone: Glifo.alerta, titulo: 'Tarefas em Atenção', vazio: 'Nenhum prazo nos próximos dias.' },
  atraso: { tom: 'vermelho', Icone: Glifo.alerta, titulo: 'Tarefas em Atraso', vazio: 'Nada atrasado.' },
  andamento: { tom: 'ciano', Icone: Glifo.relogio, titulo: 'Tarefas em andamento', vazio: 'Nada em andamento.' },
}

/** "Em Atenção", "Em Atraso" ou "Em andamento": um card por obra, descendo. */
function CardTarefas({ tipo, obras, hoje, nomeDoCargo, corDoCargo }) {
  const { tom, Icone, titulo, vazio } = TIPOS[tipo]
  return (
    <Cartao
      tom={tom}
      Icone={Icone}
      titulo={titulo}
      acao={
        <span className="paineltv__conta" title={`${obras.length} obra${obras.length === 1 ? '' : 's'}`}>
          {obras.length}
        </span>
      }
    >
      {obras.length === 0 ? (
        <p className="paineltv__vazio">{vazio}</p>
      ) : (
        <Rolante>
          <div className="paineltv__obras">
            {obras.map((g) => (
              <CartaoObra
                key={g.obra.id}
                g={g}
                coluna="andamento"
                hoje={hoje}
                nomeDoCargo={nomeDoCargo}
                corDoCargo={corDoCargo}
              />
            ))}
          </div>
        </Rolante>
      )}
    </Cartao>
  )
}

export default function PainelTv({ tarefas, hoje }) {
  const { recarregar, nomeDoCargo, corDoCargo } = useDados()

  /* a pagina inteira com a altura da tela, so enquanto e a TV */
  useEffect(() => {
    document.documentElement.classList.add('modo-tv')
    return () => document.documentElement.classList.remove('modo-tv')
  }, [])

  /* as obras e as tarefas, de novo a cada 10 minutos */
  useEffect(() => {
    const volta = setInterval(() => recarregar(), RECARREGAR)
    return () => clearInterval(volta)
  }, [recarregar])

  /* os avisos e a agenda se leem sozinhos quando alguem muda por aqui;
     na TV, ninguem muda — entao a cada 5 minutos eles leem de novo */
  useEffect(() => {
    const volta = setInterval(() => {
      window.dispatchEvent(new CustomEvent(agendaApi.AGENDA_MUDOU))
      window.dispatchEvent(new CustomEvent(avisosApi.AVISOS_MUDARAM))
    }, AVISOS_E_AGENDA)
    return () => clearInterval(volta)
  }, [])

  const concluidos = useChecksConcluidos(recarregar)

  /* na TV todo card vale como "pode": sem o cadeado de outro setor */
  /* atraso: o prazo ja passou; atencao: vence em ate AVISO_ANTES_DIAS;
     andamento: o resto do que esta em andamento (sem repetir os outros) */
  const obras = useMemo(() => {
    const limite = somarDias(hoje, AVISO_ANTES_DIAS)
    const abertas = tarefas.filter((t) => t.status === 'andamento' || t.status === 'espera').map((t) => ({ ...t, posso: true }))
    const atraso = abertas.filter((t) => t.prazo && t.prazo < hoje)
    const atencao = abertas.filter((t) => t.prazo && t.prazo >= hoje && t.prazo <= limite)
    const andamento = abertas.filter((t) => t.status === 'andamento' && !(t.prazo && t.prazo <= limite))
    return { atraso: agruparPorObra(atraso), atencao: agruparPorObra(atencao), andamento: agruparPorObra(andamento) }
  }, [tarefas, hoje])

  const props = { hoje, nomeDoCargo, corDoCargo }
  return (
    <div className="paineltv">
      <div className="paineltv__grade">
        <CardTarefas tipo="atencao" obras={obras.atencao} {...props} />
        <CardTarefas tipo="atraso" obras={obras.atraso} {...props} />
        <CardTarefas tipo="andamento" obras={obras.andamento} {...props} />
        <CardAvisos tv />
        <CardAgenda tv />
        <CardAniversarios tv />
      </div>

      {/* o aviso verde: quem acabou de concluir uma tarefa */}
      <div className="paineltv__concluidos" aria-live="polite">
        {concluidos.map((c) => (
          <div key={c.id} className="paineltv__concluido" role="status">
            <span className="paineltv__ok" aria-hidden="true">
              <Glifo.ok />
            </span>
            <span className="paineltv__texto">
              <strong>{nomeCurto(c.quem)} concluiu uma tarefa</strong>
              {(c.check || c.obra || c.cliente) && (
                <span>{[c.check, [c.cliente, c.obra].filter(Boolean).join(' — ')].filter(Boolean).join(' · ')}</span>
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
