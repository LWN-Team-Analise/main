import { useCallback, useEffect, useRef, useState } from 'react'
import { gravarFormulario } from '@/services/formulariosService'

/* ============================================================
   O formulario grava sozinho, como no Forms: um segundo depois da ultima
   tecla, ao sair da tela, no Ctrl+S e antes de enviar.

   As gravacoes andam em fila, uma de cada vez, e cada uma leva o
   atualizadoEm que a anterior devolveu — e assim que o servidor percebe que
   outra pessoa mexeu no meio (estado 'conflito').
   ============================================================ */

const ESPERA = 900
const TENTA_DE_NOVO = 8000

/* a imagem que ja esta gravada vai como `true`: sem isso, cada tecla
   mandaria todas as fotos de volta */
function semAsFotosGravadas(doc, salvo) {
  const antes = new Map(salvo.perguntas.map((p) => [p.id, p.imagem]))
  return {
    ...doc,
    imagem: doc.imagem && doc.imagem === salvo.imagem ? true : doc.imagem,
    perguntas: doc.perguntas.map((p) => (p.imagem && p.imagem === antes.get(p.id) ? { ...p, imagem: true } : p)),
  }
}

/** { estado: 'salvo' | 'mudou' | 'gravando' | 'semRede' | 'erro' | 'conflito', erro, gravar } */
export default function useGravacao(id, doc, atualizadoEm) {
  const salvo = useRef({ doc, base: atualizadoEm })
  const atual = useRef(doc)
  const fila = useRef(Promise.resolve())
  const [estado, setEstado] = useState('salvo')
  const [erro, setErro] = useState('')

  useEffect(() => {
    atual.current = doc
  }, [doc])

  const gravar = useCallback(() => {
    const vez = fila.current.then(async () => {
      const alvo = atual.current
      if (alvo === salvo.current.doc) return setEstado('salvo')
      setEstado('gravando')
      try {
        const base = await gravarFormulario(id, salvo.current.base, semAsFotosGravadas(alvo, salvo.current.doc))
        salvo.current = { doc: alvo, base }
        setErro('')
        return setEstado(atual.current === alvo ? 'salvo' : 'mudou')
      } catch (e) {
        setErro(e.message)
        setEstado(e.conflito ? 'conflito' : e.name === 'SemServidor' ? 'semRede' : 'erro')
        throw e
      }
    })
    fila.current = vez.catch(() => {})
    return vez
  }, [id])

  useEffect(() => {
    if (doc === salvo.current.doc) {
      /* o desfazer voltou ao que ja esta gravado */
      setEstado((e) => (e === 'mudou' ? 'salvo' : e))
      return undefined
    }
    setEstado((e) => (e === 'conflito' ? e : 'mudou'))
    const espera = setTimeout(() => gravar().catch(() => {}), ESPERA)
    return () => clearTimeout(espera)
  }, [doc, gravar])

  /* caiu a rede: tenta de novo ate conseguir */
  useEffect(() => {
    if (estado !== 'semRede') return undefined
    const tentativas = setInterval(() => gravar().catch(() => {}), TENTA_DE_NOVO)
    return () => clearInterval(tentativas)
  }, [estado, gravar])

  useEffect(() => {
    const segurar = (evento) => {
      if (atual.current !== salvo.current.doc) evento.preventDefault()
    }
    window.addEventListener('beforeunload', segurar)
    return () => {
      window.removeEventListener('beforeunload', segurar)
      /* mudou de tela antes de gravar */
      if (atual.current !== salvo.current.doc) gravar().catch(() => {})
    }
  }, [gravar])

  return { estado, erro, gravar }
}
