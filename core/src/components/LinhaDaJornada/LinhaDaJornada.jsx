import { Check, CircleDot, Flag, PackageCheck, Play, XCircle } from 'lucide-react'
import { SITUACOES_DA_JORNADA, rotuloDaEtapa } from '@/domain/jornada'
import './LinhaDaJornada.css'

const DIA = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Sao_Paulo' })
const HORA = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })
const SEMANA = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'America/Sao_Paulo' })
const dia = (iso) => (iso ? DIA.format(new Date(iso)) : '')
const hora = (iso) => (iso ? HORA.format(new Date(iso)) : '')

const ICONE_DO_EVENTO = { inicio: Play, etapa: Check, fim: Flag }

/**
 * A jornada de uma obra como num rastreio de encomenda: o %, a situacao, as
 * etapas lado a lado (feita, a atual e as que faltam) e os acontecimentos
 * com data, do mais novo para o mais antigo. Serve a Excelencia > Jornada
 * do Cliente e a pagina publica de rastreio. `j`: o que montarJornada
 * (src/domain/jornada.js) devolve.
 */
export default function LinhaDaJornada({ j }) {
  const situacao = SITUACOES_DA_JORNADA[j.situacao] ?? SITUACOES_DA_JORNADA.em_andamento
  const IconeSituacao = j.situacao === 'concluida' ? PackageCheck : j.situacao === 'descontinuada' ? XCircle : CircleDot
  return (
    <div className="jlinha" data-situacao={j.situacao}>
      <div className="jlinha__resumo">
        <span className="jlinha__situacao" data-tom={situacao.tom}>
          <IconeSituacao size={16} aria-hidden="true" />
          {situacao.rotulo}
        </span>
        <p className="jlinha__agora">
          {j.situacao === 'em_andamento' && j.etapaAtual
            ? rotuloDaEtapa(j.etapaAtual)
            : j.situacao === 'concluida'
              ? 'Todas as etapas foram concluídas'
              : j.situacao === 'descontinuada'
                ? 'A obra foi descontinuada'
                : 'Aguardando o início'}
        </p>
        <div className="jlinha__pct">
          <strong>{j.pct}%</strong>
          <span className="jlinha__barra" role="progressbar" aria-valuenow={j.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Avanço da obra">
            <span style={{ width: `${j.pct}%` }} />
          </span>
        </div>
      </div>

      {j.etapas.length > 0 && (
        <ol className="jlinha__etapas" style={{ '--etapas': j.etapas.length }}>
          {j.etapas.map((e) => (
            <li key={e.numero} className="jetapa" data-estado={e.estado}>
              <span className="jetapa__bola" aria-hidden="true">
                {e.estado === 'concluida' ? <Check size={16} strokeWidth={3} /> : e.numero}
              </span>
              <span className="jetapa__nome">{e.nome}</span>
              {e.descricao && <span className="jetapa__desc">{e.descricao}</span>}
              <small className="jetapa__quando">
                {e.estado === 'concluida'
                  ? e.concluidaEm
                    ? dia(e.concluidaEm)
                    : 'Concluída'
                  : e.estado === 'atual'
                    ? `Em andamento · ${e.pct}%`
                    : 'A seguir'}
              </small>
            </li>
          ))}
        </ol>
      )}

      <section className="jlinha__eventos" aria-label="Histórico da obra">
        <h3>Histórico</h3>
        <ol>
          {j.eventos.map((ev, i) => {
            const Icone = ICONE_DO_EVENTO[ev.tipo] ?? Check
            return (
              <li key={`${ev.quando}-${i}`} className="jevento" data-tipo={ev.tipo} data-primeiro={i === 0}>
                <time className="jevento__quando" dateTime={ev.quando}>
                  <strong>{dia(ev.quando)}</strong>
                  <span>
                    {SEMANA.format(new Date(ev.quando)).replace('.', '')} · {hora(ev.quando)}
                  </span>
                </time>
                <span className="jevento__marca" aria-hidden="true">
                  <Icone size={13} strokeWidth={2.6} />
                </span>
                <span className="jevento__texto">
                  {ev.texto}
                  {ev.detalhe && <small>{ev.detalhe}</small>}
                </span>
              </li>
            )
          })}
        </ol>
      </section>
    </div>
  )
}
