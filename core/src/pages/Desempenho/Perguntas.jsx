import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from 'lucide-react'
import { CampoArea, CampoSelecao, CampoTexto } from '@/components/Campo/Campo'
import { emOpcoes } from '@/components/Quadro/Quadro'
import { LIMITES_PROVA, TIPOS_PERGUNTA, opcoesDe } from '@/domain/desempenho'
import './Desempenho.css'

/* ============================================================
   As perguntas, para montar (EditorDePerguntas) e para responder (Questao).
   Servem a avaliacao de desempenho e ao questionario dos treinamentos.
   ============================================================ */

const novoId = () => Math.random().toString(36).slice(2, 10)
export const novaPergunta = () => ({
  id: novoId(),
  tipo: 'unica',
  titulo: '',
  pontos: 1,
  explicacao: '',
  opcoes: [
    { id: novoId(), texto: '' },
    { id: novoId(), texto: '' },
  ],
  certas: [],
  aceitas: [''],
})
/** A pergunta que veio do banco, com os campos que o editor espera. */
export const paraEditar = (q) => ({ ...novaPergunta(), ...q, aceitas: q.aceitas?.length ? q.aceitas : [''] })

/** `minimo`: quantas ficam no lugar (o questionario pode ficar sem nenhuma). */
export function EditorDePerguntas({ perguntas, aoMudar, minimo = 1 }) {
  const mover = (n, para) => {
    const nova = [...perguntas]
    nova.splice(para, 0, nova.splice(n, 1)[0])
    aoMudar(nova)
  }
  return (
    <>
      {perguntas.map((p, n) => (
        <Pergunta
          key={p.id}
          pergunta={p}
          n={n}
          total={perguntas.length}
          minimo={minimo}
          aoMudar={(campos) => aoMudar(perguntas.map((x, i) => (i === n ? { ...x, ...campos } : x)))}
          aoMover={(para) => mover(n, para)}
          aoCopiar={() => aoMudar(perguntas.toSpliced(n + 1, 0, { ...structuredClone(p), id: novoId() }))}
          aoTirar={() => aoMudar(perguntas.filter((_, i) => i !== n))}
        />
      ))}
      {perguntas.length < LIMITES_PROVA.perguntas && (
        <button type="button" className="acao acao--fraca prova__mais" onClick={() => aoMudar([...perguntas, novaPergunta()])}>
          <Plus size={16} aria-hidden="true" />
          {perguntas.length ? 'Mais uma pergunta' : 'Adicionar pergunta'}
        </button>
      )}
    </>
  )
}

function Pergunta({ pergunta: p, n, total, minimo, aoMudar, aoMover, aoCopiar, aoTirar }) {
  const opcoes = opcoesDe(p)
  const marcar = (id) =>
    aoMudar({ certas: p.tipo === 'multipla' ? (p.certas.includes(id) ? p.certas.filter((c) => c !== id) : [...p.certas, id]) : [id] })
  return (
    <section className="dcaixa" aria-label={`Pergunta ${n + 1}`}>
      <div className="dcaixa__topo">
        <h2>Pergunta {n + 1}</h2>
        <div className="prova__botoes">
          <button type="button" className="dicone" disabled={n === 0} onClick={() => aoMover(n - 1)} aria-label="Subir a pergunta" title="Subir">
            <ArrowUp size={16} aria-hidden="true" />
          </button>
          <button type="button" className="dicone" disabled={n === total - 1} onClick={() => aoMover(n + 1)} aria-label="Descer a pergunta" title="Descer">
            <ArrowDown size={16} aria-hidden="true" />
          </button>
          <button type="button" className="dicone" onClick={aoCopiar} aria-label="Duplicar a pergunta" title="Duplicar">
            <Copy size={16} aria-hidden="true" />
          </button>
          <button type="button" className="dicone dicone--perigo" disabled={total <= minimo} onClick={aoTirar} aria-label="Excluir a pergunta" title="Excluir">
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
      <CampoArea rotulo="Enunciado" value={p.titulo} onChange={(e) => aoMudar({ titulo: e.target.value })} maxLength={LIMITES_PROVA.enunciado} linhas={2} />
      <div className="quadro-form__dupla">
        <CampoSelecao rotulo="Tipo" opcoes={emOpcoes(TIPOS_PERGUNTA)} value={p.tipo} onChange={(e) => aoMudar({ tipo: e.target.value, certas: [] })} />
        <CampoTexto
          rotulo="Peso na nota"
          inputMode="numeric"
          value={p.pontos}
          onChange={(e) => aoMudar({ pontos: e.target.value.replace(/\D/g, '').slice(0, 2) })}
          dica="De 1 a 10. Peso 2 vale o dobro."
        />
      </div>

      {p.tipo === 'curta' ? (
        <div>
          <span className="campo__rotulo">Respostas aceitas</span>
          <ul className="qacoes">
            {p.aceitas.map((a, i) => (
              <li key={i}>
                <CampoTexto
                  aria-label={`Resposta aceita ${i + 1}`}
                  value={a}
                  maxLength={LIMITES_PROVA.texto}
                  onChange={(e) => aoMudar({ aceitas: p.aceitas.map((x, k) => (k === i ? e.target.value : x)) })}
                />
                {p.aceitas.length > 1 && (
                  <button type="button" className="dicone dicone--perigo" aria-label="Tirar" onClick={() => aoMudar({ aceitas: p.aceitas.filter((_, k) => k !== i) })}>
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {p.aceitas.length < LIMITES_PROVA.aceitas && (
            <button type="button" className="dlink" onClick={() => aoMudar({ aceitas: [...p.aceitas, ''] })}>
              <Plus size={14} aria-hidden="true" />
              Outra forma de escrever a resposta
            </button>
          )}
          <p className="quadro-form__aviso">Maiúsculas e acentos não fazem diferença na correção.</p>
        </div>
      ) : (
        <div>
          <span className="campo__rotulo">{p.tipo === 'multipla' ? 'Opções (marque todas as certas)' : 'Opções (marque a certa)'}</span>
          <ul className="qacoes">
            {opcoes.map((o, i) => (
              <li key={o.id}>
                <input
                  type={p.tipo === 'multipla' ? 'checkbox' : 'radio'}
                  name={`certa-${p.id}`}
                  className="prova__marca"
                  checked={p.certas.includes(o.id)}
                  onChange={() => marcar(o.id)}
                  aria-label={`${o.texto || `Opção ${i + 1}`} é a certa`}
                />
                {p.tipo === 'vf' ? (
                  <span>{o.texto}</span>
                ) : (
                  <>
                    <CampoTexto
                      aria-label={`Opção ${i + 1}`}
                      placeholder={`Opção ${i + 1}`}
                      value={o.texto}
                      maxLength={LIMITES_PROVA.texto}
                      onChange={(e) => aoMudar({ opcoes: p.opcoes.map((x) => (x.id === o.id ? { ...x, texto: e.target.value } : x)) })}
                    />
                    {p.opcoes.length > 2 && (
                      <button
                        type="button"
                        className="dicone dicone--perigo"
                        aria-label={`Tirar a opção ${i + 1}`}
                        onClick={() => aoMudar({ opcoes: p.opcoes.filter((x) => x.id !== o.id), certas: p.certas.filter((c) => c !== o.id) })}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
          {p.tipo !== 'vf' && p.opcoes.length < LIMITES_PROVA.opcoes && (
            <button type="button" className="dlink" onClick={() => aoMudar({ opcoes: [...p.opcoes, { id: novoId(), texto: '' }] })}>
              <Plus size={14} aria-hidden="true" />
              Mais uma opção
            </button>
          )}
        </div>
      )}
      <CampoArea
        rotulo="Explicação (opcional)"
        value={p.explicacao}
        onChange={(e) => aoMudar({ explicacao: e.target.value })}
        maxLength={LIMITES_PROVA.enunciado}
        linhas={1}
        dica="Aparece na correção, depois que a pessoa termina."
      />
    </section>
  )
}

const impedir = (e) => e.preventDefault()

/** Uma pergunta para responder. `valor`: o texto, ou os ids marcados. */
export function Questao({ pergunta: p, n, valor, aoMudar, desligada = false, children }) {
  const marcadas = Array.isArray(valor) ? valor : []
  const varias = p.tipo === 'multipla'
  return (
    <fieldset className="dcaixa prova__campo" disabled={desligada}>
      <legend className="sr-only">Pergunta {n + 1}</legend>
      <strong className="prova__enunciado">
        {n + 1}. {p.titulo}
      </strong>
      {p.tipo === 'curta' ? (
        <CampoTexto
          aria-label={`Resposta da pergunta ${n + 1}`}
          placeholder="Escreva a resposta"
          value={valor ?? ''}
          maxLength={LIMITES_PROVA.texto}
          autoComplete="off"
          onPaste={impedir}
          onDrop={impedir}
          onChange={(e) => aoMudar(e.target.value)}
        />
      ) : (
        <>
          {varias && <span className="quadro-form__aviso">Pode ter mais de uma certa.</span>}
          <ul className="prova__opcoes">
            {opcoesDe(p).map((o) => {
              const marcada = marcadas.includes(o.id)
              return (
                <li key={o.id} data-marcada={marcada || undefined}>
                  <label>
                    <input
                      type={varias ? 'checkbox' : 'radio'}
                      name={`resposta-${p.id}`}
                      checked={marcada}
                      onChange={() => aoMudar(varias ? (marcada ? marcadas.filter((x) => x !== o.id) : [...marcadas, o.id]) : [o.id])}
                    />
                    <span>{o.texto}</span>
                  </label>
                </li>
              )
            })}
          </ul>
        </>
      )}
      {children}
    </fieldset>
  )
}
