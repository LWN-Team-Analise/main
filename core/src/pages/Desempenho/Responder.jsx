import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ChevronLeft, Clock } from 'lucide-react'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import { CampoTexto } from '@/components/Campo/Campo'
import { Erro, Tela, useCarregar, useEnvio } from '@/components/Quadro/Quadro'
import { pedirNovidades } from '@/components/AppShell/novidades'
import { LIMITES_PROVA, opcoesDe, respondida } from '@/domain/desempenho'
import { carregarMinha, enviarProva, guardarRespostas, iniciarProva } from '@/services/desempenhoService'
import Correcao from './Correcao'
import './Desempenho.css'

/* ============================================================
   RESPONDER A AVALIACAO (/app/minhas-avaliacoes/:id). Atualizacao 93.

   Antes de comecar, as regras; comecou, as perguntas e o cronometro; enviou,
   a nota com os erros e os acertos. As perguntas so vem do servidor no
   "Começar", sem o gabarito.

   Durante a prova: nao da para selecionar, copiar, arrastar, imprimir nem
   abrir o menu do botao direito; o texto some quando a janela perde o foco, e
   cada saida e contada para a supervisora. Nada disso impede uma foto da
   tela com outro aparelho.
   ============================================================ */
export default function Responder() {
  const { id } = useParams()
  return <Avaliacao key={id} id={id} />
}

function Avaliacao({ id }) {
  const [prova, setProva] = useState(null)
  const [correcao, setCorrecao] = useState(null)
  const ler = useCallback(() => carregarMinha(id), [id])
  const { dados, erro } = useCarregar(ler)
  const comecar = useEnvio()
  const feita = correcao ?? dados?.correcao

  const voltar = (
    <Link className="dvoltar" to="/app/minhas-avaliacoes">
      <ChevronLeft size={16} aria-hidden="true" />
      Minhas avaliações
    </Link>
  )
  if (feita) {
    return (
      <Tela titulo={dados.avaliacao.titulo} lead="Resultado da sua avaliação" estreita>
        {voltar}
        <Correcao correcao={feita} />
      </Tela>
    )
  }
  if (prova) return <Prova id={id} prova={prova} aoTerminar={setCorrecao} />

  const a = dados?.avaliacao
  return (
    <Tela titulo={a?.titulo ?? 'Avaliação'} lead="Leia antes de começar" estreita dados={dados} erro={erro}>
      {voltar}
      {a && (
        <section className="dcaixa">
          {a.descricao && <p className="qcartao__texto">{a.descricao}</p>}
          <ul className="prova__regras">
            <li>
              {a.perguntas} pergunta{a.perguntas === 1 ? '' : 's'}
              {a.tempoMin ? `, com ${a.tempoMin} minuto${a.tempoMin === 1 ? '' : 's'} para responder tudo` : ', sem limite de tempo'}.
            </li>
            {a.tempoMin && <li>O tempo não para se você fechar a página. Quando acabar, vale o que estiver marcado.</li>}
            <li>Você só pode enviar uma vez. A nota aparece na hora, com os erros e os acertos.</li>
            <li>Os textos não podem ser copiados. A supervisora vê quantas vezes você saiu desta tela.</li>
          </ul>
          <Erro>{comecar.erro}</Erro>
          <footer className="quadro-form__rodape">
            <Button
              loading={comecar.enviando}
              onClick={() =>
                comecar.enviar(async () => {
                  const nova = await iniciarProva(id)
                  setProva({ ...nova, fim: nova.restanteSeg === null ? null : Date.now() + nova.restanteSeg * 1000 })
                })
              }
            >
              {a.comecou ? 'Continuar' : 'Começar'}
            </Button>
          </footer>
        </section>
      )}
    </Tela>
  )
}

const relogio = (seg) => `${String(Math.floor(seg / 60)).padStart(2, '0')}:${String(seg % 60).padStart(2, '0')}`
const impedir = (e) => e.preventDefault()

function Prova({ id, prova, aoTerminar }) {
  const [respostas, setRespostas] = useState(prova.respostas)
  const [restante, setRestante] = useState(prova.restanteSeg)
  const [escondida, setEscondida] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const { enviando, erro, enviar } = useEnvio()
  /* o que os relogios e os eventos leem sem se refazer */
  const agora = useRef(respostas)
  agora.current = respostas
  const saidas = useRef(prova.saidas)
  const enviada = useRef(false)

  const terminar = useCallback(async () => {
    if (enviada.current) return
    enviada.current = true
    const ok = await enviar(async () => {
      aoTerminar(await enviarProva(id, { respostas: agora.current, saidas: saidas.current }))
      pedirNovidades()
      /* a nota fica no alto */
      window.scrollTo({ top: 0 })
    })
    if (!ok) enviada.current = false
  }, [id, enviar, aoTerminar])

  /* o cronometro conta pelo fim, e nao por tique: aba em segundo plano atrasa os tiques */
  useEffect(() => {
    if (prova.fim === null) return undefined
    let proxima = 0
    const tique = () => {
      const falta = Math.max(0, Math.ceil((prova.fim - Date.now()) / 1000))
      setRestante(falta)
      /* sem internet na hora: tenta de novo a cada 5 segundos */
      if (falta === 0 && Date.now() >= proxima) {
        proxima = Date.now() + 5000
        terminar()
      }
    }
    tique()
    const t = setInterval(tique, 500)
    return () => clearInterval(t)
  }, [prova.fim, terminar])

  /* guarda no caminho: fechou a aba ou caiu a internet, o marcado nao se perde */
  useEffect(() => {
    if (respostas === prova.respostas) return undefined
    const t = setTimeout(() => {
      if (!enviada.current) guardarRespostas(id, { respostas, saidas: saidas.current }).catch(() => {})
    }, 600)
    return () => clearTimeout(t)
  }, [id, respostas, prova.respostas])

  useEffect(() => {
    let fora = false
    const saiu = () => {
      if (fora || enviada.current) return
      fora = true
      saidas.current += 1
      setEscondida(true)
      guardarRespostas(id, { respostas: agora.current, saidas: saidas.current }).catch(() => {})
    }
    const voltou = () => {
      fora = false
      setEscondida(false)
    }
    const visibilidade = () => (document.hidden ? saiu() : voltou())
    const teclas = (e) => {
      if ((e.ctrlKey || e.metaKey) && ['c', 'x', 'a', 'p', 's', 'u'].includes(e.key.toLowerCase())) e.preventDefault()
    }
    const bloqueados = ['copy', 'cut', 'contextmenu', 'dragstart']
    bloqueados.forEach((nome) => document.addEventListener(nome, impedir, true))
    document.addEventListener('keydown', teclas, true)
    document.addEventListener('visibilitychange', visibilidade)
    window.addEventListener('blur', saiu)
    window.addEventListener('focus', voltou)
    return () => {
      bloqueados.forEach((nome) => document.removeEventListener(nome, impedir, true))
      document.removeEventListener('keydown', teclas, true)
      document.removeEventListener('visibilitychange', visibilidade)
      window.removeEventListener('blur', saiu)
      window.removeEventListener('focus', voltou)
    }
  }, [id])

  const responder = (p, valor) => setRespostas((r) => ({ ...r, [p.id]: valor }))
  const feitas = prova.perguntas.filter((p) => respondida(respostas[p.id])).length
  const faltam = prova.perguntas.length - feitas

  return (
    <Tela titulo={prova.titulo} lead={`${feitas} de ${prova.perguntas.length} respondidas`} estreita>
      {restante !== null && (
        <div className="prova__relogio" data-acabando={restante <= 60 || undefined} role="timer" aria-label="Tempo restante">
          <Clock size={18} aria-hidden="true" />
          {relogio(restante)}
        </div>
      )}
      <div className="prova__folha" data-escondida={escondida || undefined}>
        {prova.perguntas.map((p, n) => (
          <fieldset key={p.id} className="dcaixa prova__campo" disabled={enviando}>
            <legend className="sr-only">Pergunta {n + 1}</legend>
            <strong className="prova__enunciado">
              {n + 1}. {p.titulo}
            </strong>
            {p.tipo === 'curta' ? (
              <CampoTexto
                aria-label={`Resposta da pergunta ${n + 1}`}
                placeholder="Escreva a resposta"
                value={respostas[p.id] ?? ''}
                maxLength={LIMITES_PROVA.texto}
                autoComplete="off"
                onPaste={impedir}
                onDrop={impedir}
                onChange={(e) => responder(p, e.target.value)}
              />
            ) : (
              <>
                {p.tipo === 'multipla' && <span className="quadro-form__aviso">Pode ter mais de uma certa.</span>}
                <ul className="prova__opcoes">
                  {opcoesDe(p).map((o) => {
                    const marcadas = respostas[p.id] ?? []
                    const marcada = marcadas.includes(o.id)
                    const varias = p.tipo === 'multipla'
                    return (
                      <li key={o.id} data-marcada={marcada || undefined}>
                        <label>
                          <input
                            type={varias ? 'checkbox' : 'radio'}
                            name={`resposta-${p.id}`}
                            checked={marcada}
                            onChange={() => responder(p, varias ? (marcada ? marcadas.filter((x) => x !== o.id) : [...marcadas, o.id]) : [o.id])}
                          />
                          <span>{o.texto}</span>
                        </label>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
          </fieldset>
        ))}
      </div>
      {escondida && <p className="prova__fora">Volte para esta janela para continuar.</p>}
      <Erro>{erro}</Erro>
      <footer className="quadro-form__rodape">
        <Button loading={enviando} onClick={() => setConfirmando(true)}>
          Enviar avaliação
        </Button>
      </footer>
      <Confirma
        aberto={confirmando && !enviando}
        tom="acao"
        titulo="Enviar a avaliação"
        mensagem={faltam ? `Ainda ${faltam === 1 ? 'falta 1 pergunta' : `faltam ${faltam} perguntas`}. Em branco conta como errada.` : 'Depois de enviar, não dá para mudar as respostas.'}
        rotuloConfirmar="Enviar"
        aoConfirmar={terminar}
        aoFechar={() => setConfirmando(false)}
      />
    </Tela>
  )
}
