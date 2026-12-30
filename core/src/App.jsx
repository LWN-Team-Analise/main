import { Suspense } from 'react'
import { BrowserRouter } from 'react-router-dom'
import { ThemeProvider } from '@/context/ThemeContext'
import { AuthProvider, useAuth } from '@/context/AuthContext'
import { DadosProvider } from '@/context/DadosContext'
import Barreira from '@/components/Barreira/Barreira'
import LiquidGlassDefs from '@/components/LiquidGlass/LiquidGlassDefs'
import NovoEndereco from '@/components/NovoEndereco/NovoEndereco'
import VersaoNova from '@/components/VersaoNova/VersaoNova'
import AvisoSemInternet from '@/components/SemInternet/AvisoSemInternet'
import AppRoutes from '@/routes/AppRoutes'
import usePresenca from '@/hooks/usePresenca'
import { BASE } from '@/base'

/** Avisa o servidor que esta aba esta aberta (a bolinha da tela de Usuarios). */
function Presenca() {
  const { isAuthenticated } = useAuth()
  usePresenca(isAuthenticated)
  return null
}

/**
 * Duas barreiras de proposito:
 *
 *  - a de dentro segura o erro de uma TELA. Os contextos continuam de
 *    pe, entao "Tentar de novo" costuma resolver sem recarregar nada.
 *  - a de fora e a rede de seguranca do resto (contexto, tema, rota).
 *
 * Sem elas, um componente que estoura leva a arvore inteira junto e a
 * tela fica branca — que era o que parecia o site ter caido.
 */
export default function App() {
  return (
    <Barreira>
      <ThemeProvider>
        {/* no endereco antigo (Vercel + Neon), o aviso que leva ao NAS */}
        <NovoEndereco />
        {/* o sistema mora em /customers dentro do site da LWN (src/base.js) */}
        <BrowserRouter basename={BASE}>
          <AuthProvider>
            <Presenca />
            {/* saiu versao nova no servidor: o balao do "Recarregar" */}
            <VersaoNova />
            {/* no app do celular: o selo "sem internet" e, quando ela volta, o
                aviso de tela cheia com o que foi feito sem ela */}
            <AvisoSemInternet />
            <DadosProvider>
              <LiquidGlassDefs />
              <Barreira>
                {/* fora das rotas: ao trocar de tela, a de agora continua na
                    frente ate a proxima chegar (routes/telas.js), sem piscar */}
                <Suspense fallback={null}>
                  <AppRoutes />
                </Suspense>
              </Barreira>
            </DadosProvider>
          </AuthProvider>
        </BrowserRouter>
      </ThemeProvider>
    </Barreira>
  )
}
