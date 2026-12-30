import React from 'react'
import ReactDOM from 'react-dom/client'
/* os estilos entram ANTES do App: a base primeiro (assim o CSS de cada
   componente ajusta o que vem de global/comum), e depois os das telas */
import './estilos'
import App from './App'
import { ligarExemplos } from './utils/exemplos'
import { trocarTokenAntigo } from './services/api'
import { noApp } from './services/semInternet'
import { ouvirErrosDaTela } from './services/errosDaTela'

/* o que quebrar numa tela chega a quem cuida do site */
ouvirErrosDaTela()

/* os exemplos dos campos: sorteados cada vez que um pop-up abre */
ligarExemplos()

/* o service worker cuida das notificacoes no celular (public/core/sw.js);
   registrar cedo deixa ele pronto para quando a pessoa ligar os avisos.
   Dentro do app do celular ele tambem guarda o site no aparelho, para
   abrir sem internet: a cada abertura com internet, a pagina pede que ele
   confira se a versao guardada e a de agora */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(noApp ? '/core/sw.js?app=1' : '/core/sw.js', { scope: '/core/' })
      .then(() => {
        if (!noApp || navigator.onLine === false) return
        navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ tipo: 'guardar-telas' }))
      })
      .catch(() => {})
  })
}

/* a tela so monta depois: a primeira carga ja sai com o cookie */
trocarTokenAntigo().finally(() => {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  )
})
