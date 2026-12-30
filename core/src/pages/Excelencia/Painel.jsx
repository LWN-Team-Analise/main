import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Selo, Tela, useCarregar } from '@/components/Quadro/Quadro'
import { TELAS_EXCELENCIA } from '@/domain/excelencia'
import {
  MODULO_POR_ID,
  andamentoDaMeta,
  atrasado,
  encerrado,
  estadoDoIndicador,
  gastoDe,
  nivelDoRisco,
  situacaoDe,
  tomDoGasto,
  usoDoOrcamento,
} from '@/domain/registrosExcelencia'
import { carregarPainel } from '@/services/excelenciaService'
import { dataBR, reais } from '@/utils/formato'
import { Barra } from './pecas/TelaDeRegistros'
import { plural } from './pecas/valores'
import './Excelencia.css'

/* ============================================================
   O painel da Excelencia: o que precisa de atencao agora e um resumo de cada
   tela. So entra o que a pessoa pode ver.
   ============================================================ */

const tela = (id) => TELAS_EXCELENCIA.find((t) => t.id === id)
const caminho = (id) => tela(id).rota ?? `/app/excelencia/${id}`
const MAIS_URGENTES = 8

export default function Painel() {
  const { dados, erro } = useCarregar(carregarPainel)
  return (
    <Tela titulo="Painel da Excelência" lead="O que precisa de atenção e como está cada parte da área" dados={dados} erro={erro}>
      {dados && <Conteudo dados={dados} />}
    </Tela>
  )
}

function Conteudo({ dados: { hoje, eu, telas, registros, outras } }) {
  const de = useMemo(() => Map.groupBy(registros, (r) => r.modulo), [registros])
  const lista = (id) => (de.get(id) ?? []).filter((r) => !encerrado(r))
  const ve = (id) => telas.includes(id)

  const atrasados = registros.filter((r) => atrasado(r, hoje)).toSorted((a, b) => a.prazo.localeCompare(b.prazo))
  const comigo = lista('decisoes-e-aprovacoes').filter((r) => r.dados.aprovadores?.includes(eu) && !r.respostas.some((x) => x.usuarioId === eu))
  const graves = lista('ocorrencias').filter((r) => ['alta', 'critica'].includes(r.dados.gravidade))
  const criticos = lista('riscos').filter((r) => nivelDoRisco(r.dados.probabilidade, r.dados.impacto).id === 'critico')
  const cartoes = [
    { id: 'atrasados', rotulo: 'Itens atrasados', total: atrasados.length, tom: 'vermelho', para: null, vale: true },
    { id: 'comigo', rotulo: 'Decisões esperando você', total: comigo.length, tom: 'laranja', para: 'decisoes-e-aprovacoes', vale: ve('decisoes-e-aprovacoes') },
    { id: 'graves', rotulo: 'Ocorrências graves', total: graves.length, tom: 'vermelho', para: 'ocorrencias', vale: ve('ocorrencias') },
    { id: 'criticos', rotulo: 'Riscos críticos', total: criticos.length, tom: 'laranja', para: 'riscos', vale: ve('riscos') },
  ].filter((c) => c.vale)

  const indicadores = lista('indicadores')
  const metas = lista('metas').filter((r) => r.situacao === 'andamento')
  const doAno = (de.get('orcamento') ?? []).filter((r) => r.dados.ano === hoje.slice(0, 4))

  return (
    <>
      <div className="dcards quadro__cartoes">
        {cartoes.map((c) => {
          const miolo = (
            <>
              <span className="dcard__rotulo">{c.rotulo}</span>
              <strong className="dcard__numero">{c.total}</strong>
            </>
          )
          return c.para ? (
            <Link key={c.id} className="dcard exc-dcard" data-tom={c.total ? c.tom : 'cinza'} to={caminho(c.para)}>
              {miolo}
            </Link>
          ) : (
            <div key={c.id} className="dcard exc-dcard" data-tom={c.total ? c.tom : 'cinza'}>
              {miolo}
            </div>
          )
        })}
      </div>

      <div className="exc-duas">
        <section className="dcaixa">
          <h2>Atrasados há mais tempo</h2>
          {atrasados.length === 0 ? (
            <p className="dvazio">Nada atrasado.</p>
          ) : (
            <ul className="exc-itens">
              {atrasados.slice(0, MAIS_URGENTES).map((r) => (
                <li key={r.id}>
                  <Link className="dlink" to={`${caminho(r.modulo)}?registro=${r.id}`}>
                    {r.titulo}
                  </Link>
                  <small>{[tela(r.modulo).rotulo, r.responsavel].filter(Boolean).join(' · ')}</small>
                  <span className="dprazo" data-situacao="vencido">
                    {dataBR(r.prazo)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {atrasados.length > MAIS_URGENTES && <p className="quadro-form__aviso">E mais {atrasados.length - MAIS_URGENTES}. Cada tela tem o cartão "Atrasados".</p>}
        </section>

        {ve('indicadores') && (
          <section className="dcaixa">
            <div className="dcaixa__topo">
              <h2>Indicadores</h2>
              <Link className="dlink" to={caminho('indicadores')}>
                Ver todos
              </Link>
            </div>
            {indicadores.length === 0 ? <p className="dvazio">Nenhum indicador ainda.</p> : <Indicadores registros={indicadores} />}
          </section>
        )}

        {ve('metas') && (
          <section className="dcaixa">
            <div className="dcaixa__topo">
              <h2>Metas em andamento</h2>
              <Link className="dlink" to={caminho('metas')}>
                Ver todas
              </Link>
            </div>
            {metas.length === 0 ? (
              <p className="dvazio">Nenhuma meta em andamento.</p>
            ) : (
              <ul className="exc-linhas">
                {metas
                  .toSorted((a, b) => a.prazo.localeCompare(b.prazo))
                  .slice(0, 5)
                  .map((r) => {
                    const a = andamentoDaMeta(r, hoje)
                    return (
                      <li key={r.id}>
                        <div className="exc-linhas__topo">
                          <Link className="dlink" to={`${caminho('metas')}?registro=${r.id}`}>
                            {r.titulo}
                          </Link>
                          <span>{a.feito}%</span>
                        </div>
                        <Barra valor={a.feito} tom={a.ritmo === 'atrasada' ? 'laranja' : a.ritmo === 'chegou' ? 'verde' : 'azul'} alvo={a.esperado} rotulo={`${a.feito}%; hoje deveria estar em ${a.esperado}%`} />
                      </li>
                    )
                  })}
              </ul>
            )}
          </section>
        )}

        {ve('orcamento') && (
          <section className="dcaixa">
            <div className="dcaixa__topo">
              <h2>Orçamento de {hoje.slice(0, 4)}</h2>
              <Link className="dlink" to={caminho('orcamento')}>
                Ver itens
              </Link>
            </div>
            {doAno.length === 0 ? <p className="dvazio">Nenhum item no orçamento deste ano.</p> : <Gasto registros={doAno} />}
          </section>
        )}
      </div>

      <ul className="exc-telas">
        {telas.map((id) => {
          const abertos = lista(id)
          const tarde = abertos.filter((r) => atrasado(r, hoje)).length
          return (
            <li key={id}>
              <Link to={caminho(id)}>
                <strong>{tela(id).rotulo}</strong>
                <span>
                  {(de.get(id)?.length ?? 0) === 0 ? 'Nada cadastrado' : plural(abertos.length, 'em aberto', 'em aberto')}
                  {tarde > 0 && (
                    <>
                      {' · '}
                      <em>{plural(tarde, 'atrasado', 'atrasados')}</em>
                    </>
                  )}
                </span>
                {abertos.length > 0 && <span>{resumoDe(id, abertos)}</span>}
              </Link>
            </li>
          )
        })}
        {outras.map((x) => (
          <li key={x.id}>
            <Link to={caminho(x.id)}>
              <strong>{tela(x.id).rotulo}</strong>
              <span>
                {x.abertos} em aberto
                {x.atrasados > 0 && (
                  <>
                    {' · '}
                    <em>{plural(x.atrasados, 'atrasado', 'atrasados')}</em>
                  </>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}

/** Quantos em cada situacao, na ordem da tela: "2 em análise, 1 em tratamento". */
function resumoDe(id, abertos) {
  const por = Map.groupBy(abertos, (r) => situacaoDe(r).id)
  if (por.size < 2) return situacaoDe(abertos[0]).rotulo
  return MODULO_POR_ID[id].situacoes
    .filter((s) => por.has(s.id))
    .map((s) => `${por.get(s.id).length} ${s.rotulo.toLowerCase()}`)
    .join(', ')
}

function Indicadores({ registros }) {
  const conta = { dentro: 0, fora: 0, sem: 0 }
  for (const r of registros) conta[estadoDoIndicador(r)] += 1
  const foras = registros.filter((r) => estadoDoIndicador(r) === 'fora')
  return (
    <>
      <div className="cartaoq__meta">
        <Selo tom="verde">{conta.dentro} dentro da meta</Selo>
        <Selo tom="vermelho">{conta.fora} fora</Selo>
        {conta.sem > 0 && <Selo>{conta.sem} sem medição</Selo>}
      </div>
      {foras.length > 0 && (
        <ul className="exc-itens">
          {foras.slice(0, 5).map((r) => (
            <li key={r.id}>
              <Link className="dlink" to={`${caminho('indicadores')}?registro=${r.id}`}>
                {r.titulo}
              </Link>
              <small>Fora da meta</small>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function Gasto({ registros }) {
  const previsto = registros.reduce((t, r) => t + (r.dados.previsto ?? 0), 0)
  const gasto = registros.reduce((t, r) => t + gastoDe(r), 0)
  const uso = usoDoOrcamento(gasto, previsto)
  return (
    <>
      <div className="exc-numeros">
        <strong>{reais(gasto / 100)}</strong>
        gastos de {reais(previsto / 100)}
      </div>
      <Barra valor={uso * 100} tom={tomDoGasto(uso)} rotulo={`${Math.round(uso * 100)}% do orçamento`} />
    </>
  )
}
