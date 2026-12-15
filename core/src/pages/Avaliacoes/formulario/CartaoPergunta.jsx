import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Circle, Copy, GripVertical, ImagePlus, Square, Trash2, X } from 'lucide-react'
import Pergunta, { Nota } from '@/components/FormularioEquipe/Pergunta'
import { LIMITES, NOME_DO_TIPO, SIMBOLOS } from '@/domain/formularioEquipe'
import useAlturaAuto from '@/hooks/useAlturaAuto'
import { prepararIlustracao } from '@/utils/imagem'
import ListaDeTextos from './ListaDeTextos'

/* ============================================================
   Um cartao do editor de formularios (atualizacao 75): fechado, a pergunta
   como quem responde ve; aberto, os campos dela. Como no Forms, so um
   cartao fica aberto por vez (QuadroPerguntas.jsx).
   ============================================================ */

export function AreaDeTexto({ valor, aoMudar, campoRef, ...resto }) {
  const ref = useAlturaAuto(valor, campoRef)
  return <textarea ref={ref} rows={1} value={valor} onChange={(e) => aoMudar(e.target.value)} {...resto} />
}

export function Chave({ marcada, aoMudar, children, ...resto }) {
  return (
    <label className="ef-chave">
      <input type="checkbox" role="switch" checked={marcada} onChange={(e) => aoMudar(e.target.checked)} {...resto} />
      <span className="ef-chave__trilho" aria-hidden="true" />
      <span>{children}</span>
    </label>
  )
}

/** O botao que escolhe uma imagem do computador. */
export function BotaoDeImagem({ aoEscolher, aoFalhar, children, ...resto }) {
  const entrada = useRef(null)
  const escolher = async (evento) => {
    const arquivo = evento.target.files?.[0]
    evento.target.value = ''
    if (!arquivo) return
    try {
      aoEscolher(await prepararIlustracao(arquivo))
    } catch (e) {
      aoFalhar(e.message)
    }
  }
  return (
    <>
      <button type="button" onClick={() => entrada.current?.click()} {...resto}>
        {children}
      </button>
      <input ref={entrada} type="file" accept="image/*" hidden onChange={escolher} />
    </>
  )
}

const semDesvio = (opcoes) => opcoes.map(({ id, texto }) => ({ id, texto }))

function EditaOpcoes({ p, mudar, destinos }) {
  /* ligada antes de haver um desvio escolhido: e so da tela */
  const [ramificando, setRamificando] = useState(() => p.opcoes.some((o) => o.irPara))
  const ramifica = !p.multipla && (ramificando || p.opcoes.some((o) => o.irPara))
  const mudarLista = (fn, marca) => mudar((q) => ({ ...q, opcoes: fn(q.opcoes) }), marca)
  const Marca = p.multipla ? Square : Circle

  const desvio = (o) =>
    ramifica && (
      <select
        className="ef-campo ef-desvio"
        value={o.irPara ?? ''}
        aria-label={`Depois de "${o.texto}", ir para`}
        onChange={(e) => {
          const irPara = e.target.value
          mudarLista((lista) =>
            lista.map((x) => (x.id === o.id ? { id: x.id, texto: x.texto, ...(irPara ? { irPara } : {}) } : x)),
          )
        }}
      >
        <option value="">Próxima pergunta</option>
        {destinos.map((d) => (
          <option key={d.id} value={d.id}>
            Ir para {d.rotulo}
          </option>
        ))}
        <option value="fim">Fim do formulário</option>
      </select>
    )

  return (
    <>
      <ListaDeTextos
        itens={p.opcoes}
        aoMudar={mudarLista}
        rotulo="Opção"
        minimo={p.outra ? 1 : 2}
        marcador={() => <Marca size={16} strokeWidth={1.8} aria-hidden="true" />}
        extra={ramifica ? desvio : null}
        depois={
          p.outra && (
            <div className="ef-item ef-item--outra">
              <span className="ef-item__marca">
                <Marca size={16} strokeWidth={1.8} aria-hidden="true" />
              </span>
              <span className="ef-item__fixa">Outra: a pessoa escreve</span>
              <button type="button" className="ef-icone" title="Tirar" aria-label='Tirar "Outra"' onClick={() => mudar((q) => ({ ...q, outra: false }))}>
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          )
        }
      />
      <div className="ef-chaves">
        <Chave
          marcada={p.multipla}
          aoMudar={(v) =>
            mudar((q) => (v ? { ...q, multipla: true, suspensa: false, opcoes: semDesvio(q.opcoes) } : { ...q, multipla: false, limite: null }))
          }
        >
          Várias respostas
        </Chave>
        <Chave
          marcada={p.suspensa}
          aoMudar={(v) => mudar((q) => ({ ...q, suspensa: v, ...(v ? { multipla: false, limite: null } : {}) }))}
        >
          Lista suspensa
        </Chave>
        <Chave marcada={p.outra} aoMudar={(v) => mudar((q) => ({ ...q, outra: v }))}>
          Opção “Outra”
        </Chave>
        <Chave marcada={p.embaralhar} aoMudar={(v) => mudar((q) => ({ ...q, embaralhar: v }))}>
          Embaralhar opções
        </Chave>
        {!p.multipla && (
          <Chave
            marcada={ramifica}
            aoMudar={(v) => {
              setRamificando(v)
              if (!v) mudarLista(semDesvio)
            }}
          >
            Ramificação
          </Chave>
        )}
        {p.multipla && (
          <label className="ef-ajuste">
            Seleção
            <select
              className="ef-campo"
              value={p.limite?.modo ?? ''}
              onChange={(e) => {
                const modo = e.target.value
                mudar((q) => ({ ...q, limite: modo ? { modo, n: q.limite?.n ?? Math.min(2, q.opcoes.length) } : null }))
              }}
            >
              <option value="">Sem limite</option>
              <option value="maximo">No máximo</option>
              <option value="minimo">Pelo menos</option>
              <option value="igual">Exatamente</option>
            </select>
            {p.limite && (
              <select
                className="ef-campo"
                aria-label="Quantas opções"
                value={p.limite.n}
                onChange={(e) => mudar((q) => ({ ...q, limite: { ...q.limite, n: Number(e.target.value) } }))}
              >
                {Array.from({ length: Math.max(p.opcoes.length + (p.outra ? 1 : 0), p.limite.n) }, (_, i) => (
                  <option key={i + 1}>{i + 1}</option>
                ))}
              </select>
            )}
          </label>
        )}
      </div>
    </>
  )
}

function EditaTexto({ p, mudar }) {
  return (
    <>
      <div className="ef-exemplo">{p.longo ? 'A pessoa escreve aqui, em várias linhas' : 'A pessoa escreve aqui'}</div>
      <div className="ef-chaves">
        <Chave
          marcada={p.longo}
          aoMudar={(v) => mudar((q) => ({ ...q, longo: v, ...(v ? { formato: 'livre' } : {}) }))}
        >
          Resposta longa
        </Chave>
        <label className="ef-ajuste">
          Aceita
          <select
            className="ef-campo"
            value={p.formato}
            onChange={(e) => {
              const formato = e.target.value
              mudar((q) => ({ ...q, formato, ...(formato === 'livre' ? {} : { longo: false }) }))
            }}
          >
            <option value="livre">Qualquer texto</option>
            <option value="numero">Só número</option>
            <option value="email">Só e-mail</option>
          </select>
        </label>
      </div>
    </>
  )
}

function Pontas({ p, mudar }) {
  const campo = (nome, dica) => (
    <input
      className="ef-campo"
      value={p[nome]}
      maxLength={80}
      placeholder={dica}
      aria-label={dica}
      onChange={(e) => {
        const { value } = e.target
        mudar((q) => ({ ...q, [nome]: value }), `${nome}:${p.id}`)
      }}
    />
  )
  return (
    <div className="ef-pontas">
      {campo('rotuloDe', 'Rótulo da menor nota (ex.: Péssimo)')}
      {campo('rotuloAte', 'Rótulo da maior nota (ex.: Excelente)')}
    </div>
  )
}

function EditaNota({ p, mudar }) {
  return (
    <>
      <div inert>
        <Nota p={{ ...p, id: `${p.id}-ver`, rotuloDe: '', rotuloAte: '' }} valor={null} travada />
      </div>
      <Pontas p={p} mudar={mudar} />
      {p.tipo === 'nota' && (
        <div className="ef-chaves">
          <label className="ef-ajuste">
            De
            <select className="ef-campo" value={p.de} onChange={(e) => mudar((q) => ({ ...q, de: Number(e.target.value) }))}>
              <option>0</option>
              <option>1</option>
            </select>
          </label>
          <label className="ef-ajuste">
            até
            <select className="ef-campo" value={p.ate} onChange={(e) => mudar((q) => ({ ...q, ate: Number(e.target.value) }))}>
              {Array.from({ length: 9 }, (_, i) => (
                <option key={i + 2}>{i + 2}</option>
              ))}
            </select>
          </label>
          <label className="ef-ajuste">
            Símbolo
            <select
              className="ef-campo"
              value={p.simbolo}
              onChange={(e) => {
                const simbolo = e.target.value
                mudar((q) => ({ ...q, simbolo }))
              }}
            >
              {SIMBOLOS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.rotulo}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </>
  )
}

function EditaLikert({ p, mudar }) {
  return (
    <div className="ef-likert">
      <div>
        <h4>Afirmações (linhas)</h4>
        <ListaDeTextos itens={p.linhas} rotulo="Afirmação" aoMudar={(fn, m) => mudar((q) => ({ ...q, linhas: fn(q.linhas) }), m)} />
      </div>
      <div>
        <h4>Respostas (colunas)</h4>
        <ListaDeTextos
          itens={p.colunas}
          rotulo="Coluna"
          minimo={2}
          aoMudar={(fn, m) => mudar((q) => ({ ...q, colunas: fn(q.colunas) }), m)}
        />
      </div>
    </div>
  )
}

const EDITA = {
  opcao: EditaOpcoes,
  texto: EditaTexto,
  nota: EditaNota,
  nps: EditaNota,
  likert: EditaLikert,
  ranking: ({ p, mudar }) => (
    <ListaDeTextos
      itens={p.opcoes}
      rotulo="Opção"
      minimo={2}
      marcador={(i) => <span className="ef-item__n">{i + 1}</span>}
      aoMudar={(fn, m) => mudar((q) => ({ ...q, opcoes: fn(q.opcoes) }), m)}
    />
  ),
  data: () => <div className="ef-exemplo">A pessoa escolhe o dia no calendário</div>,
  arquivo: ({ p, mudar }) => (
    <>
      <div className="ef-exemplo">A pessoa anexa o arquivo (até 10 MB cada), e ele fica guardado no SharePoint</div>
      <div className="ef-chaves">
        <label className="ef-ajuste">
          Quantos arquivos
          <select className="ef-campo" value={p.quantos} onChange={(e) => mudar((q) => ({ ...q, quantos: Number(e.target.value) }))}>
            {Array.from({ length: LIMITES.arquivos }, (_, i) => (
              <option key={i + 1}>{i + 1}</option>
            ))}
          </select>
        </label>
      </div>
    </>
  ),
  secao: () => null,
}

/**
 * `mudar(fn, marca)` muda ESTA pergunta. `acoes`: { subir, descer, duplicar,
 * excluir }. `alca`: os eventos de arrastar. `destinos`: para onde a
 * ramificacao pode ir.
 */
export default function CartaoPergunta({
  pergunta: p,
  numero,
  editando,
  selecionada,
  faltas,
  destinos,
  mudar,
  acoes,
  alca,
  primeira,
  ultima,
  aoFalhar,
  ...caixa
}) {
  const titulo = useRef(null)
  const [comDescricao, setComDescricao] = useState(Boolean(p.descricao))
  const Corpo = EDITA[p.tipo]
  const ehSecao = p.tipo === 'secao'
  const nome = ehSecao ? 'Seção' : `Pergunta ${numero}`

  /* o cartao aberto recebe o cursor no texto da pergunta, menos quando ele
     abriu porque alguem clicou direto num campo */
  useEffect(() => {
    if (!editando) return
    const campo = titulo.current
    if (campo && !campo.closest('article').contains(document.activeElement?.closest('input, textarea, select'))) {
      campo.focus({ preventScroll: true })
      campo.setSelectionRange(campo.value.length, campo.value.length)
    }
  }, [editando])

  const porImagem = (imagem) => mudar((q) => ({ ...q, imagem }))

  return (
    <article
      className={`ef-cartao ${ehSecao ? 'ef-cartao--secao' : ''} ${editando ? 'is-editando' : ''} ${selecionada ? 'is-selecionada' : ''} ${
        faltas.length > 0 ? 'has-falta' : ''
      }`.replace(/\s+/g, ' ')}
      tabIndex={-1}
      aria-label={`${nome}: ${p.titulo || 'sem texto'}`}
      data-pergunta={p.id}
      {...caixa}
    >
      <div className="ef-cartao__barra">
        <span className="ef-alca" draggable title="Arraste para mudar de lugar" {...alca}>
          <GripVertical size={17} aria-hidden="true" />
        </span>
        <span className="ef-cartao__tipo">{NOME_DO_TIPO[p.tipo]}</span>
        <span className="ef-espaco" />
        <button type="button" className="ef-icone" onClick={acoes.subir} disabled={primeira} title="Subir (Alt+↑)" aria-label={`Subir ${nome}`}>
          <ArrowUp size={16} aria-hidden="true" />
        </button>
        <button type="button" className="ef-icone" onClick={acoes.descer} disabled={ultima} title="Descer (Alt+↓)" aria-label={`Descer ${nome}`}>
          <ArrowDown size={16} aria-hidden="true" />
        </button>
        <button type="button" className="ef-icone" onClick={acoes.duplicar} title="Duplicar (Ctrl+D)" aria-label={`Duplicar ${nome}`}>
          <Copy size={16} aria-hidden="true" />
        </button>
        <button type="button" className="ef-icone ef-icone--perigo" onClick={acoes.excluir} title="Excluir (Delete)" aria-label={`Excluir ${nome}`}>
          <Trash2 size={16} aria-hidden="true" />
        </button>
      </div>

      {editando ? (
        <div className="ef-cartao__edita">
          <div className="ef-titulo">
            {!ehSecao && <span className="ef-titulo__n">{numero}.</span>}
            <AreaDeTexto
              campoRef={titulo}
              className="ef-campo ef-titulo__campo"
              valor={p.titulo}
              placeholder={ehSecao ? 'Título da seção' : 'Escreva a pergunta'}
              aria-label={ehSecao ? 'Título da seção' : 'Texto da pergunta'}
              maxLength={LIMITES.titulo}
              aoMudar={(v) => mudar((q) => ({ ...q, titulo: v }), `titulo:${p.id}`)}
            />
            <BotaoDeImagem className="ef-icone" title="Inserir imagem (ou cole com Ctrl+V)" aria-label="Inserir imagem" aoEscolher={porImagem} aoFalhar={aoFalhar}>
              <ImagePlus size={18} aria-hidden="true" />
            </BotaoDeImagem>
          </div>

          {comDescricao || ehSecao ? (
            <AreaDeTexto
              className="ef-campo ef-descricao"
              valor={p.descricao}
              placeholder={ehSecao ? 'Descrição da seção (opcional)' : 'Subtítulo: uma explicação abaixo da pergunta'}
              aria-label={ehSecao ? 'Descrição da seção' : 'Subtítulo da pergunta'}
              maxLength={LIMITES.descricao}
              aoMudar={(v) => mudar((q) => ({ ...q, descricao: v }), `descricao:${p.id}`)}
            />
          ) : (
            <button type="button" className="ef-link" onClick={() => setComDescricao(true)}>
              Adicionar subtítulo
            </button>
          )}

          {p.imagem && (
            <figure className="ef-imagem">
              <img src={p.imagem} alt="Imagem da pergunta" />
              <button type="button" className="ef-icone" onClick={() => porImagem(null)} title="Tirar a imagem" aria-label="Tirar a imagem">
                <X size={17} aria-hidden="true" />
              </button>
            </figure>
          )}

          <Corpo p={p} mudar={mudar} destinos={destinos} />

          {!ehSecao && (
            <footer className="ef-cartao__pe">
              <Chave marcada={p.obrigatoria} aoMudar={(v) => mudar((q) => ({ ...q, obrigatoria: v }))}>
                Obrigatória
              </Chave>
            </footer>
          )}
        </div>
      ) : (
        <div className="ef-cartao__ver" inert>
          {ehSecao ? (
            <>
              <h3>{p.titulo || <em>Seção sem título</em>}</h3>
              {p.descricao && <p>{p.descricao}</p>}
              {p.imagem && <img className="fq__imagem" src={p.imagem} alt="" />}
            </>
          ) : (
            <Pergunta pergunta={p} numero={numero} travada />
          )}
        </div>
      )}

      {faltas.map((falta) => (
        <p key={falta} className="ef-falta">
          {falta}
        </p>
      ))}
    </article>
  )
}
