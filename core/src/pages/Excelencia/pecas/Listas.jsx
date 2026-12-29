import { useRef } from 'react'
import { ArrowUp, Plus, X } from 'lucide-react'
import { CampoSelecao } from '@/components/Campo/Campo'
import { useDados } from '@/context/DadosContext'

/* ============================================================
   Os campos de lista dos formularios da Excelencia: as etapas de um processo,
   as acoes de um plano, os itens de uma verificacao e as pessoas que aprovam.
   Colar varias linhas de uma vez cria um item para cada.
   ============================================================ */

/* o item em branco de cada tipo */
const NOVO = { etapas: { texto: '', quem: '' }, marcas: { texto: '', feita: false }, verificacao: { texto: '', resultado: '', observacao: '' } }
const PALAVRA = { etapas: 'etapa', marcas: 'ação', verificacao: 'item' }

export function CampoLista({ campo, valor, aoMudar }) {
  const caixa = useRef(null)
  const linhas = valor?.length ? valor : [NOVO[campo.tipo]]
  const palavra = PALAVRA[campo.tipo]
  const trocar = (i, mudanca) => aoMudar(linhas.map((l, n) => (n === i ? { ...l, ...mudanca } : l)))
  const por = (i, novas) => {
    aoMudar([...linhas.slice(0, i), ...novas, ...linhas.slice(i)])
    /* a linha nova recebe o cursor depois de desenhada */
    requestAnimationFrame(() => caixa.current?.querySelectorAll('[data-texto]')[i + novas.length - 1]?.focus())
  }
  const colar = (i) => (e) => {
    const partes = e.clipboardData.getData('text').split(/\r?\n/).map((t) => t.replace(/^\s*(\d+[.)-]|[-•*])\s*/, '').trim()).filter(Boolean)
    if (partes.length < 2) return
    e.preventDefault()
    const novas = partes.map((texto) => ({ ...NOVO[campo.tipo], texto: texto.slice(0, 300) }))
    aoMudar([...linhas.slice(0, i), ...(linhas[i].texto ? [linhas[i]] : []), ...novas, ...linhas.slice(i + 1)])
  }
  return (
    <fieldset className="exc-lista" ref={caixa}>
      <legend className="campo__rotulo">{campo.rotulo}</legend>
      {linhas.map((l, i) => (
        <div key={i} className="exc-lista__linha">
          <span aria-hidden="true">{i + 1}</span>
          <input
            data-texto
            className="campo__controle"
            value={l.texto}
            maxLength={300}
            aria-label={`${campo.rotulo}: ${palavra} ${i + 1}`}
            placeholder={i === 0 ? 'Escreva, ou cole uma lista' : ''}
            onChange={(e) => trocar(i, { texto: e.target.value })}
            onPaste={colar(i)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              e.preventDefault()
              if (l.texto.trim()) por(i + 1, [NOVO[campo.tipo]])
            }}
          />
          {campo.tipo === 'etapas' && (
            <input
              className="campo__controle exc-lista__quem"
              value={l.quem ?? ''}
              maxLength={120}
              aria-label={`Quem faz a etapa ${i + 1}`}
              placeholder="Quem faz"
              onChange={(e) => trocar(i, { quem: e.target.value })}
            />
          )}
          <button
            type="button"
            className="exc-lista__botao"
            disabled={i === 0}
            aria-label={`Subir ${palavra} ${i + 1}`}
            onClick={() => aoMudar([...linhas.slice(0, i - 1), l, linhas[i - 1], ...linhas.slice(i + 1)])}
          >
            <ArrowUp size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="exc-lista__botao"
            aria-label={`Tirar ${palavra} ${i + 1}`}
            onClick={() => aoMudar(linhas.filter((_, n) => n !== i))}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      ))}
      <button type="button" className="dlink" onClick={() => por(linhas.length, [NOVO[campo.tipo]])}>
        <Plus size={14} aria-hidden="true" />
        Adicionar {palavra}
      </button>
    </fieldset>
  )
}

/** `permitidos`: os ids que podem ser escolhidos; sem ele, a equipe toda. */
export function CampoPessoas({ campo, valor = [], aoMudar, permitidos }) {
  const { equipe, pessoaPorId } = useDados()
  const opcoes = equipe
    .filter((u) => u.ativo !== false && !valor.includes(String(u.id)) && (!permitidos || permitidos.includes(String(u.id))))
    .map((u) => ({ valor: String(u.id), rotulo: u.nome }))
    .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'))
  return (
    <div className="exc-pessoas">
      <CampoSelecao
        rotulo={campo.rotulo}
        dica={campo.dica}
        vazio={opcoes.length ? 'Adicionar pessoa' : 'Ninguém mais para adicionar'}
        opcoes={opcoes}
        busca="Procurar colaborador"
        value=""
        onChange={(e) => e.target.value && aoMudar([...valor, e.target.value])}
      />
      {valor.length > 0 && (
        <ul>
          {valor.map((id) => (
            <li key={id}>
              {pessoaPorId(id)?.nome ?? 'Pessoa removida'}
              <button type="button" aria-label={`Tirar ${pessoaPorId(id)?.nome ?? 'a pessoa'}`} onClick={() => aoMudar(valor.filter((x) => x !== id))}>
                <X size={13} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
