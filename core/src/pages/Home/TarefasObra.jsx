import Avatar from '@/components/Avatar/Avatar'
import { rotuloPrioridadeObra, tomPrioridadeObra } from '@/domain/obras'
import { dataBR } from '@/utils/formato'

/* ============================================================
   As pecas do QUADRO que a TV tambem usa (o Quadro da pagina inicial e
   os cards "Tarefas em andamento" e "Tarefas não iniciadas" da tela da
   TV): o card de UMA obra com o que falta nela, e o que ele precisa.
   ============================================================ */

export const IconeTarefa = {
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

/** O nome curto da obra no card e na linha: a empresa e a proposta. */
export const daObra = (t) => [t.cliente?.nome, t.obra.proposta].filter(Boolean).join(' — ') || 'Obra sem nome'

/** Etiquetas dos setores donos da tarefa. */
export function Setores({ cargos, nomeDoCargo, corDoCargo }) {
  return (
    <span className="tsetores">
      {cargos.map((c) => (
        <span key={c} className="tsetores__um" style={{ '--setor-cor': corDoCargo(c) }}>
          {nomeDoCargo(c)}
        </span>
      ))}
    </span>
  )
}

/**
 * O prazo da obra, com o tom certo.
 *
 * Vencido e vermelho; hoje e amarelo; o resto e texto comum. Obra sem
 * data de conclusao mostra um traco — dizer "sem prazo" em toda linha
 * so encheria a coluna de ruido.
 */
export function Prazo({ iso, hoje }) {
  if (!iso) return <span className="tprazo tprazo--vazio">—</span>
  const tom = iso < hoje ? 'vencido' : iso === hoje ? 'hoje' : 'normal'
  return (
    <span className="tprazo" data-tom={tom}>
      {dataBR(iso)}
      {tom === 'vencido' && <em>vencido</em>}
      {tom === 'hoje' && <em>hoje</em>}
    </span>
  )
}

/**
 * "Em andamento" e "Não iniciado", agrupados por OBRA.
 *
 * Um card por check enchia as colunas: uma obra com doze checks
 * abertos virava doze retangulos contando a mesma historia. Assim cada
 * obra e UM card, com o que falta nela: as etapas e, em cada uma, os
 * setores que ainda devem check (e quantos).
 *
 * A ordem e a da lista recebida (a urgencia): a obra aparece onde
 * aparecia o primeiro check dela. No "Não iniciado", o card junta
 * tambem quem segura a fila — as etapas anteriores que ainda nao
 * fecharam.
 */
export function agruparPorObra(lista) {
  const mapa = new Map()
  lista.forEach((t) => {
    const g = mapa.get(t.obra.id) ?? {
      obra: t.obra,
      cliente: t.cliente,
      primeira: t,
      minha: false,
      posso: false,
      checks: 0,
      /* o prazo mais proximo entre os checks abertos da obra */
      prazo: null,
      etapas: new Map(),
      aguardando: new Map(),
    }
    g.checks += 1
    if (t.prazo && (!g.prazo || t.prazo < g.prazo)) g.prazo = t.prazo
    g.minha = g.minha || Boolean(t.minha)
    if (t.posso && !g.posso) {
      g.posso = true
      /* clicar abre a obra pelo check que a pessoa pode marcar */
      g.primeira = t
    }
    const etapa = g.etapas.get(t.etapaNumero) ?? {
      numero: t.etapaNumero,
      nome: t.etapaNome,
      checks: 0,
      setores: new Set(),
    }
    etapa.checks += 1
    t.cargos.forEach((c) => etapa.setores.add(c))
    g.etapas.set(t.etapaNumero, etapa)
    ;(t.aguardando ?? []).forEach((a) => {
      const espera = g.aguardando.get(a.numero) ?? { numero: a.numero, nome: a.nome, setores: new Set() }
      a.setores.forEach((c) => espera.setores.add(c))
      espera.naPropriaEtapa = espera.naPropriaEtapa || Boolean(a.naPropriaEtapa)
      g.aguardando.set(a.numero, espera)
    })
    mapa.set(t.obra.id, g)
  })
  const emOrdem = (m) =>
    [...m.values()].sort((a, b) => a.numero - b.numero).map((e) => ({ ...e, setores: [...e.setores] }))
  /* o que segura a obra e o que esta FORA do card: a etapa que espera
     a anterior, quando as duas estao no card, nao repete ali. A analise de
     faturamento e a excecao: espera outro setor da propria etapa */
  return [...mapa.values()].map((g) => ({
    ...g,
    etapas: emOrdem(g.etapas),
    aguardando: emOrdem(g.aguardando).filter((a) => a.naPropriaEtapa || !g.etapas.has(a.numero)),
  }))
}

/**
 * O card de uma obra do "Em andamento" ou do "Não iniciado" (`coluna`:
 * 'andamento' | 'espera'). Travado = nenhum check da obra e do setor de
 * quem ve: o card continua contando o que falta, so nao abre. Sem
 * `aoAbrir` (a TV), ele so mostra.
 */
export function CartaoObra({ g, coluna, hoje, nomeDoCargo, corDoCargo, paraVoce = false, aoAbrir }) {
  const abre = Boolean(aoAbrir) && g.posso
  return (
    <article
      className={`tcard tobra ${g.posso ? '' : 'tcard--travado'}`.trim()}
      onClick={abre ? () => aoAbrir(g.primeira) : undefined}
      role={abre ? 'link' : undefined}
      tabIndex={abre ? 0 : undefined}
      aria-disabled={g.posso || !aoAbrir ? undefined : 'true'}
      onKeyDown={(e) => {
        if (abre && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          aoAbrir(g.primeira)
        }
      }}
      title={!aoAbrir ? undefined : g.posso ? `Abrir ${daObra(g.primeira)}` : 'Nenhuma tarefa desta obra é do seu setor'}
    >
      <p className="tcard__obra tobra__nome" data-tipo={g.obra.tipo}>
        {!g.posso && <IconeTarefa.cadeado />}
        <Avatar nome={g.cliente?.nome} foto={g.cliente?.logo} tamanho={20} quadrado />
        <span>{daObra(g.primeira)}</span>
        {paraVoce && g.minha && <span className="paravoce">Para você</span>}
      </p>

      {/* o que falta: cada etapa com os setores que devem check */}
      <ul className="tobra__etapas">
        {g.etapas.map((e) => (
          <li key={e.numero} className="tobra__etapa">
            <span className="tcard__etapa">{e.nome || `${e.numero}ª etapa`}</span>
            <Setores cargos={e.setores} nomeDoCargo={nomeDoCargo} corDoCargo={corDoCargo} />
            <span className="tobra__conta">
              {e.checks} check{e.checks > 1 ? 's' : ''}
            </span>
          </li>
        ))}
      </ul>

      {/* "Não iniciado": quem segura a fila — as etapas antes destas que
          ainda nao fecharam e os setores que ainda devem check em cada
          uma (ver useTarefas) */}
      {coluna === 'espera' && g.aguardando.length > 0 && (
        <div className="tcard__espera">
          <span className="tcard__esperatit">
            <IconeTarefa.relogio />
            Aguardando a conclusão de
          </span>
          {g.aguardando.map((e) => (
            <span key={e.numero} className="tcard__esperaetapa">
              <strong>{e.nome || `${e.numero}ª Etapa`}</strong>
              <Setores cargos={e.setores} nomeDoCargo={nomeDoCargo} corDoCargo={corDoCargo} />
            </span>
          ))}
        </div>
      )}

      <p className="tcard__pe">
        <span className="tpri" data-pri={tomPrioridadeObra(g.obra)}>
          {rotuloPrioridadeObra(g.obra)}
        </span>
        <Prazo iso={g.prazo} hoje={hoje} />
      </p>
    </article>
  )
}
