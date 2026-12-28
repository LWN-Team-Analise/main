import { Link } from 'react-router-dom'
import { CalendarDays, Clock, ListChecks } from 'lucide-react'
import { Selo, Tela, useCarregar } from '@/components/Quadro/Quadro'
import { notaBR, tomDaNota } from '@/domain/desempenho'
import { dataBR, dataHora } from '@/utils/formato'
import { carregarMinhas } from '@/services/desempenhoService'
import './Desempenho.css'

/* ============================================================
   MINHAS AVALIACOES (/app/minhas-avaliacoes), em Seu espaço. Atualizacao 93.
   As que faltam primeiro, com o "!" piscando (o mesmo do menu), e as feitas
   com a nota.
   ============================================================ */
export default function MinhasAvaliacoes() {
  const { dados, erro } = useCarregar(carregarMinhas)
  const lista = dados?.avaliacoes ?? []
  return (
    <Tela titulo="Minhas avaliações" lead="As avaliações para responder e as suas notas" estreita dados={dados} erro={erro}>
      {lista.length === 0 ? (
        <p className="dvazio">Nenhuma avaliação para você agora.</p>
      ) : (
        <ul className="quadro__lista">
          {lista.map((a) => (
            <li key={a.id}>
              <article className="cartaoq">
                <div className="cartaoq__topo">
                  <strong className="cartaoq__titulo">
                    {!a.feitaEm && (
                      <span className="prova__alerta" role="img" aria-label="Pendente">
                        !
                      </span>
                    )}
                    {a.titulo}
                  </strong>
                  {a.feitaEm ? <Selo tom={tomDaNota(a.nota)}>Nota {notaBR(a.nota)}</Selo> : <Selo tom="vermelho">{a.comecou ? 'Em andamento' : 'Para responder'}</Selo>}
                </div>
                {a.descricao && !a.feitaEm && <p className="cartaoq__texto">{a.descricao}</p>}
                <div className="cartaoq__meta">
                  <span>
                    <ListChecks size={14} aria-hidden="true" />
                    {a.feitaEm ? `${a.acertos} de ${a.perguntas} certas` : `${a.perguntas} pergunta${a.perguntas === 1 ? '' : 's'}`}
                  </span>
                  {a.tempoMin && !a.feitaEm && (
                    <span>
                      <Clock size={14} aria-hidden="true" />
                      {a.tempoMin} min
                    </span>
                  )}
                  {a.feitaEm ? (
                    <span>Feita em {dataHora(a.feitaEm)}</span>
                  ) : (
                    a.prazo && (
                      <span className="dprazo" data-situacao={a.prazo < dados.hoje ? 'vencido' : undefined}>
                        <CalendarDays size={14} aria-hidden="true" />
                        {a.prazo < dados.hoje ? 'Era até' : 'Até'} {dataBR(a.prazo)}
                      </span>
                    )
                  )}
                </div>
                <div className="cartaoq__rodape">
                  <Link className={`acao ${a.feitaEm ? 'acao--fraca' : 'acao--padrao'}`} to={`/app/minhas-avaliacoes/${a.id}`}>
                    <span>{a.feitaEm ? 'Ver erros e acertos' : a.comecou ? 'Continuar' : 'Responder'}</span>
                  </Link>
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
    </Tela>
  )
}
