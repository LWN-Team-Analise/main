import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CalendarDays, Clock, ListChecks, Plus, UsersRound } from 'lucide-react'
import Confirma from '@/components/Confirma/Confirma'
import { Cartoes, Erro, Selo, Tela, useCarregar, useEnvio } from '@/components/Quadro/Quadro'
import { useAcoesDoMais } from '@/components/AppShell/acoesDoMais'
import { pedirNovidades } from '@/components/AppShell/novidades'
import { useDados } from '@/context/DadosContext'
import { notaBR, tomDaNota } from '@/domain/desempenho'
import { dataBR } from '@/utils/formato'
import { carregarProvas, excluirProva, fazerNaProva } from '@/services/desempenhoService'
import './Desempenho.css'

/* ============================================================
   AVALIACAO DE DESEMPENHO (/app/excelencia/avaliacao-de-desempenho), em
   Pessoas e Cultura. Atualizacao 93.

   A supervisora (`desempenho_editar`) monta a prova, publica e acompanha as
   notas. Quem so ve a tela enxerga os numeros, sem abrir o gabarito. Cada
   colaborador responde em Seu espaço > Minhas avaliações.
   ============================================================ */

const SITUACOES = [
  { id: 'rascunho', rotulo: 'Rascunhos', um: 'Rascunho', tom: 'cinza' },
  { id: 'publicada', rotulo: 'Publicadas', um: 'Publicada', tom: 'azul' },
  { id: 'encerrada', rotulo: 'Encerradas', um: 'Encerrada', tom: 'verde' },
]
const BASE = '/app/excelencia/avaliacao-de-desempenho'

/* o que cada botao que pede confirmacao diz */
const PERGUNTAS = {
  publicar: {
    tom: 'acao',
    titulo: 'Publicar a avaliação',
    mensagem: (p) => `"${p.titulo}" aparece para ${p.convidados} pessoa${p.convidados === 1 ? '' : 's'}, com aviso no sino. Depois que alguém começar, as perguntas não mudam mais.`,
    rotulo: 'Publicar',
  },
  encerrar: {
    titulo: 'Encerrar a avaliação',
    mensagem: () => 'Quem ainda não começou não consegue mais responder, e quem está no meio recebe a nota pelo que já marcou.',
    rotulo: 'Encerrar',
  },
  excluir: {
    titulo: 'Excluir a avaliação',
    mensagem: (p) => `"${p.titulo}" sai com as respostas e as notas de todos (${p.feitas}). Não dá para desfazer.`,
    rotulo: 'Excluir',
  },
}

export default function Desempenho() {
  const navigate = useNavigate()
  const { cargoPorChave } = useDados()
  const { dados, erro, ler } = useCarregar(carregarProvas)
  const [situacao, setSituacao] = useState('')
  const [pedido, setPedido] = useState(null) // { acao, prova }
  const acao = useEnvio()
  const editar = Boolean(dados?.pode.editar)
  const nova = () => navigate(`${BASE}/nova`)
  useAcoesDoMais([editar && { id: 'avaliacao', rotulo: 'Nova avaliação', aoClicar: nova }])

  const fazer = (qual, prova) =>
    acao.enviar(async () => {
      if (qual === 'excluir') await excluirProva(prova.id)
      else {
        const r = await fazerNaProva(prova.id, qual)
        if (qual === 'duplicar') return navigate(`${BASE}/${r.prova.id}`)
      }
      pedirNovidades()
      return ler()
    })
  const publico = (p) =>
    p.publico === 'todos'
      ? 'Toda a equipe'
      : p.publico === 'setores'
        ? p.setores.map((s) => cargoPorChave(s)?.nome ?? s).join(', ')
        : `${p.pessoas.length} pessoa${p.pessoas.length === 1 ? '' : 's'}`
  const visiveis = (dados?.provas ?? []).filter((p) => !situacao || p.situacao === situacao)

  return (
    <Tela
      titulo="Avaliação de Desempenho"
      lead="Pessoas e Cultura"
      dados={dados}
      erro={erro}
      acoes={
        editar && (
          <button type="button" className="acao acao--padrao" onClick={nova}>
            <Plus size={16} aria-hidden="true" />
            <span>Nova avaliação</span>
          </button>
        )
      }
    >
      {dados && (
        <>
          <Cartoes itens={SITUACOES.map((s) => ({ ...s, total: dados.provas.filter((p) => p.situacao === s.id).length }))} atual={situacao} aoEscolher={setSituacao} />
          <Erro>{acao.erro}</Erro>
          {visiveis.length === 0 ? (
            <p className="dvazio">{dados.provas.length ? 'Nenhuma avaliação nesta situação.' : 'Nenhuma avaliação criada ainda.'}</p>
          ) : (
            <ul className="quadro__lista">
              {visiveis.map((p) => {
                const s = SITUACOES.find((x) => x.id === p.situacao)
                return (
                  <li key={p.id}>
                    <article className="cartaoq">
                      <div className="cartaoq__topo">
                        <strong className="cartaoq__titulo">{p.titulo}</strong>
                        <Selo tom={s.tom}>{s.um}</Selo>
                      </div>
                      <div className="cartaoq__meta">
                        <span>
                          <ListChecks size={14} aria-hidden="true" />
                          {p.perguntas} pergunta{p.perguntas === 1 ? '' : 's'}
                        </span>
                        <span>
                          <Clock size={14} aria-hidden="true" />
                          {p.tempoMin ? `${p.tempoMin} min` : 'Sem cronômetro'}
                        </span>
                        <span>
                          <UsersRound size={14} aria-hidden="true" />
                          {publico(p)}
                        </span>
                        {p.prazo && (
                          <span>
                            <CalendarDays size={14} aria-hidden="true" />
                            Até {dataBR(p.prazo)}
                          </span>
                        )}
                        {p.situacao !== 'rascunho' && (
                          <span>
                            {p.feitas} de {p.convidados} responderam
                          </span>
                        )}
                        {p.media !== null && <Selo tom={tomDaNota(p.media)}>Média {notaBR(p.media)}</Selo>}
                      </div>
                      {editar && (
                        <div className="cartaoq__rodape">
                          {p.situacao === 'rascunho' ? (
                            <>
                              <Link className="acao acao--fraca" to={`${BASE}/${p.id}`}>
                                Editar
                              </Link>
                              <button type="button" className="acao acao--padrao" disabled={acao.enviando} onClick={() => setPedido({ acao: 'publicar', prova: p })}>
                                <span>Publicar</span>
                              </button>
                            </>
                          ) : (
                            <Link className="acao acao--fraca" to={`${BASE}/${p.id}/resultados`}>
                              Ver resultados
                            </Link>
                          )}
                          {p.situacao === 'publicada' && (
                            <>
                              {p.feitas === 0 && (
                                <button type="button" className="dlink" disabled={acao.enviando} onClick={() => fazer('rascunho', p)}>
                                  Voltar para rascunho
                                </button>
                              )}
                              <button type="button" className="dlink" onClick={() => setPedido({ acao: 'encerrar', prova: p })}>
                                Encerrar
                              </button>
                            </>
                          )}
                          <button type="button" className="dlink" disabled={acao.enviando} onClick={() => fazer('duplicar', p)}>
                            Duplicar
                          </button>
                          <button type="button" className="dlink" onClick={() => setPedido({ acao: 'excluir', prova: p })}>
                            Excluir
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
      )}
      <Confirma
        aberto={Boolean(pedido)}
        tom={PERGUNTAS[pedido?.acao]?.tom}
        titulo={PERGUNTAS[pedido?.acao]?.titulo}
        mensagem={pedido ? PERGUNTAS[pedido.acao].mensagem(pedido.prova) : ''}
        rotuloConfirmar={PERGUNTAS[pedido?.acao]?.rotulo}
        aoConfirmar={() => fazer(pedido.acao, pedido.prova)}
        aoFechar={() => setPedido(null)}
      />
    </Tela>
  )
}
