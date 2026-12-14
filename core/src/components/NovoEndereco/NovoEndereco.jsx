import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import '@/components/Button/Button.css'
import { enderecoNovo, noEnderecoAntigo } from '@/utils/novoEndereco'
import './NovoEndereco.css'

/**
 * O AVISO DO NOVO ENDERECO.
 *
 * O Atmosfera passou a morar no NAS do escritorio, em
 * atmosfera.lwnengenharia.com.br (nas/LEIA-ME.md). O endereco antigo,
 * lwnengenharia.com.br/core, ainda abre o sistema da Vercel, que grava no
 * banco do Neon — e o que alguem fizesse ali nao chegaria ao NAS.
 *
 * Entao quem abre o endereco antigo (na tela de login ou ja dentro do
 * sistema) ve este aviso no meio da tela, sem como fechar, e e levado ao
 * mesmo ponto no endereco novo depois de alguns segundos (ou na hora,
 * pelo botao). La a pessoa entra de novo: o login de um endereco nao vale
 * no outro.
 *
 * Quais enderecos sao os antigos: utils/novoEndereco.js.
 */

const SEGUNDOS = 8

export default function NovoEndereco() {
  const [ativo] = useState(noEnderecoAntigo)
  const [faltam, setFaltam] = useState(SEGUNDOS)
  const botao = useRef(null)

  /* o resto da tela fica parado por baixo: sem rolar, sem foco, sem clique */
  useEffect(() => {
    if (!ativo) return undefined
    const raiz = document.getElementById('root')
    raiz?.setAttribute('inert', '')
    const rolagem = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    botao.current?.focus()
    const relogio = setInterval(() => setFaltam((s) => Math.max(0, s - 1)), 1000)
    return () => {
      clearInterval(relogio)
      raiz?.removeAttribute('inert')
      document.body.style.overflow = rolagem
    }
  }, [ativo])

  useEffect(() => {
    if (ativo && faltam === 0) window.location.replace(enderecoNovo())
  }, [ativo, faltam])

  if (!ativo) return null

  const destino = enderecoNovo()
  return createPortal(
    <div
      className="novoendereco"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="novoendereco-titulo"
      aria-describedby="novoendereco-texto"
    >
      <div className="novoendereco__caixa">
        <span className="novoendereco__selo">Novo endereço</span>
        <h2 id="novoendereco-titulo" className="novoendereco__titulo">
          O Atmosfera mudou de endereço
        </h2>
        <p id="novoendereco-texto" className="novoendereco__texto">
          A partir de agora, o sistema da LWN fica em:
        </p>
        <a className="novoendereco__endereco" href={destino}>
          atmosfera.lwnengenharia.com.br
        </a>
        <p className="novoendereco__nota">
          Use sempre este endereço e salve nos favoritos. Na primeira vez, entre de novo com o
          seu login e senha.
        </p>
        <a ref={botao} className="btn btn--primary novoendereco__botao" href={destino}>
          Ir para o novo endereço
        </a>
        <p className="novoendereco__contagem" aria-live="polite">
          Levando você para lá em {faltam} s…
        </p>
      </div>
    </div>,
    document.body,
  )
}
