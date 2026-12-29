import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlarmClock,
  BriefcaseBusiness,
  CalendarClock,
  ChevronRight,
  CircleCheck,
  ClipboardCheck,
  ClipboardList,
  Code,
  FileText,
  Fingerprint,
  Gavel,
  GraduationCap,
  HardHat,
  Headset,
  Inbox,
  Sparkles,
  Star,
  Target,
} from 'lucide-react'
import Estrelas from '@/components/Estrelas/Estrelas'
import Seletor from '@/components/Seletor/Seletor'
import { Erro, useCarregar } from '@/components/Quadro/Quadro'
import { carregarMeuPainel } from '@/services/meuPainelService'
import { dataBR, dataHora } from '@/utils/formato'
import './Atualizacoes.css'

/* ============================================================
   ATUALIZACOES — a terceira aba da pagina inicial (28/12)

   O painel de quem esta logado, e so dele, seja qual for o setor:

     Meu desempenho      quantas tarefas pendentes, quantas em atraso,
                         quantas concluidas e a media das notas. Clicar
                         no numero abre a lista dele;
     Minhas tarefas      a lista, com o atraso em vermelho e no alto. A
                         linha leva para onde a tarefa se resolve;
     Próximos prazos     as cinco que vencem primeiro;
     Notas recebidas     das obras, dos atendimentos e das provas.

   "Pendentes" e tudo o que falta, com as atrasadas junto; "Em atraso" sao
   so elas. O periodo vale para o que tem data de fim (concluidas e notas):
   pendencia e sempre a de hoje.

   As tarefas das obras vem da propria pagina inicial (`tarefas`, de
   useTarefas); o resto, de /api/meu-painel. A tela le de novo ao voltar
   para a janela e a cada dois minutos.
   ============================================================ */

const TIPOS = {
  obra: { rotulo: 'Obra', Icone: HardHat },
  demanda: { rotulo: 'Demanda', Icone: Inbox },
  projeto: { rotulo: 'Projeto', Icone: BriefcaseBusiness },
  chamado: { rotulo: 'Chamado de TI', Icone: Headset },
  desenvolvimento: { rotulo: 'Melhoria do site', Icone: Code },
  documento: { rotulo: 'Documento da Qualidade', Icone: FileText },
  qualidade: { rotulo: 'Tarefa da Qualidade', Icone: ClipboardCheck },
  treinamento: { rotulo: 'Treinamento', Icone: GraduationCap },
  avaliacao: { rotulo: 'Avaliação', Icone: ClipboardList },
  ponto: { rotulo: 'Ponto', Icone: Fingerprint },
  plano: { rotulo: 'Meu plano de desenvolvimento', Icone: Target },
  excelencia: { rotulo: 'Excelência', Icone: Sparkles },
  decisao: { rotulo: 'Decisão esperando você', Icone: Gavel },
}

const PERIODOS = [
  { valor: '30', rotulo: 'Últimos 30 dias' },
  { valor: '90', rotulo: 'Últimos 3 meses' },
  { valor: '365', rotulo: 'Últimos 12 meses' },
  { valor: '', rotulo: 'Todo o período' },
]

const LISTAS = [
  { id: 'pendentes', rotulo: 'Pendentes', tom: 'laranja', vazio: 'Nada pendente para você. Tudo em dia!' },
  { id: 'atraso', rotulo: 'Em atraso', tom: 'vermelho', vazio: 'Nenhuma tarefa em atraso.' },
  { id: 'concluidas', rotulo: 'Concluídas', tom: 'verde', vazio: 'Nada concluído neste período.' },
]

/* quantas linhas aparecem antes do "Mostrar mais" */
const DE_UMA_VEZ = 12
const INTERVALO = 2 * 60_000

const emDias = (de, ate) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000)

/** O prazo em palavras: "Venceu há 3 dias", "Vence hoje", "Até 12/01/2027". */
function emPalavras(prazo, hoje) {
  const dias = emDias(hoje, prazo)
  if (dias < -1) return `Venceu há ${-dias} dias`
  if (dias === -1) return 'Venceu ontem'
  if (dias === 0) return 'Vence hoje'
  if (dias === 1) return 'Vence amanhã'
  if (dias <= 7) return `Vence em ${dias} dias`
  return `Até ${dataBR(prazo)}`
}

const umaCasa = (n) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const media = (lista) => (lista.length ? lista.reduce((s, a) => s + a.nota, 0) / lista.length : null)
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`

/** As atrasadas primeiro, a mais antiga no alto; depois pelo prazo; as sem prazo no fim. */
const porUrgencia = (a, b) =>
  Number(b.atrasada) - Number(a.atrasada) ||
  String(a.prazo ?? '9999').localeCompare(String(b.prazo ?? '9999')) ||
  a.titulo.localeCompare(b.titulo, 'pt-BR')

/** A linha: vira link quando a pessoa tem a tela da tarefa. */
function Linha({ item, children, classe }) {
  return item.link ? (
    <Link to={item.link} className={classe}>
      {children}
      <ChevronRight className="atu__seta" size={17} aria-hidden="true" />
    </Link>
  ) : (
    <div className={classe}>{children}</div>
  )
}

function Tarefa({ t, hoje }) {
  const { rotulo, Icone } = TIPOS[t.tipo] ?? TIPOS.demanda
  const tom = t.feitaEm ? 'verde' : t.atrasada ? 'vermelho' : t.prazo && emDias(hoje, t.prazo) <= 3 ? 'laranja' : 'cinza'
  return (
    <li>
      <Linha item={t} classe={`atu__tarefa quadro-tom ${t.atrasada ? 'is-atrasada' : ''}`.trim()}>
        <span className="atu__icone" data-tom={tom} aria-hidden="true">
          <Icone size={18} strokeWidth={1.8} />
        </span>
        <span className="atu__texto">
          <strong>{t.titulo}</strong>
          <small>{[rotulo, t.contexto].filter(Boolean).join(' · ')}</small>
        </span>
        <span className="dselo quadro-tom atu__prazo" data-tom={tom}>
          {t.feitaEm ? dataHora(t.feitaEm) : t.prazo ? emPalavras(t.prazo, hoje) : t.atrasada ? 'Em atraso' : 'Sem prazo'}
        </span>
      </Linha>
    </li>
  )
}

export default function Atualizacoes({ tarefas = [] }) {
  const [dias, setDias] = useState('365')
  const [lista, setLista] = useState('pendentes')
  const [mostrar, setMostrar] = useState(DE_UMA_VEZ)
  const { dados, erro, ler } = useCarregar(useCallback(() => carregarMeuPainel(dias), [dias]))
  const refLista = useRef(null)
  const refNotas = useRef(null)

  useEffect(() => {
    const relogio = setInterval(() => !document.hidden && ler(), INTERVALO)
    return () => clearInterval(relogio)
  }, [ler])

  const hoje = dados?.hoje
  const pendentes = useMemo(() => {
    if (!hoje) return []
    const dasObras = tarefas
      .filter((t) => t.minha && t.status === 'andamento')
      .map((t) => ({
        id: `obra-${t.id}`,
        tipo: 'obra',
        titulo: t.titulo,
        contexto: [t.cliente?.nome, t.obra.proposta, t.etapaNome].filter(Boolean).join(' · '),
        prazo: t.prazo ? String(t.prazo).slice(0, 10) : null,
        atrasada: Boolean(t.prazo && String(t.prazo).slice(0, 10) < hoje),
        link: `/app/obras/${t.obra.id}`,
      }))
    return [...dasObras, ...dados.pendentes].sort(porUrgencia)
  }, [tarefas, dados, hoje])

  if (!dados) return erro ? <Erro>{erro}</Erro> : <p className="dvazio">Carregando...</p>

  const porLista = { pendentes, atraso: pendentes.filter((t) => t.atrasada), concluidas: dados.concluidas }
  const proximos = pendentes.filter((t) => t.prazo && t.prazo >= hoje).slice(0, 5)
  const notas = Object.fromEntries(['obra', 'demanda', 'avaliacao'].map((tipo) => [tipo, dados.avaliacoes.filter((a) => a.tipo === tipo)]))
  /* cada nota tem a sua escala: a media do card e a primeira que existir, e
     as outras ficam escritas embaixo, sem se misturar */
  const medias = [
    { nome: 'obras', lista: notas.obra, escala: 5, um: 'obra avaliada', varios: 'obras avaliadas' },
    { nome: 'atendimentos', lista: notas.demanda, escala: 5, um: 'atendimento avaliado', varios: 'atendimentos avaliados' },
    { nome: 'provas', lista: notas.avaliacao, escala: 10, um: 'prova feita', varios: 'provas feitas' },
  ].filter((m) => m.lista.length)
  const [principal, ...outras] = medias

  const abrir = (id) => {
    setLista(id)
    setMostrar(DE_UMA_VEZ)
    refLista.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }
  const periodo = PERIODOS.find((p) => p.valor === dias).rotulo.toLowerCase()
  const cartoes = [
    { id: 'pendentes', rotulo: 'Tarefas pendentes', tom: 'laranja', Icone: ClipboardList, ajuda: 'Tudo o que falta fazer hoje' },
    { id: 'atraso', rotulo: 'Tarefas em atraso', tom: 'vermelho', Icone: AlarmClock, ajuda: 'O prazo já passou' },
    { id: 'concluidas', rotulo: 'Tarefas concluídas', tom: 'verde', Icone: CircleCheck, ajuda: periodo },
  ]
  const atual = LISTAS.find((l) => l.id === lista)
  const itens = porLista[lista]

  return (
    <div className="atu">
      <Erro>{erro}</Erro>

      <section className="atu__bloco" aria-labelledby="atu-desempenho">
        <header className="atu__topo">
          <h2 id="atu-desempenho">Meu desempenho</h2>
          <Seletor valor={dias} aoMudar={setDias} opcoes={PERIODOS} aria-label="Período das concluídas e das avaliações" />
        </header>
        <div className="atu__cartoes">
          {cartoes.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`atu__cartao quadro-tom ${lista === c.id ? 'is-atual' : ''}`.trim()}
              data-tom={c.tom}
              aria-pressed={lista === c.id}
              onClick={() => abrir(c.id)}
            >
              <span className="atu__marca" aria-hidden="true">
                <c.Icone size={22} strokeWidth={1.8} />
              </span>
              <span className="atu__rotulo">{c.rotulo}</span>
              <strong className="atu__numero">{porLista[c.id].length}</strong>
              <small>{c.ajuda}</small>
            </button>
          ))}
          <button
            type="button"
            className="atu__cartao quadro-tom"
            data-tom="azul"
            onClick={() => refNotas.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
          >
            <span className="atu__marca" aria-hidden="true">
              <Star size={22} strokeWidth={1.8} />
            </span>
            <span className="atu__rotulo">Média de avaliação</span>
            <strong className="atu__numero">
              {principal ? umaCasa(media(principal.lista)) : '—'}
              {principal && <em>de {principal.escala}</em>}
            </strong>
            <small>
              {principal ? plural(principal.lista.length, principal.um, principal.varios) : 'Nenhuma nota neste período'}
              {outras.map((m) => ` · ${m.nome}: ${umaCasa(media(m.lista))} de ${m.escala}`).join('')}
            </small>
          </button>
        </div>
      </section>

      <div className="atu__colunas">
        <section className="atu__bloco" aria-labelledby="atu-tarefas" ref={refLista}>
          <header className="atu__topo">
            <h2 id="atu-tarefas">Minhas tarefas</h2>
            <div className="atu__chips" role="group" aria-label="Situação das tarefas">
              {LISTAS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  className={`atu__chip quadro-tom ${lista === l.id ? 'is-atual' : ''}`.trim()}
                  data-tom={l.tom}
                  aria-pressed={lista === l.id}
                  onClick={() => abrir(l.id)}
                >
                  {l.rotulo} <span>{porLista[l.id].length}</span>
                </button>
              ))}
            </div>
          </header>
          {itens.length === 0 ? (
            <p className="dvazio">{atual.vazio}</p>
          ) : (
            <ul className="atu__lista">
              {itens.slice(0, mostrar).map((t) => (
                <Tarefa key={t.id} t={t} hoje={hoje} />
              ))}
            </ul>
          )}
          {itens.length > mostrar && (
            <button type="button" className="acao acao--fraca atu__mais" onClick={() => setMostrar((n) => n + 30)}>
              Mostrar mais ({itens.length - mostrar})
            </button>
          )}
        </section>

        <div className="atu__lado">
          <section className="atu__bloco" aria-labelledby="atu-prazos">
            <header className="atu__topo">
              <h2 id="atu-prazos">Próximos prazos</h2>
              <CalendarClock size={18} aria-hidden="true" />
            </header>
            {proximos.length === 0 ? (
              <p className="atu__nada">Nenhum prazo marcado daqui para a frente.</p>
            ) : (
              <ul className="atu__curta">
                {proximos.map((t) => (
                  <li key={t.id}>
                    <Linha item={t} classe="atu__linha">
                      <span className="atu__data" aria-hidden="true">
                        <strong>{t.prazo.slice(8, 10)}</strong>
                        {t.prazo.slice(5, 7)}
                      </span>
                      <span className="atu__texto">
                        <strong>{t.titulo}</strong>
                        <small>{emPalavras(t.prazo, hoje)}</small>
                      </span>
                    </Linha>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="atu__bloco" aria-labelledby="atu-notas" ref={refNotas}>
            <header className="atu__topo">
              <h2 id="atu-notas">Avaliações recebidas</h2>
              <Star size={18} aria-hidden="true" />
            </header>
            {dados.avaliacoes.length === 0 ? (
              <p className="atu__nada">Nenhuma avaliação neste período.</p>
            ) : (
              <ul className="atu__curta atu__notas">
                {dados.avaliacoes.map((a) => (
                  <li key={a.id}>
                    <Linha item={a} classe="atu__linha">
                      <span className="atu__texto">
                        <strong>{a.titulo}</strong>
                        <small>
                          {TIPOS[a.tipo].rotulo} · {new Date(a.em).toLocaleDateString('pt-BR')}
                        </small>
                      </span>
                      <span className="atu__nota">
                        {a.escala === 5 && <Estrelas nota={a.nota} tamanho={13} />}
                        <strong>{umaCasa(a.nota)}</strong>
                        <small>de {a.escala}</small>
                      </span>
                    </Linha>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
