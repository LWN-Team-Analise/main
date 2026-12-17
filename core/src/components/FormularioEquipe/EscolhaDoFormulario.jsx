import { useState } from 'react'
import { Eye, Plus, Search } from 'lucide-react'
import { semAcento } from '@/domain/busca'
import '@/components/FormularioCliente/FormularioCliente.css'
import './ModalEnviarEquipe.css'

/* ============================================================
   O primeiro passo de enviar um formulario, para o colaborador e para o
   cliente: criar um novo ou escolher um dos que ja existem. O "Ver" abre a
   previa do formulario, sem tirar da escolha.
   ============================================================ */

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`

/** Um formulario montado no site (carregarFormularios), como item da lista. */
export function itemDoFormulario(f) {
  const porque = f.encerradoEm ? 'Encerrado' : f.perguntas === 0 ? 'Ainda sem perguntas' : null
  return {
    id: f.id,
    titulo: f.titulo || 'Formulário sem título',
    porque,
    detalhe: [
      plural(f.perguntas, 'pergunta', 'perguntas'),
      f.anonimo && 'anônimo',
      f.enviados > 0 && `${f.respondidos} de ${f.enviados} responderam`,
    ]
      .filter(Boolean)
      .join(' · '),
  }
}

/**
 * `itens`: [{ id, titulo, detalhe, porque (o motivo de nao dar para
 * escolher) }], ou null enquanto carrega. `aoVer(id)` abre a previa.
 */
export default function EscolhaDoFormulario({ itens, escolhido, aoEscolher, aoVer, aoCriar, ocupado }) {
  const [busca, setBusca] = useState('')
  const achados = (itens ?? []).filter((f) => semAcento(f.titulo).includes(semAcento(busca)))
  return (
    <>
      <button type="button" className="fc__modo ee-novo" onClick={aoCriar} disabled={ocupado}>
        <strong>
          <Plus size={17} aria-hidden="true" /> Criar um formulário novo
        </strong>
        <span>Monte as perguntas aqui no site: texto, opções, notas, imagens.</span>
      </button>
      {itens === null && <p className="fc__nota">Carregando...</p>}
      {itens?.length > 6 && (
        <label className="procura ee-busca">
          <Search size={16} aria-hidden="true" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar formulário" aria-label="Procurar formulário" />
        </label>
      )}
      {itens?.length > 0 && (
        <ul className="fc__escolhas ee-rola" role="radiogroup" aria-label="Formulário">
          {achados.map((f) => (
            <li key={f.id} className="ee-formulario">
              <label className={`fc__escolha ${f.porque ? 'is-travada' : ''}`.trim()}>
                <input
                  type="radio"
                  name="formulario"
                  checked={escolhido === f.id}
                  disabled={Boolean(f.porque)}
                  onChange={() => aoEscolher(f.id)}
                />
                <span>
                  <strong>{f.titulo}</strong>
                  <em>{f.porque ?? f.detalhe}</em>
                </span>
              </label>
              <button type="button" className="fc__link-botao" onClick={() => aoVer(f.id)} aria-label={`Ver o formulário ${f.titulo}`}>
                <Eye size={16} aria-hidden="true" />
                Ver
              </button>
            </li>
          ))}
          {achados.length === 0 && <li className="fc__nota fc__fraco">Nenhum formulário com esse nome.</li>}
        </ul>
      )}
    </>
  )
}
