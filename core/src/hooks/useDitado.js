import { useCallback, useEffect, useRef, useState } from 'react'

const Reconhecedor = typeof window === 'undefined' ? null : window.SpeechRecognition ?? window.webkitSpeechRecognition

const MOTIVOS = {
  'not-allowed': 'O microfone está bloqueado. Libere no cadeado ao lado do endereço do site e tente de novo.',
  'service-not-allowed': 'Este navegador não deixou usar a transcrição. Escreva a descrição.',
  'audio-capture': 'Nenhum microfone foi encontrado neste aparelho.',
  network: 'A transcrição precisa de internet. Tente de novo ou escreva.',
}

/**
 * Ditar em vez de escrever: a fala vira texto no proprio navegador (Chrome,
 * Edge e Safari). O site nao recebe nem guarda o audio — so o texto que a
 * pessoa revisar e enviar.
 *
 *   const ditado = useDitado((trecho) => ...)   // cada trecho pronto
 *   ditado.ouvindo, ditado.parcial, ditado.erro, ditado.alternar()
 */
export default function useDitado(aoFalar) {
  const [ouvindo, setOuvindo] = useState(false)
  const [parcial, setParcial] = useState('')
  const [erro, setErro] = useState('')
  const motor = useRef(null)
  const querOuvir = useRef(false)
  const entregar = useRef(aoFalar)
  useEffect(() => {
    entregar.current = aoFalar
  })

  const parar = useCallback(() => {
    querOuvir.current = false
    motor.current?.stop()
    setOuvindo(false)
    setParcial('')
  }, [])

  const comecar = useCallback(() => {
    if (!Reconhecedor) return
    setErro('')
    const r = new Reconhecedor()
    r.lang = 'pt-BR'
    r.continuous = true
    r.interimResults = true
    r.onresult = (evento) => {
      let meio = ''
      for (let i = evento.resultIndex; i < evento.results.length; i += 1) {
        const trecho = evento.results[i][0].transcript
        if (evento.results[i].isFinal) entregar.current?.(trecho.trim())
        else meio += trecho
      }
      setParcial(meio.trim())
    }
    r.onerror = (evento) => {
      /* o silencio so encerra a rodada: o onend comeca outra */
      if (evento.error === 'no-speech' || evento.error === 'aborted') return
      querOuvir.current = false
      setErro(MOTIVOS[evento.error] ?? 'Não foi possível transcrever. Tente de novo ou escreva.')
    }
    r.onend = () => {
      /* o navegador para sozinho depois de um tempo; a pessoa e quem para */
      if (querOuvir.current && motor.current === r) {
        try {
          r.start()
          return
        } catch {
          querOuvir.current = false
        }
      }
      if (motor.current === r) {
        setOuvindo(false)
        setParcial('')
      }
    }
    motor.current = r
    querOuvir.current = true
    try {
      r.start()
      setOuvindo(true)
    } catch {
      setErro('Não foi possível ligar o microfone.')
    }
  }, [])

  /* sair da tela desliga o microfone */
  useEffect(
    () => () => {
      querOuvir.current = false
      motor.current?.abort()
      motor.current = null
    },
    [],
  )

  return { disponivel: Boolean(Reconhecedor), ouvindo, parcial, erro, parar, alternar: () => (ouvindo ? parar() : comecar()) }
}
