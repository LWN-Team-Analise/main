import { useCallback, useState } from 'react'

/**
 * Um estado com desfazer e refazer.
 *
 *   const { valor, mudar, desfazer, refazer, podeDesfazer, podeRefazer, trocar } = useHistorico(inicial)
 *
 * `mudar(novo, marca)`: o novo valor, ou uma funcao do atual (devolver o
 * mesmo nao conta como mudanca). Com a mesma `marca` em sequencia — as
 * teclas num campo — as mudancas viram um passo so do desfazer.
 * `trocar(valor)` poe outro no lugar e esquece o historico.
 */
const PASSOS = 150
const JUNTA_EM_MS = 1200

const novo = (valor) => ({ antes: [], agora: valor, depois: [], marca: null, em: 0 })

export default function useHistorico(inicial) {
  const [h, setH] = useState(() => novo(inicial))

  const mudar = useCallback((proximo, marca = null) => {
    const em = Date.now()
    setH((atual) => {
      const agora = typeof proximo === 'function' ? proximo(atual.agora) : proximo
      if (agora === atual.agora) return atual
      const junta = marca !== null && marca === atual.marca && em - atual.em < JUNTA_EM_MS
      return { antes: junta ? atual.antes : [...atual.antes, atual.agora].slice(-PASSOS), agora, depois: [], marca, em }
    })
  }, [])

  const desfazer = useCallback(() => {
    setH((atual) =>
      atual.antes.length === 0
        ? atual
        : { antes: atual.antes.slice(0, -1), agora: atual.antes.at(-1), depois: [atual.agora, ...atual.depois], marca: null, em: 0 },
    )
  }, [])

  const refazer = useCallback(() => {
    setH((atual) =>
      atual.depois.length === 0
        ? atual
        : { antes: [...atual.antes, atual.agora], agora: atual.depois[0], depois: atual.depois.slice(1), marca: null, em: 0 },
    )
  }, [])

  const trocar = useCallback((valor) => setH(novo(valor)), [])

  return {
    valor: h.agora,
    mudar,
    desfazer,
    refazer,
    trocar,
    podeDesfazer: h.antes.length > 0,
    podeRefazer: h.depois.length > 0,
  }
}
