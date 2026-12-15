import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { carregarFormularios, criarFormulario } from '@/services/formulariosService'
import { dataHora } from '@/utils/formato'
import '@/components/FormularioCliente/FormularioCliente.css'
import './Formularios.css'

/* ============================================================
   Avaliacoes > Formularios > Dos colaboradores (atualizacao 75): os
   questionarios que a equipe montou no site. Cada um abre no editor
   (formulario/EditorFormulario.jsx), com as respostas dele. Quem tem
   resposta abre direto nelas.
   ============================================================ */

const estadoDo = (f) => {
  if (f.encerradoEm) return { cor: 'vermelho', rotulo: 'Encerrado' }
  if (f.enviados === 0) return { cor: 'amarelo', rotulo: 'Rascunho' }
  if (f.respondidos >= f.enviados) return { cor: 'verde', rotulo: 'Todos responderam' }
  return { cor: 'amarelo', rotulo: 'Recebendo respostas' }
}

export default function FormulariosEquipe({ recarregar = 0 }) {
  const navegar = useNavigate()
  const [lista, setLista] = useState(null)
  const [erro, setErro] = useState('')
  const [criando, setCriando] = useState(false)

  const ler = useCallback(async () => {
    try {
      setLista(await carregarFormularios())
      setErro('')
    } catch (e) {
      setErro(e.message)
      setLista((atual) => atual ?? [])
    }
  }, [])

  useEffect(() => {
    ler()
  }, [ler, recarregar])

  const criar = async () => {
    setCriando(true)
    setErro('')
    try {
      navegar(`/app/avaliacoes/formularios/${(await criarFormulario()).id}`)
    } catch (e) {
      setErro(e.message)
      setCriando(false)
    }
  }

  return (
    <>
      {erro && <p className="fc__erro">{erro}</p>}
      {lista === null ? (
        <p className="avaliacoes__vazio">Carregando...</p>
      ) : (
        <ul className="formularios__lista">
          <li>
            <button type="button" className="formulario formulario--novo" onClick={criar} disabled={criando}>
              <Plus size={22} aria-hidden="true" />
              <strong>{criando ? 'Criando...' : 'Novo formulário'}</strong>
              <span>Monte as perguntas aqui no site</span>
            </button>
          </li>
          {lista.map((f) => {
            const estado = estadoDo(f)
            return (
              <li key={f.id}>
                <Link
                  className="formulario formulario--equipe"
                  style={{ '--cor-formulario': f.cor }}
                  to={`/app/avaliacoes/formularios/${f.id}${f.respondidos > 0 ? '?aba=respostas' : ''}`}
                >
                  <span className="formulario__topo">
                    <strong>{f.titulo || 'Formulário sem título'}</strong>
                    <span className={`fc__estado fc__estado--${estado.cor}`}>{estado.rotulo}</span>
                  </span>
                  <span className="formulario__obra">
                    {f.perguntas} pergunta{f.perguntas === 1 ? '' : 's'}
                    {f.anonimo ? ' · anônimo' : ''}
                    {f.criadoPorNome ? ` · por ${f.criadoPorNome}` : ''}
                  </span>
                  <span className="formulario__base">
                    <span>alterado {dataHora(f.atualizadoEm)}</span>
                    {f.enviados > 0 && (
                      <span className="formulario__nota">
                        {f.respondidos} de {f.enviados} responderam
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
