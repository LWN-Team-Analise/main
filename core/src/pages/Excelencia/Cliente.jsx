import { useMemo, useState } from 'react'
import { CircleAlert, Lightbulb, ThumbsUp } from 'lucide-react'
import { Selo } from '@/components/Quadro/Quadro'
import { useDados } from '@/context/DadosContext'
import { atrasado, diasEntre, encerrado, opcaoDe } from '@/domain/registrosExcelencia'
import { dataBR } from '@/utils/formato'
import TelaDeRegistros, { Cartao, Grade, Vazio } from './pecas/TelaDeRegistros'
import { plural } from './pecas/valores'

/* ============================================================
   Experiencia do Cliente: Relacionamento e Reclamacoes e Sugestoes
   ============================================================ */

const SEM_CONTATO = 90 // dias

const PARTES = [
  { id: 'clientes', rotulo: 'Por cliente' },
  { id: 'contatos', rotulo: 'Todos os contatos' },
]

export function Relacionamento() {
  const [parte, setParte] = useState('clientes')
  return (
    <TelaDeRegistros
      id="relacionamento"
      vazio={parte === 'clientes' ? false : undefined}
      abas={{ itens: PARTES, atual: parte, aoMudar: setParte }}
      filtros={parte === 'clientes' ? [] : ['canal', 'humor']}
      cartoes={
        parte === 'clientes'
          ? []
          : [
              { id: 'acompanhar', rotulo: 'Em acompanhamento', tom: 'azul', vale: (r) => r.situacao === 'acompanhar' },
              { id: 'atrasados', rotulo: 'Contato atrasado', tom: 'vermelho', Icone: CircleAlert, vale: (r, { hoje }) => atrasado(r, hoje) },
              { id: 'insatisfeito', rotulo: 'Cliente insatisfeito', tom: 'laranja', vale: (r) => r.dados.humor === 'insatisfeito' && !encerrado(r) },
            ]
      }
    >
      {(ctx) => (parte === 'clientes' ? <PorCliente ctx={ctx} /> : <Contatos ctx={ctx} />)}
    </TelaDeRegistros>
  )
}

/** Cada cliente com o ultimo contato e o proximo; primeiro quem espera ha mais tempo. */
function PorCliente({ ctx }) {
  const { clientes } = useDados()
  const [so, setSo] = useState(false)
  const linhas = useMemo(() => {
    const doCliente = Map.groupBy(ctx.registros, (r) => r.clienteId)
    const achados = new Set(ctx.visiveis.map((r) => r.clienteId))
    const pesquisando = ctx.visiveis.length !== ctx.registros.length
    return clientes
      .filter((c) => !pesquisando || achados.has(String(c.id)))
      .map((c) => {
        const contatos = (doCliente.get(String(c.id)) ?? []).toSorted((a, b) => b.dados.feitoEm.localeCompare(a.dados.feitoEm) || b.id - a.id)
        const ultimo = contatos[0]
        const proximo = contatos.filter((r) => r.prazo && !encerrado(r)).toSorted((a, b) => a.prazo.localeCompare(b.prazo))[0]
        const dias = ultimo ? diasEntre(ultimo.dados.feitoEm, ctx.hoje) : null
        return { cliente: c, contatos, ultimo, proximo, dias, parado: dias === null || dias >= SEM_CONTATO }
      })
      .toSorted((a, b) => (b.dias ?? Infinity) - (a.dias ?? Infinity) || a.cliente.nome.localeCompare(b.cliente.nome, 'pt-BR'))
  }, [clientes, ctx.registros, ctx.visiveis, ctx.hoje])
  const parados = linhas.filter((l) => l.parado).length
  const mostradas = so ? linhas.filter((l) => l.parado) : linhas

  if (clientes.length === 0) return <Vazio>Nenhum cliente cadastrado no site ainda.</Vazio>
  return (
    <>
      <div className="dtrocar">
        <button type="button" aria-pressed={!so} onClick={() => setSo(false)}>
          Todos ({linhas.length})
        </button>
        <button type="button" aria-pressed={so} onClick={() => setSo(true)}>
          Sem contato há {SEM_CONTATO} dias ({parados})
        </button>
      </div>
      {mostradas.length === 0 ? (
        <Vazio />
      ) : (
        <ul className="quadro__grade">
          {mostradas.map(({ cliente, contatos, ultimo, proximo, dias, parado }) => {
            const humor = ultimo && opcaoDe(ultimo, 'humor')
            return (
              <li key={cliente.id}>
                <article className="cartaoq">
                  <div className="cartaoq__topo">
                    <strong className="cartaoq__titulo">{cliente.nome}</strong>
                    {humor && <Selo tom={humor.tom}>{humor.rotulo}</Selo>}
                  </div>
                  <p className="cartaoq__texto">
                    {ultimo ? (
                      <>
                        Último contato {dias === 0 ? 'hoje' : dias === 1 ? 'ontem' : `há ${dias} dias`}:{' '}
                        <button type="button" className="dlink" onClick={() => ctx.abrir(ultimo.id)}>
                          {ultimo.titulo}
                        </button>
                      </>
                    ) : (
                      'Nenhum contato registrado.'
                    )}
                  </p>
                  <div className="cartaoq__meta">
                    {parado && ultimo && <Selo tom="laranja">Sem contato recente</Selo>}
                    {proximo && (
                      <span className="dprazo" data-situacao={proximo.prazo < ctx.hoje ? 'vencido' : undefined}>
                        Próximo: {dataBR(proximo.prazo)}
                        {proximo.prazo < ctx.hoje && ' (atrasado)'}
                      </span>
                    )}
                    <span>{plural(contatos.length, 'contato', 'contatos')}</span>
                  </div>
                  {ctx.pode.criar && (
                    <div className="cartaoq__rodape">
                      <button type="button" className="acao acao--fraca" onClick={() => ctx.novo({ clienteId: String(cliente.id) })}>
                        Registrar contato
                      </button>
                    </div>
                  )}
                </article>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}

function Contatos({ ctx }) {
  const lista = ctx.visiveis.toSorted((a, b) => b.dados.feitoEm.localeCompare(a.dados.feitoEm) || b.id - a.id)
  return (
    <Grade registros={lista}>
      {(r) => {
        const humor = opcaoDe(r, 'humor')
        return (
          <Cartao
            registro={r}
            ctx={ctx}
            rotuloDoPrazo="Próximo"
            selos={humor && <Selo tom={humor.tom}>{humor.rotulo}</Selo>}
            meta={
              <span>
                {opcaoDe(r, 'canal')?.rotulo} em {dataBR(r.dados.feitoEm)}
              </span>
            }
          >
            {r.dados.resumo && <p className="cartaoq__texto exc-curto">{r.dados.resumo}</p>}
          </Cartao>
        )
      }}
    </Grade>
  )
}

/* ---------------- Reclamacoes e Sugestoes ---------------- */

const aberta = (tipo) => (r) => r.dados.tipo === tipo && !encerrado(r)
const TIPOS = [
  { id: 'reclamacao', rotulo: 'Reclamações abertas', tom: 'vermelho', vale: aberta('reclamacao') },
  { id: 'sugestao', rotulo: 'Sugestões abertas', tom: 'azul', Icone: Lightbulb, vale: aberta('sugestao') },
  { id: 'elogio', rotulo: 'Elogios', tom: 'verde', Icone: ThumbsUp, vale: (r) => r.dados.tipo === 'elogio' },
  { id: 'atrasados', rotulo: 'Resposta atrasada', tom: 'laranja', Icone: CircleAlert, vale: (r, { hoje }) => atrasado(r, hoje) },
]
const PESO = { critica: 0, alta: 1, media: 2, baixa: 3 }

/** Abertas primeiro, as mais urgentes na frente. */
export const porUrgencia = (campo) => (a, b) =>
  encerrado(a) - encerrado(b) ||
  (encerrado(a) ? b.id - a.id : PESO[a.dados[campo]] - PESO[b.dados[campo]] || (a.prazo || '9').localeCompare(b.prazo || '9') || b.id - a.id)

export function Reclamacoes() {
  return (
    <TelaDeRegistros id="reclamacoes-e-sugestoes" cartoes={TIPOS} filtros={['tipo', 'prioridade', 'canal']}>
      {(ctx) => (
        <Grade registros={ctx.visiveis.toSorted(porUrgencia('prioridade'))}>
          {(r) => {
            const tipo = opcaoDe(r, 'tipo')
            const prioridade = opcaoDe(r, 'prioridade')
            return (
              <Cartao
                registro={r}
                ctx={ctx}
                rotuloDoPrazo="Responder até"
                selos={
                  <>
                    <Selo tom={tipo.tom}>{tipo.rotulo}</Selo>
                    {r.dados.tipo !== 'elogio' && <Selo tom={prioridade.tom}>Prioridade {prioridade.rotulo.toLowerCase()}</Selo>}
                  </>
                }
                meta={<span>Recebida em {dataBR(r.dados.recebidaEm)}</span>}
              >
                <p className="cartaoq__texto exc-curto">{r.dados.descricao}</p>
              </Cartao>
            )
          }}
        </Grade>
      )}
    </TelaDeRegistros>
  )
}
