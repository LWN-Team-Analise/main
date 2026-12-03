import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Archive,
  Armchair,
  BrickWall,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cylinder,
  DoorOpen,
  Frame,
  MapPin,
  Maximize2,
  Minus,
  Pencil,
  Plus,
  RectangleHorizontal,
  Ruler,
  Type,
  Undo2,
} from 'lucide-react'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import Modal from '@/components/Modal/Modal'
import Seletor from '@/components/Seletor/Seletor'
import { CampoTexto } from '@/components/Campo/Campo'
import { useDados } from '@/context/DadosContext'
import { detalheDoEquipamento, rotuloDoTipo, situacaoDoEquipamento, tituloDoEquipamento } from '@/domain/equipamentos'
import { chaveDoCargo } from '@/domain/obras'
import {
  FERRAMENTAS,
  FORMAS,
  NOVO_ELEMENTO,
  ROTULO_ELEMENTO,
  ROTULO_FORMA,
  SALA_MAXIMA,
  SALA_MINIMA,
  cadeirasEmVolta,
  comPessoa,
  corHex,
  ehPosto,
  girar,
  limparElementos,
  metros,
  novoId,
  postoTemPessoa,
  tamanhoDaForma,
  temTamanho,
} from '@/domain/planta'
import { carregarSalas, criarSala, excluirSala, porNoPosto, salvarSala } from '@/services/plantaService'
import Aparelho, { emDestaque } from './Aparelho'
import ModalEquipamento from './ModalEquipamento'
import PlantaDesenho from './PlantaDesenho'
import Inspetor, { IconeDaForma } from './PlantaInspetor'
import PostoPainel from './PostoPainel'
import './Planta.css'

const ZOOMS = [0.5, 0.75, 1, 1.5, 2, 3, 4]
const ICONES = {
  mesa: RectangleHorizontal,
  cadeira: Armchair,
  posto: MapPin,
  bloco: Archive,
  sala: Frame,
  pilar: Cylinder,
  parede: BrickWall,
  porta: DoorOpen,
  texto: Type,
}
const primeiroNome = (nome) => String(nome ?? '').trim().split(/\s+/)[0] ?? ''
const limitarSala = (cm) => Math.min(SALA_MAXIMA, Math.max(SALA_MINIMA, Math.round(cm) || SALA_MINIMA))
/* a sala como a tela usa: os elementos limpos (e os antigos no formato novo) */
const normalizarSala = (s) => ({ ...s, elementos: limparElementos(s.elementos) })
const um = (v) => Math.round(v * 10) / 10

/**
 * A PLANTA DO ESCRITORIO (atualizacao 65), a vista "Planta" do Inventario.
 *
 * Uma sala por vez: o seletor (e as setas) troca. Os postos com itens viram
 * os pinos do Buscar do iPhone (PlantaDesenho); passar o mouse mostra a
 * previa e o clique abre o posto (PostoPainel): quem senta ali e os itens,
 * para trocar, alterar ou retirar.
 *
 * "Editar planta" (`editar_planta`) abre a sala num rascunho: o painel da
 * direita mostra a SALA (nome, largura e altura) e o elemento escolhido; as
 * bordas da sala arrastam no desenho. Inclui, move, redimensiona, gira,
 * espelha, duplica e exclui; "Desfazer" (Ctrl+Z) volta um passo. So o
 * "Salvar" grava; se outra pessoa salvou a sala no meio, a tela pergunta.
 */
export default function Planta({ equipamentos, aoMudarEquipamentos }) {
  const { pode, equipe, cargos, cargoPorChave } = useDados()
  const podeEditar = pode('editar_planta')
  const podeEditarItem = pode('editar_equipamentos')

  const [salas, setSalas] = useState(null)
  const [erro, setErro] = useState('')
  const [recado, setRecado] = useState('')
  const [salaId, setSalaId] = useState(null)
  /* a sala em edicao (null = so vendo) e os passos para o Desfazer */
  const [rascunho, setRascunho] = useState(null)
  const [historico, setHistorico] = useState([])
  const rascunhoAgora = useRef(null)
  rascunhoAgora.current = rascunho
  const [selecionado, setSelecionado] = useState(null)
  const [zoom, setZoom] = useState(() => (typeof window !== 'undefined' && window.innerWidth < 700 ? 2 : 1))
  const [postoId, setPostoId] = useState(null)
  const [previa, setPrevia] = useState(null)
  const [salvando, setSalvando] = useState(false)
  const [conflito, setConflito] = useState(false)
  const [novaSala, setNovaSala] = useState(null)
  const [excluindo, setExcluindo] = useState(false)
  /* o cadastro aberto por cima do posto: { alvo, porAqui, trocaCom } */
  const [cadastro, setCadastro] = useState(null)

  const ler = useCallback(async () => {
    try {
      const lista = (await carregarSalas()).map(normalizarSala)
      setSalas(lista)
      setErro('')
      setSalaId((atual) => (lista.some((s) => s.id === atual) ? atual : lista[0]?.id ?? null))
    } catch (falha) {
      setErro(falha.message)
      setSalas((atual) => atual ?? [])
    }
  }, [])

  useEffect(() => {
    ler()
  }, [ler])

  const todos = useMemo(() => equipamentos ?? [], [equipamentos])
  const salaAtual = salas?.find((s) => s.id === salaId) ?? null
  const mostrada = rascunho ?? salaAtual
  const editando = Boolean(rascunho)

  const pessoaPorId = useCallback((id) => equipe.find((p) => String(p.id) === String(id)) ?? null, [equipe])

  /* o nome curto no desenho (o primeiro nome; `fraco` = o nome do PDF,
     ate escolherem a pessoa) e o inteiro no painel */
  const nomeCurto = useCallback(
    (el) => {
      if (el.tipo === 'posto') return { texto: el.nome || 'Posto', fraco: false }
      if (el.tipo === 'bloco') return { texto: el.rotulo || 'Armário', fraco: false }
      const p = el.usuarioId ? pessoaPorId(el.usuarioId) : null
      return p ? { texto: primeiroNome(p.nome), fraco: false } : { texto: el.apelido || '', fraco: true }
    },
    [pessoaPorId],
  )
  const nomeDoPosto = useCallback(
    (el) => {
      if (el.tipo === 'posto') return el.nome || 'Posto'
      if (el.tipo === 'bloco') return el.rotulo || 'Armário'
      const p = el.usuarioId ? pessoaPorId(el.usuarioId) : null
      return p?.nome ?? (el.apelido || 'Posto sem nome')
    },
    [pessoaPorId],
  )

  /* a cor do setor (o cargo do quadro), sem a opacidade */
  const corDoSetor = useCallback((chave) => (chave ? corHex(cargoPorChave(chave)?.cor) : null), [cargoPorChave])
  const opcoesDeSetor = useMemo(
    () =>
      (cargos ?? [])
        .map((c) => ({ valor: c.chave, rotulo: c.nome, cor: corHex(c.cor) ?? undefined }))
        .filter((o) => o.valor && o.rotulo),
    [cargos],
  )
  const opcoesDePessoa = useMemo(
    () => [
      { valor: '', rotulo: 'Ninguém' },
      ...equipe
        .filter((p) => p.ativo !== false)
        .map((p) => ({ valor: String(p.id), rotulo: p.nome }))
        .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR')),
    ],
    [equipe],
  )
  /* a pessoa na cadeira; a cadeira sem setor ganha o setor dela (e a cor) */
  const pessoaNaCadeira = useCallback(
    (el, usuarioId) => {
      const novo = comPessoa(el, usuarioId || null)
      if (el.tipo !== 'cadeira' || !usuarioId || el.setor) return novo
      const chave = chaveDoCargo(pessoaPorId(usuarioId))
      const cor = corDoSetor(chave)
      return cor ? { ...novo, setor: chave, cor } : novo
    },
    [pessoaPorId, corDoSetor],
  )

  /* os itens de cada posto da sala mostrada */
  const porPosto = useMemo(() => {
    const mapa = new Map()
    for (const e of todos) {
      if (!mostrada || e.plantaSalaId !== mostrada.id || !e.plantaPosto) continue
      if (!mapa.has(e.plantaPosto)) mapa.set(e.plantaPosto, [])
      mapa.get(e.plantaPosto).push(e)
    }
    return mapa
  }, [todos, mostrada])
  const itensDoPosto = useCallback((id) => porPosto.get(id) ?? [], [porPosto])

  /* a previa fica parada na tela (num portal): rolou a pagina ou a planta,
     ela sai — o pino ja nao esta mais embaixo dela */
  useEffect(() => {
    if (!previa) return undefined
    const sair = () => setPrevia(null)
    window.addEventListener('scroll', sair, { capture: true, passive: true })
    window.addEventListener('resize', sair)
    return () => {
      window.removeEventListener('scroll', sair, { capture: true })
      window.removeEventListener('resize', sair)
    }
  }, [previa])

  /* ---------------- trocar de sala ---------------- */
  const indice = salas?.findIndex((s) => s.id === salaId) ?? -1
  const irPara = (id) => {
    setSalaId(id)
    setPostoId(null)
    setPrevia(null)
  }
  const andar = (passo) => {
    if (!salas?.length) return
    irPara(salas[(indice + passo + salas.length) % salas.length].id)
  }

  /* ---------------- edicao ---------------- */
  const entrar = () => {
    setRascunho(structuredClone(salaAtual))
    setHistorico([])
    setSelecionado(null)
    setPostoId(null)
    setPrevia(null)
    setRecado('')
  }
  const cancelar = () => {
    setRascunho(null)
    setHistorico([])
    setSelecionado(null)
    setConflito(false)
  }
  /* guarda o estado de agora para o Desfazer (antes de cada mudanca) */
  const marcar = useCallback(() => {
    const atual = rascunhoAgora.current
    if (atual) setHistorico((h) => [...h.slice(-59), atual])
  }, [])
  const desfazer = useCallback(() => {
    setHistorico((h) => {
      if (!h.length) return h
      const anterior = h[h.length - 1]
      setRascunho(anterior)
      setSelecionado((sel) => (anterior.elementos.some((e) => e.id === sel) ? sel : null))
      return h.slice(0, -1)
    })
  }, [])
  const mudarSala = useCallback((campos) => setRascunho((r) => r && { ...r, ...campos }), [])
  const mudarElemento = useCallback(
    (id, campos) => setRascunho((r) => r && { ...r, elementos: r.elementos.map((e) => (e.id === id ? { ...e, ...campos } : e)) }),
    [],
  )
  /* a mudanca de um gesto so (botao, cor, caixa): marca e muda */
  const mudarComPasso = (id, campos) => {
    marcar()
    mudarElemento(id, campos)
  }
  /* a ferramenta da barra (mesa e pilar com a forma escolhida no menu) */
  const incluir = (ferramenta, forma = null) => {
    marcar()
    const base = structuredClone(NOVO_ELEMENTO[ferramenta])
    if (forma) Object.assign(base, { forma }, tamanhoDaForma(ferramenta, forma))
    const el = {
      id: novoId(),
      x: Math.round(rascunho.largura / 2),
      y: Math.round(rascunho.altura / 2),
      rot: 0,
      espelho: false,
      ...base,
    }
    /* a porta nasce na parede de baixo, abrindo para dentro */
    if (el.tipo === 'porta') el.y = Math.round(rascunho.altura - el.h / 2)
    setRascunho((r) => ({ ...r, elementos: [...r.elementos, el] }))
    setSelecionado(el.id)
  }
  /* as cadeiras em volta da mesa, do tamanho das que ja estao na sala */
  const porCadeiras = (id) => {
    const mesa = rascunho.elementos.find((e) => e.id === id)
    if (!mesa) return
    const tamanhos = rascunho.elementos
      .filter((e) => e.tipo === 'cadeira')
      .map((e) => e.w)
      .sort((a, b) => a - b)
    const tamanho = tamanhos.length ? tamanhos[Math.floor(tamanhos.length / 2)] : 50
    const novas = cadeirasEmVolta(mesa, tamanho).map((c) => ({ ...c, cor: corDoSetor(c.setor) ?? '' }))
    marcar()
    setRascunho((r) => ({ ...r, elementos: [...r.elementos, ...novas] }))
    setRecado(`${novas.length} cadeira${novas.length === 1 ? '' : 's'} em volta da mesa. Desfazer (Ctrl+Z) tira.`)
  }
  const excluirElemento = useCallback(
    (id) => {
      marcar()
      setRascunho((r) => r && { ...r, elementos: r.elementos.filter((e) => e.id !== id) })
      setSelecionado(null)
    },
    [marcar],
  )
  const duplicar = (id) => {
    const el = rascunho.elementos.find((e) => e.id === id)
    if (!el) return
    marcar()
    /* a copia nasce encostada do lado direito (a mesa, o bloco, a parede);
       a cadeira e a porta com um vao; o resto, um pouco para o lado */
    const passo = !temTamanho(el.tipo)
      ? { x: 20, y: 20 }
      : girar(el.w * (el.tipo === 'cadeira' ? 1.3 : el.tipo === 'porta' ? 1.25 : 1), 0, el.rot ?? 0)
    /* a copia do posto nasce sem pessoa e sem itens */
    const copia = comPessoa({ ...structuredClone(el), id: novoId(), x: um(el.x + passo.x), y: um(el.y + passo.y) }, null)
    setRascunho((r) => ({ ...r, elementos: [...r.elementos, copia] }))
    setSelecionado(copia.id)
  }
  const girarElemento = (id, graus) => {
    const el = rascunho.elementos.find((e) => e.id === id)
    if (el) mudarComPasso(id, { rot: ((((el.rot ?? 0) + graus) % 360) + 360) % 360 })
  }
  /* o Ctrl+D usa o duplicar da vez (ele le o rascunho de agora) */
  const duplicarAgora = useRef(null)
  duplicarAgora.current = duplicar

  /* Delete apaga; as setas empurram 1 cm (Shift: 10); Ctrl+Z desfaz; Ctrl+D duplica; Esc solta */
  useEffect(() => {
    if (!rascunho) return undefined
    const tecla = (e) => {
      if (e.target.closest?.('input, textarea, select, [contenteditable="true"], .sel, .modal')) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        desfazer()
        return
      }
      if (!selecionado) return
      if (e.key === 'Escape') {
        setSelecionado(null)
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        if (!e.repeat) duplicarAgora.current?.(selecionado)
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        excluirElemento(selecionado)
        return
      }
      const passos = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
      if (!passos[e.key]) return
      e.preventDefault()
      const el = rascunho.elementos.find((x) => x.id === selecionado)
      if (!el) return
      if (!e.repeat) marcar()
      const m = e.shiftKey ? 10 : 1
      mudarElemento(selecionado, { x: el.x + passos[e.key][0] * m, y: el.y + passos[e.key][1] * m })
    }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [rascunho, selecionado, excluirElemento, mudarElemento, marcar, desfazer])

  /* sair da pagina com a planta mexida e sem salvar: o navegador pergunta */
  const mexida = Boolean(rascunho) && historico.length > 0
  useEffect(() => {
    if (!mexida) return undefined
    const avisar = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', avisar)
    return () => window.removeEventListener('beforeunload', avisar)
  }, [mexida])

  /* o que o servidor fez com os itens: o posto que saiu leva os itens
     junto, e a situacao segue quem senta no posto (em uso com pessoa,
     disponivel sem ninguem — a mesma conta de server/situacaoDosItens.js) */
  const conferirItens = (gravada) => {
    const postos = new Map(gravada.elementos.filter(ehPosto).map((e) => [e.id, e]))
    aoMudarEquipamentos((lista) =>
      (lista ?? []).map((e) => {
        if (e.plantaSalaId !== gravada.id) return e
        const noPosto = postos.get(e.plantaPosto)
        const novo = noPosto ? e : { ...e, plantaSalaId: null, plantaPosto: null }
        const situacao = situacaoDoEquipamento(novo, Boolean(noPosto) && postoTemPessoa(noPosto))
        return situacao === novo.situacao ? novo : { ...novo, situacao }
      }),
    )
  }

  const salvar = async (porCima = false) => {
    setSalvando(true)
    setErro('')
    try {
      const gravada = normalizarSala(await salvarSala(porCima ? { ...rascunho, atualizadoEm: null } : rascunho))
      setSalas((lista) => lista.map((s) => (s.id === gravada.id ? gravada : s)))
      conferirItens(gravada)
      setRascunho(null)
      setHistorico([])
      setSelecionado(null)
      setConflito(false)
      setRecado(`Planta da sala ${gravada.nome} salva.`)
    } catch (falha) {
      if (falha.campo === 'versao') setConflito(true)
      else setErro(falha.message)
    } finally {
      setSalvando(false)
    }
  }

  const criar = async () => {
    const nome = String(novaSala.nome ?? '').trim()
    if (!nome) return setNovaSala((n) => ({ ...n, erro: 'Dê um nome à sala.' }))
    try {
      const sala = await criarSala({
        nome,
        largura: limitarSala(Number(String(novaSala.largura).replace(',', '.')) * 100),
        altura: limitarSala(Number(String(novaSala.altura).replace(',', '.')) * 100),
      })
      setSalas((lista) => [...(lista ?? []), sala])
      setSalaId(sala.id)
      setNovaSala(null)
      setPostoId(null)
      setRascunho(structuredClone(sala))
      setHistorico([])
      setSelecionado(null)
      setRecado(`Sala ${sala.nome} criada. Inclua as mesas, as cadeiras e os postos e salve.`)
    } catch (falha) {
      setNovaSala((n) => ({ ...n, erro: falha.message }))
    }
  }

  const apagarSala = async () => {
    const alvo = salaAtual
    setExcluindo(false)
    try {
      await excluirSala(alvo.id)
      const resto = salas.filter((s) => s.id !== alvo.id)
      setSalas(resto)
      setSalaId(resto[0]?.id ?? null)
      setRascunho(null)
      setHistorico([])
      setSelecionado(null)
      aoMudarEquipamentos((lista) =>
        (lista ?? []).map((e) => {
          if (e.plantaSalaId !== alvo.id) return e
          const solto = { ...e, plantaSalaId: null, plantaPosto: null }
          return { ...solto, situacao: situacaoDoEquipamento(solto) }
        }),
      )
      setRecado(`Sala ${alvo.nome} excluída. Os itens dela ficaram sem posto.`)
    } catch (falha) {
      setErro(falha.message)
    }
  }

  /* ---------------- o posto aberto ---------------- */
  const posto = !editando && postoId ? salaAtual?.elementos.find((e) => e.id === postoId && ehPosto(e)) ?? null : null

  const aplicar = (mudados) =>
    aoMudarEquipamentos((lista) =>
      (lista ?? []).map((e) => {
        const m = mudados.find((x) => x.id === e.id)
        return m ? { ...e, plantaSalaId: m.plantaSalaId, plantaPosto: m.plantaPosto, situacao: m.situacao ?? e.situacao } : e
      }),
    )

  const mudarPessoa = async (usuarioId) => {
    const elementos = salaAtual.elementos.map((e) => (e.id === postoId ? pessoaNaCadeira(e, usuarioId) : e))
    try {
      const gravada = normalizarSala(await salvarSala({ ...salaAtual, elementos }))
      setSalas((lista) => lista.map((s) => (s.id === gravada.id ? gravada : s)))
      /* com a pessoa, os itens do posto ficam em uso; sem, disponiveis */
      conferirItens(gravada)
    } catch (falha) {
      if (falha.campo === 'versao') {
        await ler()
        throw new Error('A planta tinha mudado e foi recarregada. Escolha a pessoa de novo.')
      }
      throw falha
    }
  }
  const porItem = async (itemId, trocaCom = null) =>
    aplicar(await porNoPosto(itemId, { salaId: salaAtual.id, postoId, trocaCom }))
  const retirarItem = async (itemId) => aplicar(await porNoPosto(itemId, { salaId: null, postoId: null }))

  /* ---------------- tela ---------------- */
  if (salas === null) return <p className="equip__vazio">Carregando a planta...</p>

  const el = editando ? rascunho.elementos.find((e) => e.id === selecionado) ?? null : null
  const nPostos = mostrada ? mostrada.elementos.filter(ehPosto).length : 0
  const nItens = [...porPosto.values()].reduce((s, l) => s + l.length, 0)
  const zoomIndice = ZOOMS.indexOf(zoom)

  return (
    <div className="planta">
      {/* ---------------- a barra de cima ---------------- */}
      <div className="planta__topo">
        <div className="planta__salas">
          <button type="button" className="planta__redondo" onClick={() => andar(-1)} disabled={editando || salas.length < 2} aria-label="Sala anterior">
            <ChevronLeft size={18} />
          </button>
          <div className="planta__select">
            <Seletor
              valor={salaId ?? ''}
              aoMudar={irPara}
              opcoes={salas.map((s) => ({ valor: s.id, rotulo: s.nome }))}
              vazio="Nenhuma sala"
              desabilitado={editando || salas.length === 0}
              largo
              aria-label="Sala"
            />
          </div>
          <button type="button" className="planta__redondo" onClick={() => andar(1)} disabled={editando || salas.length < 2} aria-label="Próxima sala">
            <ChevronRight size={18} />
          </button>
        </div>

        {mostrada && (
          <div className="planta__resumo">
            <button
              type="button"
              className="planta__chip"
              onClick={podeEditar && !editando ? entrar : undefined}
              disabled={!podeEditar || editando}
              title={podeEditar && !editando ? 'Mudar o tamanho da sala' : undefined}
            >
              <Ruler size={15} />
              {metros(mostrada.largura)} × {metros(mostrada.altura)}
              {podeEditar && !editando && <Pencil size={13} className="planta__chiplapis" />}
            </button>
            <span className="planta__chip planta__chip--info">
              <MapPin size={15} />
              {nPostos} posto{nPostos === 1 ? '' : 's'} · {nItens} ite{nItens === 1 ? 'm' : 'ns'}
            </span>
          </div>
        )}

        <span className="planta__espaco" />

        {mostrada && (
          <div className="planta__zoom" role="group" aria-label="Zoom">
            <button type="button" onClick={() => setZoom(ZOOMS[Math.max(0, zoomIndice - 1)])} disabled={zoomIndice <= 0} aria-label="Afastar">
              <Minus size={16} />
            </button>
            <span className="planta__zoomvalor">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, zoomIndice + 1)])}
              disabled={zoomIndice >= ZOOMS.length - 1}
              aria-label="Aproximar"
            >
              <Plus size={16} />
            </button>
            <button type="button" onClick={() => setZoom(1)} disabled={zoom === 1} aria-label="Ver a sala inteira" title="Ver a sala inteira">
              <Maximize2 size={15} />
            </button>
          </div>
        )}

        {podeEditar && !editando && (
          <div className="planta__acoes">
            <button type="button" className="planta__botao" onClick={() => setNovaSala({ nome: '', largura: '8', altura: '5' })}>
              <Plus size={16} /> Nova sala
            </button>
            {salaAtual && (
              <button type="button" className="planta__botao planta__botao--forte" onClick={entrar}>
                <Pencil size={15} /> Editar planta
              </button>
            )}
          </div>
        )}
      </div>

      {/* ---------------- as ferramentas da edicao ---------------- */}
      {editando && (
        <div className="planta__ferramentas" role="toolbar" aria-label="Incluir na sala">
          <span className="planta__ferrtitulo">Incluir</span>
          {FERRAMENTAS.map((ferramenta) => {
            const Icone = ICONES[ferramenta]
            const rotulo = ferramenta === 'posto' ? 'Posto' : ROTULO_ELEMENTO[ferramenta]
            if (ferramenta === 'mesa' || ferramenta === 'pilar') {
              return <FerramentaComFormas key={ferramenta} rotulo={rotulo} Icone={Icone} aoEscolher={(forma) => incluir(ferramenta, forma)} />
            }
            return (
              <button key={ferramenta} type="button" className="planta__ferr" onClick={() => incluir(ferramenta)}>
                <Icone size={18} strokeWidth={1.8} />
                <span>{rotulo}</span>
              </button>
            )
          })}
          <span className="planta__espaco" />
          {historico.length > 0 && <span className="planta__naosalvo">Alterações não salvas</span>}
          <button type="button" className="planta__botao" onClick={desfazer} disabled={historico.length === 0} title="Desfazer (Ctrl+Z)">
            <Undo2 size={16} /> Desfazer
          </button>
          <button type="button" className="planta__botao" onClick={cancelar}>
            Cancelar
          </button>
          <Button type="button" onClick={() => salvar()} loading={salvando}>
            Salvar planta
          </Button>
        </div>
      )}

      {conflito && (
        <div className="planta__aviso" role="alert">
          <span>Alguém salvou esta sala enquanto você editava.</span>
          <button
            type="button"
            className="planta__botao"
            onClick={() => {
              cancelar()
              ler()
            }}
          >
            Recarregar (perde o que mudou)
          </button>
          <button type="button" className="planta__botao planta__botao--forte" onClick={() => salvar(true)}>
            Salvar por cima
          </button>
        </div>
      )}
      {erro && (
        <p className="equip__erro" role="alert">
          {erro}
        </p>
      )}
      {recado && !erro && (
        <p className="planta__recado" role="status">
          {recado}
        </p>
      )}

      {!mostrada ? (
        <div className="equip__vazio">
          <strong>Nenhuma sala na planta</strong>
          <span>{podeEditar ? 'Use "Nova sala" para desenhar a primeira.' : 'Quando alguém desenhar as salas, elas aparecem aqui.'}</span>
        </div>
      ) : (
        <div className={`planta__corpo ${editando ? 'is-editando' : ''}`.trim()}>
          <PlantaDesenho
            sala={mostrada}
            editando={editando}
            selecionado={selecionado}
            aoSelecionar={setSelecionado}
            aoMudar={mudarElemento}
            aoMudarSala={mudarSala}
            aoComecarMudanca={marcar}
            aoAbrirPosto={(id) => {
              setPostoId(id)
              setPrevia(null)
            }}
            aoPrevia={setPrevia}
            itensDoPosto={itensDoPosto}
            nomeCurto={nomeCurto}
            corDoSetor={corDoSetor}
            postoAberto={postoId}
            zoom={zoom}
            aoZoom={setZoom}
          >
            {previa && !editando && (
              <Previa
                previa={previa}
                nomes={previa.ids
                  .map((id) => mostrada.elementos.find((e) => e.id === id))
                  .filter(Boolean)
                  .map(nomeDoPosto)}
                itens={previa.ids.flatMap((id) => itensDoPosto(id))}
              />
            )}
          </PlantaDesenho>

          {editando && (
            <Inspetor
              sala={rascunho}
              el={el}
              itens={el ? itensDoPosto(el.id) : []}
              marcar={marcar}
              aoMudarSala={mudarSala}
              aoMudar={(campos) => mudarElemento(el.id, campos)}
              aoMudarComPasso={(campos) => mudarComPasso(el.id, campos)}
              aoGirar={(graus) => girarElemento(el.id, graus)}
              aoDuplicar={() => duplicar(el.id)}
              aoExcluir={() => excluirElemento(el.id)}
              aoExcluirSala={() => setExcluindo(true)}
              aoPorCadeiras={() => porCadeiras(el.id)}
              aoEscolherPessoa={(usuarioId) => {
                marcar()
                setRascunho((r) => ({ ...r, elementos: r.elementos.map((e) => (e.id === el.id ? pessoaNaCadeira(e, usuarioId) : e)) }))
              }}
              opcoesDePessoa={opcoesDePessoa}
              opcoesDeSetor={opcoesDeSetor}
              corDoSetor={corDoSetor}
            />
          )}
        </div>
      )}

      {mostrada && !editando && (
        <p className="planta__dica">
          Toque num pino, numa cadeira de posto ou num armário para ver quem senta ali e os itens. Pinos juntos viram um só: toque
          para aproximar.
        </p>
      )}

      {posto && (
        <PostoPainel
          posto={posto}
          sala={salaAtual}
          itens={itensDoPosto(posto.id)}
          todos={todos}
          equipe={equipe}
          rotulo={nomeDoPosto(posto)}
          podeEditar={podeEditar}
          podeEditarItem={podeEditarItem}
          aoFechar={() => setPostoId(null)}
          aoMudarPessoa={mudarPessoa}
          aoPor={porItem}
          aoRetirar={retirarItem}
          aoAlterarItem={(item) => setCadastro({ alvo: item })}
          aoNovoItem={(trocaCom) => setCadastro({ alvo: {}, porAqui: true, trocaCom })}
        />
      )}

      <ModalEquipamento
        alvo={cadastro?.alvo ?? null}
        aoFechar={() => setCadastro(null)}
        aoSalvo={(salvo, novo) => {
          const pedido = cadastro
          aoMudarEquipamentos((lista) =>
            novo ? [salvo, ...(lista ?? [])] : (lista ?? []).map((e) => (e.id === salvo.id ? { ...e, ...salvo } : e)),
          )
          if (novo && pedido?.porAqui) {
            porItem(salvo.id, pedido.trocaCom ?? null).catch((falha) => setErro(falha.message))
          }
        }}
      />

      <Modal aberto={Boolean(novaSala)} aoFechar={() => setNovaSala(null)} titulo="Nova sala" subtitulo="Planta do escritório" largura={440}>
        {novaSala && (
          <form
            className="planta__novasala"
            onSubmit={(e) => {
              e.preventDefault()
              criar()
            }}
          >
            <CampoTexto
              rotulo="Nome"
              maxLength={60}
              placeholder="Ex.: Sala do Willian"
              value={novaSala.nome}
              onChange={(e) => setNovaSala((n) => ({ ...n, nome: e.target.value, erro: '' }))}
              erro={novaSala.erro}
              autoFocus
            />
            <CampoTexto
              rotulo="Largura (m)"
              inputMode="decimal"
              value={novaSala.largura}
              onChange={(e) => setNovaSala((n) => ({ ...n, largura: e.target.value }))}
            />
            <CampoTexto
              rotulo="Altura (m)"
              inputMode="decimal"
              value={novaSala.altura}
              onChange={(e) => setNovaSala((n) => ({ ...n, altura: e.target.value }))}
            />
            <footer className="equipform__rodape">
              <Button type="submit">Criar e desenhar</Button>
            </footer>
          </form>
        )}
      </Modal>

      <Confirma
        aberto={excluindo}
        titulo={`Excluir a sala ${salaAtual?.nome ?? ''}?`}
        mensagem="O desenho dela sai da planta, e os itens que estavam nos postos dela ficam sem posto (continuam no inventário)."
        rotuloConfirmar="Excluir sala"
        aoConfirmar={apagarSala}
        aoFechar={() => setExcluindo(false)}
      />
    </div>
  )
}

/** A ferramenta com o menu das formas (a mesa e o pilar): retangular, quadrada, redonda ou com pontas. */
function FerramentaComFormas({ rotulo, Icone, aoEscolher }) {
  const [aberto, setAberto] = useState(false)
  const caixa = useRef(null)
  useEffect(() => {
    if (!aberto) return undefined
    const fora = (e) => {
      if (!caixa.current?.contains(e.target)) setAberto(false)
    }
    const tecla = (e) => e.key === 'Escape' && setAberto(false)
    document.addEventListener('pointerdown', fora)
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('pointerdown', fora)
      document.removeEventListener('keydown', tecla)
    }
  }, [aberto])
  return (
    <div className="planta__ferrmenu" ref={caixa}>
      <button
        type="button"
        className={`planta__ferr ${aberto ? 'is-aberto' : ''}`.trim()}
        aria-haspopup="menu"
        aria-expanded={aberto}
        onClick={() => setAberto((a) => !a)}
      >
        <Icone size={18} strokeWidth={1.8} />
        <span>
          {rotulo} <ChevronDown size={11} className="planta__ferrseta" />
        </span>
      </button>
      {aberto && (
        <div className="planta__formas" role="menu" aria-label={`Forma do ${rotulo.toLowerCase()}`}>
          {FORMAS.map((forma) => (
            <button
              key={forma}
              type="button"
              role="menuitem"
              onClick={() => {
                setAberto(false)
                aoEscolher(forma)
              }}
            >
              <IconeDaForma forma={forma} />
              {ROTULO_FORMA[forma]}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * A previa ao passar o mouse no pino: de quem e os itens, com o desenho de
 * cada um. Vai num portal, por cima de tudo, para a caixa da planta nao a
 * cortar: fica em cima do pino e, sem espaco ali, desce para baixo dele;
 * dos lados, nao passa da tela. `previa` traz o pino em coordenadas da tela
 * ({ x, topo, base }, de PlantaDesenho).
 */
function Previa({ previa, nomes, itens }) {
  const lista = emDestaque(itens)
  const caixa = useRef(null)
  const [lugar, setLugar] = useState(null)

  useLayoutEffect(() => {
    const el = caixa.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    const FOLGA = 8
    const VAO = 12
    const emCima = previa.topo - VAO - height
    const top = emCima >= FOLGA ? emCima : Math.max(FOLGA, Math.min(previa.base + VAO, window.innerHeight - height - FOLGA))
    const left = Math.max(FOLGA, Math.min(previa.x - width / 2, window.innerWidth - width - FOLGA))
    setLugar({ left, top })
  }, [previa, nomes.length, itens.length])

  /* medida primeiro, escondida; depois no lugar */
  const estilo = lugar ? { left: lugar.left, top: lugar.top } : { left: 0, top: 0, visibility: 'hidden' }
  return createPortal(
    <div ref={caixa} className="planta__previa" style={estilo} role="tooltip">
      <strong>{nomes.length === 1 ? nomes[0] : `${nomes.length} postos aqui`}</strong>
      {nomes.length > 1 && <span className="planta__previanomes">{nomes.join(', ')}</span>}
      {lista.length === 0 ? (
        <span className="planta__previavazia">Nenhum item neste posto</span>
      ) : (
        <ul>
          {lista.slice(0, 6).map((i) => (
            <li key={i.id}>
              <span className="planta__previaicone">
                <Aparelho tipo={i.tipo} tamanho={24} />
              </span>
              <span>
                {tituloDoEquipamento(i)}
                <small>{[rotuloDoTipo(i.tipo), detalheDoEquipamento(i)].filter(Boolean).join(' · ')}</small>
              </span>
            </li>
          ))}
          {lista.length > 6 && <li className="planta__previamais">e mais {lista.length - 6}</li>}
        </ul>
      )}
    </div>,
    document.body,
  )
}
