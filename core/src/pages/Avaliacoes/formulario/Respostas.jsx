import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Heart, Star, ThumbsUp, Trash2 } from 'lucide-react'
import Confirma from '@/components/Confirma/Confirma'
import { NOME_DO_TIPO, numerosDasPerguntas, perguntasDoResumo, respostaEmTexto, resumoDaPergunta } from '@/domain/formularioEquipe'
import { excluirResposta } from '@/services/formulariosService'
import { dataHora, hojeISO } from '@/utils/formato'
import { baixarPlanilha, paraNomeDeArquivo } from '@/utils/planilha'
import { abasDoFormulario } from './planilhaDaEquipe'
import './Respostas.css'

/* ============================================================
   A aba "Respostas" do formulario da equipe: o resumo de cada pergunta e
   a resposta de cada pessoa, e a planilha no formato do Forms.

   Cada grafico e uma serie so, numa cor so; o numero vai na ponta da barra
   e a porcentagem no balao (ao passar o mouse ou com o Tab).
   ============================================================ */

const numero = (n, casas = 1) =>
  n === null || n === undefined ? '-' : n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })
const parte = (n, total) => (total > 0 ? Math.round((n / total) * 100) : 0)
const respostas = (n) => `${n} resposta${n === 1 ? '' : 's'}`
const soODia = (iso) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })

/** "2 min 35 s": a mediana nao se deixa levar por quem deixou a aba aberta. */
function tempoTipico(lista) {
  const tempos = lista
    .filter((r) => r.iniciadoEm)
    .map((r) => (new Date(r.respondidoEm) - new Date(r.iniciadoEm)) / 1000)
    .filter((s) => s > 0)
    .sort((a, b) => a - b)
  if (tempos.length === 0) return null
  const s = Math.round(tempos[Math.floor(tempos.length / 2)])
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`
}

function Barras({ barras, total }) {
  const maior = Math.max(1, ...barras.map((b) => b.n))
  return (
    <ul className="rf-barras">
      {barras.map((b, i) => (
        <li key={`${b.texto}-${i}`} tabIndex={0}>
          <span className="rf-barras__nome">{b.texto}</span>
          <span className="rf-barras__trilho">
            {b.n > 0 && <span className="rf-barra" style={{ width: `${(b.n / maior) * 100}%` }} />}
            <span className="rf-barras__n">{b.n}</span>
          </span>
          <span className="rf-balao" role="tooltip">
            <strong>{parte(b.n, total)}%</strong> {b.n} de {respostas(total)}
          </span>
        </li>
      ))}
    </ul>
  )
}

function Colunas({ barras, total }) {
  const maior = Math.max(1, ...barras.map((b) => b.n))
  return (
    <ul className="rf-colunas">
      {barras.map((b) => (
        <li key={b.texto} tabIndex={0}>
          <span className="rf-coluna__vao">
            <span className="rf-coluna__n">{b.n > 0 ? b.n : ''}</span>
            {b.n > 0 && <span className="rf-coluna" style={{ height: `${(b.n / maior) * 100}%` }} />}
          </span>
          <span className="rf-coluna__nota">{b.texto}</span>
          <span className="rf-balao" role="tooltip">
            <strong>{parte(b.n, total)}%</strong> {respostas(b.n)} com nota {b.texto}
          </span>
        </li>
      ))}
    </ul>
  )
}

const SIMBOLO = { estrela: Star, coracao: Heart, joinha: ThumbsUp }

function ResumoNota({ p, r }) {
  const Icone = SIMBOLO[p.simbolo]
  return (
    <div className="rf-nota">
      <div className="rf-destaque">
        <strong>
          {numero(r.media)}
          {Icone && <Icone size={20} aria-hidden="true" />}
        </strong>
        <span>média, de {p.de} a {p.ate}</span>
      </div>
      <Colunas barras={r.barras} total={r.total} />
    </div>
  )
}

function ResumoNps({ r }) {
  const partes = [
    { id: 'detratores', nome: 'Detratores (0 a 6)', n: r.detratores },
    { id: 'neutros', nome: 'Neutros (7 e 8)', n: r.neutros },
    { id: 'promotores', nome: 'Promotores (9 e 10)', n: r.promotores },
  ]
  return (
    <div className="rf-nps">
      <div className="rf-nota">
        <div className="rf-destaque">
          <strong>{r.nps}</strong>
          <span>NPS, de -100 a 100</span>
        </div>
        <Colunas barras={r.barras} total={r.total} />
      </div>
      <div className="rf-partes">
        {partes
          .filter((x) => x.n > 0)
          .map((x) => (
            <span key={x.id} className={`rf-parte rf-parte--${x.id}`} style={{ flexGrow: x.n }} tabIndex={0}>
              {parte(x.n, r.total) >= 9 && `${parte(x.n, r.total)}%`}
              <span className="rf-balao" role="tooltip">
                <strong>{parte(x.n, r.total)}%</strong> {x.nome}: {x.n}
              </span>
            </span>
          ))}
      </div>
      <ul className="rf-legenda">
        {partes.map((x) => (
          <li key={x.id}>
            <span className={`rf-chave rf-parte--${x.id}`} aria-hidden="true" />
            {x.nome}
          </li>
        ))}
      </ul>
    </div>
  )
}

function ResumoRanking({ r }) {
  return (
    <ol className="rf-ordem">
      {r.ordem.map((o, i) => (
        <li key={`${o.texto}-${i}`}>
          <span className="rf-ordem__n">{i + 1}</span>
          <span className="rf-ordem__nome">{o.texto}</span>
          <span className="rf-fraco">
            posição média {numero(o.media)} · 1º lugar {o.primeiros} {o.primeiros === 1 ? 'vez' : 'vezes'}
          </span>
        </li>
      ))}
    </ol>
  )
}

function ResumoLikert({ r }) {
  return (
    <div className="rf-rola">
      <table className="rf-calor">
        <thead>
          <tr>
            <td />
            {r.colunas.map((c, i) => (
              <th key={i} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {r.linhas.map((l, i) => (
            <tr key={i}>
              <th scope="row">{l.texto}</th>
              {l.n.map((n, j) => (
                <td key={j} tabIndex={0} style={{ '--forca': `${Math.round(parte(n, l.total) * 0.45)}%` }}>
                  {parte(n, l.total)}%
                  <span className="rf-balao" role="tooltip">
                    <strong>{n}</strong> de {respostas(l.total)}: {r.colunas[j]}
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const POUCAS = 5

function ResumoEmLista({ p, r }) {
  const [todas, setTodas] = useState(false)
  const itens = todas ? r.itens : r.itens.slice(-POUCAS).reverse()
  return (
    <>
      {r.media !== undefined && (
        <div className="rf-destaque">
          <strong>{numero(r.media)}</strong>
          <span>média</span>
        </div>
      )}
      <ul className="rf-textos">
        {itens.map(({ registro, valor, texto }) => (
          <li key={registro.id}>
            {registro.nome && <em>{registro.nome}</em>}
            {p.tipo === 'arquivo' ? <Arquivos valor={valor} /> : <span>{texto}</span>}
          </li>
        ))}
      </ul>
      {r.itens.length > POUCAS && (
        <button type="button" className="ef-link" onClick={() => setTodas((t) => !t)}>
          {todas ? 'Mostrar só as últimas' : `Ver as ${r.itens.length} respostas`}
        </button>
      )}
    </>
  )
}

const Arquivos = ({ valor }) =>
  valor.map((a, i) => (
    <a key={i} href={a.url} target="_blank" rel="noreferrer">
      {a.nome}
    </a>
  ))

function ResumoDaPergunta({ p, numero: n, registros }) {
  const r = useMemo(() => resumoDaPergunta(p, registros), [p, registros])
  return (
    <section className="rf-cartao">
      <header>
        <h3>
          {n ? `${n}. ` : ''}
          {p.titulo || 'Pergunta sem texto'}
        </h3>
        <span className="rf-fraco">
          {NOME_DO_TIPO[p.tipo]} · {respostas(r.total)}
          {p.removida && ' · pergunta que saiu do formulário'}
        </span>
      </header>
      {r.total === 0 ? (
        <p className="rf-fraco">Ninguém respondeu esta ainda.</p>
      ) : (
        <>
          {p.tipo === 'opcao' && (
            <>
              <Barras barras={r.barras} total={r.total} />
              {r.outras.length > 0 && <p className="rf-fraco">Em “Outra”: {r.outras.join(' · ')}</p>}
            </>
          )}
          {p.tipo === 'nota' && <ResumoNota p={p} r={r} />}
          {p.tipo === 'nps' && <ResumoNps r={r} />}
          {p.tipo === 'ranking' && <ResumoRanking r={r} />}
          {p.tipo === 'likert' && <ResumoLikert r={r} />}
          {['texto', 'data', 'arquivo'].includes(p.tipo) && <ResumoEmLista p={p} r={r} />}
        </>
      )}
    </section>
  )
}

function UmaResposta({ registro, formulario, numeros, aoExcluir }) {
  const guardadas = new Map(registro.respostas.map((x) => [x.id, x]))
  return (
    <section className="rf-cartao">
      <header className="rf-quem">
        <div>
          <h3>{registro.nome ?? (formulario.anonimo ? 'Resposta anônima' : 'Pessoa removida do site')}</h3>
          <span className="rf-fraco">
            {formulario.anonimo || !registro.nome
              ? soODia(registro.respondidoEm)
              : [registro.obra && `Obra ${registro.obra}`, registro.setor, `respondeu em ${dataHora(registro.respondidoEm)}`].filter(Boolean).join(' · ')}
          </span>
        </div>
        <button type="button" className="ef-icone ef-icone--perigo" onClick={aoExcluir} title="Excluir esta resposta" aria-label="Excluir esta resposta">
          <Trash2 size={17} aria-hidden="true" />
        </button>
      </header>
      <dl className="rf-ficha">
        {perguntasDoResumo(formulario.perguntas, [registro]).map((p) => {
          const r = guardadas.get(p.id)
          return (
            <div key={p.id}>
              {/* o titulo da resposta e o que a pessoa leu quando respondeu */}
              <dt>
                {numeros.has(p.id) ? `${numeros.get(p.id)}. ` : ''}
                {r?.titulo ?? p.titulo}
              </dt>
              <dd>{!r ? <em>Sem resposta</em> : r.tipo === 'arquivo' ? <Arquivos valor={r.valor} /> : respostaEmTexto(r)}</dd>
            </div>
          )
        })}
      </dl>
    </section>
  )
}

export default function Respostas({ id, formulario, doCliente = false, lidas, aoMudar, aoEnviar }) {
  const [modo, setModo] = useState('resumo')
  const [qual, setQual] = useState(0)
  const [excluindo, setExcluindo] = useState(null)
  const registros = lidas.respostas
  const numeros = useMemo(() => numerosDasPerguntas(formulario.perguntas), [formulario.perguntas])
  const resumidas = useMemo(() => perguntasDoResumo(formulario.perguntas, registros), [formulario.perguntas, registros])
  const tempo = tempoTipico(registros)
  const indice = Math.min(qual, registros.length - 1)
  const [quem, quantos] = doCliente ? ['cliente', 'clientes'] : ['pessoa', 'pessoas']

  if (lidas.semAcesso) {
    return (
      <div className="avaliacoes__vazio rf-vazio">
        <p>
          {lidas.respondidos} de {lidas.enviados} responderam. As respostas do cliente ficam com a Excelência (permissão “Ver as respostas dos formulários do cliente”).
        </p>
      </div>
    )
  }

  if (registros.length === 0) {
    return (
      <div className="avaliacoes__vazio rf-vazio">
        <p>
          {lidas.enviados > 0
            ? `Ainda sem respostas. O formulário foi para ${lidas.enviados} ${lidas.enviados === 1 ? quem : quantos}.`
            : 'Ainda sem respostas: o formulário não foi enviado para ninguém.'}
        </p>
        {lidas.enviados === 0 && (
          <button type="button" className="ef-botao ef-botao--forte" onClick={aoEnviar}>
            Enviar
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="rf">
      <div className="rf-topo">
        <dl className="rf-numeros">
          <div>
            <dt>Responderam</dt>
            <dd>
              {lidas.respondidos} <small>de {lidas.enviados}</small>
            </dd>
          </div>
          {tempo && (
            <div>
              <dt>Tempo típico</dt>
              <dd>{tempo}</dd>
            </div>
          )}
        </dl>
        <div className="rf-modos" role="radiogroup" aria-label="Como ver">
          {[
            ['resumo', 'Resumo'],
            ['uma', formulario.anonimo ? 'Uma a uma' : `Por ${quem}`],
          ].map(([v, rotulo]) => (
            <button key={v} type="button" role="radio" aria-checked={modo === v} className={`chip ${modo === v ? 'is-atual' : ''}`.trim()} onClick={() => setModo(v)}>
              {rotulo}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="ef-botao"
          onClick={() => baixarPlanilha(abasDoFormulario(formulario, registros), `${paraNomeDeArquivo(formulario.titulo).slice(0, 80)}-${hojeISO()}.xlsx`)}
          title="Baixar as respostas no formato da planilha do Forms"
        >
          <Download size={16} aria-hidden="true" />
          <span>Exportar planilha</span>
        </button>
      </div>

      {modo === 'resumo' &&
        resumidas.map((p) => <ResumoDaPergunta key={p.id} p={p} numero={numeros.get(p.id)} registros={registros} />)}

      {modo === 'uma' && (
        <>
          <div className="rf-anda">
            <button type="button" className="ef-icone" disabled={indice === 0} onClick={() => setQual(indice - 1)} title="Anterior" aria-label="Resposta anterior">
              <ChevronLeft size={19} aria-hidden="true" />
            </button>
            <select className="ef-campo" aria-label="Escolher a resposta" value={indice} onChange={(e) => setQual(Number(e.target.value))}>
              {registros.map((r, i) => (
                <option key={r.id} value={i}>
                  {formulario.anonimo ? `Resposta ${i + 1}` : `${r.nome ?? 'Pessoa removida'} (${dataHora(r.respondidoEm)})`}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="ef-icone"
              disabled={indice === registros.length - 1}
              onClick={() => setQual(indice + 1)}
              title="Próxima"
              aria-label="Próxima resposta"
            >
              <ChevronRight size={19} aria-hidden="true" />
            </button>
            <span className="rf-fraco">
              {indice + 1} de {registros.length}
            </span>
          </div>
          <UmaResposta registro={registros[indice]} formulario={formulario} numeros={numeros} aoExcluir={() => setExcluindo(registros[indice])} />
        </>
      )}

      <Confirma
        aberto={Boolean(excluindo)}
        titulo="Excluir esta resposta?"
        mensagem={
          excluindo?.nome
            ? `A resposta de ${excluindo.nome} sai do resumo e da planilha, e não dá para desfazer. Dá para enviar o formulário de novo.`
            : 'Ela sai do resumo e da planilha, e não dá para desfazer.'
        }
        rotuloConfirmar="Excluir"
        aoConfirmar={async () => {
          await excluirResposta(id, excluindo.id)
          await aoMudar()
        }}
        aoFechar={() => setExcluindo(null)}
      />
    </div>
  )
}
