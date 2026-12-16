import { useEffect, useState } from 'react'
import FormularioDoCliente from './FormularioDoCliente'
import PesquisaEquipe from './PesquisaEquipe'
import { chamar } from './api'
import './pagina.css'

/* ============================================================
   O formulario que o cliente abre pelo link (atualizacao 67)

   /core/pesquisa/<token> — sem login. A pagina busca o cabecalho em
   GET /api/pesquisa/<token> e manda as respostas no POST do mesmo
   endereco (server/routes/pesquisa.js). As perguntas e a conferencia
   sao as de domain/formularios.js, as mesmas que a API usa. O link de um
   formulario montado no site, da equipe (atualizacao 75) ou do cliente
   (atualizacao 80), abre a PesquisaEquipe.
   ============================================================ */

export default function Pesquisa({ token }) {
  const [cabecalho, setCabecalho] = useState(null)
  const [falha, setFalha] = useState('')

  useEffect(() => {
    let vivo = true
    chamar(token)
      .then((dados) => {
        if (!vivo) return
        setCabecalho(dados)
        document.title = `${dados.titulo} — LWN Team Análise`
      })
      .catch((e) => vivo && setFalha(e.message))
    return () => {
      vivo = false
    }
  }, [token])

  if (cabecalho?.tipo === 'equipe') return <PesquisaEquipe token={token} dados={cabecalho} />

  return (
    <main className="pq">
      {/* a chave: com o cabecalho na mao, o formulario comeca do zero */}
      <FormularioDoCliente
        key={cabecalho?.tipo ?? 'espera'}
        cabecalho={cabecalho}
        falha={falha}
        aoEnviar={async (respostas) => {
          await chamar(token, respostas)
          window.scrollTo({ top: 0, behavior: 'smooth' })
        }}
      />
    </main>
  )
}
