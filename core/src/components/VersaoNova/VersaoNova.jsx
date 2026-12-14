import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '@/context/AuthContext'
import { BASE } from '@/base'
import './VersaoNova.css'

/**
 * O AVISO DE VERSAO NOVA (14/12).
 *
 * A pagina aberta continua com o codigo de quando foi carregada: depois
 * de um merge no `main`, o NAS se atualiza sozinho (nas/LEIA-ME.md), mas
 * quem ja estava com o sistema aberto so via a novidade apertando F5 — e
 * achava que ela nao tinha chegado.
 *
 * Aqui a pagina confere, a cada 5 minutos e quando a pessoa volta para a
 * aba, qual codigo o servidor entrega agora (o /assets/core-*.js do
 * index.html, que muda de nome a cada versao). Mudou: aparece um balao
 * no alto, com "Recarregar". A TV (Painel TV) recarrega sozinha, porque
 * ninguem clica nela.
 *
 * No `npm run dev` nao ha o que comparar (o codigo nao tem nome com
 * hash), e o aviso fica desligado.
 */

const INTERVALO = 5 * 60 * 1000
/* voltar para a aba confere de novo, mas no maximo uma vez por minuto */
const MINIMO = 60 * 1000
const CODIGO = /\/assets\/core-[\w-]+\.js/

/** O codigo que esta pagina carregou, ou null (no dev). */
function codigoAberto() {
  const script = document.querySelector('script[type="module"][src*="/assets/core-"]')
  return CODIGO.exec(script?.getAttribute('src') ?? '')?.[0] ?? null
}

/** O codigo que o servidor entrega agora, ou null se nao deu para saber. */
async function codigoNoServidor() {
  try {
    const resposta = await fetch(`${BASE}/`, { cache: 'no-store', credentials: 'same-origin' })
    if (!resposta.ok) return null
    return CODIGO.exec(await resposta.text())?.[0] ?? null
  } catch {
    return null
  }
}

export default function VersaoNova() {
  const { user } = useAuth()
  const tv = Boolean(user?.painelTv)
  const [nova, setNova] = useState(null)
  const [fechada, setFechada] = useState(null)

  useEffect(() => {
    const aberto = codigoAberto()
    if (!aberto) return undefined
    let vivo = true
    let ultima = 0
    const conferir = async () => {
      if (Date.now() - ultima < MINIMO) return
      ultima = Date.now()
      const servidor = await codigoNoServidor()
      if (vivo && servidor && servidor !== aberto) setNova(servidor)
    }
    const voltou = () => {
      if (document.visibilityState === 'visible') conferir()
    }
    const relogio = setInterval(conferir, INTERVALO)
    document.addEventListener('visibilitychange', voltou)
    window.addEventListener('focus', voltou)
    return () => {
      vivo = false
      clearInterval(relogio)
      document.removeEventListener('visibilitychange', voltou)
      window.removeEventListener('focus', voltou)
    }
  }, [])

  /* a TV nao tem quem clique: recarrega sozinha */
  useEffect(() => {
    if (nova && tv) window.location.reload()
  }, [nova, tv])

  if (!nova || tv || fechada === nova) return null

  return createPortal(
    <div className="versaonova" role="status">
      <span className="versaonova__ponto" aria-hidden="true" />
      <span className="versaonova__texto">Saiu uma versão nova do Atmosfera.</span>
      <button type="button" className="versaonova__recarregar" onClick={() => window.location.reload()}>
        Recarregar
      </button>
      <button
        type="button"
        className="versaonova__fechar"
        onClick={() => setFechada(nova)}
        aria-label="Fechar o aviso (recarregar depois)"
        title="Recarregar depois"
      >
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
    </div>,
    document.body,
  )
}
