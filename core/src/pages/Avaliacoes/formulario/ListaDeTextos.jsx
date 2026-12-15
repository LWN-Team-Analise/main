import { useEffect, useRef, useState } from 'react'
import { GripVertical, Plus, X } from 'lucide-react'
import { LIMITES, novoId } from '@/domain/formularioEquipe'

/* ============================================================
   Uma lista de textos do editor de formularios: as opcoes de uma escolha,
   as linhas e as colunas do Likert.

     Enter            uma opcao nova logo abaixo
     Backspace        na opcao vazia, tira ela e volta para a de cima
     setas            andam entre as opcoes; com Alt, mudam a ordem
     colar            varias linhas viram varias opcoes
     arrastar         pela alca
   ============================================================ */

/* "Opção 1", o texto com que ela nasce: quem chega nele ja escreve por cima */
const DE_FABRICA = /^(Opção|Afirmação|Coluna) \d+$/
const marcarSeDeFabrica = ({ currentTarget }) => DE_FABRICA.test(currentTarget.value) && currentTarget.select()

const mover = (lista, de, para) => {
  const nova = [...lista]
  const [item] = nova.splice(de, 1)
  nova.splice(para, 0, item)
  return nova
}

/**
 * `itens`: [{ id, texto }]. `aoMudar(fn, marca)`: fn recebe a lista e devolve
 * a nova. `marcador(indice)`: o que vai na frente de cada uma. `extra(item)`:
 * o que vai depois do campo (o "Ir para" da ramificacao).
 */
export default function ListaDeTextos({ itens, aoMudar, rotulo, marcador, extra, minimo = 1, depois = null }) {
  const campos = useRef(new Map())
  const focar = useRef(null)
  const [arrastando, setArrastando] = useState(null)
  const [alvo, setAlvo] = useState(null)

  /* a opcao que acabou de nascer recebe o cursor */
  useEffect(() => {
    if (!focar.current) return
    const campo = campos.current.get(focar.current)
    focar.current = null
    campo?.focus()
    campo?.select()
  })

  const cheia = itens.length >= LIMITES.opcoes
  const irPara = (indice) => campos.current.get(itens[indice]?.id)?.focus()

  const inserir = (indice, textos) => {
    const novos = textos.slice(0, LIMITES.opcoes - itens.length).map((texto) => ({ id: novoId(), texto: texto.slice(0, LIMITES.opcao) }))
    if (novos.length === 0) return
    focar.current = novos.at(-1).id
    aoMudar((lista) => [...lista.slice(0, indice), ...novos, ...lista.slice(indice)])
  }

  const tirar = (indice) => {
    if (itens.length <= minimo) return
    focar.current = itens[indice - 1]?.id ?? itens[indice + 1]?.id
    aoMudar((lista) => lista.filter((o) => o.id !== itens[indice].id))
  }

  const teclar = (evento, i) => {
    const { key, altKey, ctrlKey, metaKey, shiftKey, currentTarget } = evento
    if (ctrlKey || metaKey) return
    if (key === 'Enter' && !shiftKey) {
      evento.preventDefault()
      inserir(i + 1, [''])
    } else if (key === 'Backspace' && currentTarget.value === '' && itens.length > minimo) {
      evento.preventDefault()
      tirar(i)
    } else if (key === 'ArrowUp' || key === 'ArrowDown') {
      evento.preventDefault()
      const para = i + (key === 'ArrowUp' ? -1 : 1)
      if (para < 0 || para >= itens.length) return
      if (altKey) aoMudar((lista) => mover(lista, i, para))
      else irPara(para)
    }
  }

  const colar = (evento, i) => {
    const linhas = evento.clipboardData
      .getData('text/plain')
      .split(/\r?\n/)
      .map((l) => l.replace(/^\s*(?:[-*•○☐]|\d+[.)]|[a-z][.)])\s+/i, '').trim())
      .filter(Boolean)
    if (linhas.length < 2) return
    evento.preventDefault()
    const vazia = itens[i].texto.trim() === ''
    const cabem = linhas.slice(0, LIMITES.opcoes - itens.length + (vazia ? 1 : 0))
    const novos = cabem.map((texto) => ({ id: novoId(), texto: texto.slice(0, LIMITES.opcao) }))
    focar.current = novos.at(-1)?.id
    aoMudar((lista) => [...lista.slice(0, vazia ? i : i + 1), ...novos, ...lista.slice(i + 1)])
  }

  const sobre = (evento, i) => {
    if (arrastando === null) return
    evento.preventDefault()
    evento.stopPropagation()
    const { top, height } = evento.currentTarget.getBoundingClientRect()
    setAlvo(i + (evento.clientY > top + height / 2 ? 1 : 0))
  }

  const soltar = (evento) => {
    if (arrastando === null) return
    evento.preventDefault()
    evento.stopPropagation()
    if (alvo !== null) aoMudar((lista) => mover(lista, arrastando, alvo > arrastando ? alvo - 1 : alvo))
    setArrastando(null)
    setAlvo(null)
  }

  return (
    <div className="ef-lista" onDrop={soltar}>
      <ul>
        {itens.map((o, i) => (
          <li
            key={o.id}
            className={`ef-item ${arrastando === i ? 'is-arrastado' : ''} ${alvo === i && arrastando !== null ? 'is-alvo' : ''} ${
              alvo === itens.length && i === itens.length - 1 ? 'is-alvo-fim' : ''
            }`.trim()}
            onDragOver={(e) => sobre(e, i)}
          >
            <span
              className="ef-alca"
              draggable
              title="Arraste para mudar a ordem"
              onDragStart={(e) => {
                e.stopPropagation()
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/plain', o.texto)
                e.dataTransfer.setDragImage(e.currentTarget.closest('li'), 12, 18)
                setArrastando(i)
              }}
              onDragEnd={() => {
                setArrastando(null)
                setAlvo(null)
              }}
            >
              <GripVertical size={15} aria-hidden="true" />
            </span>
            {marcador && <span className="ef-item__marca">{marcador(i)}</span>}
            <input
              ref={(el) => {
                if (el) campos.current.set(o.id, el)
                else campos.current.delete(o.id)
              }}
              className="ef-campo"
              value={o.texto}
              maxLength={LIMITES.opcao}
              placeholder={`${rotulo} ${i + 1}`}
              aria-label={`${rotulo} ${i + 1}`}
              onChange={(e) => {
                const { value } = e.target
                aoMudar((lista) => lista.map((x) => (x.id === o.id ? { ...x, texto: value } : x)), `texto:${o.id}`)
              }}
              onFocus={marcarSeDeFabrica}
              onClick={marcarSeDeFabrica}
              onKeyDown={(e) => teclar(e, i)}
              onPaste={(e) => colar(e, i)}
            />
            {extra?.(o)}
            <button
              type="button"
              className="ef-icone"
              onClick={() => tirar(i)}
              disabled={itens.length <= minimo}
              title="Tirar"
              aria-label={`Tirar ${o.texto || `${rotulo} ${i + 1}`}`}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {depois}
      <button type="button" className="ef-link" onClick={() => inserir(itens.length, [''])} disabled={cheia}>
        <Plus size={15} aria-hidden="true" /> Adicionar {rotulo.toLowerCase()}
      </button>
    </div>
  )
}
