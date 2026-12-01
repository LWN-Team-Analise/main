import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { toPng } from 'html-to-image'
import AppShell from '@/components/AppShell/AppShell'
import Avatar from '@/components/Avatar/Avatar'
import Modal from '@/components/Modal/Modal'
import Button from '@/components/Button/Button'
import { CampoSelecao, CampoTexto } from '@/components/Campo/Campo'
import { useDados } from '@/context/DadosContext'
import { corAdaptada } from '@/utils/cor'
import { faixaDoNivel, montarOrganograma, moverNoTime, nomeCurto, nomeDoTime } from '@/domain/organograma'
import logo from '@/assets/LogoLWN.png'
import './Organograma.css'

/**
 * ORGANOGRAMA (atualizacao 59) — na Area admin.
 *
 * E a folha da diretoria: uma folha A4 deitada, com o titulo e a logo em
 * cima, os diretores (o setor Diretor) ligados por uma linha e, abaixo
 * deles, todos os times na ordem da folha — Albert Einstein, Tecnico,
 * Anapolis, Qualidade, Comercial, Excelencia, Administrativo e Almoxarife
 * (ORDEM_DOS_TIMES, em src/domain/organograma.js). Cada time e uma coluna
 * arredondada com a cor do setor e o nome embaixo; dentro dele as pessoas
 * descem pelo nivel do cargo, com a foto num anel da cor do nivel.
 *
 * Quem tem `editar_organograma`:
 *   - ARRASTA cada pessoa para cima ou para baixo dentro do proprio time
 *     (para outra linha, para uma linha nova entre duas, ou para o lado
 *     na mesma linha). Os fios se ligam sozinhos, porque o desenho e
 *     remontado. Soltar fora do time nao muda nada: o setor continua o
 *     de Usuarios. A linha e a ordem ficam guardadas na pessoa (PUT
 *     /api/equipe/organograma, colunas da atualizacao 62);
 *   - clica no CARGO de alguem para trocar (um do cadastro ou um novo);
 *   - escolhe, pelo "Editar" de cada time, quem fica no topo dele.
 *
 * O desenho cabe sempre inteiro na folha (a escala sai da medida dele). O
 * zoom so aumenta a folha na tela, e o "Exportar" baixa a folha como
 * imagem A4 (3508 x 2480, 300 dpi), igual ao que esta na tela.
 */

/* A4 deitada: 297 x 210 mm; a imagem sai a 300 dpi */
const PROPORCAO = 210 / 297
const LARGURA_DA_IMAGEM = 3508

/* o que e da tela e nao do papel: fica fora da imagem exportada */
const SO_NA_TELA = ['orgtime__editar', 'orgalvo']

export default function Organograma() {
  const { cargos, equipe, pode, ordenarOrganograma } = useDados()
  const edita = pode('editar_organograma')
  const [editando, setEditando] = useState(null)
  const [cargoDe, setCargoDe] = useState(null)
  const [exportando, setExportando] = useState(false)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  /* o que acabou de ser arrastado, na tela antes de o banco responder */
  const [ajustes, setAjustes] = useState(null)
  const gravando = useRef(0)

  const equipeNaTela = useMemo(() => {
    if (!ajustes) return equipe
    return equipe.map((pessoa) => {
      const ajuste = ajustes.get(String(pessoa.id))
      if (!ajuste) return pessoa
      return {
        ...pessoa,
        ...('linha' in ajuste ? { orgLinha: ajuste.linha } : {}),
        ...('ordem' in ajuste ? { orgOrdem: ajuste.ordem } : {}),
      }
    })
  }, [equipe, ajustes])

  const desenho = useMemo(() => montarOrganograma(cargos, equipeNaTela), [cargos, equipeNaTela])
  const folha = useFolha()

  const soltar = async (id, grupo, alvo) => {
    if (!alvo) {
      setAviso('A ordem muda só dentro do próprio time. Para trocar alguém de setor, use Usuários.')
      return
    }
    const grupos =
      grupo === 'diretoria'
        ? desenho.diretoria.grupos
        : desenho.times.find((time) => String(time.setor.id) === grupo)?.grupos
    const mudancas = grupos ? moverNoTime(grupos, id, alvo) : []
    if (mudancas.length === 0) return
    setAviso('')
    setErro('')
    setAjustes((atual) => {
      const novo = new Map(atual ?? [])
      mudancas.forEach((m) => novo.set(m.id, { ...(novo.get(m.id) ?? {}), ...m }))
      return novo
    })
    gravando.current += 1
    try {
      await ordenarOrganograma(mudancas)
    } catch (falha) {
      setErro(falha.message)
    } finally {
      gravando.current -= 1
      /* a carga nova ja chegou com a gravacao: o que vale agora e o banco */
      if (gravando.current === 0) setAjustes(null)
    }
  }

  const arrasto = useArrasto({ ativo: edita, mapa: folha.mapa, escala: folha.encaixe.escala, aoSoltar: soltar })

  const abrirCargo = (pessoa) => {
    if (arrasto.acabouDeArrastar()) return
    setCargoDe(pessoa)
  }

  /* o que cada pessoa da folha precisa para ser arrastada e editada */
  const daPessoa = {
    arrasto: arrasto.estado,
    aoPegar: edita ? arrasto.pegar : null,
    aoEditarCargo: edita ? abrirCargo : null,
  }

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
        filter: (elemento) => !SO_NA_TELA.some((classe) => elemento.classList?.contains(classe)),
        /* na imagem a folha e a pagina inteira: sem a sombra e o canto da tela */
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

  const indicador = arrasto.estado?.indicador

  return (
    <AppShell>
      <section className="organograma">
        <header className="organograma__topo">
          <div>
            <h1 className="tela__titulo">Organograma</h1>
            <p className="tela__lead">
              A diretoria e os times, cada pessoa no nível do cargo.
              {edita
                ? ' Arraste as pessoas para cima ou para baixo dentro do time para mudar a ordem, clique no cargo para trocar e use "Editar" para dizer quem fica no topo.'
                : ''}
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
            <Button onClick={exportar} loading={exportando} disabled={desenho.times.length === 0}>
              Exportar
            </Button>
          </div>
        </header>

        {erro && (
          <p className="organograma__erro" role="alert">
            {erro}
          </p>
        )}
        {aviso && !erro && (
          <p className="organograma__aviso" role="status">
            {aviso}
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
              <div
                className="orgmapa"
                ref={folha.mapa}
                style={{ transform: `translate(${folha.encaixe.x}px, 0) scale(${folha.encaixe.escala})` }}
              >
                <img className="orgmapa__logo" src={logo} alt="LWN" draggable={false} />
                <span className="orgelo" aria-hidden="true" />
                <div className="orgdiretoria" data-grupo="diretoria">
                  {desenho.diretores.length === 0 ? (
                    <ul className="orglinha orglinha--diretores">
                      <li>
                        <Fio lado="cima" />
                        <div className="orgp orgp--vago">
                          <span className="orgp__foto">?</span>
                          <strong className="orgp__cargo">Diretoria</strong>
                        </div>
                        <Fio lado="baixo" />
                      </li>
                    </ul>
                  ) : (
                    desenho.diretoria.linhas.map((linha, i) => (
                      <Fragment key={`${linha.chave}-${linha.inicio}`}>
                        {i > 0 && <span className="orgelo" aria-hidden="true" />}
                        <ul className="orglinha orglinha--diretores" data-fila={i} data-chave={linha.chave}>
                          {linha.pessoas.map(({ pessoa }) => (
                            <li key={pessoa.id}>
                              <Fio lado="cima" />
                              <Pessoa pessoa={pessoa} nivel={0} destaque grupo="diretoria" {...daPessoa} />
                              <Fio lado="baixo" />
                            </li>
                          ))}
                        </ul>
                      </Fragment>
                    ))
                  )}
                </div>
                {desenho.times.length > 0 && (
                  <>
                    <span className="orgelo" aria-hidden="true" />
                    <ul className="orglinha orglinha--times">
                      {desenho.times.map((time) => (
                        <Time
                          key={time.setor.id}
                          time={time}
                          cor={corAdaptada(time.setor.cor ?? '#6b7280', false)}
                          aoEditar={edita ? () => setEditando(time.setor) : null}
                          daPessoa={daPessoa}
                        />
                      ))}
                    </ul>
                  </>
                )}
                {indicador && (
                  <span
                    className={`orgalvo orgalvo--${indicador.tipo}`}
                    style={{ left: indicador.left, top: indicador.top, width: indicador.width, height: indicador.height }}
                    aria-hidden="true"
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      <ModalTopo setor={editando} aoFechar={() => setEditando(null)} />
      <ModalCargo pessoa={cargoDe} aoFechar={() => setCargoDe(null)} />
    </AppShell>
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

/**
 * O fio de uma linha do desenho: a barra que liga o primeiro ao ultimo da
 * linha e o pino ate cada um. `lado` = 'cima' (a barra em cima da pessoa)
 * ou 'baixo' (embaixo, ligando a linha a de baixo).
 */
const Fio = ({ lado }) => <span className={`orgfio orgfio--${lado}`} aria-hidden="true" />

/**
 * A pessoa: a foto no anel da cor do nivel, o cargo e o nome. Com
 * `aoPegar`, ela e arrastada dentro do `grupo` (o time); com
 * `aoEditarCargo`, o cargo vira um botao.
 */
function Pessoa({ pessoa, nivel, destaque = false, grupo, arrasto, aoPegar, aoEditarCargo }) {
  const id = String(pessoa.id)
  const minha = arrasto?.id === id ? arrasto : null
  const cargo = pessoa.cargoTitulo || pessoa.cargoNome || 'Sem cargo'
  return (
    <div
      className="orgp"
      data-pessoa={id}
      data-faixa={faixaDoNivel(nivel)}
      data-destaque={destaque ? 'sim' : undefined}
      data-arrastavel={aoPegar ? 'sim' : undefined}
      data-arrastando={minha ? (minha.fora ? 'fora' : 'sim') : undefined}
      style={minha ? { transform: `translate(${minha.dx}px, ${minha.dy}px)` } : undefined}
      title={aoPegar ? `${pessoa.nome} — arraste para mudar a ordem` : pessoa.nome}
      onPointerDown={aoPegar ? (evento) => aoPegar(evento, id, grupo) : undefined}
      onDragStart={(evento) => evento.preventDefault()}
    >
      <span className="orgp__foto">
        <Avatar nome={pessoa.nome} foto={pessoa.foto} tamanho={destaque ? 56 : 44} />
      </span>
      {aoEditarCargo ? (
        <button
          type="button"
          className="orgp__cargo orgp__cargo--edita"
          title="Trocar o cargo"
          onClick={() => aoEditarCargo(pessoa)}
        >
          {cargo}
        </button>
      ) : (
        <strong className="orgp__cargo">{cargo}</strong>
      )}
      <span className="orgp__nome">{nomeCurto(pessoa.nome)}</span>
    </div>
  )
}

/** Um time: a coluna arredondada com a cor do setor, as linhas e o nome embaixo. */
function Time({ time, cor, aoEditar, daPessoa }) {
  const { setor, linhas } = time
  const grupo = String(setor.id)
  return (
    <li className="orgtime" style={{ '--cor': cor }}>
      <Fio lado="cima" />
      <div className="orgtime__corpo" data-grupo={grupo}>
        {linhas.length === 0 ? (
          <p className="orgtime__vazio">Ninguém neste time</p>
        ) : (
          linhas.map((linha, i) => (
            <div key={`${linha.chave}-${linha.inicio}`} className="orgtime__nivel">
              {i > 0 && <span className="orgelo" aria-hidden="true" />}
              <ul className="orglinha" data-fila={i} data-chave={linha.chave}>
                {linha.pessoas.map(({ pessoa, nivel }) => (
                  <li key={pessoa.id}>
                    {i > 0 && <Fio lado="cima" />}
                    <Pessoa pessoa={pessoa} nivel={nivel} grupo={grupo} {...daPessoa} />
                    {i < linhas.length - 1 && <Fio lado="baixo" />}
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
        <footer className="orgtime__rodape">
          <strong className="orgtime__nome">{nomeDoTime(setor)}</strong>
          {aoEditar && (
            <button type="button" className="orgtime__editar" onClick={aoEditar}>
              Editar
            </button>
          )}
        </footer>
      </div>
    </li>
  )
}

/* ------------------------------------------------------------
   O ARRASTO

   Pega a pessoa (pointerdown), e so depois de 6px vira arrasto — um
   clique no cargo continua sendo clique. Enquanto arrasta, o cartao
   segue o ponteiro e um traco azul mostra onde ela vai cair: horizontal
   = uma linha nova ali; vertical = entra naquela linha, naquele lugar.
   Fora do proprio time o cartao fica apagado e soltar nao muda nada. Esc
   cancela.
   ------------------------------------------------------------ */

const ARRANQUE = 6

function useArrasto({ ativo, mapa, escala, aoSoltar }) {
  const [estado, setEstado] = useState(null)
  const pegou = useRef(null)
  const soltouEm = useRef(0)
  const aoSoltarRef = useRef(aoSoltar)
  aoSoltarRef.current = aoSoltar
  const escalaRef = useRef(escala)
  escalaRef.current = escala || 1

  const pegar = useCallback(
    (evento, id, grupo) => {
      if (!ativo || evento.button !== 0) return
      pegou.current = { id, grupo, x: evento.clientX, y: evento.clientY, arrastando: false, alvo: null, fora: false }
    },
    [ativo],
  )

  useEffect(() => {
    if (!ativo) return undefined
    const terminar = () => {
      pegou.current = null
      document.body.classList.remove('orgarrastando')
      setEstado(null)
    }
    const mover = (evento) => {
      const p = pegou.current
      if (!p) return
      const dx = evento.clientX - p.x
      const dy = evento.clientY - p.y
      if (!p.arrastando) {
        if (Math.hypot(dx, dy) < ARRANQUE) return
        p.arrastando = true
        document.body.classList.add('orgarrastando')
        window.getSelection?.()?.removeAllRanges()
      }
      evento.preventDefault()
      const calculo = alvoDoArrasto(mapa.current, p, evento.clientX, evento.clientY)
      p.alvo = calculo.alvo
      p.fora = calculo.fora
      const k = escalaRef.current
      setEstado({ id: p.id, grupo: p.grupo, dx: dx / k, dy: dy / k, fora: calculo.fora, indicador: calculo.indicador })
    }
    const soltar = () => {
      const p = pegou.current
      if (!p?.arrastando) {
        pegou.current = null
        return
      }
      soltouEm.current = Date.now()
      terminar()
      aoSoltarRef.current(p.id, p.grupo, p.fora ? null : p.alvo)
    }
    const tecla = (evento) => {
      if (evento.key === 'Escape' && pegou.current?.arrastando) terminar()
    }
    window.addEventListener('pointermove', mover)
    window.addEventListener('pointerup', soltar)
    window.addEventListener('pointercancel', terminar)
    window.addEventListener('keydown', tecla)
    return () => {
      window.removeEventListener('pointermove', mover)
      window.removeEventListener('pointerup', soltar)
      window.removeEventListener('pointercancel', terminar)
      window.removeEventListener('keydown', tecla)
      document.body.classList.remove('orgarrastando')
    }
  }, [ativo, mapa])

  return {
    estado,
    pegar,
    /* o clique que vem logo depois de soltar nao abre o cargo */
    acabouDeArrastar: () => Date.now() - soltouEm.current < 300,
  }
}

/**
 * Onde a pessoa cai, pela posicao do ponteiro (na tela) sobre as linhas
 * do time dela: { alvo, fora, indicador }. O alvo e o de moverNoTime; o
 * indicador ja vem na medida do desenho (sem a escala), para o traco.
 *
 * Cada linha do desenho tem uma faixa no meio (entra nela) e as bordas
 * (uma linha nova entre ela e a vizinha). Entre duas linhas do mesmo
 * nivel quebrado (mais de 5 pessoas), a borda entra no nivel ali mesmo.
 */
function alvoDoArrasto(mapaEl, { id, grupo }, x, y) {
  const nada = { alvo: null, fora: false, indicador: null }
  const grupoEl = mapaEl?.querySelector(`[data-grupo="${grupo}"]`)
  if (!grupoEl) return nada

  const caixa = grupoEl.getBoundingClientRect()
  const FOLGA = 28
  if (x < caixa.left - FOLGA || x > caixa.right + FOLGA || y < caixa.top - FOLGA || y > caixa.bottom + FOLGA) {
    return { alvo: null, fora: true, indicador: null }
  }

  const base = mapaEl.getBoundingClientRect()
  const k = base.width / (mapaEl.offsetWidth || base.width) || 1
  const emX = (px) => (px - base.left) / k
  const emY = (px) => (px - base.top) / k

  const filas = [...grupoEl.querySelectorAll('[data-fila]')].map((el) => ({
    chave: Number(el.dataset.chave),
    caixa: el.getBoundingClientRect(),
    cartoes: [...el.querySelectorAll('[data-pessoa]')]
      .filter((c) => c.dataset.pessoa !== id)
      .map((c) => c.getBoundingClientRect()),
  }))
  if (filas.length === 0) return nada

  /* quantos do mesmo grupo (sem quem esta sendo arrastado) vem antes da linha i */
  const antes = (i) =>
    filas.slice(0, i).reduce((n, f) => (f.chave === filas[i].chave ? n + f.cartoes.length : n), 0)
  const larguraDoTraco = Math.min(caixa.width * 0.7, 220 * k)
  const tracoDeLinha = (telaY) => ({
    tipo: 'linha',
    left: emX(caixa.left + (caixa.width - larguraDoTraco) / 2),
    top: emY(telaY),
    width: larguraDoTraco / k,
  })

  for (let i = 0; i < filas.length; i += 1) {
    const f = filas[i]
    const borda = f.caixa.height * 0.25
    if (y < f.caixa.top + borda) {
      const acima = filas[i - 1]
      const meio = acima ? (acima.caixa.bottom + f.caixa.top) / 2 : f.caixa.top - 6
      if (acima && acima.chave === f.chave) {
        return { alvo: { tipo: 'juntar', chave: f.chave, indice: antes(i) }, fora: false, indicador: tracoDeLinha(meio) }
      }
      return {
        alvo: { tipo: 'nova', acima: acima ? acima.chave : null, abaixo: f.chave },
        fora: false,
        indicador: tracoDeLinha(meio),
      }
    }
    if (y <= f.caixa.bottom - borda) {
      const c = f.cartoes
      const lugar = c.filter((r) => r.left + r.width / 2 < x).length
      let telaX
      if (c.length === 0) telaX = f.caixa.left + f.caixa.width / 2
      else if (lugar === 0) telaX = c[0].left - 3
      else if (lugar === c.length) telaX = c[c.length - 1].right + 3
      else telaX = (c[lugar - 1].right + c[lugar].left) / 2
      return {
        alvo: { tipo: 'juntar', chave: f.chave, indice: antes(i) + lugar },
        fora: false,
        indicador: { tipo: 'coluna', left: emX(telaX), top: emY(f.caixa.top), height: f.caixa.height / k },
      }
    }
  }

  const ultima = filas[filas.length - 1]
  return {
    alvo: { tipo: 'nova', acima: ultima.chave, abaixo: null },
    fora: false,
    indicador: tracoDeLinha(ultima.caixa.bottom + 8),
  }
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
          dica="Sem ninguém marcado, o cargo de cada pessoa (ou a ordem arrastada) decide."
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

const CARGO_NOVO = '__novo'

/**
 * O cargo da pessoa, trocado na propria folha: um do cadastro (Usuarios >
 * Cargos) ou um nome novo, que vira cargo no cadastro. So muda o dela.
 */
function ModalCargo({ pessoa, aoFechar }) {
  const { titulos, trocarCargoNoOrganograma } = useDados()
  const [escolha, setEscolha] = useState('')
  const [novo, setNovo] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (!pessoa) return
    /* cargo escrito a mao, de antes do cadastro: abre como "novo", com o nome */
    const doCadastro = pessoa.cargoTituloId && titulos.some((t) => String(t.id) === String(pessoa.cargoTituloId))
    setEscolha(doCadastro ? String(pessoa.cargoTituloId) : pessoa.cargoTitulo ? CARGO_NOVO : '')
    setNovo(doCadastro ? '' : pessoa.cargoTitulo ?? '')
    setErro('')
    setSalvando(false)
    /* so ao abrir: uma carga nova no meio nao apaga o que esta sendo escolhido */
  }, [pessoa]) // eslint-disable-line react-hooks/exhaustive-deps

  const opcoes = useMemo(
    () => [
      { valor: '', rotulo: 'Sem cargo' },
      ...titulos.map((t) => ({ valor: String(t.id), rotulo: t.nome })),
      { valor: CARGO_NOVO, rotulo: '+ Criar um cargo novo' },
    ],
    [titulos],
  )

  const salvar = async (evento) => {
    evento.preventDefault()
    const nome = novo.trim()
    if (escolha === CARGO_NOVO && !nome) {
      setErro('Escreva o nome do cargo novo.')
      return
    }
    setSalvando(true)
    try {
      await trocarCargoNoOrganograma(
        pessoa.id,
        escolha === CARGO_NOVO ? { cargoTitulo: nome } : { cargoTituloId: escolha || null },
      )
      aoFechar()
    } catch (falha) {
      setErro(falha.message)
      setSalvando(false)
    }
  }

  return (
    <Modal aberto={Boolean(pessoa)} aoFechar={aoFechar} titulo="Cargo" subtitulo={pessoa?.nome ?? ''} largura={440}>
      <form className="orgform" onSubmit={salvar} noValidate>
        <CampoSelecao
          rotulo="Cargo"
          dica="Muda só o cargo desta pessoa. Quem tem o cargo de antes continua igual."
          vazio="Sem cargo"
          opcoes={opcoes}
          value={escolha}
          onChange={(ev) => {
            setEscolha(ev.target.value)
            setErro('')
          }}
        />
        {escolha === CARGO_NOVO && (
          <CampoTexto
            rotulo="Nome do cargo novo"
            dica="Se já existir um cargo com esse nome, ele é usado."
            value={novo}
            maxLength={80}
            autoFocus
            onChange={(ev) => {
              setNovo(ev.target.value)
              setErro('')
            }}
          />
        )}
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
