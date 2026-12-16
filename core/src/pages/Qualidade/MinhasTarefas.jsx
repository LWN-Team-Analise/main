import { useEffect, useState } from 'react'
import AppShell from '@/components/AppShell/AppShell'
import { pedirNovidades } from '@/components/AppShell/novidades'
import Seletor from '@/components/Seletor/Seletor'
import { useAuth } from '@/context/AuthContext'
import { useDados } from '@/context/DadosContext'
import { FUNIL_TAREFAS, funilDoc, prioridadeDoc, situacaoDoPrazo } from '@/domain/qualidade'
import * as qualidade from '@/services/qualidadeService'
import { dataHora, hojeISO } from '@/utils/formato'
import ModalDocumento from './ModalDocumento'
import SeloPrazo from './SeloPrazo'
import '@/pages/Comercial/Comercial.css'
import './Qualidade.css'
import './Tarefas.css'

const ETAPAS = funilDoc(FUNIL_TAREFAS).etapas.map((e) => ({ valor: e.id, rotulo: e.rotulo }))

const GRUPOS = [
  { id: 'atrasado', rotulo: 'Atrasadas' },
  { id: 'perto', rotulo: 'Para os próximos dias' },
  { id: 'depois', rotulo: 'Depois' },
]
const GRUPO_DO_PRAZO = { atrasado: 'atrasado', hoje: 'perto', perto: 'perto' }

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`

/**
 * MINHAS TAREFAS (Seu espaco, atualizacao 78): as tarefas da Qualidade que
 * foram dadas a quem esta logado, na ordem do prazo. A bolinha conclui (e
 * desfaz), a etapa diz o andamento, e o clique abre a tarefa com o historico
 * e os comentarios. Nao pede permissao: a tarefa pode ir para alguem de outro
 * setor.
 */
export default function MinhasTarefas() {
  const { user } = useAuth()
  const { pode } = useDados()
  const hoje = hojeISO()
  const [tarefas, setTarefas] = useState(null)
  const [erro, setErro] = useState('')
  /* { texto, desfazer? } */
  const [aviso, setAviso] = useState(null)
  const [aberta, setAberta] = useState(null)

  useEffect(() => {
    let vivo = true
    qualidade
      .carregarMinhasTarefas()
      .then((lista) => vivo && setTarefas(lista))
      .catch((falha) => {
        if (!vivo) return
        setErro(falha.message)
        setTarefas([])
      })
    return () => {
      vivo = false
    }
  }, [])

  useEffect(() => {
    if (!aviso) return undefined
    const t = setTimeout(() => setAviso(null), 7000)
    return () => clearTimeout(t)
  }, [aviso])

  /* a tarefa repassada a outra pessoa sai da lista */
  const trocar = (nova) =>
    setTarefas((lista) => (lista ?? []).map((t) => (t.id === nova.id ? nova : t)).filter((t) => t.responsavelId === String(user?.id ?? '')))

  /* a tela muda na hora; se a API recusar, volta */
  const agir = async (tarefa, otimista, acao, recado) => {
    trocar({ ...tarefa, ...otimista })
    try {
      trocar(await acao())
      setAviso(recado ?? null)
      pedirNovidades()
    } catch (falha) {
      trocar(tarefa)
      setAviso({ texto: falha.message })
    }
  }

  const reabrir = (t) =>
    agir(t, { status: 'aberto' }, () => qualidade.mudarStatusDocumento(t.id, 'aberto'), { texto: `"${t.titulo}" voltou para a sua lista.` })

  const concluir = (t) =>
    agir(t, { status: 'concluido', concluidoEm: new Date().toISOString() }, () => qualidade.mudarStatusDocumento(t.id, 'concluido'), {
      texto: `"${t.titulo}" concluída.`,
      desfazer: t,
    })

  const mover = (t, etapa) => agir(t, { etapa }, () => qualidade.moverDocumento(t.id, etapa))

  const abertas = (tarefas ?? []).filter((t) => t.status === 'aberto')
  const feitas = (tarefas ?? [])
    .filter((t) => t.status === 'concluido')
    .sort((a, b) => String(b.concluidoEm).localeCompare(String(a.concluidoEm)))
  const doGrupo = (id) => abertas.filter((t) => (GRUPO_DO_PRAZO[situacaoDoPrazo(t.prazo, hoje)] ?? 'depois') === id)

  const linha = (t) => {
    const feita = t.status === 'concluido'
    return (
      <li key={t.id} className="mtar__linha" data-feita={feita ? 'sim' : undefined}>
        <button
          type="button"
          className="mtar__feito"
          role="checkbox"
          aria-checked={feita}
          aria-label={feita ? `Reabrir "${t.titulo}"` : `Concluir "${t.titulo}"`}
          title={feita ? 'Reabrir' : 'Concluir'}
          onClick={() => (feita ? reabrir(t) : concluir(t))}
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m5 12.5 4.5 4.5L19 7.5" />
          </svg>
        </button>
        <button type="button" className="mtar__dados" onClick={() => setAberta({ documento: t })}>
          <strong>{t.titulo}</strong>
          <span>
            {[t.clienteNome, t.obraProposta, t.comentarios > 0 && plural(t.comentarios, 'comentário', 'comentários'), feita && `concluída em ${dataHora(t.concluidoEm)}`]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </button>
        <span className="mtar__selos">
          {['alta', 'urgente'].includes(t.prioridade) && !feita && (
            <span className="mtar__prioridade" style={{ '--cor': prioridadeDoc(t.prioridade).cor }}>
              {prioridadeDoc(t.prioridade).rotulo}
            </span>
          )}
          <SeloPrazo prazo={t.prazo} hoje={hoje} fechado={feita} />
        </span>
        {!feita && (
          <div className="mtar__etapa">
            <Seletor largo valor={t.etapa} opcoes={ETAPAS} aoMudar={(etapa) => etapa !== t.etapa && mover(t, etapa)} aria-label={`Andamento de "${t.titulo}"`} />
          </div>
        )}
      </li>
    )
  }

  return (
    <AppShell>
      <section className="comercial qualidade">
        <header className="comercial__topo">
          <h1 className="comercial__titulo">Minhas tarefas</h1>
          {tarefas && <p className="comercial__conta">{plural(abertas.length, 'tarefa aberta', 'tarefas abertas')}</p>}
        </header>

        {aviso && (
          <p className="recado" role="status">
            {aviso.texto}
            {aviso.desfazer && (
              <button type="button" className="mtar__desfazer" onClick={() => reabrir(aviso.desfazer)}>
                Desfazer
              </button>
            )}
            <button type="button" onClick={() => setAviso(null)} aria-label="Fechar aviso">
              ×
            </button>
          </p>
        )}
        {erro && (
          <p className="qualidade__erro" role="alert">
            {erro}
          </p>
        )}

        {tarefas === null ? (
          <p className="qualidade__vazio">Carregando as suas tarefas...</p>
        ) : (
          <>
            {abertas.length === 0 && !erro && (
              <div className="qualidade__vazio">
                <strong>Nenhuma tarefa aberta</strong>
                <span>Quando a Qualidade passar uma tarefa para você, ela aparece aqui e no sino.</span>
              </div>
            )}
            {GRUPOS.map((g) => {
              const lista = doGrupo(g.id)
              if (lista.length === 0) return null
              return (
                <section key={g.id} className="mtar__grupo" data-grupo={g.id}>
                  <h2>
                    {g.rotulo} <span>{lista.length}</span>
                  </h2>
                  <ul>{lista.map(linha)}</ul>
                </section>
              )
            })}
            {feitas.length > 0 && (
              <details className="mtar__grupo mtar__feitas">
                <summary>Concluídas nos últimos 30 dias ({feitas.length})</summary>
                <ul>{feitas.map(linha)}</ul>
              </details>
            )}
          </>
        )}
      </section>

      <ModalDocumento
        alvo={aberta}
        podeEditar={pode('editar_documentos')}
        aoFechar={() => setAberta(null)}
        aoSalvar={(tarefa, recado) => {
          trocar(tarefa)
          if (recado) setAviso({ texto: recado })
          pedirNovidades()
        }}
        aoExcluir={(tarefa) => {
          setTarefas((lista) => (lista ?? []).filter((t) => t.id !== tarefa.id))
          setAviso({ texto: `"${tarefa.titulo}" foi excluída.` })
          pedirNovidades()
        }}
      />
    </AppShell>
  )
}
