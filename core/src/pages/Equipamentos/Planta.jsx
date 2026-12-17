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
  Monitor,
  Pencil,
  Plus,
  RectangleHorizontal,
  Ruler,
  Redo2,
  Type,
  Undo2,
} from 'lucide-react'
import { useAcoesDoMais } from '@/components/AppShell/acoesDoMais'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import Modal from '@/components/Modal/Modal'
import Seletor from '@/components/Seletor/Seletor'
import { CampoTexto } from '@/components/Campo/Campo'
import { useDados } from '@/context/DadosContext'
import { detalheDoEquipamento, tipoDoEquipamento, tituloDoEquipamento } from '@/domain/equipamentos'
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
  camadaDe,
  comCamadaNova,
  comPessoa,
  corHex,
  ehPosto,
  girar,
  limparElementos,
  metros,
  mudarCamada,
  novoId,
  pessoaDoPosto,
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
  equipamento: Monitor,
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
 * O que dizer dos itens que andaram com a pessoa: os que foram para outro
 * assento e os que sairam da planta com ela (esperam o proximo assento).
 * `antes` e a lista da tela; `itens`, os que a API devolveu.
 */
function recadoDosItens(antes, itens) {
  const velhos = new Map(antes.map((e) => [e.id, e]))
  const daPessoa = itens.filter((i) => {
    const v = velhos.get(i.id)
    return v && i.responsavelId && (v.plantaSalaId !== i.plantaSalaId || v.plantaPosto !== i.plantaPosto)
  })
  const foram = daPessoa.filter((i) => i.plantaPosto).length
  const esperam = daPessoa.filter((i) => !i.plantaPosto)
  const nomes = [...new Set(esperam.map((i) => i.responsavelNome).filter(Boolean))]
  const n = (q) => (q === 1 ? '1 item' : `${q} itens`)
  return [
    foram ? `${n(foram)} ${foram === 1 ? 'foi' : 'foram'} junto para o assento novo.` : '',
    esperam.length
      ? `${n(esperam.length)} ${esperam.length === 1 ? 'continua' : 'continuam'} com ${nomes.length === 1 ? nomes[0] : 'as pessoas que saíram'} e ${esperam.length === 1 ? 'vai' : 'vão'} para o próximo assento.`
      : '',
  ]
    .filter(Boolean)
    .join(' ')
}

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
 *
 * A pessoa saiu do assento (no posto aberto ou editando a planta): os
 * itens com ela de responsavel vao junto, e os sem responsavel ficam no
 * lugar. Quem decide e a API (server/itensDaPessoa.js), que devolve os
 * itens como ficaram.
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
  /* os passos desfeitos, para o Refazer (Ctrl+Y / Ctrl+Shift+Z) */
  const [futuro, setFuturo] = useState([])
  const rascunhoAgora = useRef(null)
  rascunhoAgora.current = rascunho
  const historicoAgora = useRef([])
  historicoAgora.current = historico
  const futuroAgora = useRef([])
  futuroAgora.current = futuro
  /* o copiado (Ctrl+C / Ctrl+X), que vale de uma sala para outra:
     { elementos, salaId, recorte, colagens } */
  const copiado = useRef(null)
  /* onde o mouse esta no desenho (cm da sala), para colar ali; null = fora */
  const ponteiro = useRef(null)
  /* os elementos escolhidos na edicao (Ctrl + clique ou arrastando uma
     area no chao); com um so, o painel mostra ele inteiro */
  const [selecao, setSelecao] = useState([])
  const selecionado = selecao.length === 1 ? selecao[0] : null
  const setSelecionado = useCallback((id) => setSelecao(id ? [id] : []), [])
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
      if (el.tipo === 'posto') return { texto: el.nome || (el.equipamento ? 'Equipamento' : 'Posto'), fraco: false }
      if (el.tipo === 'bloco') return { texto: el.rotulo || 'Armário', fraco: false }
      const p = el.usuarioId ? pessoaPorId(el.usuarioId) : null
      return p ? { texto: primeiroNome(p.nome), fraco: false } : { texto: el.apelido || '', fraco: true }
    },
    [pessoaPorId],
  )
  const nomeDoPosto = useCallback(
    (el) => {
      if (el.tipo === 'posto') return el.nome || (el.equipamento ? 'Equipamento' : 'Posto')
      if (el.tipo === 'bloco') return el.rotulo || 'Armário'
      const p = el.usuarioId ? pessoaPorId(el.usuarioId) : null
      return p?.nome ?? (el.apelido || 'Assento sem nome')
    },
    [pessoaPorId],
  )
  /* onde cada item esta na planta ("Sala Principal · Armário"): o
     "Colocar item" mostra de onde sai o disponivel guardado em outro lugar */
  const lugares = useMemo(() => {
    const mapa = new Map()
    for (const s of salas ?? []) {
      for (const el of s.elementos) if (ehPosto(el)) mapa.set(`${s.id}|${el.id}`, `${s.nome} · ${nomeDoPosto(el)}`)
    }
    return mapa
  }, [salas, nomeDoPosto])
  const ondeEsta = useCallback(
    (item) => (item.plantaSalaId && item.plantaPosto ? lugares.get(`${item.plantaSalaId}|${item.plantaPosto}`) ?? null : null),
    [lugares],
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
  /* a pessoa na cadeira: o setor (e a cor) e SEMPRE o de quem senta —
     escolheu outra pessoa, a cadeira passa ao setor dela, qualquer que
     fosse o de antes (o da pessoa anterior, o da mesa ou um escolhido a
     mao); a pessoa sem setor deixa a cadeira sem setor. Sem ninguem, sai o
     setor de quem estava; o de uma cadeira vazia (o da mesa) continua.
     Depois de escolher a pessoa, o campo Setor ainda muda a cor a mao */
  const pessoaNaCadeira = useCallback(
    (el, usuarioId) => {
      const novo = comPessoa(el, usuarioId || null)
      if (el.tipo !== 'cadeira') return novo
      if (usuarioId) {
        const chave = chaveDoCargo(pessoaPorId(usuarioId))
        const cor = corDoSetor(chave)
        return cor ? { ...novo, setor: chave, cor } : { ...novo, setor: '', cor: '' }
      }
      return el.usuarioId ? { ...novo, setor: '', cor: '' } : novo
    },
    [pessoaPorId, corDoSetor],
  )

  /* quem ja senta em algum assento, de qualquer sala (a sala em edicao
     conta como esta no rascunho): na lista de "Quem senta" so aparece
     quem esta livre — e a pessoa do proprio assento */
  const sentadas = useMemo(() => {
    const ids = new Set()
    for (const s of salas ?? []) {
      const elementos = rascunho && s.id === rascunho.id ? rascunho.elementos : s.elementos
      for (const e of elementos) if ((e.tipo === 'cadeira' || e.tipo === 'posto') && e.usuarioId) ids.add(String(e.usuarioId))
    }
    return ids
  }, [salas, rascunho])
  const pessoasPara = useCallback(
    (el) => opcoesDePessoa.filter((o) => !o.valor || !sentadas.has(o.valor) || o.valor === String(el?.usuarioId ?? '')),
    [opcoesDePessoa, sentadas],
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
    setFuturo([])
    setSelecionado(null)
    setPostoId(null)
    setPrevia(null)
    setRecado('')
  }
  const cancelar = () => {
    setRascunho(null)
    setHistorico([])
    setFuturo([])
    setSelecionado(null)
    setConflito(false)
  }
  /* guarda o estado de agora para o Desfazer (antes de cada mudanca) */
  const marcar = useCallback(() => {
    const atual = rascunhoAgora.current
    if (!atual) return
    setHistorico((h) => [...h.slice(-59), atual])
    /* mudou depois de desfazer: o que tinha para refazer se perde */
    setFuturo([])
  }, [])
  const desfazer = useCallback(() => {
    const h = historicoAgora.current
    const atual = rascunhoAgora.current
    if (!h.length || !atual) return
    const anterior = h[h.length - 1]
    setHistorico(h.slice(0, -1))
    setFuturo((f) => [...f.slice(-59), atual])
    setRascunho(anterior)
    setSelecao((sel) => sel.filter((id) => anterior.elementos.some((e) => e.id === id)))
  }, [])
  const refazer = useCallback(() => {
    const f = futuroAgora.current
    const atual = rascunhoAgora.current
    if (!f.length || !atual) return
    const proximo = f[f.length - 1]
    setFuturo(f.slice(0, -1))
    setHistorico((h) => [...h.slice(-59), atual])
    setRascunho(proximo)
    setSelecao((sel) => sel.filter((id) => proximo.elementos.some((e) => e.id === id)))
  }, [])
  const mudarSala = useCallback((campos) => setRascunho((r) => r && { ...r, ...campos }), [])
  const mudarElemento = useCallback(
    (id, campos) => setRascunho((r) => r && { ...r, elementos: r.elementos.map((e) => (e.id === id ? { ...e, ...campos } : e)) }),
    [],
  )
  /* varios de uma vez (o grupo arrastado): { id: campos } */
  const mudarVarios = useCallback(
    (mudancas) => setRascunho((r) => r && { ...r, elementos: r.elementos.map((e) => (mudancas[e.id] ? { ...e, ...mudancas[e.id] } : e)) }),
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
    setRascunho((r) => ({ ...r, elementos: [...r.elementos, ...comCamadaNova(r.elementos, [el], { fundo: ferramenta === 'sala' })] }))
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
    /* com camadas escolhidas, as cadeiras ficam logo embaixo da mesa (entram um pouco nela) */
    const comZ = rascunho.elementos.some((e) => typeof e.z === 'number')
    const novas = cadeirasEmVolta(mesa, tamanho).map((c) => ({ ...c, cor: corDoSetor(c.setor) ?? '', ...(comZ ? { z: camadaDe(mesa) - 0.5 } : {}) }))
    marcar()
    setRascunho((r) => ({ ...r, elementos: [...r.elementos, ...novas] }))
    setRecado(`${novas.length} cadeira${novas.length === 1 ? '' : 's'} em volta da mesa. Desfazer (Ctrl+Z) tira.`)
  }
  /* apaga os escolhidos (um ou varios) */
  const excluirElementos = useCallback(
    (ids) => {
      const fora = new Set(ids)
      if (!fora.size) return
      marcar()
      setRascunho((r) => r && { ...r, elementos: r.elementos.filter((e) => !fora.has(e.id)) })
      setSelecao([])
    },
    [marcar],
  )
  const duplicar = (ids) => {
    const lista = rascunho.elementos.filter((e) => ids.includes(e.id))
    if (!lista.length) return
    marcar()
    /* um so: a copia nasce encostada do lado direito (a mesa, o bloco, a
       parede); a cadeira e a porta com um vao; o resto, um pouco para o
       lado. Varios: o grupo inteiro copiado logo a direita dele */
    let passo
    if (lista.length === 1) {
      const el = lista[0]
      passo = !temTamanho(el.tipo)
        ? { x: 20, y: 20 }
        : girar(el.w * (el.tipo === 'cadeira' ? 1.3 : el.tipo === 'porta' ? 1.25 : 1), 0, el.rot ?? 0)
    } else {
      const xs = lista.flatMap((e) => (temTamanho(e.tipo) ? [e.x - Math.max(e.w, e.h) / 2, e.x + Math.max(e.w, e.h) / 2] : [e.x]))
      passo = { x: Math.max(20, Math.max(...xs) - Math.min(...xs) + 20), y: 0 }
    }
    /* a copia do posto nasce sem pessoa e sem itens */
    const copias = comCamadaNova(
      rascunho.elementos,
      lista.map((el) => comPessoa({ ...structuredClone(el), id: novoId(), x: um(el.x + passo.x), y: um(el.y + passo.y) }, null)),
    )
    setRascunho((r) => ({ ...r, elementos: [...r.elementos, ...copias] }))
    setSelecao(copias.map((c) => c.id))
  }
  /* as camadas dos escolhidos: 'frente', 'tras', 'subir', 'descer' */
  const mudarCamadas = (ids, acao) => {
    if (!rascunho || mudarCamada(rascunho.elementos, ids, acao) === rascunho.elementos) return
    marcar()
    setRascunho((r) => r && { ...r, elementos: mudarCamada(r.elementos, ids, acao) })
  }
  const camadasAgora = useRef(null)
  camadasAgora.current = mudarCamadas
  const girarElemento = (id, graus) => {
    const el = rascunho.elementos.find((e) => e.id === id)
    if (el) mudarComPasso(id, { rot: ((((el.rot ?? 0) + graus) % 360) + 360) % 360 })
  }
  /* o Ctrl+D usa o duplicar da vez (ele le o rascunho de agora) */
  const duplicarAgora = useRef(null)
  duplicarAgora.current = duplicar

  /* Ctrl+C / Ctrl+X: guarda os escolhidos (o recorte ainda apaga eles) */
  const copiar = (ids, recortar = false) => {
    const lista = rascunho.elementos.filter((e) => ids.includes(e.id))
    if (!lista.length) return
    copiado.current = { elementos: structuredClone(lista), salaId: rascunho.id, recorte: recortar, colagens: 0 }
    if (recortar) excluirElementos(ids)
    setRecado(`${lista.length === 1 ? '1 elemento' : `${lista.length} elementos`} ${recortar ? 'recortado' : 'copiado'}${lista.length === 1 ? '' : 's'}.`)
  }
  /* Ctrl+V: cola onde o mouse esta (o meio do grupo vai nele); com o mouse
     fora do desenho, um pouco para o lado a cada colagem. O recortado volta
     com a pessoa e os itens na mesma sala (e o mesmo elemento, so mudou de
     lugar); a copia nasce sem pessoa e sem itens, como o Duplicar */
  const colar = () => {
    const c = copiado.current
    if (!c?.elementos.length || !rascunho) return
    marcar()
    const existentes = new Set(rascunho.elementos.map((e) => e.id))
    const xs = c.elementos.map((e) => e.x)
    const ys = c.elementos.map((e) => e.y)
    const meio = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }
    const p = ponteiro.current
    c.colagens += 1
    const mesmoLugar = c.recorte && c.colagens === 1 && c.salaId === rascunho.id
    let dx = p ? p.x - meio.x : mesmoLugar ? 0 : 20 * (c.colagens - (c.recorte ? 1 : 0))
    let dy = p ? p.y - meio.y : mesmoLugar ? 0 : 20 * (c.colagens - (c.recorte ? 1 : 0))
    /* o meio do que foi colado fica dentro da sala */
    dx = Math.min(rascunho.largura, Math.max(0, meio.x + dx)) - meio.x
    dy = Math.min(rascunho.altura, Math.max(0, meio.y + dy)) - meio.y
    const novos = comCamadaNova(
      rascunho.elementos,
      c.elementos.map((el) => {
        const volta = c.recorte && c.salaId === rascunho.id && !existentes.has(el.id)
        const base = { ...structuredClone(el), x: um(el.x + dx), y: um(el.y + dy) }
        if (volta) {
          existentes.add(el.id)
          return base
        }
        return comPessoa({ ...base, id: novoId() }, null)
      }),
    )
    setRascunho((r) => ({ ...r, elementos: [...r.elementos, ...novos] }))
    setSelecao(novos.map((e) => e.id))
    setRecado('')
  }
  const copiarAgora = useRef(null)
  copiarAgora.current = copiar
  const colarAgora = useRef(null)
  colarAgora.current = colar
  const salvarAgora = useRef(null)

  /* os atalhos da edicao, como num editor de desenho:
       Ctrl+Z desfaz; Ctrl+Y ou Ctrl+Shift+Z refaz; Ctrl+S salva
       Ctrl+C copia; Ctrl+X recorta; Ctrl+V cola (onde o mouse esta)
       Ctrl+D duplica; Ctrl+A escolhe tudo; Delete apaga; Esc solta
       as setas empurram 1 cm (Shift: 10)
       camadas: Ctrl+seta para cima / Ctrl+] sobe uma; Ctrl+seta para
       baixo / Ctrl+[ desce uma; com Shift, vai para a frente / para tras
     Valem para todos os escolhidos. */
  useEffect(() => {
    if (!rascunho) return undefined
    const tecla = (e) => {
      const ctrl = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      /* o Ctrl+S salva a planta ate com o cursor num campo (o navegador nao abre o "salvar pagina") */
      if (ctrl && k === 's') {
        e.preventDefault()
        if (!e.repeat) salvarAgora.current?.()
        return
      }
      if (e.target.closest?.('input, textarea, select, [contenteditable="true"], .sel, .modal')) return
      if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) {
        e.preventDefault()
        refazer()
        return
      }
      if (ctrl && k === 'z') {
        e.preventDefault()
        desfazer()
        return
      }
      if (ctrl && k === 'a') {
        e.preventDefault()
        setSelecao(rascunho.elementos.map((x) => x.id))
        return
      }
      if (ctrl && k === 'v') {
        if (!copiado.current) return
        e.preventDefault()
        if (!e.repeat) colarAgora.current?.()
        return
      }
      if (!selecao.length) return
      if (e.key === 'Escape') {
        setSelecao([])
        return
      }
      if (ctrl && (k === 'c' || k === 'x')) {
        e.preventDefault()
        if (!e.repeat) copiarAgora.current?.(selecao, k === 'x')
        return
      }
      if (ctrl && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        if (!e.repeat) duplicarAgora.current?.(selecao)
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        excluirElementos(selecao)
        return
      }
      /* as camadas (as teclas [ e ] pela letra, que muda de lugar no teclado ABNT) */
      const sobe = e.key === 'ArrowUp' || e.key === ']' || e.key === '}'
      const desce = e.key === 'ArrowDown' || e.key === '[' || e.key === '{'
      if (ctrl && (sobe || desce)) {
        e.preventDefault()
        if (!e.repeat || !e.shiftKey) camadasAgora.current?.(selecao, sobe ? (e.shiftKey ? 'frente' : 'subir') : e.shiftKey ? 'tras' : 'descer')
        return
      }
      const passos = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
      if (!passos[e.key]) return
      e.preventDefault()
      const [px, py] = passos[e.key].map((v) => v * (e.shiftKey ? 10 : 1))
      const mudancas = Object.fromEntries(
        rascunho.elementos.filter((x) => selecao.includes(x.id)).map((x) => [x.id, { x: um(x.x + px), y: um(x.y + py) }]),
      )
      if (!Object.keys(mudancas).length) return
      if (!e.repeat) marcar()
      mudarVarios(mudancas)
    }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [rascunho, selecao, excluirElementos, mudarVarios, marcar, desfazer, refazer])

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

  /* os itens como a API os deixou: o lugar, a situacao e com quem estao */
  const aplicar = (mudados) => {
    const novos = new Map(mudados.map((m) => [m.id, m]))
    aoMudarEquipamentos((lista) => (lista ?? []).map((e) => (novos.has(e.id) ? { ...e, ...novos.get(e.id) } : e)))
  }

  const salvar = async (porCima = false) => {
    if (salvando) return
    setSalvando(true)
    setErro('')
    try {
      const { sala, itens } = await salvarSala(porCima ? { ...rascunho, atualizadoEm: null } : rascunho)
      const gravada = normalizarSala(sala)
      setSalas((lista) => lista.map((s) => (s.id === gravada.id ? gravada : s)))
      aplicar(itens)
      setRascunho(null)
      setHistorico([])
      setFuturo([])
      setSelecionado(null)
      setConflito(false)
      setRecado([`Planta da sala ${gravada.nome} salva.`, recadoDosItens(todos, itens)].filter(Boolean).join(' '))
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
      setFuturo([])
      setSelecionado(null)
      setRecado(`Sala ${sala.nome} criada. Inclua as mesas, as cadeiras e os assentos e salve.`)
    } catch (falha) {
      setNovaSala((n) => ({ ...n, erro: falha.message }))
    }
  }

  const apagarSala = async () => {
    const alvo = salaAtual
    setExcluindo(false)
    try {
      const itens = await excluirSala(alvo.id)
      const resto = salas.filter((s) => s.id !== alvo.id)
      setSalas(resto)
      setSalaId(resto[0]?.id ?? null)
      setRascunho(null)
      setHistorico([])
      setFuturo([])
      setSelecionado(null)
      aplicar(itens)
      setRecado(`Sala ${alvo.nome} excluída. Os itens dela saíram da planta (continuam no inventário).`)
    } catch (falha) {
      setErro(falha.message)
    }
  }

  salvarAgora.current = () => salvar()

  /* ---------------- o posto aberto ---------------- */
  const posto = !editando && postoId ? salaAtual?.elementos.find((e) => e.id === postoId && ehPosto(e)) ?? null : null

  const mudarPessoa = async (usuarioId) => {
    const elementos = salaAtual.elementos.map((e) => (e.id === postoId ? pessoaNaCadeira(e, usuarioId) : e))
    try {
      const { sala, itens } = await salvarSala({ ...salaAtual, elementos })
      const gravada = normalizarSala(sala)
      setSalas((lista) => lista.map((s) => (s.id === gravada.id ? gravada : s)))
      /* os itens de que a pessoa e responsavel sairam (ou vieram) com ela */
      aplicar(itens)
      setRecado(recadoDosItens(todos, itens))
    } catch (falha) {
      if (falha.campo === 'versao') {
        await ler()
        throw new Error('A planta tinha mudado e foi recarregada. Escolha a pessoa de novo.')
      }
      throw falha
    }
  }
  const porItem = async (itemId, trocaCom = null, comoEsta = false) =>
    aplicar(await porNoPosto(itemId, { salaId: salaAtual.id, postoId, trocaCom, comoEsta }))
  const retirarItem = async (itemId) => aplicar(await porNoPosto(itemId, { salaId: null, postoId: null }))

  /* ---------------- tela ---------------- */
  const abrirNovaSala = () => setNovaSala({ nome: '', largura: '8', altura: '5' })
  useAcoesDoMais([podeEditar && !editando && salas !== null && { id: 'sala', rotulo: 'Nova sala', aoClicar: abrirNovaSala }])

  if (salas === null) return <p className="equip__vazio">Carregando a planta...</p>

  const el = editando ? rascunho.elementos.find((e) => e.id === selecionado) ?? null : null
  const nEquip = mostrada ? mostrada.elementos.filter((e) => ehPosto(e) && e.tipo === 'posto' && e.equipamento).length : 0
  const nPostos = mostrada ? mostrada.elementos.filter(ehPosto).length - nEquip : 0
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
              {nPostos} assento{nPostos === 1 ? '' : 's'}
              {nEquip > 0 && ` · ${nEquip} equipamento${nEquip === 1 ? '' : 's'}`} · {nItens} ite{nItens === 1 ? 'm' : 'ns'}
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
            <button type="button" className="planta__botao" onClick={abrirNovaSala}>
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
            const rotulo = ferramenta === 'posto' ? 'Assento' : ROTULO_ELEMENTO[ferramenta]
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
          <button type="button" className="planta__botao" onClick={refazer} disabled={futuro.length === 0} title="Refazer (Ctrl+Y)">
            <Redo2 size={16} /> Refazer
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
            selecionados={selecao}
            aoSelecionar={setSelecao}
            aoMudar={mudarElemento}
            aoMudarVarios={mudarVarios}
            aoPonteiro={(p) => {
              ponteiro.current = p
            }}
            aoMudarSala={mudarSala}
            aoComecarMudanca={marcar}
            aoAbrirPosto={(id) => {
              setPostoId(id)
              setPrevia(null)
            }}
            aoFecharPosto={() => setPostoId(null)}
            aoPrevia={setPrevia}
            itensDoPosto={itensDoPosto}
            nomeCurto={nomeCurto}
            corDoSetor={corDoSetor}
            postoAberto={postoId}
            zoom={zoom}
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
              varios={selecao.length}
              itens={el ? itensDoPosto(el.id) : []}
              marcar={marcar}
              aoMudarSala={mudarSala}
              aoMudar={(campos) => mudarElemento(el.id, campos)}
              aoMudarComPasso={(campos) => mudarComPasso(el.id, campos)}
              aoGirar={(graus) => girarElemento(el.id, graus)}
              aoDuplicar={() => duplicar(selecao)}
              aoExcluir={() => excluirElementos(selecao)}
              aoExcluirSala={() => setExcluindo(true)}
              aoPorCadeiras={() => porCadeiras(el.id)}
              aoCamada={(acao) => mudarCamadas(selecao, acao)}
              aoEscolherPessoa={(usuarioId) => {
                marcar()
                setRascunho((r) => ({ ...r, elementos: r.elementos.map((e) => (e.id === el.id ? pessoaNaCadeira(e, usuarioId) : e)) }))
              }}
              opcoesDePessoa={pessoasPara(el)}
              opcoesDeSetor={opcoesDeSetor}
              corDoSetor={corDoSetor}
            />
          )}
        </div>
      )}

      {posto && (
        <PostoPainel
          posto={posto}
          sala={salaAtual}
          itens={itensDoPosto(posto.id)}
          todos={todos}
          equipe={equipe}
          opcoesDePessoa={pessoasPara(posto)}
          ondeEsta={ondeEsta}
          rotulo={nomeDoPosto(posto)}
          podeEditar={podeEditar}
          podeEditarItem={podeEditarItem}
          aoFechar={() => setPostoId(null)}
          aoMudarPessoa={mudarPessoa}
          aoPor={porItem}
          aoRetirar={retirarItem}
          aoAlterarItem={(item) => setCadastro({ alvo: item })}
          /* o item novo ja vem com quem senta aqui; no cadastro da para
             deixar sem responsavel, e ai ele e da mesa */
          aoNovoItem={(trocaCom) => setCadastro({ alvo: { responsavelId: pessoaDoPosto(posto) ?? '' }, porAqui: true, trocaCom })}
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
            /* no cadastro escolheram outra pessoa: o item ja foi para ela */
            const sentado = posto ? pessoaDoPosto(posto) : null
            const deOutra = salvo.responsavelId && salvo.responsavelId !== sentado && (sentado || salvo.plantaPosto)
            if (deOutra) setRecado(`Item cadastrado com ${salvo.responsavelNome}.`)
            else porItem(salvo.id, pedido.trocaCom ?? null, true).catch((falha) => setErro(falha.message))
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
        mensagem="O desenho dela sai da planta, e os itens que estavam nela saem da planta (continuam no inventário)."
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
      {nomes.length === 1 && <strong>{nomes[0]}</strong>}
      {lista.length === 0 ? (
        <span className="planta__previavazia">Nenhum item aqui</span>
      ) : (
        <ul>
          {lista.slice(0, 6).map((i) => (
            <li key={i.id}>
              <span className="planta__previaicone">
                <Aparelho tipo={i.tipo} tamanho={24} />
              </span>
              <span>
                {tituloDoEquipamento(i)}
                <small>{[tipoDoEquipamento(i), detalheDoEquipamento(i)].filter(Boolean).join(' · ')}</small>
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
