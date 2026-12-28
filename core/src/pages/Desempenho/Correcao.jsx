import { Check, X } from 'lucide-react'
import { notaBR, opcoesDe, respondida, tomDaNota } from '@/domain/desempenho'

/** A prova corrigida: a nota e, em cada pergunta, o que a pessoa marcou e o certo. */
export default function Correcao({ correcao: c, vazio = 'Você não respondeu' }) {
  return (
    <>
      <section className="dcaixa prova__nota quadro-tom" data-tom={tomDaNota(c.nota)}>
        <strong>{notaBR(c.nota)}</strong>
        <div>
          <span>
            {c.acertos} de {c.total} {c.total === 1 ? 'pergunta certa' : 'perguntas certas'}
          </span>
          {c.porTempo && <small>O tempo acabou e a avaliação foi enviada sozinha.</small>}
        </div>
      </section>
      {c.perguntas.map((p, n) => (
        <section key={p.id} className="dcaixa prova__corrigida quadro-tom" data-tom={p.acertou ? 'verde' : 'vermelho'}>
          <div className="prova__pergunta">
            <span className="prova__sinal" role="img" aria-label={p.acertou ? 'Certa' : 'Errada'}>
              {p.acertou ? <Check size={15} strokeWidth={3} aria-hidden="true" /> : <X size={15} strokeWidth={3} aria-hidden="true" />}
            </span>
            <strong>
              {n + 1}. {p.titulo}
            </strong>
          </div>
          {p.tipo === 'curta' ? (
            <p className="cartaoq__texto">
              Resposta: {respondida(p.marcada) ? p.marcada : vazio.toLowerCase()}
              {!p.acertou && `\nCerto: ${p.aceitas.join(' ou ')}`}
            </p>
          ) : (
            <ul className="prova__opcoes">
              {opcoesDe(p).map((o) => {
                const certa = p.certas.includes(o.id)
                const marcada = p.marcada.includes(o.id)
                return (
                  <li key={o.id} className="quadro-tom" data-tom={certa ? 'verde' : marcada ? 'vermelho' : 'cinza'} data-destaque={certa || marcada || undefined}>
                    <span>{o.texto}</span>
                    {(certa || marcada) && <small>{certa ? (marcada ? 'Marcada, certa' : 'Resposta certa') : 'Marcada, errada'}</small>}
                  </li>
                )
              })}
            </ul>
          )}
          {p.tipo !== 'curta' && !respondida(p.marcada) && <p className="quadro-form__aviso">{vazio}.</p>}
          {p.explicacao && <p className="quadro-form__aviso">{p.explicacao}</p>}
        </section>
      ))}
    </>
  )
}
