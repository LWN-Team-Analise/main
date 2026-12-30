import { useEffect, useRef, useState } from 'react'
import Button from '@/components/Button/Button'
import { entrarComCodigo, pedirOutroCodigo } from '@/services/authService'
/* o campo dos 6 numeros e os botoes de baixo sao os do "Esqueci minha senha" */
import './ModalSenha.css'

/* antes disso o e-mail ainda pode estar chegando: outro codigo mataria aquele */
const ESPERA = 30

/**
 * O fim da entrada em um aparelho novo (atualizacao 98): a senha ja conferiu, e
 * falta o codigo que foi para o e-mail (server/aparelho.js).
 *
 *   pedido     { permissao, destino, minutos }, a resposta do login
 *   aoEntrar   recebe a sessao pronta
 *   aoVoltar   volta para a senha; com um recado quando o tempo acabou
 */
export default function CodigoDeEntrada({ pedido, aoTrocarPedido, aoEntrar, aoVoltar }) {
  const [codigo, setCodigo] = useState('')
  const [lembrar, setLembrar] = useState(true)
  const [erro, setErro] = useState('')
  const [recado, setRecado] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [falta, setFalta] = useState(ESPERA)
  const campo = useRef(null)

  useEffect(() => {
    if (falta <= 0) return undefined
    const relogio = setTimeout(() => setFalta((s) => s - 1), 1000)
    return () => clearTimeout(relogio)
  }, [falta])

  const tentar = async (fazer) => {
    setOcupado(true)
    setErro('')
    setRecado('')
    try {
      await fazer()
    } catch (e) {
      if (e.recomecar) return aoVoltar(e.message)
      setErro(e.message)
      setCodigo('')
      campo.current?.focus()
    } finally {
      setOcupado(false)
    }
    return undefined
  }

  const conferir = (evento) => {
    evento.preventDefault()
    tentar(async () => aoEntrar(await entrarComCodigo({ permissao: pedido.permissao, codigo, lembrar })))
  }
  const outro = () =>
    tentar(async () => {
      aoTrocarPedido(await pedirOutroCodigo(pedido.permissao))
      setCodigo('')
      setFalta(ESPERA)
      setRecado('Mandamos outro código. O anterior não vale mais.')
    })

  return (
    <form className="recupera__form panel__codigo" onSubmit={conferir} noValidate>
      <input
        ref={campo}
        className="recupera__codigo"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        placeholder="000000"
        aria-label="Código de 6 números"
        value={codigo}
        onChange={(e) => {
          setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))
          setErro('')
        }}
        autoFocus
      />
      <p className="recupera__tempo">O código vale por {pedido.minutos} minutos. Veja também a caixa de spam.</p>

      <label className="check">
        <input type="checkbox" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} />
        <span className="check__box" aria-hidden="true" />
        <span className="check__label">Não pedir de novo neste aparelho por 90 dias</span>
      </label>

      {recado && (
        <p className="recupera__recado" role="status">
          {recado}
        </p>
      )}
      {erro && (
        <p className="recupera__erro" role="alert">
          {erro}
        </p>
      )}

      <Button type="submit" loading={ocupado} disabled={codigo.length !== 6}>
        Entrar
      </Button>
      <button type="button" className="recupera__reenviar" onClick={outro} disabled={ocupado || falta > 0}>
        {falta > 0 ? `Enviar outro código em ${falta} s` : 'Enviar outro código'}
      </button>
      <button type="button" className="recupera__voltar" onClick={() => aoVoltar('')}>
        Voltar
      </button>
    </form>
  )
}
