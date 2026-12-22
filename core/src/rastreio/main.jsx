import React from 'react'
import ReactDOM from 'react-dom/client'
import '../styles/tokens.css'
import Rastreio from './Rastreio'
import { enderecoNovo, noEnderecoAntigo } from '../utils/novoEndereco'

/* /core/rastreio ou /core/rastreio/<numero>: o numero, se vier, ja entra no campo */
const partes = window.location.pathname.split('/').filter(Boolean)
const numero = partes.at(-1) !== 'rastreio' ? decodeURIComponent(partes.at(-1) ?? '') : ''

/* o link antigo (antes do NAS) vai direto ao endereco novo */
if (noEnderecoAntigo()) {
  window.location.replace(enderecoNovo())
} else {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <Rastreio inicial={numero} />
    </React.StrictMode>,
  )
}
