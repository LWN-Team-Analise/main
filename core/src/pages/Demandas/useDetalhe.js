import { useCallback, useEffect, useRef, useState } from 'react'
import { carregarDemanda } from '@/services/demandasService'

/* de quanto em quanto tempo a tela aberta procura novidade */
const INTERVALO = 15000

/**
 * O detalhe de uma demanda, `{ dados, guardar, erro, setErro }`. Le ao abrir e
 * de novo sozinho (a cada 15s com a tela a vista, e ao voltar para ela): a
 * mensagem do outro lado aparece sem recarregar, como num chat.
 *
 * `guardar` recebe o detalhe que cada acao devolve. A leitura que comecou
 * antes dele e descartada, senao ela traria de volta o que acabou de mudar.
 */
export default function useDetalhe(id, como) {
  const [dados, setDados] = useState(null)
  const [erro, setErro] = useState('')
  const vez = useRef(0)
  const texto = useRef('')

  const guardar = useCallback((novo) => {
    vez.current += 1
    texto.current = JSON.stringify(novo)
    setDados(novo)
  }, [])

  useEffect(() => {
    let vale = true
    setDados(null)
    setErro('')
    texto.current = ''

    const ler = async (primeira) => {
      const desta = vez.current
      try {
        const novo = await carregarDemanda(id, como)
        /* nada mudou: a tela nem se redesenha */
        if (!vale || desta !== vez.current || JSON.stringify(novo) === texto.current) return
        guardar(novo)
      } catch (falha) {
        /* sem rede no meio do caminho: fica o que esta na tela */
        if (vale && primeira) setErro(falha.message)
      }
    }
    const deNovo = () => document.visibilityState === 'visible' && ler(false)

    ler(true)
    const relogio = setInterval(deNovo, INTERVALO)
    document.addEventListener('visibilitychange', deNovo)
    return () => {
      vale = false
      clearInterval(relogio)
      document.removeEventListener('visibilitychange', deNovo)
    }
  }, [id, como, guardar])

  return { dados, guardar, erro, setErro }
}
