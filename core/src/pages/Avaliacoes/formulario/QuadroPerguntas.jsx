import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Copy, ImagePlus, Plus, Trash2, X } from 'lucide-react'
import {
  LIMITES,
  MENU,
  copiarPergunta,
  lerPerguntas,
  novaPergunta,
  numerosDasPerguntas,
  semDesvioPerdido,
} from '@/domain/formularioEquipe'
import { prepararIlustracao } from '@/utils/imagem'
import CartaoPergunta, { AreaDeTexto, BotaoDeImagem, Chave } from './CartaoPergunta'
import ICONE_DO_TIPO from './icones'

/* ============================================================
   A aba "Perguntas" do editor de formularios (atualizacao 75).

   Clicar abre o cartao; Ctrl+clique soma a selecao e Shift+clique pega do
   ultimo ate aqui. Com cartoes escolhidos (e fora dos campos de texto):

     setas                andam; com Shift, esticam a selecao
     Alt + setas          mudam de lugar      Enter       abre
     Ctrl+C / X / V       copiam, recortam, colam — tambem entre formularios
     Ctrl+D               duplica             Delete      exclui
     Ctrl+A               todas               Esc         solta

   O Ctrl+Z, o Ctrl+Y e o Ctrl+S sao da pagina (EditorFormulario.jsx).
   Colar ou soltar uma imagem num cartao poe ela na pergunta.
   ============================================================ */

/* o formato do que vai para a area de transferencia: so o editor le */
const FORMATO = 'application/x-atmosfera-perguntas'

/** A pessoa esta escrevendo? Entao a tecla e do campo, e nao do cartao. */
export const escrevendo = (alvo) =>
  Boolean(alvo?.closest?.('textarea, select, input:not([type=checkbox]):not([type=radio]), [contenteditable=true]'))

function MenuDePerguntas({ aoEscolher, aoFechar = null, rotulo, semTipos = [] }) {
  const caixa = useRef(null)
  useEffect(() => {
    if (aoFechar) caixa.current?.querySelector('button')?.focus()
  }, [aoFechar])
  return (
    <div
      className="ef-menu"
      role="group"
      aria-label={rotulo}
      ref={caixa}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && aoFechar) {
          e.preventDefault()
          aoFechar()
        }
      }}
    >
      {MENU.filter((m) => !semTipos.includes(m.tipo)).map((m) => {
        const Icone = ICONE_DO_TIPO[m.id]
        return (
          <button key={m.id} type="button" onClick={() => aoEscolher(m.id)}>
            <Icone size={19} strokeWidth={1.8} aria-hidden="true" />
            <span>
              <strong>{m.rotulo}</strong>
              <em>{m.dica}</em>
            </span>
          </button>
        )
      })}
      {aoFechar && (
        <button type="button" className="ef-menu__fecha ef-icone" onClick={aoFechar} title="Fechar" aria-label="Fechar">
          <X size={17} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

/**
 * `mudar(fn, marca)`: muda o formulario inteiro (useHistorico).
 * `faltas`: [{ id, texto }] do que impede o envio. `focar`: { id, vez } — a
 * pagina pede para abrir uma pergunta. `ativo`: false com um pop-up na frente.
 * `semTipos`: os tipos de pergunta que este formulario nao aceita.
 */
export default function QuadroPerguntas({ formulario: f, mudar, faltas, focar, ativo, avisar, semTipos = [] }) {
  const { perguntas } = f
  const [sel, setSel] = useState({ ids: [], editando: null, ancora: null })
  /* onde o menu de tipos esta aberto: o indice da pergunta nova */
  const [menuEm, setMenuEm] = useState(null)
  const [arrastando, setArrastando] = useState(null)
  const [alvo, setAlvo] = useState(null)
  const quadro = useRef(null)
  const numeros = useMemo(() => numerosDasPerguntas(perguntas), [perguntas])

  /* o desfazer pode tirar a pergunta que estava escolhida */
  const existem = new Set(perguntas.map((p) => p.id))
  const ids = sel.ids.filter((id) => existem.has(id))
  const editando = existem.has(sel.editando) ? sel.editando : null
  const indiceDe = (id) => perguntas.findIndex((p) => p.id === id)

  const cartao = (id) => quadro.current?.querySelector(`[data-pergunta="${id}"]`)
  const levarFoco = (id) =>
    setTimeout(() => {
      const el = cartao(id)
      el?.focus({ preventScroll: true })
      el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }, 0)
  const levarVista = (id) => setTimeout(() => cartao(id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60)

  const abrir = (id) => {
    setSel({ ids: [id], editando: id, ancora: id })
    levarVista(id)
  }
  const escolher = (novas, ancora = novas.at(-1) ?? null) => setSel({ ids: novas, editando: null, ancora })

  useEffect(() => {
    if (focar?.id) abrir(focar.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focar])

  /* ---------------- mexer na lista ---------------- */

  const mudarLista = (fn, marca) =>
    mudar((atual) => {
      const nova = semDesvioPerdido(fn(atual.perguntas))
      return nova === atual.perguntas ? atual : { ...atual, perguntas: nova }
    }, marca)

  /* mudar a ordem (ou tirar uma pergunta) pode cortar um "Ir para" */
  const contaDesvios = (lista) => lista.reduce((n, p) => n + (p.opcoes?.filter((o) => o.irPara).length ?? 0), 0)
  const reordenar = (nova) => {
    const perdidos = contaDesvios(nova) - contaDesvios(semDesvioPerdido(nova))
    mudarLista(() => nova)
    if (perdidos > 0) {
      avisar(`${perdidos} desvio${perdidos === 1 ? '' : 's'} da ramificação saiu${perdidos === 1 ? '' : 'ram'}: só dá para pular para a frente. Ctrl+Z desfaz.`)
    }
  }

  const inserir = (novas, indice) => {
    const cabem = novas.slice(0, LIMITES.perguntas - perguntas.length)
    if (cabem.length < novas.length) avisar(`O formulário vai até ${LIMITES.perguntas} perguntas.`)
    if (cabem.length === 0) return false
    mudarLista((lista) => [...lista.slice(0, indice), ...cabem, ...lista.slice(indice)])
    return cabem
  }

  const adicionar = (tipo, indice) => {
    const nova = novaPergunta(tipo)
    setMenuEm(null)
    if (inserir([nova], indice)) abrir(nova.id)
  }

  const emOrdem = (lista) => perguntas.filter((p) => lista.includes(p.id))

  const duplicar = (lista) => {
    const copias = emOrdem(lista).map(copiarPergunta)
    const depois = Math.max(...lista.map(indiceDe)) + 1
    const postas = inserir(copias, depois)
    if (!postas) return
    if (postas.length === 1) abrir(postas[0].id)
    else escolher(postas.map((p) => p.id))
  }

  const excluir = (lista) => {
    const primeiro = Math.min(...lista.map(indiceDe))
    const restam = perguntas.filter((p) => !lista.includes(p.id))
    reordenar(restam)
    const vizinha = restam[Math.min(primeiro, restam.length - 1)]
    escolher(vizinha ? [vizinha.id] : [])
    if (vizinha) levarFoco(vizinha.id)
  }

  const moverPara = (lista, indice) => {
    const vao = emOrdem(lista)
    const nova = [
      ...perguntas.slice(0, indice).filter((p) => !lista.includes(p.id)),
      ...vao,
      ...perguntas.slice(indice).filter((p) => !lista.includes(p.id)),
    ]
    if (nova.some((p, i) => p !== perguntas[i])) reordenar(nova)
  }

  const moverPasso = (lista, passo) => {
    const lugares = lista.map(indiceDe)
    const indice = passo < 0 ? Math.min(...lugares) - 1 : Math.max(...lugares) + 2
    if (indice < 0 || indice > perguntas.length) return
    moverPara(lista, indice)
    levarVista(lista[0])
  }

  const mudarUma = (id) => (fn, marca) => mudarLista((lista) => lista.map((p) => (p.id === id ? fn(p) : p)), marca)

  const porImagem = async (id, arquivo) => {
    try {
      const imagem = await prepararIlustracao(arquivo)
      mudarUma(id)((p) => ({ ...p, imagem }))
    } catch (e) {
      avisar(e.message)
    }
  }

  /* ---------------- mouse ---------------- */

  const clicar = (evento, id) => {
    if (evento.shiftKey && sel.ancora && existem.has(sel.ancora)) {
      evento.preventDefault()
      const [de, ate] = [indiceDe(sel.ancora), indiceDe(id)].sort((a, b) => a - b)
      setSel({ ids: perguntas.slice(de, ate + 1).map((p) => p.id), editando: null, ancora: sel.ancora })
      window.getSelection()?.removeAllRanges()
      return
    }
    if (evento.ctrlKey || evento.metaKey) {
      escolher(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id], id)
      return
    }
    if (editando !== id) abrir(id)
  }

  const alcaDe = (id) => ({
    onDragStart: (e) => {
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', '')
      e.dataTransfer.setDragImage(cartao(id), 24, 20)
      setArrastando(ids.includes(id) ? ids : [id])
    },
    onDragEnd: () => {
      setArrastando(null)
      setAlvo(null)
    },
  })

  const temArquivo = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files')

  const sobre = (evento, indice) => {
    if (arrastando) {
      evento.preventDefault()
      const { top, height } = evento.currentTarget.getBoundingClientRect()
      setAlvo(indice + (evento.clientY > top + height / 2 ? 1 : 0))
    } else if (temArquivo(evento)) evento.preventDefault()
  }

  const soltar = (evento, id) => {
    if (arrastando) {
      evento.preventDefault()
      if (alvo !== null) moverPara(arrastando, alvo)
      setArrastando(null)
      setAlvo(null)
      return
    }
    const imagem = [...(evento.dataTransfer?.files ?? [])].find((a) => a.type.startsWith('image/'))
    if (!imagem) return
    evento.preventDefault()
    porImagem(id, imagem)
  }

  /* ---------------- teclado e area de transferencia ---------------- */

  /* os ouvintes ficam na janela (o foco pode estar em qualquer lugar do
     quadro) e chamam sempre a versao de agora */
  const agora = useRef({})
  agora.current.teclar = (e) => {
    if (e.defaultPrevented) return
    const ctrl = e.ctrlKey || e.metaKey
    const tecla = e.key.toLowerCase()
    const alvos = ids.length > 0 ? ids : editando ? [editando] : []

    if (ctrl && tecla === 'd') {
      e.preventDefault()
      if (alvos.length > 0) duplicar(alvos)
      return
    }
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && alvos.length > 0) {
      e.preventDefault()
      moverPasso(alvos, e.key === 'ArrowUp' ? -1 : 1)
      return
    }
    if (e.key === 'Escape') {
      if (editando) {
        escolher([editando])
        levarFoco(editando)
      } else if (ids.length > 0) escolher([])
      return
    }
    if (escrevendo(e.target) || e.altKey) return

    if (ctrl && tecla === 'a') {
      e.preventDefault()
      escolher(perguntas.map((p) => p.id))
      return
    }
    if (ctrl) return
    /* daqui para baixo, so com o foco no quadro (e nao num botao da barra) */
    const noCartao = e.target === document.body || e.target.matches?.('[data-pergunta]')
    if (!noCartao) return

    if ((e.key === 'Delete' || e.key === 'Backspace') && alvos.length > 0) {
      e.preventDefault()
      excluir(alvos)
    } else if (e.key === 'Enter' && alvos.length > 0) {
      e.preventDefault()
      abrir(alvos[0])
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && perguntas.length > 0) {
      e.preventDefault()
      const passo = e.key === 'ArrowUp' ? -1 : 1
      const de = e.shiftKey ? (alvos.length > 0 ? indiceDe(sel.ponta ?? alvos.at(-1)) : -1) : alvos.length > 0 ? indiceDe(alvos.at(passo < 0 ? 0 : -1)) : passo < 0 ? perguntas.length : -1
      const para = Math.min(Math.max(de + passo, 0), perguntas.length - 1)
      const id = perguntas[para].id
      if (e.shiftKey && sel.ancora) {
        const [a, b] = [indiceDe(sel.ancora), para].sort((x, y) => x - y)
        setSel({ ids: perguntas.slice(a, b + 1).map((p) => p.id), editando: null, ancora: sel.ancora, ponta: id })
      } else escolher([id])
      levarFoco(id)
    }
  }

  agora.current.copiar = (e, recortar) => {
    if (escrevendo(e.target) || ids.length === 0 || String(window.getSelection())) return
    const lista = emOrdem(ids)
    e.preventDefault()
    e.clipboardData.setData(FORMATO, JSON.stringify(lista))
    e.clipboardData.setData('text/plain', lista.map((p) => [p.titulo, ...(p.opcoes ?? []).map((o) => `- ${o.texto}`)].join('\n')).join('\n\n'))
    if (recortar) excluir(ids)
  }

  agora.current.colar = (e) => {
    const onde = editando ?? ids.at(-1) ?? null
    const imagem = [...(e.clipboardData?.files ?? [])].find((a) => a.type.startsWith('image/'))
    if (imagem && onde) {
      e.preventDefault()
      porImagem(onde, imagem)
      return
    }
    if (escrevendo(e.target)) return
    let coladas = []
    try {
      const lidas = lerPerguntas(JSON.parse(e.clipboardData.getData(FORMATO) || '[]'))
      coladas = lidas.filter((p) => !semTipos.includes(p.tipo)).map(copiarPergunta)
      if (coladas.length < lidas.length) avisar('A pergunta de carregar arquivo não foi colada: no formulário do cliente ela não entra.')
    } catch {
      /* nao e nosso: nada a colar */
    }
    if (coladas.length === 0) return
    e.preventDefault()
    const postas = inserir(coladas, onde ? indiceDe(onde) + 1 : perguntas.length)
    if (!postas) return
    escolher(postas.map((p) => p.id))
    levarFoco(postas[0].id)
  }

  useEffect(() => {
    if (!ativo) return undefined
    const teclar = (e) => agora.current.teclar(e)
    const copiar = (e) => agora.current.copiar(e, false)
    const recortar = (e) => agora.current.copiar(e, true)
    const colar = (e) => agora.current.colar(e)
    window.addEventListener('keydown', teclar)
    document.addEventListener('copy', copiar)
    document.addEventListener('cut', recortar)
    document.addEventListener('paste', colar)
    return () => {
      window.removeEventListener('keydown', teclar)
      document.removeEventListener('copy', copiar)
      document.removeEventListener('cut', recortar)
      document.removeEventListener('paste', colar)
    }
  }, [ativo])

  /* ---------------- a tela ---------------- */

  const destinosDe = (indice) =>
    perguntas.slice(indice + 1).map((p) => {
      const titulo = p.titulo.length > 40 ? `${p.titulo.slice(0, 40)}...` : p.titulo || 'sem texto'
      return { id: p.id, rotulo: p.tipo === 'secao' ? `Seção: ${titulo}` : `${numeros.get(p.id)}. ${titulo}` }
    })

  const cheio = perguntas.length >= LIMITES.perguntas
  const todasObrigatorias = emOrdem(ids).filter((p) => p.tipo !== 'secao').every((p) => p.obrigatoria)
  const semCartao = () => sel.ids.length > 0 && escolher([])
  const faltaGeral = faltas.filter((x) => x.id === null)

  return (
    <div className="ef-quadro" ref={quadro} style={{ '--cor-do-formulario': f.cor }}>
      <section className="ef-capa" onPointerDown={semCartao}>
        {f.imagem && (
          <figure className="ef-capa__imagem">
            <img src={f.imagem} alt="Imagem do formulário" />
            <button type="button" className="ef-icone" onClick={() => mudar((d) => ({ ...d, imagem: null }))} title="Tirar a imagem" aria-label="Tirar a imagem do formulário">
              <X size={17} aria-hidden="true" />
            </button>
          </figure>
        )}
        <div className="ef-titulo">
          <AreaDeTexto
            className="ef-campo ef-capa__titulo"
            valor={f.titulo}
            placeholder="Título do formulário"
            aria-label="Título do formulário"
            maxLength={LIMITES.titulo}
            autoFocus={!f.titulo}
            aoMudar={(v) => mudar((d) => ({ ...d, titulo: v }), 'titulo')}
          />
          <BotaoDeImagem
            className="ef-icone"
            title="Inserir imagem no topo"
            aria-label="Inserir imagem no topo"
            aoEscolher={(imagem) => mudar((d) => ({ ...d, imagem }))}
            aoFalhar={avisar}
          >
            <ImagePlus size={19} aria-hidden="true" />
          </BotaoDeImagem>
        </div>
        <AreaDeTexto
          className="ef-campo ef-descricao"
          valor={f.descricao}
          placeholder="Mensagem para quem vai responder (opcional)"
          aria-label="Mensagem para quem vai responder"
          maxLength={LIMITES.descricao}
          aoMudar={(v) => mudar((d) => ({ ...d, descricao: v }), 'descricao')}
        />
        {faltaGeral.map((x) => (
          <p key={x.texto} className="ef-falta">
            {x.texto}
          </p>
        ))}
      </section>

      {perguntas.map((p, i) => (
        <div
          key={p.id}
          className={`ef-vaga ${arrastando?.includes(p.id) ? 'is-arrastado' : ''} ${arrastando && alvo === i ? 'is-alvo' : ''} ${
            arrastando && alvo === perguntas.length && i === perguntas.length - 1 ? 'is-alvo-fim' : ''
          }`.trim()}
          onDragOver={(e) => sobre(e, i)}
          onDrop={(e) => soltar(e, p.id)}
        >
          {menuEm === i ? (
            <MenuDePerguntas rotulo="Adicionar aqui" semTipos={semTipos} aoEscolher={(t) => adicionar(t, i)} aoFechar={() => setMenuEm(null)} />
          ) : (
            <button
              type="button"
              className="ef-entre"
              onClick={() => setMenuEm(i)}
              disabled={cheio}
              title="Adicionar pergunta aqui"
              aria-label={`Adicionar pergunta antes da ${i + 1}ª`}
            >
              <Plus size={15} aria-hidden="true" />
            </button>
          )}
          <CartaoPergunta
            pergunta={p}
            numero={numeros.get(p.id)}
            editando={editando === p.id}
            selecionada={ids.includes(p.id)}
            faltas={faltas.filter((x) => x.id === p.id).map((x) => x.texto.replace(/^Pergunta \d+: /, ''))}
            destinos={destinosDe(i)}
            mudar={mudarUma(p.id)}
            acoes={{
              subir: () => moverPasso([p.id], -1),
              descer: () => moverPasso([p.id], 1),
              duplicar: () => duplicar([p.id]),
              excluir: () => excluir([p.id]),
            }}
            alca={alcaDe(p.id)}
            primeira={i === 0}
            ultima={i === perguntas.length - 1}
            aoFalhar={avisar}
            onClick={(e) => {
              if (!e.target.closest('.ef-cartao__barra button')) clicar(e, p.id)
            }}
          />
        </div>
      ))}

      {perguntas.length === 0 || menuEm === perguntas.length ? (
        <div className="ef-novo">
          <p>{perguntas.length === 0 ? 'Comece pela primeira pergunta' : 'Adicionar pergunta'}</p>
          <MenuDePerguntas
            rotulo="Tipos de pergunta"
            semTipos={semTipos}
            aoEscolher={(t) => adicionar(t, perguntas.length)}
            aoFechar={perguntas.length === 0 ? null : () => setMenuEm(null)}
          />
        </div>
      ) : (
        <button type="button" className="ef-adicionar" onClick={() => setMenuEm(perguntas.length)} disabled={cheio}>
          <Plus size={18} aria-hidden="true" /> Adicionar pergunta
        </button>
      )}

      {ids.length > 1 && (
        <div className="ef-varias" role="toolbar" aria-label="Perguntas selecionadas">
          <strong>{ids.length} selecionadas</strong>
          <Chave
            marcada={todasObrigatorias}
            aoMudar={(v) => mudarLista((lista) => lista.map((p) => (ids.includes(p.id) && p.tipo !== 'secao' ? { ...p, obrigatoria: v } : p)))}
          >
            Obrigatória
          </Chave>
          <button type="button" className="ef-icone" onClick={() => moverPasso(ids, -1)} title="Subir (Alt+↑)" aria-label="Subir as selecionadas">
            <ArrowUp size={17} aria-hidden="true" />
          </button>
          <button type="button" className="ef-icone" onClick={() => moverPasso(ids, 1)} title="Descer (Alt+↓)" aria-label="Descer as selecionadas">
            <ArrowDown size={17} aria-hidden="true" />
          </button>
          <button type="button" className="ef-icone" onClick={() => duplicar(ids)} title="Duplicar (Ctrl+D)" aria-label="Duplicar as selecionadas">
            <Copy size={17} aria-hidden="true" />
          </button>
          <button type="button" className="ef-icone ef-icone--perigo" onClick={() => excluir(ids)} title="Excluir (Delete)" aria-label="Excluir as selecionadas">
            <Trash2 size={17} aria-hidden="true" />
          </button>
          <button type="button" className="ef-icone" onClick={() => escolher([])} title="Soltar (Esc)" aria-label="Soltar a seleção">
            <X size={17} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  )
}
