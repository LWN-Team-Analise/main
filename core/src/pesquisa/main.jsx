import React from 'react'
import ReactDOM from 'react-dom/client'
import '../styles/tokens.css'
import Pesquisa from './Pesquisa'

/* /core/pesquisa/<token>: o token e o ultimo pedaco do endereco */
const token = window.location.pathname.split('/').filter(Boolean).pop() ?? ''

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Pesquisa token={token} />
  </React.StrictMode>,
)
