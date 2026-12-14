import React from 'react'
import ReactDOM from 'react-dom/client'
import '../styles/tokens.css'
import Pesquisa from './Pesquisa'
import { enderecoNovo, noEnderecoAntigo } from '../utils/novoEndereco'

/* /core/pesquisa/<token>: o token e o ultimo pedaco do endereco */
const token = window.location.pathname.split('/').filter(Boolean).pop() ?? ''

/* o cliente que abre o link antigo vai direto ao mesmo formulario no
   endereco novo (o Atmosfera mudou para o NAS): sem aviso, que para ele
   o endereco nao importa — so a resposta precisa cair no banco certo */
if (noEnderecoAntigo()) {
  window.location.replace(enderecoNovo())
} else {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <Pesquisa token={token} />
    </React.StrictMode>,
  )
}
