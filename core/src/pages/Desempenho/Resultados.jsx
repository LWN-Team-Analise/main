import { useCallback, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import Avatar from '@/components/Avatar/Avatar'
import Confirma from '@/components/Confirma/Confirma'
import Modal from '@/components/Modal/Modal'
import { Erro, Selo, Tela, useCarregar, useEnvio } from '@/components/Quadro/Quadro'
import { useDados } from '@/context/DadosContext'
import { notaBR, tomDaNota } from '@/domain/desempenho'
import { carregarResultados, liberarDeNovo } from '@/services/desempenhoService'
import Correcao from './Correcao'
import './Desempenho.css'

/* ============================================================
   OS RESULTADOS (/app/excelencia/avaliacao-de-desempenho/:id/resultados).
   Atualizacao 93. Quem fez e a nota, quem falta, e quanto a equipe acertou
   em cada pergunta (o que pede reforço).
   ============================================================ */
export default function Resultados() {
  const { id } = useParams()
  const { pessoaPorId } = useDados()
  const carregar = useCallback(() => carregarResultados(id), [id])
  const { dados, erro, ler } = useCarregar(carregar)
  const [vendo, setVendo] = useState(null)
  const [liberando, setLiberando] = useState(null)
  const acao = useEnvio()
  const feitas = (dados?.pessoas ?? []).filter((p) => p.correcao)
  const media = feitas.length ? feitas.reduce((s, p) => s + p.correcao.nota, 0) / feitas.length : null

  return (
    <Tela titulo={dados?.prova.titulo ?? 'Resultados'} lead="Resultados da avaliação" dados={dados} erro={erro}>
      <Link className="dvoltar" to="/app/excelencia/avaliacao-de-desempenho">
        <ChevronLeft size={16} aria-hidden="true" />
        Avaliações
      </Link>
      {dados && (
        <>
          <dl className="prova__numeros">
            <div>
              <dt>Responderam</dt>
              <dd>{feitas.length}</dd>
            </div>
            <div>
              <dt>Faltam</dt>
              <dd>{dados.faltam.length + dados.pessoas.length - feitas.length}</dd>
            </div>
            <div>
              <dt>Média</dt>
              <dd>{media === null ? '-' : notaBR(media)}</dd>
            </div>
          </dl>
          <Erro>{acao.erro}</Erro>
          <section className="dcaixa">
            <h2>Colaboradores</h2>
            {dados.pessoas.length + dados.faltam.length === 0 ? (
              <p className="dvazio">Ninguém respondeu.</p>
            ) : (
              <ul className="prova__pessoas">
                {[...dados.pessoas, ...dados.faltam].map((p) => (
                  <li key={p.id}>
                    <Avatar nome={p.nome} foto={pessoaPorId(p.id)?.foto ?? null} tamanho={34} />
                    <div className="prova__quem">
                      <strong>{p.nome}</strong>
                      <small>
                        {[
                          p.setor,
                          p.minutos && `${p.minutos} min`,
                          p.correcao && `${p.correcao.acertos} de ${p.correcao.total} certas`,
                          p.saidas > 0 && `saiu da tela ${p.saidas} ${p.saidas === 1 ? 'vez' : 'vezes'}`,
                          p.correcao?.porTempo && 'acabou o tempo',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </div>
                    {p.correcao ? (
                      <Selo tom={tomDaNota(p.correcao.nota)}>{notaBR(p.correcao.nota)}</Selo>
                    ) : (
                      <Selo tom={p.iniciadaEm ? 'azul' : 'laranja'}>{p.iniciadaEm ? 'Respondendo' : 'Falta responder'}</Selo>
                    )}
                    {p.correcao && (
                      <button type="button" className="dlink" onClick={() => setVendo(p)}>
                        Ver respostas
                      </button>
                    )}
                    {p.iniciadaEm && (
                      <button type="button" className="dlink" onClick={() => setLiberando(p)}>
                        Liberar de novo
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {feitas.length > 0 && (
            <section className="dcaixa">
              <h2>Acertos por pergunta</h2>
              <ol className="prova__acertos">
                {dados.porPergunta.map((p, n) => (
                  <li key={p.id} className="quadro-tom" data-tom={tomDaNota(p.pct / 10)}>
                    <span>
                      {n + 1}. {p.titulo}
                    </span>
                    <b>{p.pct}%</b>
                    <div className="qbarra" aria-hidden="true">
                      <span style={{ width: `${p.pct}%` }} />
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </>
      )}
      {vendo && (
        <Modal aberto aoFechar={() => setVendo(null)} titulo={vendo.nome} subtitulo={dados.prova.titulo} largura={680}>
          <div className="quadro-form">
            <Correcao correcao={vendo.correcao} vazio="Não respondeu" />
          </div>
        </Modal>
      )}
      <Confirma
        aberto={Boolean(liberando)}
        titulo="Liberar de novo"
        mensagem={`As respostas e a nota de ${liberando?.nome} são apagadas. ${dados?.prova.situacao === 'publicada' ? 'A pessoa recebe o aviso para responder outra vez.' : 'Como a avaliação está encerrada, ela só responde se você publicar de novo.'}`}
        rotuloConfirmar="Apagar e liberar"
        aoConfirmar={() =>
          acao.enviar(async () => {
            await liberarDeNovo(id, liberando.id)
            await ler()
          })
        }
        aoFechar={() => setLiberando(null)}
      />
    </Tela>
  )
}
