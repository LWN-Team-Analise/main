import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Armchair,
  BrickWall,
  ChevronLeft,
  ChevronRight,
  Copy,
  DoorOpen,
  FlipHorizontal2,
  MapPin,
  Maximize2,
  Minus,
  Pencil,
  Plus,
  RectangleHorizontal,
  RotateCcw,
  RotateCw,
  Ruler,
  Square,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import Modal from '@/components/Modal/Modal'
import Seletor from '@/components/Seletor/Seletor'
import { CampoTexto } from '@/components/Campo/Campo'
import { useDados } from '@/context/DadosContext'
import { detalheDoEquipamento, rotuloDoTipo, tituloDoEquipamento } from '@/domain/equipamentos'
import { CORES_MESA, NOVO_ELEMENTO, ROTULO_ELEMENTO, SALA_MAXIMA, SALA_MINIMA, ehPosto, metros, novoId, temTamanho } from '@/domain/planta'
import { carregarSalas, criarSala, excluirSala, porNoPosto, salvarSala } from '@/services/plantaService'
import Aparelho, { emDestaque } from './Aparelho'
import ModalEquipamento from './ModalEquipamento'
import PlantaDesenho from './PlantaDesenho'
import PostoPainel from './PostoPainel'
import './Planta.css'

const ZOOMS = [0.5, 0.75, 1, 1.5, 2, 3, 4]
const FERRAMENTAS = [
  ['mesa', RectangleHorizontal],
  ['cadeira', Armchair],
  ['posto', MapPin],
  ['bloco', Square],
  ['parede', BrickWall],
  ['porta', DoorOpen],
  ['texto', Type],
]
const primeiroNome = (nome) => String(nome ?? '').trim().split(/\s+/)[0] ?? ''
const limitarSala = (cm) => Math.min(SALA_MAXIMA, Math.max(SALA_MINIMA, Math.round(cm) || SALA_MINIMA))
const metrosEmNumero = (cm) => Math.round(cm) / 100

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
  const { pode, equipe } = useDados()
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
      const lista = await carregarSalas()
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

  /* o nome curto no desenho (o primeiro nome) e o inteiro no painel */
  const rotuloDoPosto = useCallback(
    (el) => {
      if (el.tipo === 'posto') return el.nome || 'Posto'
      const p = el.posto?.usuarioId ? pessoaPorId(el.posto.usuarioId) : null
      return p ? primeiroNome(p.nome) : el.posto?.apelido || '?'
    },
    [pessoaPorId],
  )
  const nomeDoPosto = useCallback(
    (el) => {
      if (el.tipo === 'posto') return el.nome || 'Posto'
      const p = el.posto?.usuarioId ? pessoaPorId(el.posto.usuarioId) : null
      return p?.nome ?? (el.posto?.apelido || 'Posto sem nome')
    },
    [pessoaPorId],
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

  /* "Luis · Principal": onde o item esta (null = sem posto) */
  const ondeEsta = useCallback(
    (item) => {
      if (!item.plantaSalaId) return null
      const sala = salas?.find((s) => s.id === item.plantaSalaId)
      if (!sala) return null
      const el = sala.elementos.find((e) => e.id === item.plantaPosto)
      return el ? `${nomeDoPosto(el)} · ${sala.nome}` : sala.nome
    },
    [salas, nomeDoPosto],
  )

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
  const incluir = (tipo) => {
    marcar()
    const el = {
      id: novoId(),
      tipo,
      x: Math.round(rascunho.largura / 2),
      y: Math.round(rascunho.altura / 2),
      rot: 0,
      espelho: false,
      ...structuredClone(NOVO_ELEMENTO[tipo]),
    }
    setRascunho((r) => ({ ...r, elementos: [...r.elementos, el] }))
    setSelecionado(el.id)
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
    const copia = { ...structuredClone(el), id: novoId(), x: el.x + 20, y: el.y + 20 }
    /* a copia do posto nasce sem pessoa e sem itens */
    if (copia.posto) copia.posto = { apelido: '', usuarioId: null }
    if (copia.tipo === 'posto') copia.usuarioId = null
    setRascunho((r) => ({ ...r, elementos: [...r.elementos, copia] }))
    setSelecionado(copia.id)
  }
  const girarElemento = (id, graus) => {
    const el = rascunho.elementos.find((e) => e.id === id)
    if (el) mudarComPasso(id, { rot: ((((el.rot ?? 0) + graus) % 360) + 360) % 360 })
  }

  /* Delete apaga; as setas empurram 1 cm (Shift: 10); Ctrl+Z desfaz */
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

  /* o que o servidor fez com os itens: o posto que saiu leva os itens junto */
  const conferirItens = (gravada) => {
    const postos = new Set(gravada.elementos.filter(ehPosto).map((e) => e.id))
    aoMudarEquipamentos((lista) =>
      (lista ?? []).map((e) =>
        e.plantaSalaId === gravada.id && !postos.has(e.plantaPosto) ? { ...e, plantaSalaId: null, plantaPosto: null } : e,
      ),
    )
  }

  const salvar = async (porCima = false) => {
    setSalvando(true)
    setErro('')
    try {
      const gravada = await salvarSala(porCima ? { ...rascunho, atualizadoEm: null } : rascunho)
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
        (lista ?? []).map((e) => (e.plantaSalaId === alvo.id ? { ...e, plantaSalaId: null, plantaPosto: null } : e)),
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
        return m ? { ...e, plantaSalaId: m.plantaSalaId, plantaPosto: m.plantaPosto } : e
      }),
    )

  const mudarPessoa = async (usuarioId) => {
    const elementos = salaAtual.elementos.map((e) =>
      e.id === postoId ? { ...e, posto: { apelido: e.posto?.apelido ?? '', usuarioId } } : e,
    )
    try {
      const gravada = await salvarSala({ ...salaAtual, elementos })
      setSalas((lista) => lista.map((s) => (s.id === gravada.id ? gravada : s)))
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
          {FERRAMENTAS.map(([tipo, Icone]) => (
            <button key={tipo} type="button" className="planta__ferr" onClick={() => incluir(tipo)}>
              <Icone size={18} strokeWidth={1.8} />
              <span>{ROTULO_ELEMENTO[tipo] === 'Posto avulso' ? 'Posto' : ROTULO_ELEMENTO[tipo]}</span>
            </button>
          ))}
          <span className="planta__espaco" />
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
            rotuloDoPosto={rotuloDoPosto}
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
            />
          )}
        </div>
      )}

      {mostrada && !editando && (
        <p className="planta__dica">
          Toque num pino para ver quem senta ali e os itens do posto. Pinos juntos viram um só: toque para aproximar.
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
          ondeEsta={ondeEsta}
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

/** A previa ao passar o mouse no pino: de quem e os itens, com o desenho de cada um. */
function Previa({ previa, nomes, itens }) {
  const lista = emDestaque(itens)
  return (
    <div className="planta__previa" style={{ left: previa.left, top: previa.top }} role="tooltip">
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
    </div>
  )
}

/** O painel da direita na edicao: a sala (sempre) e o elemento escolhido. */
function Inspetor({ sala, el, itens, marcar, aoMudarSala, aoMudar, aoMudarComPasso, aoGirar, aoDuplicar, aoExcluir, aoExcluirSala }) {
  const numero = (campo, min = 2) => (e) => {
    const n = Number(e.target.value)
    if (Number.isFinite(n)) aoMudar({ [campo]: Math.max(min, n) })
  }
  const metrosDaSala = (campo) => (e) => {
    const n = Number(String(e.target.value).replace(',', '.'))
    if (Number.isFinite(n) && n > 0) aoMudarSala({ [campo]: limitarSala(n * 100) })
  }
  const espelhavel = el && ['cadeira', 'porta', 'mesa', 'bloco'].includes(el.tipo)

  return (
    <aside className="planta__inspetor" aria-label="Sala e elemento escolhido">
      {/* a sala: sempre a vista, o tamanho em metros */}
      <section className="planta__cartao">
        <h3 className="planta__cartaotitulo">
          <Ruler size={15} /> Sala
        </h3>
        <label className="planta__campo">
          <span>Nome</span>
          <input value={sala.nome} maxLength={60} onFocus={marcar} onChange={(e) => aoMudarSala({ nome: e.target.value })} />
        </label>
        <div className="planta__tamanho">
          <label className="planta__campo">
            <span>Largura (m)</span>
            <input
              type="number"
              step="0.1"
              min={SALA_MINIMA / 100}
              max={SALA_MAXIMA / 100}
              value={metrosEmNumero(sala.largura)}
              onFocus={marcar}
              onChange={metrosDaSala('largura')}
            />
          </label>
          <span className="planta__vezes" aria-hidden="true">
            ×
          </span>
          <label className="planta__campo">
            <span>Altura (m)</span>
            <input
              type="number"
              step="0.1"
              min={SALA_MINIMA / 100}
              max={SALA_MAXIMA / 100}
              value={metrosEmNumero(sala.altura)}
              onFocus={marcar}
              onChange={metrosDaSala('altura')}
            />
          </label>
        </div>
        <p className="planta__dica">Ou arraste as bordas da sala no desenho (as barrinhas azuis nas paredes e o canto).</p>
      </section>

      <section className="planta__cartao">
        {!el ? (
          <>
            <h3 className="planta__cartaotitulo">Elemento</h3>
            <p className="planta__dica">
              Clique numa mesa, cadeira ou posto no desenho para mudar, ou inclua um novo pela barra de cima. Arraste para mover,
              puxe os cantos para mudar o tamanho e a bolinha de cima para girar (com Alt, sem a grade). Delete apaga; as setas
              empurram 1 cm (com Shift, 10); Ctrl+Z desfaz.
            </p>
          </>
        ) : (
          <>
            <h3 className="planta__cartaotitulo">
              {ROTULO_ELEMENTO[el.tipo]}
              {el.tipo === 'cadeira' && el.posto ? ' com posto' : ''}
            </h3>

            {(el.tipo === 'mesa' || el.tipo === 'bloco' || el.tipo === 'texto') && (
              <label className="planta__campo">
                <span>Escrito no desenho</span>
                <input value={el.rotulo ?? ''} maxLength={el.tipo === 'texto' ? 80 : 60} onFocus={marcar} onChange={(e) => aoMudar({ rotulo: e.target.value })} />
              </label>
            )}
            {el.tipo === 'posto' && (
              <label className="planta__campo">
                <span>Nome do posto</span>
                <input value={el.nome ?? ''} maxLength={60} placeholder="Ex.: DECO (roteador)" onFocus={marcar} onChange={(e) => aoMudar({ nome: e.target.value })} />
              </label>
            )}

            {(el.tipo === 'mesa' || el.tipo === 'bloco') && (
              <div className="planta__cores" role="group" aria-label="Cor">
                {CORES_MESA.map((c) => (
                  <button
                    key={c.cor}
                    type="button"
                    className={el.cor === c.cor ? 'is-atual' : ''}
                    style={{ background: c.cor }}
                    aria-label={c.nome}
                    aria-pressed={el.cor === c.cor}
                    title={c.nome}
                    onClick={() => aoMudarComPasso({ cor: c.cor })}
                  />
                ))}
              </div>
            )}

            {temTamanho(el.tipo) && (
              <div className="planta__tamanho">
                <label className="planta__campo">
                  <span>Largura (cm)</span>
                  <input type="number" min="2" value={el.w} onFocus={marcar} onChange={numero('w')} />
                </label>
                <span className="planta__vezes" aria-hidden="true">
                  ×
                </span>
                <label className="planta__campo">
                  <span>Altura (cm)</span>
                  <input type="number" min="2" value={el.h} onFocus={marcar} onChange={numero('h')} />
                </label>
              </div>
            )}
            {el.tipo === 'texto' && (
              <label className="planta__campo">
                <span>Tamanho da letra (cm)</span>
                <input type="number" min="4" value={el.tam} onFocus={marcar} onChange={numero('tam', 4)} />
              </label>
            )}

            {el.tipo !== 'posto' && (
              <div className="planta__giro">
                <label className="planta__campo">
                  <span>Giro (graus)</span>
                  <input
                    type="number"
                    value={el.rot ?? 0}
                    onFocus={marcar}
                    onChange={(e) => aoMudar({ rot: (((Number(e.target.value) || 0) % 360) + 360) % 360 })}
                  />
                </label>
                <button type="button" className="planta__redondo" onClick={() => aoGirar(-90)} aria-label="Girar 90 graus para a esquerda" title="Girar para a esquerda">
                  <RotateCcw size={16} />
                </button>
                <button type="button" className="planta__redondo" onClick={() => aoGirar(90)} aria-label="Girar 90 graus para a direita" title="Girar para a direita">
                  <RotateCw size={16} />
                </button>
                {espelhavel && (
                  <button
                    type="button"
                    className={`planta__redondo ${el.espelho ? 'is-atual' : ''}`.trim()}
                    onClick={() => aoMudarComPasso({ espelho: !el.espelho })}
                    aria-pressed={Boolean(el.espelho)}
                    title={el.tipo === 'cadeira' ? 'Espelhar (vira a cadeira para o outro lado)' : el.tipo === 'porta' ? 'Espelhar (troca o lado de abrir)' : 'Espelhar'}
                  >
                    <FlipHorizontal2 size={16} />
                  </button>
                )}
              </div>
            )}

            {el.tipo === 'cadeira' && (
              <>
                <label className="planta__check">
                  <input
                    type="checkbox"
                    checked={Boolean(el.posto)}
                    onChange={(e) =>
                      aoMudarComPasso(
                        e.target.checked
                          ? { posto: { apelido: el.apelido || '', usuarioId: null }, apelido: '' }
                          : { posto: null, apelido: el.posto?.apelido || '' },
                      )
                    }
                  />
                  <span>É um posto (tem equipamento e quem senta)</span>
                </label>
                {el.posto ? (
                  <label className="planta__campo">
                    <span>Nome no desenho (até escolher a pessoa)</span>
                    <input value={el.posto.apelido ?? ''} maxLength={40} onFocus={marcar} onChange={(e) => aoMudar({ posto: { ...el.posto, apelido: e.target.value } })} />
                  </label>
                ) : (
                  <label className="planta__campo">
                    <span>Nome embaixo da cadeira</span>
                    <input value={el.apelido ?? ''} maxLength={40} onFocus={marcar} onChange={(e) => aoMudar({ apelido: e.target.value })} />
                  </label>
                )}
                {!el.posto && itens.length > 0 && (
                  <p className="planta__aviso planta__aviso--pequeno">
                    {itens.length === 1 ? 'O item deste posto fica' : `Os ${itens.length} itens deste posto ficam`} sem posto ao salvar.
                  </p>
                )}
              </>
            )}
            {ehPosto(el) && <p className="planta__dica">Quem senta e os itens se escolhem fora da edição, tocando no posto.</p>}

            <div className="planta__botoes">
              <button type="button" className="planta__botao" onClick={aoDuplicar}>
                <Copy size={15} /> Duplicar
              </button>
              <button type="button" className="planta__botao planta__botao--perigo" onClick={aoExcluir}>
                <Trash2 size={15} /> Excluir
              </button>
            </div>
            {ehPosto(el) && itens.length > 0 && (
              <p className="planta__dica">Excluir o posto deixa {itens.length === 1 ? 'o item dele' : `os ${itens.length} itens dele`} sem posto.</p>
            )}
          </>
        )}
      </section>

      <button type="button" className="planta__botao planta__botao--perigo planta__excluirsala" onClick={aoExcluirSala}>
        <Trash2 size={15} /> Excluir esta sala
      </button>
    </aside>
  )
}
