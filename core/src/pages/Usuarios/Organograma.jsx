import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { toPng } from 'html-to-image'
import AppShell from '@/components/AppShell/AppShell'
import Avatar from '@/components/Avatar/Avatar'
import Modal from '@/components/Modal/Modal'
import Button from '@/components/Button/Button'
import { CampoSelecao, CampoTexto } from '@/components/Campo/Campo'
import { useDados } from '@/context/DadosContext'
import { salvarOrganograma } from '@/services/equipeService'
import { corAdaptada } from '@/utils/cor'
import {
  ehDiretoria,
  faixaDoNivel,
  nivelDoCargo,
  nomeCurto,
  nomeDoTime,
  posicaoDoTime,
} from '@/domain/organograma'
import logo from '@/assets/LogoLWN.png'
import './Organograma.css'

/**
 * ORGANOGRAMA (atualizacao 62) — na Area admin, desenho livre.
 *
 * A folha continua a da diretoria: titulo, logo e uma COLUNA
 * arredondada por setor, na ordem da folha (ORDEM_DOS_TIMES), com o
 * nome embaixo — como no impresso. O que muda e que cada pessoa e um
 * cartao que da para ARRASTAR para qualquer posicao dentro da coluna
 * dela: um do lado do outro, um pouco acima, onde quiser. O fio se
 * adapta — um trilho vertical no meio da coluna e um traco ate cada
 * cartao, na altura dele.
 *
 * Arrastar o cartao para OUTRA coluna ja muda o setor da pessoa nas
 * configuracoes. Clicar no nome do cargo abre a edicao: nome que nao
 * existe no cadastro vira cargo novo; havendo um cargo com o nome de
 * antes, ele e renomeado.
 *
 * Quem nunca foi posicionado aparece sozinho, em grade, dentro da
 * coluna do setor dele (usuario.org_x/org_y, atualizacao 62). O
 * "Editar" de cada coluna continua escolhendo o topo do time. O
 * "Exportar" baixa a folha como imagem A4 (3508 x 2480, 300 dpi).
 *
 * Quem tem `editar_organograma` arrasta e edita; os demais so veem.
 */

/* A4 deitada: 297 x 210 mm; a imagem sai a 300 dpi */
const PROPORCAO = 210 / 297
const LARGURA_DA_IMAGEM = 3508

/* a area de desenho, em pixels logicos (a folha escala para caber) */
const LARGURA = 2400
const COL_TOPO = 165
const RODAPE = 150
const ALTURA_MIN = 1060
const CARTAO_W = 110
const CARTAO_H = 118
const PASSO_Y = 150
const PASSO_X = 132

const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR')

export default function Organograma() {
  const { cargos, equipe, pode, recarregar } = useDados()
  const edita = pode('editar_organograma')
  const [editando, setEditando] = useState(null)
  const [editandoCargo, setEditandoCargo] = useState(null)
  const [posicoes, setPosicoes] = useState({})
  const [arrasto, setArrasto] = useState(null)
  const [exportando, setExportando] = useState(false)
  const [erro, setErro] = useState('')
  const arrastoRef = useRef(null)
  const fimArrastoEm = useRef(0)
  const folha = useFolha()

  const ativos = useMemo(() => equipe.filter((p) => p.ativo !== false), [equipe])

  /* as colunas: todos os setores, na ordem da folha, diretoria na
     frente; quem esta sem setor visivel cai na coluna "Sem setor" */
  const colunas = useMemo(() => {
    const visiveis = cargos.filter((s) => !s.painelTv)
    const ordenados = visiveis.sort(
      (a, b) =>
        Number(ehDiretoria(b)) - Number(ehDiretoria(a)) ||
        posicaoDoTime(a) - posicaoDoTime(b) ||
        (a.ordem ?? 0) - (b.ordem ?? 0) ||
        a.nome.localeCompare(b.nome, 'pt-BR'),
    )
    return ativos.some((p) => !ordenados.some((s) => s.chave === p.cargo))
      ? [...ordenados, { chave: '__fora', nome: 'Sem setor', cor: '#9ca3af', fora: true }]
      : ordenados
  }, [cargos, ativos])

  const nColunas = Math.max(colunas.length, 1)
  const larguraDaColuna = LARGURA / nColunas
  const colunaDe = useCallback(
    (chave) => {
      const i = colunas.findIndex((s) => s.chave === chave || (s.fora && !colunas.some((c) => !c.fora && c.chave === chave)))
      return i < 0 ? colunas.length - 1 : i
    },
    [colunas],
  )

  /* a posicao de quem nunca foi arrastado: grade dentro da coluna,
     na ordem do nome — estavel, para o desenho nao dançar a cada carga */
  const automaticas = useMemo(() => {
    const mapa = {}
    colunas.forEach((setor, i) => {
      const pessoas = ativos
        .filter((p) => colunaDe(p.cargo) === i)
        .sort(porNome)
      const cols = Math.max(1, Math.floor((larguraDaColuna - 36) / PASSO_X))
      pessoas.forEach((pessoa, idx) => {
        const larguraGrade = cols * PASSO_X - (PASSO_X - CARTAO_W)
        mapa[String(pessoa.id)] = {
          x: Math.round(i * larguraDaColuna + (larguraDaColuna - larguraGrade) / 2 + (idx % cols) * PASSO_X),
          y: COL_TOPO + 46 + Math.floor(idx / cols) * PASSO_Y,
        }
      })
    })
    return mapa
  }, [colunas, ativos, colunaDe, larguraDaColuna])

  const posicaoDe = useCallback(
    (pessoa) =>
      posicoes[String(pessoa.id)] ??
      (pessoa.orgX !== null && pessoa.orgX !== undefined && pessoa.orgY !== null && pessoa.orgY !== undefined
        ? { x: Number(pessoa.orgX), y: Number(pessoa.orgY) }
        : automaticas[String(pessoa.id)]),
    [posicoes, automaticas],
  )

  /* a altura da folha cresce com o cartao mais baixo (ou com o arrasto) */
  const altura = useMemo(() => {
    let maior = ALTURA_MIN
    ativos.forEach((p) => {
      const pos = arrasto?.id === String(p.id) ? arrasto : posicaoDe(p)
      if (pos) maior = Math.max(maior, pos.y + CARTAO_H + RODAPE)
    })
    return Math.ceil(maior)
  }, [ativos, posicaoDe, arrasto])
  const alturaRef = useRef(altura)
  alturaRef.current = altura

  /* ---- o arrasto ---- */

  const comecarArrasto = (evento, pessoa) => {
    if (!edita) return
    const pos = posicaoDe(pessoa)
    if (!pos) return
    arrastoRef.current = {
      id: String(pessoa.id),
      ox: pos.x,
      oy: pos.y,
      hx: evento.clientX,
      hy: evento.clientY,
      x: pos.x,
      y: pos.y,
      ativo: false,
    }
    evento.currentTarget.setPointerCapture?.(evento.pointerId)
  }

  const moverArrasto = (evento) => {
    const arr = arrastoRef.current
    if (!arr) return
    const escala = folha.encaixe.escala || 1
    const dx = (evento.clientX - arr.hx) / escala
    const dy = (evento.clientY - arr.hy) / escala
    if (!arr.ativo && Math.abs(dx) + Math.abs(dy) < 5) return
    arr.ativo = true
    arr.x = Math.min(Math.max(arr.ox + dx, 8), LARGURA - CARTAO_W - 8)
    arr.y = Math.min(Math.max(arr.oy + dy, COL_TOPO + 8), alturaRef.current - CARTAO_H - RODAPE + 40)
    setArrasto({ id: arr.id, x: arr.x, y: arr.y })
  }

  const terminarArrasto = async () => {
    const arr = arrastoRef.current
    arrastoRef.current = null
    if (!arr?.ativo) {
      setArrasto(null)
      return
    }
    fimArrastoEm.current = Date.now()
    const { id, x, y } = arr
    setArrasto(null)
    const pessoa = ativos.find((p) => String(p.id) === id)
    if (!pessoa) return

    /* a coluna debaixo do centro do cartao vira o setor novo */
    const indice = Math.min(Math.max(Math.floor((x + CARTAO_W / 2) / larguraDaColuna), 0), colunas.length - 1)
    const setor = colunas[indice]
    const corpo = { x: Math.round(x), y: Math.round(y) }
    if (setor && !setor.fora && setor.chave !== pessoa.cargo) corpo.cargo = setor.chave

    setPosicoes((atual) => ({ ...atual, [id]: { x, y } }))
    try {
      await salvarOrganograma(id, corpo)
      await recarregar()
    } catch (falha) {
      setErro(falha.message)
    }
  }

  const cancelarArrasto = () => {
    arrastoRef.current = null
    setArrasto(null)
  }

  /* ---- o cargo: clicar no nome abre a edicao ---- */

  const abrirCargo = (evento, pessoa) => {
    evento.stopPropagation()
    if (!edita) return
    if (Date.now() - fimArrastoEm.current < 250) return
    setEditandoCargo(pessoa)
  }

  /* ---- a exportacao ---- */

  const exportar = async () => {
    if (!folha.folha.current) return
    setExportando(true)
    setErro('')
    try {
      const no = folha.folha.current
      const imagem = await toPng(no, {
        pixelRatio: LARGURA_DA_IMAGEM / no.offsetWidth,
        backgroundColor: '#ffffff',
        cacheBust: true,
        /* os botoes sao da tela, nao do papel */
        filter: (elemento) => !elemento.classList?.contains('org-editar'),
        style: { borderRadius: '0', boxShadow: 'none', margin: '0' },
      })
      const link = document.createElement('a')
      link.href = imagem
      link.download = `organograma-${new Date().toISOString().slice(0, 10)}.png`
      document.body.appendChild(link)
      link.click()
      link.remove()
    } catch (falha) {
      setErro(`Não foi possível gerar a imagem: ${falha?.message ?? 'erro desconhecido'}.`)
    } finally {
      setExportando(false)
    }
  }

  /* as pessoas por coluna, na ordem do nome */
  const pessoasPorColuna = useMemo(
    () => colunas.map((setor, i) => ativos.filter((p) => colunaDe(p.cargo) === i).sort(porNome)),
    [colunas, ativos, colunaDe],
  )

  const arrastoNaColuna = arrasto
    ? Math.min(Math.max(Math.floor((arrasto.x + CARTAO_W / 2) / larguraDaColuna), 0), colunas.length - 1)
    : -1

  return (
    <AppShell>
      <section className="organograma">
        <header className="organograma__topo">
          <div>
            <h1 className="tela__titulo">Organograma</h1>
            <p className="tela__lead">
              Arraste cada pessoa para qualquer lugar da coluna — a linha acompanha. Soltar em cima de outra
              coluna muda o setor dela. Clique no cargo para editar o nome.
              {edita ? ' Use "Editar" em cada coluna para dizer quem fica no topo do time.' : ''}
            </p>
          </div>
          <div className="organograma__acoes">
            <div className="orgzoom" role="group" aria-label="Zoom da folha">
              <button type="button" onClick={folha.menos} aria-label="Diminuir" disabled={folha.zoom <= ZOOM_MINIMO}>
                −
              </button>
              <span aria-live="polite">{Math.round(folha.zoom * 100)}%</span>
              <button type="button" onClick={folha.mais} aria-label="Aumentar" disabled={folha.zoom >= ZOOM_MAXIMO}>
                +
              </button>
              <button type="button" className="orgzoom__ajustar" onClick={folha.ajustar} disabled={folha.zoom === 1}>
                Ajustar
              </button>
            </div>
            <Button onClick={exportar} loading={exportando} disabled={ativos.length === 0}>
              Exportar
            </Button>
          </div>
        </header>

        {erro && (
          <p className="organograma__erro" role="alert">
            {erro}
          </p>
        )}

        <div className="orgcaixa" ref={folha.caixa}>
          <div
            className="orgfolha"
            ref={folha.folha}
            style={{ width: folha.largura, height: folha.largura * PROPORCAO, '--w': `${folha.largura}px` }}
          >
            <Ondas />
            <h2 className="orgfolha__titulo">Organograma</h2>
            <div className="orgfolha__area" ref={folha.area}>
              {ativos.length === 0 ? (
                <p className="organograma__vazio">Ninguém na equipe ainda.</p>
              ) : (
                <div
                  className="orgmapa orgmapa--livre"
                  ref={folha.mapa}
                  style={{
                    width: LARGURA,
                    height: altura,
                    transform: `translate(${folha.encaixe.x}px, 0) scale(${folha.encaixe.escala})`,
                  }}
                >
                  <img className="orgmapa__logo orgmapa__logo--canto" src={logo} alt="LWN" />

                  {/* as colunas: uma por setor, com o nome embaixo */}
                  {colunas.map((setor, i) => (
                    <section
                      key={setor.chave ?? i}
                      className="orgcol"
                      data-forte={arrastoNaColuna === i ? 'sim' : undefined}
                      style={{
                        left: i * larguraDaColuna,
                        width: larguraDaColuna,
                        top: COL_TOPO,
                        height: altura - COL_TOPO,
                        '--cor': corAdaptada(setor.cor ?? '#6b7280', false),
                      }}
                    >
                      {pessoasPorColuna[i].length === 0 && <p className="orgcol__vazio">Ninguém neste setor</p>}
                      <footer className="orgcol__rodape">
                        <strong className="orgcol__nome">{nomeDoTime(setor)}</strong>
                        {edita && !setor.fora && (
                          <button
                            type="button"
                            className="orgcol__editar org-editar"
                            onClick={() => setEditando(setor)}
                          >
                            Editar
                          </button>
                        )}
                      </footer>
                    </section>
                  ))}

                  {/* os fios: um trilho por coluna e um traco ate cada cartao */}
                  <svg className="orgfios" width={LARGURA} height={altura} aria-hidden="true">
                    {colunas.map((setor, i) => {
                      const pessoas = pessoasPorColuna[i]
                      if (pessoas.length === 0) return null
                      const posicoesDaColuna = pessoas
                        .map((p) => (arrasto?.id === String(p.id) ? arrasto : posicaoDe(p)))
                        .filter(Boolean)
                      if (posicoesDaColuna.length === 0) return null
                      const eixoX = i * larguraDaColuna + larguraDaColuna / 2
                      const topo = Math.min(...posicoesDaColuna.map((pos) => pos.y)) - 12
                      const base = Math.max(...posicoesDaColuna.map((pos) => pos.y + CARTAO_H)) + 12
                      return (
                        <g key={`c${i}`}>
                          <line className="orgfios__trilho" x1={eixoX} y1={topo} x2={eixoX} y2={base} />
                          {pessoas.map((pessoa) => {
                            const pos = arrasto?.id === String(pessoa.id) ? arrasto : posicaoDe(pessoa)
                            if (!pos) return null
                            const meioY = pos.y + CARTAO_H / 2
                            const lado = pos.x + CARTAO_W / 2 < eixoX ? pos.x + CARTAO_W : pos.x
                            return (
                              <line
                                key={pessoa.id}
                                className="orgfios__pino"
                                x1={eixoX}
                                y1={meioY}
                                x2={lado}
                                y2={meioY}
                              />
                            )
                          })}
                        </g>
                      )
                    })}
                  </svg>

                  {ativos.map((pessoa) => {
                    const pos = arrasto?.id === String(pessoa.id) ? arrasto : posicaoDe(pessoa)
                    if (!pos) return null
                    const arrastando = arrasto?.id === String(pessoa.id)
                    return (
                      <div
                        key={pessoa.id}
                        className="orgpc orgp"
                        data-faixa={faixaDoNivel(nivelDoCargo(pessoa.cargoTitulo))}
                        data-arrastando={arrastando ? 'sim' : undefined}
                        style={{ left: pos.x, top: pos.y, zIndex: arrastando ? 6 : 2 }}
                        onPointerDown={edita ? (evento) => comecarArrasto(evento, pessoa) : undefined}
                        onPointerMove={moverArrasto}
                        onPointerUp={terminarArrasto}
                        onPointerCancel={cancelarArrasto}
                      >
                        <span className="orgp__foto">
                          <Avatar nome={pessoa.nome} foto={pessoa.foto} tamanho={44} />
                        </span>
                        <strong
                          className={`orgp__cargo orgpc__cargo${edita ? ' orgpc__cargo--edita' : ''}`}
                          title={edita ? 'Clique para editar o cargo' : undefined}
                          onClick={(evento) => abrirCargo(evento, pessoa)}
                        >
                          {pessoa.cargoTitulo || pessoa.cargoNome || 'Sem cargo'}
                        </strong>
                        <span className="orgp__nome">{nomeCurto(pessoa.nome)}</span>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <ModalTopo setor={editando} aoFechar={() => setEditando(null)} />
      <ModalCargo pessoa={editandoCargo} aoFechar={() => setEditandoCargo(null)} aoSalvar={recarregar} />
    </AppShell>
  )
}

/** O nome do cargo da pessoa, editavel na folha. */
function ModalCargo({ pessoa, aoFechar, aoSalvar }) {
  const [nome, setNome] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (!pessoa) return
    setNome(pessoa.cargoTitulo ?? '')
    setErro('')
  }, [pessoa])

  const salvar = async (evento) => {
    evento.preventDefault()
    setSalvando(true)
    try {
      await salvarOrganograma(pessoa.id, { cargoTitulo: nome.trim() })
      await aoSalvar()
      aoFechar()
    } catch (falha) {
      setErro(falha.message)
      setSalvando(false)
    }
  }

  return (
    <Modal
      aberto={Boolean(pessoa)}
      aoFechar={aoFechar}
      titulo="Cargo"
      subtitulo={pessoa?.nome ?? ''}
      largura={420}
    >
      <form className="orgform" onSubmit={salvar} noValidate>
        <CampoTexto
          rotulo="Nome do cargo"
          dica="Nome novo vira um cargo novo; um nome que já existe usa o cargo dele."
          value={nome}
          onChange={(ev) => {
            setNome(ev.target.value)
            setErro('')
          }}
          maxLength={80}
          autoFocus
        />
        {erro && (
          <p className="orgform__erro" role="alert">
            {erro}
          </p>
        )}
        <footer className="orgform__rodape">
          <Button type="submit" loading={salvando}>
            Salvar
          </Button>
        </footer>
      </form>
    </Modal>
  )
}

/** As ondas azuis do fundo da folha, como no papel da diretoria. */
function Ondas() {
  return (
    <svg className="orgfolha__ondas" viewBox="0 0 1000 420" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="orgonda" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#b9d8f5" />
          <stop offset="1" stopColor="#5fa3e6" />
        </linearGradient>
      </defs>
      <path d="M0 250 C 180 150 320 330 520 230 S 860 120 1000 190 L 1000 420 L 0 420 Z" fill="url(#orgonda)" opacity="0.22" />
      <path d="M0 300 C 220 210 380 380 600 280 S 880 200 1000 250 L 1000 420 L 0 420 Z" fill="url(#orgonda)" opacity="0.2" />
      <path d="M0 350 C 200 300 420 420 640 330 S 900 290 1000 320 L 1000 420 L 0 420 Z" fill="url(#orgonda)" opacity="0.18" />
      <path d="M0 200 C 240 120 360 300 560 190 S 840 90 1000 140" fill="none" stroke="#7fb5ec" strokeWidth="1.2" opacity="0.35" />
      <path d="M0 230 C 250 160 380 330 580 220 S 850 130 1000 170" fill="none" stroke="#7fb5ec" strokeWidth="1" opacity="0.3" />
    </svg>
  )
}

const ZOOM_MINIMO = 1
const ZOOM_MAXIMO = 4
const PASSO = 0.25

/**
 * A folha na tela e o encaixe do desenho nela.
 *
 * A folha ocupa a largura da tela (zoom 100%) e cresce com o +; a caixa em
 * volta rola. O desenho e medido sem a escala (o transform nao muda o
 * offsetWidth) e cabe inteiro na area da folha, centrado na largura.
 */
function useFolha() {
  const caixa = useRef(null)
  const folha = useRef(null)
  const area = useRef(null)
  const mapa = useRef(null)
  const [zoom, setZoom] = useState(1)
  const [larguraDaCaixa, setLarguraDaCaixa] = useState(0)
  const [encaixe, setEncaixe] = useState({ escala: 1, x: 0 })

  const largura = Math.max(320, larguraDaCaixa) * zoom

  const medir = useCallback(() => {
    if (caixa.current) setLarguraDaCaixa((atual) => (atual === caixa.current.clientWidth ? atual : caixa.current.clientWidth))
    if (!area.current || !mapa.current) return
    const aw = area.current.clientWidth
    const ah = area.current.clientHeight
    const mw = mapa.current.offsetWidth
    const mh = mapa.current.offsetHeight
    if (!aw || !ah || !mw || !mh) return
    const escala = Math.min(aw / mw, ah / mh)
    const x = Math.max(0, (aw - mw * escala) / 2)
    setEncaixe((atual) =>
      Math.abs(atual.escala - escala) < 0.0005 && Math.abs(atual.x - x) < 0.5 ? atual : { escala, x },
    )
  }, [])

  useLayoutEffect(() => {
    medir()
  })

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return undefined
    const observador = new ResizeObserver(() => medir())
    ;[caixa, area, mapa].forEach((ref) => ref.current && observador.observe(ref.current))
    return () => observador.disconnect()
  }, [medir])

  const mudar = (delta) => setZoom((atual) => Math.max(ZOOM_MINIMO, Math.min(ZOOM_MAXIMO, atual + delta)))

  return {
    caixa,
    folha,
    area,
    mapa,
    zoom,
    largura,
    encaixe,
    menos: () => mudar(-PASSO),
    mais: () => mudar(PASSO),
    ajustar: () => setZoom(1),
  }
}

/** Quem fica no topo do time. */
function ModalTopo({ setor, aoFechar }) {
  const { equipe, atualizarOrganograma } = useDados()
  const [liderId, setLiderId] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (!setor) return
    setLiderId(setor.liderId ?? '')
    setErro('')
  }, [setor])

  /* as pessoas do proprio time primeiro: e de la que o topo costuma sair */
  const pessoas = useMemo(() => {
    if (!setor) return []
    const rotulo = (p) => `${p.nome}${p.cargoTitulo ? ` · ${p.cargoTitulo}` : p.cargoNome ? ` (${p.cargoNome})` : ''}`
    const ativos = equipe.filter((p) => p.ativo !== false)
    const doTime = ativos.filter((p) => p.cargo === setor.chave).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    const outros = ativos.filter((p) => p.cargo !== setor.chave).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    return [...doTime, ...outros].map((p) => ({ valor: String(p.id), rotulo: rotulo(p) }))
  }, [equipe, setor])

  const salvar = async (e) => {
    e.preventDefault()
    setSalvando(true)
    try {
      await atualizarOrganograma(setor.id, { liderId: liderId || null })
      aoFechar()
    } catch (falha) {
      setErro(falha.message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal
      aberto={Boolean(setor)}
      aoFechar={aoFechar}
      titulo="Topo do time"
      subtitulo={setor ? nomeDoTime(setor) : ''}
      largura={460}
    >
      <form className="orgform" onSubmit={salvar} noValidate>
        <CampoSelecao
          rotulo="Quem fica no topo"
          dica="Sem ninguém marcado, o cargo de cada pessoa decide a ordem."
          vazio="O cargo de cada um decide"
          opcoes={[{ valor: '', rotulo: 'O cargo de cada um decide' }, ...pessoas]}
          value={liderId}
          onChange={(ev) => {
            setLiderId(ev.target.value)
            setErro('')
          }}
        />
        {erro && (
          <p className="orgform__erro" role="alert">
            {erro}
          </p>
        )}
        <footer className="orgform__rodape">
          <Button type="submit" loading={salvando}>
            Salvar
          </Button>
        </footer>
      </form>
    </Modal>
  )
}
