import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useAcoesDoMais } from '@/components/AppShell/acoesDoMais'
import PreviaDoFormulario from '@/components/FormularioEquipe/PreviaDoFormulario'
import { FORMULARIOS, perguntasERespostas } from '@/domain/formularios'
import { carregarFormularios, criarFormulario } from '@/services/formulariosService'
import { dataHora } from '@/utils/formato'
import '@/components/FormularioCliente/FormularioCliente.css'
import './Formularios.css'

/* ============================================================
   Avaliacoes > Formularios: os questionarios que a equipe montou no site,
   para os colaboradores (atualizacao 75) ou para o cliente (atualizacao 80).
   Cada um abre no editor (formulario/EditorFormulario.jsx), com as respostas
   dele. Quem tem resposta abre direto nelas.

   Entre os do cliente estao tambem os dois de sempre, que nao se editam:
   abrem na previa, e as respostas deles ficam na lista de envios.
   ============================================================ */

const perguntas = (n) => `${n} pergunta${n === 1 ? '' : 's'}`
const COR_DOS_DE_SEMPRE = '#1a56c4'

const estadoDo = (f) => {
  if (f.encerradoEm) return { cor: 'vermelho', rotulo: 'Encerrado' }
  if (f.enviados === 0) return { cor: 'amarelo', rotulo: 'Rascunho' }
  if (f.respondidos >= f.enviados) return { cor: 'verde', rotulo: 'Todos responderam' }
  return { cor: 'amarelo', rotulo: 'Recebendo respostas' }
}

/** Um dos dois de sempre do cliente; `envios`: todos os ja feitos (para contar). */
function CardDeSempre({ tipo, envios, aoVer }) {
  const dele = (envios ?? []).filter((e) => e.tipo === tipo)
  const respondidos = dele.filter((e) => e.respondidoEm).length
  return (
    <li>
      <button type="button" className="formulario formulario--equipe" style={{ '--cor-formulario': COR_DOS_DE_SEMPRE }} onClick={() => aoVer({ tipo })}>
        <span className="formulario__topo">
          <strong>{FORMULARIOS[tipo].nome}</strong>
          <span className="fc__estado">Padrão</span>
        </span>
        <span className="formulario__obra">
          {perguntas(perguntasERespostas(tipo, {}).length)}
          {tipo === 'satisfacao' ? ' · vai sozinho na 5ª etapa da obra' : ''}
        </span>
        <span className="formulario__base">
          <span>Clique para ver</span>
          {dele.length > 0 && (
            <span className="formulario__nota">
              {respondidos} de {dele.length} responderam
            </span>
          )}
        </span>
      </button>
    </li>
  )
}

/** `publico`: 'equipe' ou 'cliente'; `envios`: os feitos ao cliente. */
export default function ListaDeFormularios({ publico = 'equipe', envios = null, recarregar = 0 }) {
  const [vendo, setVendo] = useState(null)
  const navegar = useNavigate()
  const [lista, setLista] = useState(null)
  const [erro, setErro] = useState('')
  const [criando, setCriando] = useState(false)

  const ler = useCallback(async () => {
    try {
      setLista(await carregarFormularios(publico))
      setErro('')
    } catch (e) {
      setErro(e.message)
      setLista((atual) => atual ?? [])
    }
  }, [publico])

  useEffect(() => {
    ler()
  }, [ler, recarregar])

  const criar = async () => {
    setCriando(true)
    setErro('')
    try {
      navegar(`/app/avaliacoes/formularios/${(await criarFormulario({ publico })).id}`)
    } catch (e) {
      setErro(e.message)
      setCriando(false)
    }
  }

  useAcoesDoMais([lista !== null && !criando && { id: 'formulario', rotulo: 'Novo formulário', aoClicar: criar }])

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
          {publico === 'cliente' &&
            Object.keys(FORMULARIOS).map((tipo) => <CardDeSempre key={tipo} tipo={tipo} envios={envios} aoVer={setVendo} />)}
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
                    {perguntas(f.perguntas)}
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
      <PreviaDoFormulario qual={vendo} aoFechar={() => setVendo(null)} />
    </>
  )
}
