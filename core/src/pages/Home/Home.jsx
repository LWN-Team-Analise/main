import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import AppShell from '@/components/AppShell/AppShell'
import Avatar from '@/components/Avatar/Avatar'
import IconeClima from '@/components/Clima/IconeClima'
import { useAuth } from '@/context/AuthContext'
import { useDados } from '@/context/DadosContext'
import { temAcessoTotal } from '@/domain/obras'
import useClima, { familiaDoTempo, nomeDoTempo } from '@/hooks/useClima'
import { dataHora, hojeISO } from '@/utils/formato'
import useTarefas from './useTarefas'
import Atualizacoes from './Atualizacoes'
import Historico from './Historico'
import Panorama from './Panorama'
import PainelTv from './PainelTv'
import { CartaoObra, Setores, agruparPorObra, daObra } from './TarefasObra'
import './Home.css'

const Icone = {
  /* os quatro cards de tamanhos diferentes da aba Panorama */
  panorama: () => (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="3.5" y="3.5" width="9" height="8" rx="1.6" />
      <rect x="15.5" y="3.5" width="5" height="8" rx="1.4" />
      <rect x="3.5" y="14.5" width="5" height="6" rx="1.4" />
      <rect x="11.5" y="14.5" width="9" height="6" rx="1.6" />
    </svg>
  ),
  quadro: () => (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="3.5" y="4" width="17" height="16" rx="2" />
      <path d="M9.5 4v16M15 4v16" />
    </svg>
  ),
  /* a pessoa com os numeros dela: a aba Atualizações */
  atualizacoes: () => (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="8" r="3.6" />
      <path d="M3 20c.4-3.6 2.8-5.6 6-5.6 1.3 0 2.5.3 3.5 1M15.5 20v-4M19 20v-7.5" />
    </svg>
  ),
  exportar: () => (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4v11m0 0 4-4m-4 4-4-4M5 19h14" />
    </svg>
  ),
  painel: () => (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </svg>
  ),
  ok: () => (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="m5 12.5 4.5 4.5L19 7" />
    </svg>
  ),
  relogio: () => (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 1.8" />
    </svg>
  ),
  cadeado: () => (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
      <path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7" />
    </svg>
  ),
}

/**
 * O tempo agora, em Santana (SP), com a temperatura por cima.
 *
 * Aqui havia um sol desenhado, fixo — e num dia de chuva ele mentia.
 * Agora o icone e o tempo de verdade (ver `useClima`), e a pastilha
 * com a temperatura SOBREPOE o canto superior direito dele: o desenho
 * responde "como esta la fora" de relance, e o numero e o detalhe de
 * quem parou para olhar.
 *
 * Enquanto a resposta nao chega — ou quando o servico esta fora — sai
 * so o desenho neutro, sem pastilha. O dia da pessoa nao pode depender
 * de um servico de previsao do tempo.
 */
function Clima() {
  const clima = useClima()

  const familia = clima ? familiaDoTempo(clima.codigo, clima.dia) : 'sol-nuvem'
  const nome = clima
    ? `${nomeDoTempo(clima.codigo)} em Santana, São Paulo — ${clima.temperatura}°C`
    : 'Carregando o tempo em Santana, São Paulo'

  return (
    <div className="clima">
      <IconeClima familia={familia} titulo={nome} tamanho={54} />

      {clima && (
        <p className="clima__selo">
          <span className="clima__agora">{clima.temperatura}°</span>
          <span className="clima__faixa">
            <span className="clima__max" title="Máxima de hoje">
              ↑{clima.maxima}°
            </span>
            <span className="clima__min" title="Mínima de hoje">
              ↓{clima.minima}°
            </span>
          </span>
        </p>
      )}
    </div>
  )
}

/* onde o filtro "Gráficos" do Painel fica guardado (o Dashboard da Area da
   diretoria, pages/Diretoria/Dashboard.jsx) */
export const CHAVE_GRAFICOS = 'atmosfera.painel.graficos'

const DIAS = ['DOM.', 'SEG.', 'TER.', 'QUA.', 'QUI.', 'SEX.', 'SÁB.']
const MESES = ['JAN.', 'FEV.', 'MAR.', 'ABR.', 'MAI.', 'JUN.', 'JUL.', 'AGO.', 'SET.', 'OUT.', 'NOV.', 'DEZ.']

/**
 * O mes que a tela esta olhando.
 *
 * `{ ano, mes }` — `mes` de 0 a 11, como no Date. As setas andam um
 * mes para tras ou para a frente; a virada de ano sai de graca porque
 * `new Date(ano, mes - 1)` normaliza sozinho.
 *
 * O que ele filtra: SO o que tem data. A coluna de concluidas do
 * Quadro e os graficos do Dashboard passam por ele. A Grade e as duas
 * primeiras colunas do Quadro nao — "o que falta fazer" e sempre
 * hoje, e filtrar pendencia por mes esconderia trabalho atrasado
 * justamente de quem foi procurar o mes passado.
 */
export function mesDe(ano, mes) {
  const d = new Date(ano, mes, 1)
  const agora = new Date()
  return {
    ano: d.getFullYear(),
    mes: d.getMonth(),
    /* 'AAAA-MM' — comparar por texto evita Date e fuso na filtragem */
    chave: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
    rotulo: `${MESES[d.getMonth()].replace('.', '')} ${d.getFullYear()}`,
    atual: d.getFullYear() === agora.getFullYear() && d.getMonth() === agora.getMonth(),
    /* nao ha o que ver no futuro: nada foi concluido ainda */
    podeAvancar: d < new Date(agora.getFullYear(), agora.getMonth(), 1),
  }
}

/** 'AAAA-MM' de um carimbo, para casar com `mes.chave`. */
function mesDoCarimbo(valor) {
  if (!valor) return null
  const t = String(valor)
  if (/^\d{4}-\d{2}/.test(t)) return t.slice(0, 7)
  const d = new Date(valor)
  if (Number.isNaN(d.getTime())) return null
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** As setas de mes: < SET 2026 > */
/**
 * No celular ele aparece SO no Dashboard (a tela da Area da diretoria).
 *
 * O mes filtra duas coisas: a coluna de concluidas do Quadro e os
 * graficos do Dashboard. Na Grade ele nao filtra nada — a grade e o que
 * ha para fazer HOJE —, e numa barra de celular, onde cada controle
 * disputa a largura com os outros, um seletor que nao muda nada e o
 * primeiro que tem de sair. No computador ele fica onde sempre esteve.
 */
export function SeletorMes({ mes, aoMudar, foraDoPainel }) {
  return (
    <div
      className="mes"
      data-fora-do-painel={foraDoPainel ? 'sim' : undefined}
      role="group"
      aria-label="Mês em exibição"
    >
      <button
        type="button"
        onClick={() => aoMudar(mesDe(mes.ano, mes.mes - 1))}
        aria-label="Mês anterior"
        title="Mês anterior"
      >
        ‹
      </button>

      <span className="mes__rotulo" data-atual={mes.atual ? 'sim' : undefined}>
        {mes.rotulo}
      </span>

      <button
        type="button"
        onClick={() => aoMudar(mesDe(mes.ano, mes.mes + 1))}
        disabled={!mes.podeAvancar}
        aria-label="Mês seguinte"
        title={mes.podeAvancar ? 'Mês seguinte' : 'Este já é o mês atual'}
      >
        ›
      </button>
    </div>
  )
}

/* A ordem e a leitura do quadro: primeiro o que esta acontecendo, depois
   o que ainda espera a vez, por fim o que ja saiu.

   "Em andamento" e a etapa ATUAL da obra — o que da para tocar hoje.
   "Não iniciado" e a PROXIMA etapa de cada setor, travada esperando
   outros setores fecharem as deles; o card diz quais (ver useTarefas).
   E por isso que a coluna vem depois, e nao antes: ela nao pede acao de
   ninguem, so explica quem esta segurando a fila. */
const COLUNAS = [
  { id: 'andamento', rotulo: 'Em andamento', Glifo: Icone.relogio },
  { id: 'espera', rotulo: 'Não iniciado', Glifo: Icone.cadeado },
  { id: 'concluida', rotulo: 'Concluída', Glifo: Icone.ok },
]

/**
 * Pagina inicial — o "meu dia" do sistema.
 *
 * Abre no PANORAMA, a aba da empresa: avisos, aniversariantes do mes,
 * a agenda e os destaques das avaliacoes (ver `Panorama`). Ele nao e
 * lista de tarefa nenhuma, e por isso o mes e o "Para você/Todas" nao
 * aparecem nele.
 *
 * Depois dele, o QUADRO: a lista de tarefas em tres colunas, por estado.
 * A tarefa aqui e o CHECK de uma obra (ver `useTarefas`).
 *
 * Por fim, ATUALIZACOES: o painel de quem esta logado, com as tarefas
 * dele de todo o sistema e as notas que recebeu (Atualizacoes.jsx).
 *
 * A TV da empresa (setor "Painel TV") nao tem abas: e uma tela so, o
 * Panorama da TV (PainelTv) — os quatro cards do Panorama e as tarefas
 * em andamento e nao iniciadas, cada card descendo sozinho, sem o menu,
 * a busca e o botao +. A Grade (a tabela que a TV revezava com o
 * Quadro) saiu.
 *
 * O Dashboard (os numeros que a lista sozinha nao mostra e a exportacao
 * para o Power BI) morava aqui como terceira aba; no menu por area ele e a
 * tela da Area da diretoria (pages/Diretoria/Dashboard.jsx).
 *
 * Nao ha "adicionar tarefa" em lugar nenhum, e isso e proposital: tarefa
 * solta nao teria obra onde ser marcada nem quem a cobrasse. Quem cria
 * tarefa e quem monta o roteiro da obra.
 */
export default function Home() {
  const { nomeDoCargo, corDoCargo, pessoaPorId, pode } = useDados()
  const { user } = useAuth()
  const navigate = useNavigate()
  const tarefas = useTarefas()
  /* a televisao da empresa (setor "Painel TV"): uma tela so (PainelTv) */
  const tv = Boolean(user?.painelTv)
  const veHistorico = pode('ver_historico') && !tv

  /* a aba mora no endereco (?aba=): voltar de uma tarefa volta nela */
  const [parametros, setParametros] = useSearchParams()
  const abaEscolhida = parametros.get('aba')
  const setAba = (id) => setParametros(id === 'panorama' ? {} : { aba: id }, { replace: true })
  const [mes, setMes] = useState(() => {
    const agora = new Date()
    return mesDe(agora.getFullYear(), agora.getMonth())
  })
  /* "minhas" = so o que e do meu setor. Quem nao tem setor, ou quem nao
     tem tarefa nenhuma no dele, ve tudo — senao a tela abre vazia e
     parece quebrada.

     Quem tem ACESSO TOTAL abre em "Todas", com as tarefas de todos os
     setores, como a Diretoria (que nao tem check proprio no roteiro e
     por isso sempre caiu em todas). A Excelencia tambem tem acesso
     total, mas tem checks proprios — abria em "Para você" e so via os
     do proprio setor. O botao continua la para trocar. */
  const [escopo, setEscopo] = useState(() => (temAcessoTotal(user) ? 'todas' : 'minhas'))

  const temMinhas = useMemo(() => tarefas.some((t) => t.minha), [tarefas])
  const soMinhas = escopo === 'minhas' && temMinhas && !tv

  /* a Grade saiu (so a TV a usava): outra aba no endereco cai no Panorama */
  const aba = ['quadro', 'atualizacoes'].includes(abaEscolhida) ? abaEscolhida : 'panorama'
  /* o Panorama nao e lista de tarefas: o mes e o escopo nao mexem nele */
  const naLista = aba === 'quadro'

  const visiveis = useMemo(
    () => (soMinhas ? tarefas.filter((t) => t.minha) : tarefas),
    [tarefas, soMinhas],
  )

  const hoje = hojeISO()

  /**
   * A ordem da lista: o que aperta primeiro.
   *
   * Prazo vencido na frente de tudo, depois prioridade, depois o prazo
   * mais proximo. Ordenar por nome ou por obra deixaria a emergencia
   * atrasada no meio da lista, que e exatamente onde ela nao pode estar.
   *
   * O prazo e o do proprio CHECK (definido dentro da obra): a obra nao
   * tem mais prazo final escolhido no cadastro.
   */
  const porUrgencia = useMemo(() => {
    const peso = { emergencia: 4, alta: 3, media: 2, baixa: 1 }
    const nota = (t) => (t.obra.tipo === 'emergencia' ? 4 : peso[t.obra.prioridade] ?? 0)

    return [...visiveis].sort((a, b) => {
      const venceA = a.prazo && a.prazo < hoje ? 1 : 0
      const venceB = b.prazo && b.prazo < hoje ? 1 : 0
      if (venceA !== venceB) return venceB - venceA
      if (nota(a) !== nota(b)) return nota(b) - nota(a)
      const prazoA = a.prazo ?? '9999-12-31'
      const prazoB = b.prazo ?? '9999-12-31'
      return prazoA.localeCompare(prazoB)
    })
  }, [visiveis, hoje])

  /**
   * O que falta AGORA: so a etapa que ja abriu e ainda nao fechou — e o
   * numero da faixa do dia. Primeiro o que voce pode marcar, depois o
   * que voce so acompanha.
   */
  const faltando = useMemo(() => {
    const abertas = porUrgencia.filter((t) => t.status === 'andamento')
    return [...abertas].sort((a, b) => Number(b.posso) - Number(a.posso))
  }, [porUrgencia])

  const vencidas = faltando.filter((t) => t.prazo && t.prazo < hoje).length

  /**
   * O que o Quadro enxerga, ja com o mes aplicado.
   *
   * O filtro pega SO as concluidas: o que esta pendente nao tem mes —
   * ele esta pendente hoje, e some-lo do quadro porque alguem foi
   * olhar agosto esconderia justamente o trabalho atrasado.
   */
  const doMes = useMemo(
    () => porUrgencia.filter((t) => t.status !== 'concluida' || mesDoCarimbo(t.feitoEm) === mes.chave),
    [porUrgencia, mes.chave],
  )

  const agora = new Date()

  /* ---------------- a faixa do dia ---------------- */
  const faixa = (
    <header className="dia vidro">
      <p className="dia__data">
        <span className="dia__semana">{DIAS[agora.getDay()]}</span>
        <strong className="dia__numero">{String(agora.getDate()).padStart(2, '0')}</strong>
        <span className="dia__mes">{MESES[agora.getMonth()]}</span>
      </p>

      <Clima />

      {/* So o recado do dia: a saudacao com o nome ja esta na barra
          de cima, e repeti-la aqui empurrava o que importa — quanto
          falta fazer — para a segunda linha. */}
      <div className="dia__texto">
        {/* deixa claro que a lista e a do usuario: as tarefas do setor dele */}
        {(soMinhas || tv) && faltando.length > 0 && (
          <span className="paravoce paravoce--topo">{tv ? 'Para equipe' : 'Para você'}</span>
        )}
        <h1 className="dia__frase">
          {faltando.length === 0
            ? 'Nenhuma tarefa pendente hoje'
            : tv
              ? `Possuímos ${faltando.length} tarefa${faltando.length > 1 ? 's' : ''} para fazer agora.`
              : soMinhas
                ? `Você tem ${faltando.length} tarefa${faltando.length > 1 ? 's' : ''} para fazer agora.`
                : /* em "Todas" a lista e da empresa: "voce tem" diria que e tudo seu */
                  `${faltando.length} tarefa${faltando.length > 1 ? 's' : ''} pendente${
                    faltando.length > 1 ? 's' : ''
                  } em todos os setores.`}
        </h1>
      </div>

      <p className="dia__resumo" data-alerta={vencidas > 0 ? 'sim' : undefined}>
        {faltando.length === 0
          ? 'Nenhuma tarefa pendente'
          : `${faltando.length} tarefa${faltando.length > 1 ? 's' : ''} pendente${faltando.length > 1 ? 's' : ''}`}
        {vencidas > 0 && <em>{vencidas} com prazo vencido</em>}
      </p>
    </header>
  )

  /* A TV: a faixa do dia e o Panorama da TV, na altura da tela. Sem o
     menu, a busca e o botao + (o AppShell tira para a conta da TV), sem
     abas e sem o Historico. */
  if (tv) {
    return (
      <AppShell semChat>
        <section className="inicio inicio--tv">
          {faixa}
          <PainelTv tarefas={porUrgencia} hoje={hoje} />
        </section>
      </AppShell>
    )
  }

  return (
    <AppShell>
      <section className="inicio">
        {faixa}

        {/* ---------------- abas + escopo ---------------- */}
        <div className="inicio__barra">
          <nav className="abas" role="tablist" aria-label="Modo de visualização">
            {[
              { id: 'panorama', rotulo: 'Panorama', Glifo: Icone.panorama },
              { id: 'quadro', rotulo: 'Quadro', Glifo: Icone.quadro },
              { id: 'atualizacoes', rotulo: 'Atualizações', Glifo: Icone.atualizacoes },
            ].map(({ id, rotulo, Glifo }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={aba === id}
                className={`abas__aba ${aba === id ? 'is-atual' : ''}`.trim()}
                onClick={() => setAba(id)}
              >
                <Glifo />
                {rotulo}
              </button>
            ))}
          </nav>

          {/* O mês fica no meio, entre as abas e o Minhas/Todas. Ele
              filtra só o que TEM data: a coluna de concluídas do Quadro. */}
          {naLista && <SeletorMes mes={mes} aoMudar={setMes} foraDoPainel />}

          {naLista && temMinhas && (
            <div className="escopo" role="group" aria-label="De quem são as tarefas">
              <button
                type="button"
                className={escopo === 'minhas' ? 'is-atual' : ''}
                onClick={() => setEscopo('minhas')}
              >
                Para você
              </button>
              <button
                type="button"
                className={escopo === 'todas' ? 'is-atual' : ''}
                onClick={() => setEscopo('todas')}
              >
                Todas
              </button>
            </div>
          )}
        </div>

        {/* As duas primeiras colunas do Quadro são sempre HOJE: pendência
            não tem mês. Quando o mês escolhido não é o corrente, o aviso
            evita a leitura errada de que a lista também voltou no tempo. */}
        {!mes.atual && naLista && (
          <p className="inicio__nota" role="status">
            O que está pendente é sempre de hoje — {mes.rotulo.toLowerCase()} filtra apenas o
            que já foi concluído.
          </p>
        )}

        {aba === 'panorama' && <Panorama tarefas={tarefas} />}

        {/* o que ja foi feito, embaixo do retrato da empresa */}
        {aba === 'panorama' && veHistorico && <Historico />}

        {aba === 'atualizacoes' && <Atualizacoes tarefas={tarefas} />}

        {aba === 'quadro' && (
          <Quadro
            tarefas={doMes}
            paraVoce={!soMinhas && temMinhas}
            hoje={hoje}
            mes={mes}
            nomeDoCargo={nomeDoCargo}
            corDoCargo={corDoCargo}
            pessoaPorId={pessoaPorId}
            aoAbrir={(t) => navigate(`/app/obras/${t.obra.id}`)}
          />
        )}
      </section>
    </AppShell>
  )
}

/* ============================================================
   QUADRO — as mesmas tarefas em tres colunas

   Nao ha "adicionar tarefa" no pe das colunas: a tarefa nasce no
   roteiro da obra, nao aqui.

   Nao ha arrastar entre colunas pelo mesmo motivo. A coluna nao e
   uma escolha, e uma consequencia: "Em andamento" quer dizer que a
   etapa abriu, e "Concluida" que alguem marcou o check. Arrastar um
   card para "Concluida" seria marcar o check pelas costas do
   controle de quem pode marcar o que — a marcacao continua sendo na
   tela da obra, onde essa regra vive.
   ============================================================ */

function Quadro({ tarefas, hoje, mes, nomeDoCargo, corDoCargo, pessoaPorId, aoAbrir, paraVoce = false }) {
  const porColuna = useMemo(() => {
    const mapa = { espera: [], andamento: [], concluida: [] }
    tarefas.forEach((t) => mapa[t.status]?.push(t))
    return mapa
  }, [tarefas])

  /**
   * A coluna do que ja foi, agrupada por CARD.
   *
   * Antes cada check virava um card solto na coluna, e um card de
   * seis checks enchia a coluna com seis retangulos que contavam a
   * mesma historia. Agora o que aparece e o CARD — "Comercial" — com
   * os checks dele dentro, cada um com a hora em que foi marcado.
   *
   * A hora do CARD e a do ultimo check dele: e o instante em que
   * aquele setor terminou de fato. Card ainda pela metade entra na
   * mesma lista, marcado com o placar ("3 de 5"): esconde-lo faria o
   * trabalho ja feito sumir da tela sem ter para onde ir.
   *
   * Ordem: o que fechou por ultimo em cima. Esta coluna se le de tras
   * para frente — o que interessa e o que acabou de sair.
   */
  const cards = useMemo(() => {
    const mapa = new Map()

    porColuna.concluida.forEach((t) => {
      const chave = `${t.obra.id}:${t.cardId}`
      const grupo = mapa.get(chave) ?? {
        chave,
        obra: t.obra,
        cliente: t.cliente,
        etapaNome: t.etapaNome,
        etapaNumero: t.etapaNumero,
        titulo: t.cardTitulo || t.cardCargos.map((c) => nomeDoCargo(c)).join(' + ') || 'Card',
        cargos: t.cardCargos.length > 0 ? t.cardCargos : t.cargos,
        total: t.cardTotal,
        checks: [],
      }
      grupo.checks.push(t)
      mapa.set(chave, grupo)
    })

    return [...mapa.values()]
      .map((g) => {
        const checks = [...g.checks].sort((a, b) =>
          String(a.feitoEm ?? '').localeCompare(String(b.feitoEm ?? '')),
        )
        return {
          ...g,
          checks,
          /* o card fechou quando o ultimo check dele foi marcado */
          fechadoEm: checks.length === g.total ? checks[checks.length - 1]?.feitoEm : null,
          ultimo: checks[checks.length - 1]?.feitoEm ?? null,
        }
      })
      .sort((a, b) => String(b.ultimo ?? '').localeCompare(String(a.ultimo ?? '')))
  }, [porColuna.concluida, nomeDoCargo])

  /**
   * "Em andamento" e "Não iniciado", agrupados por OBRA.
   *
   * Um card por check enchia as colunas: uma obra com doze checks
   * abertos virava doze retangulos contando a mesma historia. Agora
   * cada obra e UM card, com o que falta nela: as etapas e, em cada
   * uma, os setores que ainda devem check (e quantos).
   *
   * A ordem e a da urgencia: a obra aparece onde aparecia o primeiro
   * check dela. No "Não iniciado", o card junta tambem quem segura a
   * fila — as etapas anteriores que ainda nao fecharam.
   */
  const obras = useMemo(
    () => ({ andamento: agruparPorObra(porColuna.andamento), espera: agruparPorObra(porColuna.espera) }),
    [porColuna.andamento, porColuna.espera],
  )

  if (tarefas.length === 0) {
    return (
      <Vazio
        titulo="Nenhuma tarefa por aqui"
        texto="As tarefas vêm dos checks das obras abertas. Assim que houver uma, ela aparece nestas colunas."
      />
    )
  }

  return (
    <div className="quadrot">
      {COLUNAS.map(({ id, rotulo, Glifo }) => (
        <section key={id} className="colunat" data-coluna={id}>
          <header className="colunat__topo">
            <Glifo />
            <h2>{rotulo}</h2>
            <span
              className="colunat__conta"
              title={id === 'concluida' ? undefined : `${porColuna[id].length} checks em ${obras[id].length} obras`}
            >
              {id === 'concluida' ? porColuna[id].length : obras[id].length}
            </span>
          </header>

          {/* os cards moram num trilho dentro da pilha */}
          <div className="colunat__pilha">
            <div className="colunat__trilho">
              {(id === 'concluida' ? cards.length : obras[id].length) === 0 && (
                <p className="colunat__vazio">
                  {id === 'espera'
                    ? 'Nada esperando etapa anterior.'
                    : id === 'andamento'
                      ? 'Nada em andamento.'
                      : mes.atual
                        ? 'Nada concluído ainda.'
                        : `Nada concluído em ${mes.rotulo}.`}
                </p>
              )}

              {/* ---- concluídas: um card, com os checks dentro ---- */}
              {id === 'concluida' &&
                cards.map((c) => (
                  <article
                    key={c.chave}
                    className="cardfeito"
                    data-parcial={c.fechadoEm ? undefined : 'sim'}
                    onClick={() => aoAbrir(c.checks[0])}
                    role="link"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        aoAbrir(c.checks[0])
                      }
                    }}
                    title={`Abrir ${daObra(c.checks[0])}`}
                  >
                    <p className="cardfeito__topo">
                      <strong>{c.titulo}</strong>
                      <span className="cardfeito__placar">
                        {c.checks.length}/{c.total}
                      </span>
                    </p>

                    <p className="tcard__obra" data-tipo={c.obra.tipo}>
                      <Avatar
                        nome={c.cliente?.nome}
                        foto={c.cliente?.logo}
                        tamanho={18}
                        quadrado
                      />
                      {daObra(c.checks[0])}
                    </p>

                    <p className="tcard__meio">
                      <span className="tcard__etapa">
                        {c.etapaNome || `${c.etapaNumero}ª etapa`}
                      </span>
                      <Setores
                        cargos={c.cargos}
                        nomeDoCargo={nomeDoCargo}
                        corDoCargo={corDoCargo}
                      />
                    </p>

                    {/* cada check, com a hora em que foi marcado e por quem */}
                    <ul className="cardfeito__checks">
                      {c.checks.map((t) => {
                        const quem = t.feitoPor ? pessoaPorId(t.feitoPor) : null
                        return (
                          <li key={t.id}>
                            <span className="cardfeito__ok" aria-hidden="true">
                              <Icone.ok />
                            </span>
                            <span className="cardfeito__nome">{t.titulo}</span>
                            <span className="cardfeito__quando">
                              {dataHora(t.feitoEm)}
                              {quem && <em>{quem.nome}</em>}
                            </span>
                          </li>
                        )
                      })}
                    </ul>

                    {/* o card fechou, ou ainda falta parte dele */}
                    <p className="cardfeito__pe">
                      {c.fechadoEm ? (
                        <>
                          <Icone.ok />
                          Card concluído em {dataHora(c.fechadoEm)}
                        </>
                      ) : (
                        <>
                          Faltam {c.total - c.checks.length} check
                          {c.total - c.checks.length > 1 ? 's' : ''} neste card
                        </>
                      )}
                    </p>
                  </article>
                ))}

              {/* ---- não iniciado e em andamento: um card por obra ---- */}
              {id !== 'concluida' &&
                obras[id].map((g) => (
                  <CartaoObra
                    key={g.obra.id}
                    g={g}
                    coluna={id}
                    hoje={hoje}
                    nomeDoCargo={nomeDoCargo}
                    corDoCargo={corDoCargo}
                    paraVoce={paraVoce}
                    aoAbrir={aoAbrir}
                  />
                ))}
            </div>
          </div>
        </section>
      ))}
    </div>
  )
}

/**
 * O vazio das abas: um recado, e nao uma tela em branco.
 *
 * O globo dos clientes, que morava aqui no vazio da Grade, foi para o
 * pe do Panorama e de la para o fim da aba Clientes (ver `GloboClientes`).
 */
export function Vazio({ titulo, texto }) {
  return (
    <div className="vaziot vidro">
      <IconeClima familia="sol" titulo="" tamanho={54} />
      <strong>{titulo}</strong>
      {texto && <p>{texto}</p>}
    </div>
  )
}
