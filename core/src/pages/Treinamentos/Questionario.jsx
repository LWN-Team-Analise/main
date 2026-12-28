import { useEffect, useState } from 'react'
import Button from '@/components/Button/Button'
import { Erro, useEnvio } from '@/components/Quadro/Quadro'
import { Questao } from '@/pages/Desempenho/Perguntas'
import Correcao from '@/pages/Desempenho/Correcao'
import { notaBR } from '@/domain/desempenho'
import { carregarQuestionario, enviarQuestionario } from '@/services/treinamentosService'

/**
 * O questionario de depois do video. Com a nota minima, o treinamento
 * conclui e a correcao inteira aparece; abaixo dela, a pessoa ve quais
 * errou (sem a resposta certa) e tenta de novo.
 */
export default function Questionario({ treinamento: t, aoProgresso }) {
  /* o que ja estava concluido ao abrir so mostra a nota */
  const [feito] = useState(Boolean(t.progresso?.concluidoEm))
  const [prova, setProva] = useState(null)
  const [erroAoLer, setErroAoLer] = useState('')
  const [respostas, setRespostas] = useState({})
  const [resultado, setResultado] = useState(null)
  const { enviando, erro, enviar } = useEnvio()

  useEffect(() => {
    if (feito) return
    carregarQuestionario(t.id)
      .then(setProva)
      .catch((e) => setErroAoLer(e.message))
  }, [t.id, feito])

  if (feito) {
    return t.progresso.nota === null ? null : (
      <p className="quadro-form__aviso">Sua nota no questionário: {notaBR(t.progresso.nota)}.</p>
    )
  }
  if (resultado?.aprovado) return <Correcao correcao={resultado} />
  if (!prova) return erroAoLer ? <Erro>{erroAoLer}</Erro> : <p className="tr__vazio">Carregando o questionário...</p>

  const mandar = () =>
    enviar(async () => {
      const r = await enviarQuestionario(t.id, respostas)
      setResultado(r)
      aoProgresso(r.progresso)
    })

  return (
    <section className="tr__questionario" aria-label="Questionário">
      <h3>Questionário</h3>
      <p className="tr__nota">
        Para concluir, tire {notaBR(prova.notaMinima)} ou mais. Você pode tentar de novo quantas vezes precisar.
      </p>
      {prova.perguntas.map((p, n) => (
        <Questao
          key={p.id}
          pergunta={p}
          n={n}
          valor={respostas[p.id]}
          aoMudar={(v) => setRespostas((r) => ({ ...r, [p.id]: v }))}
          desligada={enviando}
        >
          {resultado?.erradas.includes(p.id) && <span className="tr__errada">Resposta errada na última tentativa</span>}
        </Questao>
      ))}
      {resultado && (
        <p className="tr__erro" role="alert">
          Sua nota foi {notaBR(resultado.nota)}: {resultado.acertos} de {resultado.total} certas. Reveja as marcadas e envie de novo.
        </p>
      )}
      <Erro>{erro}</Erro>
      <div className="tr__link-acoes">
        <Button onClick={mandar} loading={enviando}>
          {resultado ? 'Enviar de novo' : 'Enviar respostas'}
        </Button>
      </div>
    </section>
  )
}
