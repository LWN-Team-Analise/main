import { useEffect, useState } from 'react'
import { CampoData } from '@/components/CampoData/CampoData'
import { duracao } from '@/domain/demandas'
import { carregarIndicadores } from '@/services/demandasService'
import { hojeISO } from '@/utils/formato'

const voltar = (dias) => {
  const d = new Date(`${hojeISO()}T12:00:00`)
  d.setDate(d.getDate() - dias)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const PERIODOS = [
  { id: 'mes', rotulo: 'Este mês', de: () => `${hojeISO().slice(0, 7)}-01` },
  { id: '90', rotulo: 'Últimos 90 dias', de: () => voltar(90) },
  { id: 'ano', rotulo: 'Este ano', de: () => `${hojeISO().slice(0, 4)}-01-01` },
]

const numero = (v, casas = 1) => v.toLocaleString('pt-BR', { maximumFractionDigits: casas })
const ouTraco = (v, mostrar) => (v === null || v === undefined ? '–' : mostrar(v))
const mesCurto = (mes) =>
  new Date(`${mes}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace('.', '')

/**
 * Os quadros em duas colunas da mesma altura, sem mudar a ordem dentro de
 * cada uma. O tamanho de cada quadro sai das linhas dele: com poucos, testar
 * todas as divisoes e o jeito mais simples de achar a mais parelha.
 */
const altura = (q) => 124 + 31 * q.linhas
function emDuasColunas(quadros) {
  const total = quadros.reduce((s, q) => s + altura(q), 0)
  let melhor = { diferenca: Infinity, lados: 0 }
  /* o primeiro (bit 0) fica sempre a esquerda */
  for (let lados = 0; lados < 2 ** quadros.length; lados += 2) {
    const direita = quadros.reduce((s, q, i) => s + (lados & (1 << i) ? altura(q) : 0), 0)
    const diferenca = Math.abs(total - 2 * direita)
    if (diferenca < melhor.diferenca) melhor = { diferenca, lados }
  }
  return [0, 1].map((lado) => quadros.filter((_, i) => Number(Boolean(melhor.lados & (1 << i))) === lado))
}

/** Os resultados do periodo, pela data em que a solicitacao foi aberta. */
export default function Indicadores() {
  const [periodo, setPeriodo] = useState({ id: '90', de: voltar(90), ate: hojeISO() })
  const [dados, setDados] = useState(null)
  const [erro, setErro] = useState('')

  useEffect(() => {
    let vale = true
    carregarIndicadores(periodo.de, periodo.ate)
      .then((d) => {
        if (!vale) return
        setDados(d)
        setErro('')
      })
      .catch((falha) => vale && setErro(falha.message))
    return () => {
      vale = false
    }
  }, [periodo])

  const g = dados?.geral
  const cartoes = g && [
    { rotulo: 'Recebidas', valor: g.total, nota: `${g.abertas} ainda ${g.abertas === 1 ? 'aberta' : 'abertas'}` },
    { rotulo: 'Concluídas', valor: g.concluidas, nota: `${g.rejeitadas} ${g.rejeitadas === 1 ? 'rejeitada' : 'rejeitadas'}` },
    { rotulo: 'Concluídas no prazo', valor: ouTraco(g.noPrazo, (v) => `${v}%`), nota: `${g.vencidas} ${g.vencidas === 1 ? 'vencida' : 'vencidas'} agora` },
    { rotulo: '1º retorno no prazo', valor: ouTraco(g.retornoNoPrazo, (v) => `${v}%`), nota: 'a primeira resposta' },
    { rotulo: 'Tempo até concluir', valor: ouTraco(g.diasParaConcluir, (v) => numero(v)), nota: 'dias úteis, em média' },
    { rotulo: 'Horas registradas', valor: duracao(g.minutos), nota: 'no atendimento' },
    { rotulo: 'Avaliação média', valor: ouTraco(g.nota, (v) => numero(v)), nota: `${g.avaliadas} ${g.avaliadas === 1 ? 'nota' : 'notas'}, de 1 a 5` },
  ]

  const quadros = g && [
    { titulo: 'Por mês', linhas: dados.porMes.map((m) => ({ ...m, rotulo: mesCurto(m.mes) })) },
    { titulo: 'Por prioridade', linhas: dados.porPrioridade },
    { titulo: 'Por categoria', linhas: dados.porCategoria },
    { titulo: 'Por departamento', linhas: dados.porDepartamento },
    { titulo: 'Por responsável', linhas: dados.porResponsavel },
  ].map((q, i) => ({ id: q.titulo, ordem: i, linhas: q.linhas.length, miolo: <Quadro {...q} /> }))
  quadros?.push({ id: 'horas', ordem: quadros.length, linhas: Math.max(1, dados.horas.length), miolo: <HorasPorPessoa horas={dados.horas} /> })

  return (
    <>
      <div className="dperiodo">
        <div className="dtrocar" role="group" aria-label="Período">
          {PERIODOS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={periodo.id === p.id}
              onClick={() => setPeriodo({ id: p.id, de: p.de(), ate: hojeISO() })}
            >
              {p.rotulo}
            </button>
          ))}
        </div>
        <CampoData rotulo="de" valor={periodo.de} max={periodo.ate} aoMudar={(de) => de && setPeriodo((p) => ({ ...p, id: '', de }))} />
        <CampoData rotulo="até" valor={periodo.ate} min={periodo.de} aoMudar={(ate) => ate && setPeriodo((p) => ({ ...p, id: '', ate }))} />
      </div>

      {erro && (
        <p className="demandas__erro" role="alert">
          {erro}
        </p>
      )}
      {!dados ? (
        !erro && <p className="dvazio">Carregando...</p>
      ) : g.total === 0 ? (
        <p className="dvazio">Nenhuma solicitação aberta neste período.</p>
      ) : (
        <>
          <dl className="dnumeros">
            {cartoes.map((c) => (
              <div key={c.rotulo} className="dcaixa">
                <dt>{c.rotulo}</dt>
                <dd>{c.valor}</dd>
                {c.nota && <small>{c.nota}</small>}
              </div>
            ))}
          </dl>
          <div className="dquadros">
            {emDuasColunas(quadros).map((coluna, i) => (
              <div key={i} className="dquadros__coluna">
                {coluna.map((q) => (
                  /* numa coluna so (telas menores) a ordem volta a ser a da lista */
                  <section key={q.id} className="dcaixa" style={{ order: q.ordem, flexGrow: q.linhas }}>
                    {q.miolo}
                  </section>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
    </>
  )
}

const Barra = ({ valor, maximo, texto }) => (
  <span className="dbarrinha">
    <span style={{ width: `${maximo ? Math.max(valor ? 2 : 0, (valor / maximo) * 100) : 0}%` }} aria-hidden="true" />
    <b>{texto}</b>
  </span>
)

/** Um quadro: quantas demandas em cada grupo e como elas terminaram. */
function Quadro({ titulo, linhas }) {
  const maximo = Math.max(...linhas.map((l) => l.total), 1)
  return (
    <>
      <h2>{titulo}</h2>
      <div className="dquadro__rolar">
        <table className="dquadro">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">{titulo}</span>
              </th>
              <th scope="col">Recebidas</th>
              <th scope="col">Concluídas</th>
              <th scope="col">No prazo</th>
              <th scope="col">Horas</th>
              <th scope="col">Nota</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.rotulo}>
                <th scope="row">{l.rotulo}</th>
                <td className="dquadro__barra">
                  <Barra valor={l.total} maximo={maximo} texto={l.total} />
                </td>
                <td>{l.concluidas}</td>
                <td>{ouTraco(l.noPrazo, (v) => `${v}%`)}</td>
                <td>{l.minutos ? duracao(l.minutos) : '–'}</td>
                <td>{ouTraco(l.nota, (v) => numero(v))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

/** Quem trabalhou, que nem sempre e o responsavel. */
function HorasPorPessoa({ horas }) {
  return (
    <>
      <h2>Horas por pessoa</h2>
      {horas.length === 0 ? (
        <p className="dvazio">Nenhuma hora registrada.</p>
      ) : (
        <div className="dquadro__rolar">
          <table className="dquadro dquadro--horas">
            <thead>
              <tr>
                <th scope="col">Pessoa</th>
                <th scope="col">Tempo</th>
              </tr>
            </thead>
            <tbody>
              {horas.map((h) => (
                <tr key={h.rotulo}>
                  <th scope="row">{h.rotulo}</th>
                  <td className="dquadro__barra">
                    <Barra valor={h.minutos} maximo={horas[0].minutos} texto={duracao(h.minutos)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
