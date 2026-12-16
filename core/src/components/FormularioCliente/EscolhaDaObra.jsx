import { useState } from 'react'
import { Search, X } from 'lucide-react'
import { semAcento } from '@/domain/busca'
import './FormularioCliente.css'

/* ============================================================
   A obra de um formulario (do cliente ou do colaborador), com busca:
   opcional, ou `obrigatoria`. Fechada ela ocupa uma linha; aberta, a lista.

   `obras`: [{ id, titulo, detalhe }], na ordem da lista. `porqueNao`: o
   motivo de nao dar para escolher (o campo fica travado com ele).
   ============================================================ */

export default function EscolhaDaObra({ obras, escolhida, aoEscolher, porqueNao = '', nota = '', obrigatoria = false }) {
  const [aberta, setAberta] = useState(false)
  const [busca, setBusca] = useState('')
  const atual = escolhida ? obras.find((o) => o.id === escolhida) : null
  const achadas = aberta ? obras.filter((o) => semAcento(`${o.titulo} ${o.detalhe}`).includes(semAcento(busca))) : []

  const escolher = (id) => {
    aoEscolher(id)
    setAberta(false)
    setBusca('')
  }

  return (
    <div className="fc__obra">
      <span className="fc__obra-rotulo">{obrigatoria ? 'Obra' : 'Obra (opcional)'}</span>
      <div className="fc__obra-linha">
        <button
          type="button"
          className="fc__obra-botao"
          onClick={() => setAberta((v) => !v)}
          disabled={Boolean(porqueNao)}
          aria-expanded={aberta}
        >
          <strong>{atual?.titulo ?? (obrigatoria ? 'Escolha a obra' : 'Nenhuma obra')}</strong>
          <em>{porqueNao || atual?.detalhe || (obrigatoria ? 'Este formulário é sempre de uma obra' : 'Clique para ligar o formulário a uma obra')}</em>
        </button>
        {atual && (
          <button type="button" className="fc__obra-tirar" onClick={() => escolher('')} title="Tirar a obra" aria-label="Tirar a obra">
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      {aberta && (
        <>
          <label className="procura fc__obra-busca">
            <Search size={16} aria-hidden="true" />
            <input
              autoFocus
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Procurar obra"
              aria-label="Procurar obra"
            />
          </label>
          <ul className="fc__obras" role="listbox" aria-label="Obra">
            {achadas.map((o) => (
              <li key={o.id}>
                <button type="button" role="option" aria-selected={o.id === escolhida} onClick={() => escolher(o.id)}>
                  <strong>{o.titulo}</strong>
                  <em>{o.detalhe}</em>
                </button>
              </li>
            ))}
            {achadas.length === 0 && <li className="fc__nota fc__fraco">Nenhuma obra encontrada.</li>}
          </ul>
        </>
      )}
      {atual && nota && !aberta && <span className="fc__obra-nota">{nota}</span>}
    </div>
  )
}
