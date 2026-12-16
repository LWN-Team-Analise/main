import { useEffect, useState } from 'react'
import { Monitor, Smartphone } from 'lucide-react'
import Modal from '@/components/Modal/Modal'
import { FORMULARIOS } from '@/domain/formularios'
import FormularioDoCliente from '@/pesquisa/FormularioDoCliente'
import { carregarFormulario } from '@/services/formulariosService'
import Responder from './Responder'
import './PreviaDoFormulario.css'

/* ============================================================
   O formulario como quem recebe vai ver, no computador ou no celular: o
   "Visualizar" do editor e o "Ver" de quem escolhe o formulario a enviar.
   Da para responder de mentira; nada e gravado.

   `qual`: { formulario } (ja na tela, o do editor), { id } (montado no
   site: busca), { tipo } (um dos dois de sempre do cliente) ou null (fechado).
   ============================================================ */

const APARELHOS = [
  { v: false, rotulo: 'Computador', Icone: Monitor },
  { v: true, rotulo: 'Celular', Icone: Smartphone },
]

export default function PreviaDoFormulario({ qual, aoFechar, nivel = 0 }) {
  const [celular, setCelular] = useState(false)
  const [lido, setLido] = useState(null)
  const [erro, setErro] = useState('')

  const id = qual?.id ?? null
  useEffect(() => {
    setLido(null)
    setErro('')
    if (!id) return undefined
    let vivo = true
    carregarFormulario(id)
      .then((f) => vivo && setLido(f))
      .catch((e) => vivo && setErro(e.message))
    return () => {
      vivo = false
    }
  }, [id])

  const formulario = qual?.formulario ?? lido
  return (
    <Modal
      aberto={Boolean(qual)}
      aoFechar={aoFechar}
      nivel={nivel}
      titulo="Pré-visualização"
      subtitulo="Como quem recebe vai ver. Nada é gravado."
      largura={860}
      acoes={
        <div className="previa-aparelhos" role="radiogroup" aria-label="Aparelho">
          {APARELHOS.map(({ v, rotulo, Icone }) => (
            <button key={rotulo} type="button" role="radio" aria-checked={celular === v} title={rotulo} aria-label={rotulo} onClick={() => setCelular(v)}>
              <Icone size={17} aria-hidden="true" />
            </button>
          ))}
        </div>
      }
    >
      <div className={`previa ${celular ? 'previa--celular' : ''}`.trim()}>
        {qual?.tipo ? (
          <div className="pq pq--previa">
            <FormularioDoCliente key={qual.tipo} cabecalho={{ tipo: qual.tipo, ...FORMULARIOS[qual.tipo] }} previa />
          </div>
        ) : formulario ? (
          <Responder formulario={formulario} previa />
        ) : (
          <p className={erro ? 'previa__erro' : 'previa__espera'} role={erro ? 'alert' : undefined}>
            {erro || 'Carregando...'}
          </p>
        )}
      </div>
    </Modal>
  )
}
