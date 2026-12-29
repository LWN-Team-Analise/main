import { useState } from 'react'
import { CircleAlert, CircleCheck, CircleDashed } from 'lucide-react'
import { Selo } from '@/components/Quadro/Quadro'
import {
  NIVEIS_RISCO,
  andamentoDaMeta,
  campoDe,
  comUnidade,
  encerrado,
  estadoDoIndicador,
  nivelDoRisco,
  opcaoDe,
  ultimoValor,
} from '@/domain/registrosExcelencia'
import { dataBR } from '@/utils/formato'
import TelaDeRegistros, { Barra, Cartao, Grade } from './pecas/TelaDeRegistros'
import { mesCurto, mesPorExtenso } from './pecas/Medicoes'

/* ============================================================
   Indicadores e Estrategia: Indicadores, Metas e Riscos
   ============================================================ */

const ESTADO = {
  dentro: { rotulo: 'Dentro da meta', tom: 'verde', Icone: CircleCheck },
  fora: { rotulo: 'Fora da meta', tom: 'vermelho', Icone: CircleAlert },
  sem: { rotulo: 'Sem medição', tom: 'cinza', Icone: CircleDashed },
}
const ORDEM = { fora: 0, sem: 1, dentro: 2 }
const mesPassado = (hoje) => {
  const [ano, mes] = hoje.split('-').map(Number)
  return new Date(Date.UTC(ano, mes - 2, 1)).toISOString().slice(0, 7)
}
/* o mes fechado mais novo ainda sem numero */
const semOMes = (r, hoje) => !encerrado(r) && (ultimoValor(r)?.dia.slice(0, 7) ?? '') < mesPassado(hoje)

export function Indicadores() {
  return (
    <TelaDeRegistros
      id="indicadores"
      filtros={['setor']}
      cartoes={[
        ...['dentro', 'fora'].map((id) => ({ id, ...ESTADO[id], vale: (r) => !encerrado(r) && estadoDoIndicador(r) === id })),
        { id: 'medir', rotulo: 'Falta medir', tom: 'laranja', Icone: CircleDashed, vale: (r, { hoje }) => semOMes(r, hoje) },
      ]}
    >
      {(ctx) => (
        <Grade
          registros={ctx.visiveis.toSorted((a, b) => encerrado(a) - encerrado(b) || ORDEM[estadoDoIndicador(a)] - ORDEM[estadoDoIndicador(b)] || a.titulo.localeCompare(b.titulo, 'pt-BR'))}
        >
          {(r) => {
            const ultimo = ultimoValor(r)
            const estado = ESTADO[estadoDoIndicador(r)]
            const { unidade, meta, sentido } = r.dados
            return (
              <Cartao
                registro={r}
                ctx={ctx}
                semSituacao={!encerrado(r)}
                selos={
                  <>
                    <Selo tom={estado.tom}>
                      <estado.Icone size={13} aria-hidden="true" /> {estado.rotulo}
                    </Selo>
                    {ultimo && semOMes(r, ctx.hoje) && <Selo tom="laranja">Falta medir</Selo>}
                  </>
                }
                meta={
                  <span>
                    Meta: {sentido === 'menor' ? 'até' : 'a partir de'} {comUnidade(meta, unidade)}
                  </span>
                }
              >
                <div className="exc-numeros">
                  <strong>{ultimo ? comUnidade(ultimo.valor, unidade) : '–'}</strong>
                  {ultimo && `em ${mesPorExtenso(ultimo.dia).toLowerCase()}`}
                </div>
                <Meses valores={r.valores.slice(-12)} unidade={unidade} />
              </Cartao>
            )
          }}
        </Grade>
      )}
    </TelaDeRegistros>
  )
}

/** As ultimas doze medicoes em barrinhas, a de agora mais forte. */
function Meses({ valores, unidade }) {
  if (valores.length < 2 || valores.some((v) => v.valor < 0)) return null
  const maior = Math.max(...valores.map((v) => v.valor)) || 1
  return (
    <div className="exc-meses" role="img" aria-label={`Medições: ${valores.map((v) => `${mesCurto(v.dia)} ${comUnidade(v.valor, unidade)}`).join(', ')}`}>
      {valores.map((v) => (
        <span key={v.id} style={{ height: `${(v.valor / maior) * 100}%` }} title={`${mesPorExtenso(v.dia)}: ${comUnidade(v.valor, unidade)}`} />
      ))}
    </div>
  )
}

/* ---------------- Metas ---------------- */

const RITMO = {
  chegou: { rotulo: 'Chegou no alvo', tom: 'verde' },
  no_ritmo: { rotulo: 'No ritmo', tom: 'azul' },
  atrasada: { rotulo: 'Fora do ritmo', tom: 'laranja' },
}

export function Metas() {
  const noRitmo =
    (...quais) =>
    (r, { hoje }) =>
      r.situacao === 'andamento' && quais.includes(andamentoDaMeta(r, hoje).ritmo)
  return (
    <TelaDeRegistros
      id="metas"
      cartoes={[
        { id: 'ritmo', rotulo: 'No ritmo', tom: 'azul', vale: noRitmo('no_ritmo', 'chegou') },
        { id: 'fora', rotulo: 'Fora do ritmo', tom: 'laranja', Icone: CircleAlert, vale: noRitmo('atrasada') },
        { id: 'venceu', rotulo: 'Prazo vencido', tom: 'vermelho', vale: (r, { hoje }) => r.situacao === 'andamento' && r.prazo < hoje },
        { id: 'alcancada', rotulo: 'Alcançadas', tom: 'verde', Icone: CircleCheck, vale: (r) => r.situacao === 'alcancada' },
      ]}
    >
      {(ctx) => (
        <Grade registros={ctx.visiveis.toSorted((a, b) => encerrado(a) - encerrado(b) || a.prazo.localeCompare(b.prazo) || b.id - a.id)}>
          {(r) => {
            const { unidade, inicial, alvo, inicio } = r.dados
            const a = andamentoDaMeta(r, ctx.hoje)
            const andando = r.situacao === 'andamento'
            const ritmo = RITMO[a.ritmo]
            return (
              <Cartao
                registro={r}
                ctx={ctx}
                semSituacao={andando}
                rotuloDoPrazo="Até"
                selos={andando && <Selo tom={ritmo.tom}>{ritmo.rotulo}</Selo>}
                meta={<span>Desde {dataBR(inicio)}</span>}
              >
                <div className="exc-numeros">
                  <strong>{comUnidade(a.atual, unidade)}</strong>
                  de {comUnidade(inicial, unidade)} para {comUnidade(alvo, unidade)}
                </div>
                <Barra
                  valor={a.feito}
                  tom={andando ? ritmo.tom : r.situacao === 'alcancada' ? 'verde' : 'cinza'}
                  alvo={andando ? a.esperado : undefined}
                  rotulo={`${a.feito}% do caminho${andando ? `; hoje deveria estar em ${a.esperado}%` : ''}`}
                />
                <div className="cartaoq__meta">
                  <span>{a.feito}% do caminho</span>
                  {andando && a.ritmo !== 'chegou' && <span>Hoje deveria estar em {a.esperado}%</span>}
                </div>
              </Cartao>
            )
          }}
        </Grade>
      )}
    </TelaDeRegistros>
  )
}

/* ---------------- Riscos ---------------- */

const nivelDe = (r) => nivelDoRisco(r.dados.probabilidade, r.dados.impacto)

export function Riscos() {
  const [celula, setCelula] = useState('') // 'chance-impacto'
  return (
    <TelaDeRegistros
      id="riscos"
      filtros={['categoria']}
      cartoes={NIVEIS_RISCO.toReversed().map((n) => ({ ...n, vale: (r) => !encerrado(r) && nivelDe(r).id === n.id }))}
    >
      {(ctx) => {
        const casa = (r) => !encerrado(r) && `${r.dados.probabilidade}-${r.dados.impacto}` === celula
        const lista = (celula ? ctx.visiveis.filter(casa) : ctx.visiveis).toSorted(
          (a, b) => encerrado(a) - encerrado(b) || b.dados.probabilidade * b.dados.impacto - a.dados.probabilidade * a.dados.impacto || b.id - a.id,
        )
        return (
          <>
            <Matriz registros={ctx.visiveis.filter((r) => !encerrado(r))} celula={celula} aoEscolher={setCelula} />
            <Grade registros={lista}>
              {(r) => {
                const nivel = nivelDe(r)
                return (
                  <Cartao
                    registro={r}
                    ctx={ctx}
                    rotuloDoPrazo="Revisar até"
                    selos={
                      <Selo tom={nivel.tom}>
                        Risco {nivel.rotulo.toLowerCase()} ({r.dados.probabilidade * r.dados.impacto})
                      </Selo>
                    }
                    meta={<span>{[opcaoDe(r, 'categoria')?.rotulo, opcaoDe(r, 'tratamento')?.rotulo].filter(Boolean).join(' · ')}</span>}
                  >
                    {r.dados.consequencia && <p className="cartaoq__texto exc-curto">{r.dados.consequencia}</p>}
                  </Cartao>
                )
              }}
            </Grade>
          </>
        )
      }}
    </TelaDeRegistros>
  )
}

const semNota = (o) => o.rotulo.split(' - ')[1]

/** Chance (linhas) por estrago (colunas); clicar numa casa mostra so os riscos dela. */
function Matriz({ registros, celula, aoEscolher }) {
  const chances = campoDe('riscos', 'probabilidade').opcoes.toReversed()
  const impactos = campoDe('riscos', 'impacto').opcoes
  const naCasa = Map.groupBy(registros, (r) => `${r.dados.probabilidade}-${r.dados.impacto}`)
  return (
    <section className="dcaixa">
      <div className="dcaixa__topo">
        <h2>Mapa de riscos</h2>
        <ul className="exc-legenda">
          {NIVEIS_RISCO.map((n) => (
            <li key={n.id} className="quadro-tom" data-tom={n.tom}>
              <i aria-hidden="true" />
              {n.rotulo}
            </li>
          ))}
        </ul>
      </div>
      <div className="exc-matriz">
        {chances.map((c) => [
          <span key={c.id}>{semNota(c)}</span>,
          ...impactos.map((i) => {
            const casa = `${c.id}-${i.id}`
            const total = naCasa.get(casa)?.length ?? 0
            const nivel = nivelDoRisco(c.id, i.id)
            return (
              <button
                key={casa}
                type="button"
                className="exc-celula quadro-tom"
                data-tom={nivel.tom}
                disabled={total === 0 && celula !== casa}
                aria-pressed={celula === casa}
                aria-label={`Chance ${semNota(c).toLowerCase()}, estrago ${semNota(i).toLowerCase()}: ${total} ${total === 1 ? 'risco' : 'riscos'}`}
                onClick={() => aoEscolher(celula === casa ? '' : casa)}
              >
                {total || ''}
              </button>
            )
          }),
        ])}
        <span aria-hidden="true" />
        {impactos.map((i) => (
          <span key={i.id} className="exc-matriz__pe">
            {semNota(i)}
          </span>
        ))}
      </div>
      <p className="quadro-form__aviso">De baixo para cima, a chance de acontecer. Da esquerda para a direita, o estrago se acontecer.</p>
    </section>
  )
}
