import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CampoData } from '@/components/CampoData/CampoData'
import { useAuth } from '@/context/AuthContext'
import { useDados } from '@/context/DadosContext'
import {
  COLUNAS_DA_PLANILHA as COLUNAS,
  LINHA_VAZIA,
  SUGESTOES_DE_TAREFA,
  TAREFAS_POR_VEZ,
  TAREFA_MAXIMA,
  errosDaLinha,
  escreverNaLinha,
  filtrarPeloNome,
  lerColado,
  linhaEmBranco,
  prazoCurto,
  responsavelDoCliente,
  semAcento,
} from '@/domain/tarefasQualidade'
import * as qualidade from '@/services/qualidadeService'
import { dataBR, hojeISO } from '@/utils/formato'
import { IconeCaret } from '@/pages/Comercial/icones'

const ULTIMA = COLUNAS.length - 1
const PRAZO = COLUNAS.findIndex((c) => c.id === 'prazo')
const MINIMO_DE_LINHAS = 8
const PASSOS = 100
/* quantas sugestoes a lista mostra; o resto aparece ao digitar */
const NA_LISTA = 60

/* o que cada coluna guarda na linha: o achado e o texto que nao se achou */
const PARTES = {
  cliente: ['clienteId', 'clienteTexto'],
  tarefa: ['tarefa'],
  prazo: ['prazo', 'prazoTexto'],
  responsavel: ['responsavelId', 'responsavelTexto'],
}

const SETAS = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }

/* o campo que a API recusou, na coluna da planilha */
const COLUNA_DO_CAMPO = { clienteId: 'cliente', titulo: 'tarefa', prazo: 'prazo', responsavelId: 'responsavel' }

/* ---------------- as linhas e o desfazer ---------------- */

let serie = 0
const novaLinha = (campos) => {
  serie += 1
  return { ...LINHA_VAZIA, ...campos, id: serie }
}

/** Sempre sobram linhas em branco no fim, como numa planilha. */
function completar(linhas) {
  let fim = linhas.length
  while (fim > 0 && linhaEmBranco(linhas[fim - 1])) fim -= 1
  const falta = Math.max(MINIMO_DE_LINHAS, fim + 2) - linhas.length
  return falta > 0 ? [...linhas, ...Array.from({ length: falta }, () => novaLinha())] : linhas
}

function historico(estado, acao) {
  const { passado, linhas, futuro } = estado
  switch (acao.tipo) {
    case 'mudar': {
      const novas = acao.fazer(linhas)
      if (novas === linhas) return estado
      return { passado: [...passado.slice(1 - PASSOS), linhas], linhas: completar(novas), futuro: [] }
    }
    case 'desfazer':
      return passado.length ? { passado: passado.slice(0, -1), linhas: passado.at(-1), futuro: [linhas, ...futuro] } : estado
    case 'refazer':
      return futuro.length ? { passado: [...passado, linhas], linhas: futuro[0], futuro: futuro.slice(1) } : estado
    /* depois de distribuir: desfazer nao traz de volta o que ja foi */
    default:
      return { passado: [], linhas: completar([]), futuro: [] }
  }
}

/* o rascunho fica neste navegador ate ser distribuido */
const chaveDoRascunho = (usuarioId) => `qualidade.tarefas.rascunho:${usuarioId}`

function lerRascunho(chave) {
  try {
    const salvas = JSON.parse(localStorage.getItem(chave) ?? '[]')
    return (Array.isArray(salvas) ? salvas : [])
      .slice(0, TAREFAS_POR_VEZ)
      .map((l) => novaLinha(Object.fromEntries(Object.keys(LINHA_VAZIA).map((k) => [k, typeof l?.[k] === 'string' ? l[k] : '']))))
  } catch {
    return []
  }
}

function guardarRascunho(chave, linhas) {
  try {
    const cheias = linhas.filter((l) => !linhaEmBranco(l))
    if (cheias.length) localStorage.setItem(chave, JSON.stringify(cheias.map((l) => ({ ...l, id: undefined }))))
    else localStorage.removeItem(chave)
  } catch {
    /* modo privado: o rascunho vale ate fechar a tela */
  }
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`
const limitar = (n, de, ate) => Math.min(Math.max(n, de), ate)
const porToque = () => window.matchMedia?.('(pointer: coarse)').matches ?? false

const Icone = ({ children }) => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
)

/**
 * CADASTRO DE TAREFAS (atualizacao 78) — a planilha do focal point.
 *
 * Uma linha por tarefa: cliente, tarefa, prazo e responsavel. O responsavel
 * entra sozinho quando o cliente ja tem um definido (com "automático" ao
 * lado); escrever outro nome vale so para aquela linha. O "Distribuir" manda
 * todas de uma vez e cada pessoa e avisada das suas.
 *
 * Funciona como o Excel: clicar seleciona (arrastar ou Shift, varias),
 * digitar troca o conteudo, Enter ou F2 abre a celula, Tab anda, Ctrl+C, X e V
 * conversam com o Excel, Ctrl+Z e Ctrl+Y, Ctrl+D repete a de cima, Delete
 * limpa, e a alca do canto puxa o valor para baixo.
 *
 * Ha UM campo de texto so, que flutua em cima da celula atual: mudar de celula
 * nao tira o foco dele, e o acento (a tecla morta) da primeira letra funciona.
 */
export default function PlanilhaTarefas({ painel, aoDistribuir, aoResponsaveis, aoFechar }) {
  const { user } = useAuth()
  const { clientes, equipe, clientePorId, pessoaPorId } = useDados()
  const hoje = hojeISO()
  const chave = chaveDoRascunho(user?.id)

  const [{ passado, linhas, futuro }, mandar] = useReducer(historico, null, () => ({
    passado: [],
    linhas: completar(lerRascunho(chave)),
    futuro: [],
  }))
  useEffect(() => guardarRascunho(chave, linhas), [chave, linhas])

  /* a selecao: a ancora (l, c) e a celula atual (l2, c2) */
  const [sel, setSel] = useState({ l: 0, c: 0, l2: 0, c2: 0 })
  /* a celula aberta: { texto, indice, filtrar } */
  const [edicao, setEdicao] = useState(null)
  const [focada, setFocada] = useState(() => !porToque())
  /* ate onde a alca do canto esta sendo puxada */
  const [puxando, setPuxando] = useState(null)
  const arrastando = useRef(false)
  /* o Enter volta para a coluna em que o Tab comecou */
  const inicioDoTab = useRef(null)
  const soltarTab = useRef(false)

  /* tentou distribuir: as celulas que faltam ficam marcadas */
  const [conferir, setConferir] = useState(false)
  const [doServidor, setDoServidor] = useState(null)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [guardarResponsaveis, setGuardarResponsaveis] = useState(true)

  const caixa = useRef(null)
  const campo = useRef(null)
  const focar = () => campo.current?.focus({ preventScroll: true })

  const opcoesCliente = useMemo(
    () => (clientes ?? []).map((c) => ({ id: String(c.id), nome: c.nome })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [clientes],
  )
  const opcoesPessoa = useMemo(
    () =>
      equipe
        .filter((p) => p.ativo !== false)
        .map((p) => ({ id: String(p.id), nome: String(p.nome ?? '') }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [equipe],
  )
  const opcoesTarefa = useMemo(() => {
    const vistas = new Set()
    return [...(painel.sugestoes ?? []), ...SUGESTOES_DE_TAREFA]
      .filter((t) => !vistas.has(semAcento(t)) && vistas.add(semAcento(t)))
      .map((t) => ({ id: t, nome: t }))
  }, [painel.sugestoes])
  const listas = { clientes: opcoesCliente, pessoas: opcoesPessoa, hoje }

  const daRegra = (clienteId) => responsavelDoCliente(clientePorId(clienteId), painel.regras)
  const automatico = (linha) => (linha.responsavelId || linha.responsavelTexto ? null : daRegra(linha.clienteId))
  const responsavelDa = (linha) => linha.responsavelId || automatico(linha) || ''

  /** O que a celula mostra; com `inteiro`, o que se edita e se copia (a data com o ano). */
  const textoDa = (linha, coluna, { inteiro = false } = {}) => {
    switch (COLUNAS[coluna].id) {
      case 'cliente':
        return linha.clienteId ? (clientePorId(linha.clienteId)?.nome ?? '') : linha.clienteTexto
      case 'tarefa':
        return linha.tarefa
      case 'prazo':
        return linha.prazo ? (inteiro ? dataBR(linha.prazo) : prazoCurto(linha.prazo, hoje)) : linha.prazoTexto
      default: {
        const quem = responsavelDa(linha)
        return quem ? (pessoaPorId(quem)?.nome ?? '') : linha.responsavelTexto
      }
    }
  }

  const cheias = linhas.map((linha, i) => ({ linha, i })).filter(({ linha }) => !linhaEmBranco(linha))
  const ultimaCheia = cheias.at(-1)?.i ?? 0
  const comErro = cheias
    .map(({ linha, i }) => ({ i, erros: errosDaLinha(linha, responsavelDa(linha)) }))
    .filter(({ erros }) => Object.keys(erros).length > 0)
  const errosPorLinha = Object.fromEntries(comErro.map(({ i, erros }) => [i, erros]))

  /* o nome ou a data que nao se achou aparece na hora; o que falta preencher,
     so depois de tentar distribuir */
  const erroDaCelula = (linha, i, coluna) => {
    const { id } = COLUNAS[coluna]
    if (doServidor?.linhaId === linha.id && doServidor.coluna === id) return doServidor.erro
    return conferir || linha[`${id}Texto`] ? (errosPorLinha[i]?.[id] ?? '') : ''
  }

  /* quantas tarefas vao para cada pessoa */
  const porPessoa = new Map()
  cheias.forEach(({ linha }) => {
    const nome = pessoaPorId(responsavelDa(linha))?.nome
    if (nome) porPessoa.set(nome, (porPessoa.get(nome) ?? 0) + 1)
  })
  const resumo = [...porPessoa].sort((a, b) => b[1] - a[1])
  /* ha cliente sem responsavel que ganhou um aqui: pergunta se guarda */
  const semRegra = cheias.some(({ linha }) => linha.clienteId && linha.responsavelId && !daRegra(linha.clienteId))

  /* ---------------- a selecao ---------------- */

  const area = {
    de: Math.min(sel.l, sel.l2),
    ate: Math.max(sel.l, sel.l2),
    da: Math.min(sel.c, sel.c2),
    ateC: Math.max(sel.c, sel.c2),
  }
  const umaCelula = area.de === area.ate && area.da === area.ateC
  const colunasDaArea = COLUNAS.slice(area.da, area.ateC + 1)

  /* desfazer encolhe a planilha: a selecao nao fica fora dela */
  useEffect(() => {
    const fim = linhas.length - 1
    setSel((s) => (s.l > fim || s.l2 > fim ? { ...s, l: Math.min(s.l, fim), l2: Math.min(s.l2, fim) } : s))
  }, [linhas.length])

  const irPara = (l, c, estender = false) => {
    const l2 = limitar(l, 0, linhas.length - 1)
    const c2 = limitar(c, 0, ULTIMA)
    setSel((s) => (estender ? { ...s, l2, c2 } : { l: l2, c: c2, l2, c2 }))
  }

  /* ---------------- mudar ---------------- */

  const mudar = (fazer) => {
    setErro('')
    setDoServidor(null)
    mandar({ tipo: 'mudar', fazer })
  }
  const desfazer = () => {
    setEdicao(null)
    mandar({ tipo: 'desfazer' })
  }
  const refazer = () => {
    setEdicao(null)
    mandar({ tipo: 'refazer' })
  }

  const abrir = (l, c) => {
    irPara(l, c)
    setFocada(true)
    setEdicao({ texto: textoDa(linhas[l], c, { inteiro: true }), indice: -1, filtrar: false })
  }

  const baseDaLista = [opcoesCliente, opcoesTarefa, [], opcoesPessoa][sel.c2]
  const achadas = !edicao ? [] : edicao.filtrar ? filtrarPeloNome(edicao.texto, baseDaLista) : baseDaLista
  const opcoes = achadas.slice(0, NA_LISTA)

  /** Fecha a celula gravando a opcao apontada na lista ou, sem ela, o texto. */
  const confirmar = (escolhida = opcoes[edicao?.indice] ?? null) => {
    if (!edicao) return
    const { l2: l, c2: c } = sel
    const coluna = COLUNAS[c].id
    const antes = linhas[l]
    const { texto } = edicao
    setEdicao(null)
    if (!escolhida && texto === textoDa(antes, c, { inteiro: true })) return
    let depois
    if (escolhida && coluna === 'cliente') depois = { ...antes, clienteId: escolhida.id, clienteTexto: '' }
    else if (escolhida && coluna === 'responsavel') depois = { ...antes, responsavelId: escolhida.id, responsavelTexto: '' }
    else depois = escreverNaLinha(antes, coluna, escolhida ? escolhida.nome : texto, listas)
    /* escolher quem ja era o do cliente deixa a celula automatica */
    if (coluna === 'responsavel' && depois.responsavelId && depois.responsavelId === daRegra(depois.clienteId)) {
      depois = { ...depois, responsavelId: '' }
    }
    mudar((atuais) => atuais.map((x) => (x.id === antes.id ? depois : x)))
  }

  const limparArea = () =>
    mudar((atuais) =>
      atuais.map((x, l) => (l < area.de || l > area.ate ? x : colunasDaArea.reduce((linha, col) => escreverNaLinha(linha, col.id, '', listas), x))),
    )

  /** Repete as linhas [de, ate] da selecao ate `fim` (a alca do canto e o Ctrl+D). */
  const repetirAte = (de, ate, fim) =>
    mudar((atuais) =>
      atuais.map((x, l) => {
        if (l <= ate || l > fim) return x
        const origem = atuais[de + ((l - de) % (ate - de + 1))]
        return { ...x, ...Object.fromEntries(colunasDaArea.flatMap((col) => PARTES[col.id].map((p) => [p, origem[p]]))) }
      }),
    )

  /* varias linhas marcadas repetem a primeira delas; se ela esta em branco (ou
     so ha uma), a de cima da selecao */
  const preencherParaBaixo = () => {
    const vazia = colunasDaArea.every((col) => PARTES[col.id].every((p) => !linhas[area.de]?.[p]))
    const origem = (area.ate === area.de || vazia) && area.de > 0 ? area.de - 1 : area.de
    if (origem < area.ate) repetirAte(origem, origem, area.ate)
  }

  const excluirLinhas = (de, ate) => {
    setEdicao(null)
    mudar((atuais) => atuais.filter((_, l) => l < de || l > ate))
    irPara(de, 0)
  }

  const duplicarLinhas = (de, ate) => {
    setEdicao(null)
    mudar((atuais) => [...atuais.slice(0, ate + 1), ...atuais.slice(de, ate + 1).map(novaLinha), ...atuais.slice(ate + 1)])
    setSel({ l: ate + 1, c: 0, l2: 2 * ate + 1 - de, c2: ULTIMA })
  }

  /* ---------------- copiar e colar ---------------- */

  const aoCopiar = (e) => {
    if (edicao) return
    e.preventDefault()
    const texto = linhas
      .slice(area.de, area.ate + 1)
      .map((linha) => colunasDaArea.map((_, i) => textoDa(linha, area.da + i, { inteiro: true })).join('\t'))
      .join('\n')
    e.clipboardData.setData('text/plain', texto)
    if (e.type === 'cut') limparArea()
  }

  const aoColar = (e) => {
    const blocos = lerColado(e.clipboardData.getData('text/plain'))
    const umSo = blocos.length === 1 && blocos[0].length === 1
    /* com a celula aberta, um texto solto entra no que se digita; a tabela do
       Excel se espalha pelas celulas do mesmo jeito */
    if (edicao && umSo) return
    e.preventDefault()
    setEdicao(null)
    if (blocos.length === 0) return
    /* um valor so preenche a selecao toda */
    const altura = umSo ? area.ate - area.de + 1 : blocos.length
    const largura = umSo ? area.ateC - area.da + 1 : Math.max(...blocos.map((b) => b.length))
    const cabem = Math.min(altura, Math.max(1, TAREFAS_POR_VEZ - area.de))
    mudar((atuais) => {
      const novas = [...atuais]
      for (let i = 0; i < cabem; i += 1) {
        let linha = novas[area.de + i] ?? novaLinha()
        for (let j = 0; j < largura && area.da + j <= ULTIMA; j += 1) {
          const valor = umSo ? blocos[0][0] : blocos[i][j]
          if (valor !== undefined) linha = escreverNaLinha(linha, COLUNAS[area.da + j].id, valor, listas)
        }
        novas[area.de + i] = linha
      }
      return novas
    })
    if (altura > cabem) setErro(`São até ${TAREFAS_POR_VEZ} tarefas por vez: entraram as primeiras ${cabem} linhas.`)
    setSel({ l: area.de, c: area.da, l2: area.de + cabem - 1, c2: Math.min(area.da + largura - 1, ULTIMA) })
  }

  /* ---------------- teclado ---------------- */

  const andarNoTab = (passo) => {
    if (inicioDoTab.current === null) inicioDoTab.current = sel.c2
    const proxima = Math.max(0, sel.l2 * COLUNAS.length + sel.c2 + passo)
    irPara(Math.floor(proxima / COLUNAS.length), proxima % COLUNAS.length)
  }

  const descer = (passo) => {
    const coluna = passo > 0 && inicioDoTab.current !== null ? inicioDoTab.current : sel.c2
    inicioDoTab.current = null
    irPara(sel.l2 + passo, coluna)
  }

  const teclaNaEdicao = (e) => {
    switch (e.key) {
      case 'Enter':
        e.preventDefault()
        confirmar()
        descer(e.shiftKey ? -1 : 1)
        break
      case 'Tab':
        e.preventDefault()
        confirmar()
        andarNoTab(e.shiftKey ? -1 : 1)
        break
      case 'Escape':
        e.preventDefault()
        setEdicao(null)
        break
      case 'ArrowDown':
      case 'ArrowUp': {
        e.preventDefault()
        const passo = e.key === 'ArrowDown' ? 1 : -1
        const n = opcoes.length
        if (n) setEdicao((ed) => ({ ...ed, indice: ed.indice < 0 ? (passo > 0 ? 0 : n - 1) : (ed.indice + passo + n) % n }))
        else {
          confirmar()
          irPara(sel.l2 + passo, sel.c2)
        }
        break
      }
      default:
    }
  }

  const teclaComCtrl = (e) => {
    const acao = {
      z: e.shiftKey ? refazer : desfazer,
      y: refazer,
      d: preencherParaBaixo,
      a: () => setSel({ l: 0, c: 0, l2: ultimaCheia, c2: ULTIMA }),
    }[e.key.toLowerCase()]
    if (!acao) return
    e.preventDefault()
    acao()
  }

  const aoTeclar = (e) => {
    if (e.nativeEvent.isComposing) return
    /* o calendario e os botoes da linha cuidam das teclas deles */
    if (e.target !== campo.current) return
    if (edicao) {
      teclaNaEdicao(e)
      return
    }
    const ctrl = e.ctrlKey || e.metaKey
    const seta = SETAS[e.key]
    if (seta) {
      e.preventDefault()
      if (e.altKey) {
        abrir(sel.l2, sel.c2)
        return
      }
      inicioDoTab.current = null
      const [dl, dc] = seta
      if (!ctrl) irPara(sel.l2 + dl, sel.c2 + dc, e.shiftKey)
      /* com o Ctrl, ate a ponta: a ultima linha preenchida, depois o fim */
      else if (dl) irPara(dl < 0 ? 0 : sel.l2 < ultimaCheia ? ultimaCheia : linhas.length - 1, sel.c2, e.shiftKey)
      else irPara(sel.l2, dc < 0 ? 0 : ULTIMA, e.shiftKey)
      return
    }
    if (ctrl) {
      teclaComCtrl(e)
      return
    }
    switch (e.key) {
      case 'Tab':
        /* o Esc solta o Tab, para quem usa so o teclado sair da planilha */
        if (soltarTab.current || (e.shiftKey && sel.l2 === 0 && sel.c2 === 0)) return
        e.preventDefault()
        andarNoTab(e.shiftKey ? -1 : 1)
        break
      case 'Enter':
        e.preventDefault()
        if (e.shiftKey) descer(-1)
        else if (inicioDoTab.current !== null) descer(1)
        else abrir(sel.l2, sel.c2)
        break
      case 'F2':
        e.preventDefault()
        abrir(sel.l2, sel.c2)
        break
      case 'Delete':
      case 'Backspace':
        e.preventDefault()
        limparArea()
        break
      case 'Home':
      case 'End':
        e.preventDefault()
        irPara(sel.l2, e.key === 'Home' ? 0 : ULTIMA, e.shiftKey)
        break
      case 'Escape':
        soltarTab.current = true
        irPara(sel.l2, sel.c2)
        return
      default:
    }
    soltarTab.current = false
  }

  /* digitar numa celula fechada troca o conteudo dela */
  const aoDigitar = (e) => {
    const texto = e.target.value
    const coluna = COLUNAS[sel.c2].id
    /* o cliente e a pessoa saem da lista: o primeiro ja vem apontado. A tarefa
       e texto livre: so vale a sugestao que a pessoa apontar */
    const indice = texto.trim() && (coluna === 'cliente' || coluna === 'responsavel') ? 0 : -1
    setEdicao({ texto, indice, filtrar: true })
  }

  /* ---------------- mouse ---------------- */

  const aoApertar = (e, l, c) => {
    if (e.button !== 0 || e.target.closest('.ptar__calendario')) return
    const aqui = sel.l2 === l && sel.c2 === c
    if (edicao && aqui) return
    confirmar()
    /* o foco fica no campo que flutua */
    e.preventDefault()
    focar()
    setFocada(true)
    inicioDoTab.current = null
    if (e.shiftKey) irPara(l, c, true)
    /* no celular o toque ja abre; com o mouse, o segundo clique */
    else if (porToque() || (aqui && umaCelula && focada)) abrir(l, c)
    else {
      arrastando.current = true
      irPara(l, c)
    }
  }

  const aoPassar = (l, c) => {
    if (puxando !== null) setPuxando(Math.max(l, area.ate))
    else if (arrastando.current) irPara(l, c, true)
  }

  const apertarLinha = (e, l) => {
    if (e.button !== 0) return
    confirmar()
    e.preventDefault()
    focar()
    setFocada(true)
    setSel((s) => ({ l: e.shiftKey ? s.l : l, c: 0, l2: l, c2: ULTIMA }))
  }

  const soltar = useRef(null)
  useEffect(() => {
    soltar.current = () => {
      arrastando.current = false
      if (puxando === null) return
      setPuxando(null)
      if (puxando > area.ate) {
        repetirAte(area.de, area.ate, puxando)
        setSel({ l: area.de, c: area.da, l2: puxando, c2: area.ateC })
      }
    }
  })
  useEffect(() => {
    const solto = () => soltar.current()
    window.addEventListener('mouseup', solto)
    return () => window.removeEventListener('mouseup', solto)
  }, [])

  /* ---------------- o campo que flutua ---------------- */

  const [lugar, setLugar] = useState(null)
  const celulaAtual = useCallback(() => caixa.current?.querySelector(`[data-celula="${sel.l2}-${sel.c2}"]`), [sel.l2, sel.c2])
  const medir = useCallback(() => {
    const celula = celulaAtual()
    if (!celula) return
    const r = celula.getBoundingClientRect()
    const base = caixa.current.getBoundingClientRect()
    setLugar({ left: r.left - base.left, top: r.top - base.top, width: r.width, height: r.height })
  }, [celulaAtual])

  useLayoutEffect(medir, [medir, linhas])
  useEffect(() => {
    const observador = new ResizeObserver(medir)
    observador.observe(caixa.current)
    return () => observador.disconnect()
  }, [medir])

  /* a celula atual sempre a vista (no celular a planilha rola de lado) */
  useEffect(() => {
    if (focada) celulaAtual()?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [celulaAtual, focada])

  /* a planilha ja abre pronta para digitar (no celular nao: subiria o teclado) */
  useEffect(() => {
    if (!porToque()) campo.current?.focus({ preventScroll: true })
  }, [])

  /* a celula aberta vem com o texto selecionado: digitar troca, a seta anda
     dentro dele */
  const aberta = Boolean(edicao)
  useLayoutEffect(() => {
    if (aberta && !edicao.filtrar) campo.current?.select()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberta, sel.l2, sel.c2])

  const aoSair = (e) => {
    if (e.currentTarget.contains(e.relatedTarget)) return
    confirmar()
    setFocada(false)
  }

  /* ---------------- distribuir ---------------- */

  const distribuir = async () => {
    setErro('')
    setDoServidor(null)
    if (comErro.length > 0) {
      setConferir(true)
      const { i, erros } = comErro[0]
      const coluna = COLUNAS.findIndex((c) => erros[c.id])
      const outras = comErro.length - 1
      setErro(`Linha ${i + 1}: ${erros[COLUNAS[coluna].id]}${outras > 0 ? ` Há mais ${plural(outras, 'linha', 'linhas')} para completar.` : ''}`)
      irPara(i, coluna)
      return
    }
    if (cheias.length > TAREFAS_POR_VEZ) {
      setErro(`São até ${TAREFAS_POR_VEZ} tarefas por vez.`)
      return
    }
    setEnviando(true)
    try {
      const resposta = await qualidade.distribuirTarefas(
        cheias.map(({ linha }) => ({
          clienteId: linha.clienteId,
          titulo: linha.tarefa,
          prazo: linha.prazo,
          responsavelId: responsavelDa(linha),
        })),
        { guardarResponsaveis },
      )
      mandar({ tipo: 'comecar' })
      setConferir(false)
      setSel({ l: 0, c: 0, l2: 0, c2: 0 })
      aoDistribuir(resposta, resumo)
    } catch (falha) {
      const coluna = COLUNA_DO_CAMPO[falha.campo]
      const onde = cheias[falha.indice]
      if (onde && coluna) setDoServidor({ linhaId: onde.linha.id, coluna, erro: falha.message })
      setErro(onde ? `Linha ${onde.i + 1}: ${falha.message}` : falha.message)
    } finally {
      setEnviando(false)
    }
  }

  const colunaAtual = COLUNAS[sel.c2]
  const mostraLista = edicao && sel.c2 !== PRAZO && (opcoes.length > 0 || (edicao.texto.trim() && colunaAtual.id !== 'tarefa'))

  return (
    <div className="ptar">
      <div className="ptar__barra">
        <button type="button" className="comercial__botao" onClick={aoFechar}>
          <Icone>
            <path d="M19 12H5M11 6l-6 6 6 6" />
          </Icone>
          Voltar
        </button>
        <button type="button" className="comercial__botao ptar__so-icone" onClick={desfazer} disabled={!passado.length} title="Desfazer (Ctrl+Z)" aria-label="Desfazer">
          <Icone>
            <path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />
          </Icone>
        </button>
        <button type="button" className="comercial__botao ptar__so-icone" onClick={refazer} disabled={!futuro.length} title="Refazer (Ctrl+Y)" aria-label="Refazer">
          <Icone>
            <path d="m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3" />
          </Icone>
        </button>
        <span className="comercial__espaco" />
        <button type="button" className="comercial__botao" onClick={aoResponsaveis}>
          Responsáveis por cliente
        </button>
        <button type="button" className="comercial__verde" onClick={distribuir} disabled={enviando || cheias.length === 0}>
          {enviando ? 'Distribuindo...' : cheias.length ? `Distribuir ${plural(cheias.length, 'tarefa', 'tarefas')}` : 'Distribuir'}
        </button>
      </div>

      {erro && (
        <p className="qualidade__erro" role="alert">
          {erro}
        </p>
      )}

      <div className="ptar__rolagem">
        <div
          ref={caixa}
          className="ptar__caixa"
          data-focada={focada ? 'sim' : undefined}
          onKeyDown={aoTeclar}
          onCopy={aoCopiar}
          onCut={aoCopiar}
          onPaste={aoColar}
          onFocus={() => setFocada(true)}
          onBlur={aoSair}
        >
          <table role="grid" aria-label="Cadastro de tarefas" aria-multiselectable="true">
            <thead>
              <tr>
                <th className="ptar__numero" aria-label="Linha" />
                {COLUNAS.map((c) => (
                  <th key={c.id} scope="col" data-coluna={c.id}>
                    {c.rotulo}
                  </th>
                ))}
                <th className="ptar__acoes" aria-label="Ações da linha" />
              </tr>
            </thead>
            <tbody>
              {linhas.map((linha, l) => {
                const naArea = l >= area.de && l <= area.ate
                /* com varias linhas marcadas por inteiro, a acao vale para todas */
                const bloco = naArea && colunasDaArea.length === COLUNAS.length ? [area.de, area.ate] : [l, l]
                return (
                  <tr key={linha.id}>
                    <th className="ptar__numero" scope="row" data-marcada={naArea ? 'sim' : undefined} onMouseDown={(e) => apertarLinha(e, l)}>
                      {l + 1}
                    </th>
                    {COLUNAS.map((coluna, c) => {
                      const texto = textoDa(linha, c)
                      const falha = erroDaCelula(linha, l, c)
                      const naColuna = c >= area.da && c <= area.ateC
                      const atual = sel.l2 === l && sel.c2 === c
                      const puxada = puxando !== null && l > area.ate && l <= puxando && naColuna
                      return (
                        <td
                          key={coluna.id}
                          role="gridcell"
                          data-celula={`${l}-${c}`}
                          data-coluna={coluna.id}
                          data-marcada={(naArea && naColuna && !umaCelula) || puxada ? 'sim' : undefined}
                          data-atual={atual ? 'sim' : undefined}
                          data-erro={falha ? 'sim' : undefined}
                          aria-selected={naArea && naColuna}
                          title={falha || undefined}
                          onMouseDown={(e) => aoApertar(e, l, c)}
                          onMouseEnter={() => aoPassar(l, c)}
                        >
                          <span className="ptar__texto">
                            {texto || (coluna.id === 'responsavel' && linha.clienteId ? <em>Escolha quem cuida</em> : null)}
                          </span>
                          {coluna.id === 'responsavel' && texto && automatico(linha) && <small className="ptar__auto">automático</small>}
                          {coluna.id === 'prazo' ? (
                            <span className="ptar__calendario">
                              <CampoData
                                rotulo={`Calendário da linha ${l + 1}`}
                                valor={linha.prazo}
                                aoMudar={(dia) => {
                                  irPara(l, c)
                                  mudar((atuais) => atuais.map((x) => (x.id === linha.id ? { ...x, prazo: dia, prazoTexto: '' } : x)))
                                  /* o calendario devolve o foco ao botao dele; a planilha o quer de volta */
                                  setTimeout(focar)
                                }}
                              />
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="ptar__seta"
                              tabIndex={-1}
                              aria-label={`Abrir a lista: ${coluna.rotulo}, linha ${l + 1}`}
                              onMouseDown={(e) => {
                                e.preventDefault()
                                e.stopPropagation()
                                confirmar()
                                focar()
                                if (!edicao || !atual) abrir(l, c)
                              }}
                            >
                              <IconeCaret />
                            </button>
                          )}
                          {focada && !edicao && l === area.ate && c === area.ateC && (
                            <span
                              className="ptar__alca"
                              title="Puxe para repetir nas linhas de baixo"
                              onMouseDown={(e) => {
                                e.preventDefault()
                                e.stopPropagation()
                                setPuxando(area.ate)
                              }}
                            />
                          )}
                        </td>
                      )
                    })}
                    <td className="ptar__acoes">
                      {!linhaEmBranco(linha) && (
                        <>
                          <button type="button" tabIndex={-1} title="Duplicar" aria-label={`Duplicar a linha ${l + 1}`} onClick={() => duplicarLinhas(...bloco)}>
                            <Icone>
                              <rect x="8.5" y="8.5" width="12" height="12" rx="2" />
                              <path d="M15.5 8.5v-3a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3" />
                            </Icone>
                          </button>
                          <button type="button" tabIndex={-1} title="Excluir a linha" aria-label={`Excluir a linha ${l + 1}`} onClick={() => excluirLinhas(...bloco)}>
                            <Icone>
                              <path d="M5 7h14M9.5 7V4.5h5V7M7 7l1 13h8l1-13" />
                            </Icone>
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>

          <input
            ref={campo}
            className="ptar__campo"
            data-aberto={edicao ? 'sim' : undefined}
            style={lugar ?? undefined}
            value={edicao?.texto ?? ''}
            onChange={aoDigitar}
            maxLength={TAREFA_MAXIMA}
            autoComplete="off"
            spellCheck={colunaAtual.id === 'tarefa'}
            role="combobox"
            aria-expanded={Boolean(mostraLista)}
            aria-controls="ptar-opcoes"
            aria-activedescendant={edicao && edicao.indice >= 0 ? `ptar-opcao-${edicao.indice}` : undefined}
            aria-label={`${colunaAtual.rotulo}, linha ${sel.l2 + 1}: ${(linhas[sel.l2] && textoDa(linhas[sel.l2], sel.c2)) || 'vazia'}`}
          />
        </div>
      </div>

      {mostraLista && (
        <Opcoes
          campo={campo}
          opcoes={opcoes}
          resto={achadas.length - opcoes.length}
          indice={edicao.indice}
          aoEscolher={(o) => {
            confirmar(o)
            focar()
          }}
        />
      )}

      <footer className="ptar__rodape">
        {resumo.length > 0 && (
          <p className="ptar__resumo" aria-label="Quantas tarefas vão para cada pessoa">
            {resumo.map(([nome, n]) => (
              <span key={nome}>
                {nome} <b>{n}</b>
              </span>
            ))}
          </p>
        )}
        {semRegra && (
          <label className="ptar__guardar">
            <input type="checkbox" checked={guardarResponsaveis} onChange={(e) => setGuardarResponsaveis(e.target.checked)} />
            Guardar a pessoa escolhida como responsável dos clientes que ainda não têm
          </label>
        )}
        <p className="ptar__dica">
          Dá para colar do Excel (cliente, tarefa, prazo e responsável). Enter abre a célula, Tab anda, Ctrl+D repete a de cima e Ctrl+Z desfaz.
        </p>
      </footer>
    </div>
  )
}

/** A lista embaixo da celula aberta (em cima, se embaixo nao cabe). */
function Opcoes({ campo, opcoes, resto, indice, aoEscolher }) {
  const lista = useRef(null)
  const [posicao, setPosicao] = useState(null)

  useLayoutEffect(() => {
    const medir = () => {
      const r = campo.current?.getBoundingClientRect()
      if (!r) return
      const abaixo = window.innerHeight - r.bottom
      const paraCima = abaixo < 200 && r.top > abaixo
      const largura = Math.min(Math.max(r.width, 240), window.innerWidth - 24)
      setPosicao({
        left: limitar(r.left, 12, window.innerWidth - largura - 12),
        width: largura,
        ...(paraCima
          ? { bottom: window.innerHeight - r.top + 4, maxHeight: Math.min(264, r.top - 16) }
          : { top: r.bottom + 4, maxHeight: Math.min(264, abaixo - 16) }),
      })
    }
    medir()
    const rolou = (e) => {
      if (!lista.current?.contains(e.target)) medir()
    }
    window.addEventListener('scroll', rolou, true)
    window.addEventListener('resize', medir)
    return () => {
      window.removeEventListener('scroll', rolou, true)
      window.removeEventListener('resize', medir)
    }
  }, [campo])

  useLayoutEffect(() => {
    lista.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [indice, posicao])

  if (!posicao) return null
  return createPortal(
    <ul ref={lista} id="ptar-opcoes" className="sel__lista ptar__opcoes" role="listbox" style={posicao} onMouseDown={(e) => e.preventDefault()}>
      {opcoes.map((o, i) => (
        <li key={o.id}>
          <button
            type="button"
            id={`ptar-opcao-${i}`}
            role="option"
            tabIndex={-1}
            aria-selected={i === indice}
            className={`sel__item ${i === indice ? 'is-atual' : ''}`.trim()}
            onClick={() => aoEscolher(o)}
          >
            <span className="sel__rotulo">{o.nome}</span>
          </button>
        </li>
      ))}
      {opcoes.length === 0 && <li className="sel__nada">Nada com esse nome</li>}
      {resto > 0 && <li className="sel__nada">Mais {resto}: digite para achar</li>}
    </ul>,
    document.body,
  )
}
