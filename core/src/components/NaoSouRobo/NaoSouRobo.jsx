import { useEffect, useRef } from 'react'

/**
 * O "NAO SOU UM ROBO" DO GOOGLE (reCAPTCHA v2): a caixinha que, quando
 * desconfia, abre as imagens para selecionar. Serve o rastreio publico e a
 * tela de entrada; o servidor confere o token no Google (server/recaptcha.js).
 *
 * `chave` e a chave publica que o servidor manda. `aoMudar(token | null)`
 * avisa quando marca, vence ou da erro. `controle.current.limpar()` desmarca:
 * cada token vale uma conferencia so. `escuro` usa o tema escuro do Google.
 */

let carregando = null

/** Carrega o script do reCAPTCHA uma vez so e devolve o grecaptcha. */
function carregarRecaptcha() {
  if (window.grecaptcha?.render) return Promise.resolve(window.grecaptcha)
  if (!carregando) {
    carregando = new Promise((pronto, falhou) => {
      window.__atmosferaRecaptcha = () => pronto(window.grecaptcha)
      const script = document.createElement('script')
      script.src = 'https://www.google.com/recaptcha/api.js?onload=__atmosferaRecaptcha&render=explicit&hl=pt-BR'
      script.async = true
      script.defer = true
      script.onerror = () => {
        carregando = null
        script.remove()
        falhou(new Error('Não foi possível carregar o "Não sou um robô". Confira a internet e recarregue a página.'))
      }
      document.head.appendChild(script)
    })
  }
  return carregando
}

export default function NaoSouRobo({ chave, aoMudar, aoFalhar, controle, escuro = false, className = '' }) {
  const lugar = useRef(null)
  const avisos = useRef({ aoMudar, aoFalhar })
  avisos.current = { aoMudar, aoFalhar }

  useEffect(() => {
    let vivo = true
    carregarRecaptcha()
      .then((g) => {
        if (!vivo || !lugar.current) return
        const id = g.render(lugar.current, {
          sitekey: chave,
          theme: escuro ? 'dark' : 'light',
          callback: (token) => avisos.current.aoMudar?.(token),
          'expired-callback': () => avisos.current.aoMudar?.(null),
          'error-callback': () => avisos.current.aoMudar?.(null),
        })
        if (controle) controle.current = { limpar: () => g.reset(id) }
      })
      .catch((falha) => avisos.current.aoFalhar?.(falha.message))
    return () => {
      vivo = false
      if (controle) controle.current = null
    }
  }, [chave, controle, escuro])

  return <div className={`naosourobo ${className}`.trim()} ref={lugar} />
}
