import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Copy, FlipHorizontal2, Minus, Plus, RotateCcw, RotateCw, Trash2 } from 'lucide-react'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import Modal from '@/components/Modal/Modal'
import Seletor from '@/components/Seletor/Seletor'
import { CampoTexto } from '@/components/Campo/Campo'
import { useDados } from '@/context/DadosContext'
import { nomeDoEquipamento } from '@/domain/equipamentos'
import { CORES_MESA, NOVO_ELEMENTO, ROTULO_ELEMENTO, SALA_MAXIMA, SALA_MINIMA, ehPosto, metros, novoId, temTamanho } from '@/domain/planta'
import { carregarSalas, criarSala, excluirSala, porNoPosto, salvarSala } from '@/services/plantaService'
import ModalEquipamento from './ModalEquipamento'
import PlantaDesenho from './PlantaDesenho'
import PostoPainel, { IconeDoItem } from './PostoPainel'
import './Planta.css'

const ZOOMS = [0.5, 0.75, 1, 1.5, 2, 3, 4]
const INCLUIR = ['mesa', 'cadeira', 'posto', 'bloco', 'parede', 'porta', 'texto']
const primeiroNome = (nome) => String(nome ?? '').trim().split(/\s+/)[0] ?? ''
const limitarSala = (cm) => Math.min(SALA_MAXIMA, Math.max(SALA_MINIMA, Math.round(cm) || SALA_MINIMA))

/**
 * A PLANTA DO ESCRITORIO (atualizacao 65), a vista "Planta" do Inventario.
 *
 * Uma sala por vez: o seletor (e as setas) troca. Os postos (o ponto preto
 * das cadeiras e os avulsos, como o DECO) mostram quantos itens tem; passar
 * o mouse mostra a previa e o clique abre o posto (PostoPainel): quem senta
 * ali e os itens, para trocar, alterar ou retirar.
 *
 * "Editar planta" (`editar_planta`) abre a sala num rascunho: tamanho e
 * nome da sala, incluir, mover, redimensionar, girar, espelhar e excluir
 * mesas, cadeiras, postos, blocos, paredes, portas e textos. So o "Salvar"
 * grava; se outra pessoa salvou a sala no meio, a tela pergunta.
 */
export default function Planta({ equipamentos, aoMudarEquipamentos }) {
  const { pode, equipe } = useDados()
  const podeEditar = pode('editar_planta')
  const podeEditarItem = pode('editar_equipamentos')

  const [salas, setSalas] = useState(null)
  const [erro, setErro] = useState('')
  const [recado, setRecado] = useState('')
  const [salaId, setSalaId] = useState(null)
  /* a sala em edicao (null = so vendo) */
  const [rascunho, setRascunho] = useState(null)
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

  const todos = equipamentos ?? []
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
    setSelecionado(null)
    setPostoId(null)
    setPrevia(null)
    setRecado('')
  }
  const cancelar = () => {
    setRascunho(null)
    setSelecionado(null)
    setConflito(false)
  }
  const mudarSala = (campos) => setRascunho((r) => ({ ...r, ...campos }))
  const mudarElemento = useCallback(
    (id, campos) => setRascunho((r) => r && { ...r, elementos: r.elementos.map((e) => (e.id === id ? { ...e, ...campos } : e)) }),
    [],
  )
  const incluir = (tipo) => {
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
  const excluirElemento = useCallback((id) => {
    setRascunho((r) => r && { ...r, elementos: r.elementos.filter((e) => e.id !== id) })
    setSelecionado(null)
  }, [])
  const duplicar = (id) => {
    const el = rascunho.elementos.find((e) => e.id === id)
    if (!el) return
    const copia = { ...structuredClone(el), id: novoId(), x: el.x + 20, y: el.y + 20 }
    /* a copia do posto nasce sem pessoa e sem itens */
    if (copia.posto) copia.posto = { apelido: '', usuarioId: null }
    if (copia.tipo === 'posto') copia.usuarioId = null
    setRascunho((r) => ({ ...r, elementos: [...r.elementos, copia] }))
    setSelecionado(copia.id)
  }
  const girarElemento = (id, graus) => {
    const el = rascunho.elementos.find((e) => e.id === id)
    if (el) mudarElemento(id, { rot: ((((el.rot ?? 0) + graus) % 360) + 360) % 360 })
  }

  /* Delete apaga; as setas empurram 1 cm (Shift: 10) */
  useEffect(() => {
    if (!rascunho || !selecionado) return undefined
    const tecla = (e) => {
      if (e.target.closest?.('input, textarea, select, [contenteditable="true"], .sel, .modal')) return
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
      const m = e.shiftKey ? 10 : 1
      mudarElemento(selecionado, { x: el.x + passos[e.key][0] * m, y: el.y + passos[e.key][1] * m })
    }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [rascunho, selecionado, excluirElemento, mudarElemento])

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
      setSelecionado(null)
      setRecado(`Sala ${sala.nome} criada. Inclua as mesas, cadeiras e postos e salve.`)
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
  const zoomIndice = ZOOMS.indexOf(zoom)

  return (
    <div className="planta">
      <div className="planta__barra">
        <div className="planta__salas">
          <button
            type="button"
            className="planta__seta"
            onClick={() => andar(-1)}
            disabled={editando || salas.length < 2}
            aria-label="Sala anterior"
          >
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
          <button
            type="button"
            className="planta__seta"
            onClick={() => andar(1)}
            disabled={editando || salas.length < 2}
            aria-label="Próxima sala"
          >
            <ChevronRight size={18} />
          </button>
        </div>
        {mostrada && (
          <span className="planta__info">
            {metros(mostrada.largura)} × {metros(mostrada.altura)} · {nPostos} posto{nPostos === 1 ? '' : 's'}
          </span>
        )}
        <span className="planta__espaco" />
        {mostrada && (
          <div className="planta__zoom" role="group" aria-label="Zoom">
            <button type="button" onClick={() => setZoom(ZOOMS[Math.max(0, zoomIndice - 1)])} disabled={zoomIndice <= 0} aria-label="Diminuir">
              <Minus size={16} />
            </button>
            <button type="button" className="planta__zoomvalor" onClick={() => setZoom(1)} title="Voltar ao tamanho da tela">
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, zoomIndice + 1)])}
              disabled={zoomIndice >= ZOOMS.length - 1}
              aria-label="Aumentar"
            >
              <Plus size={16} />
            </button>
          </div>
        )}
        {podeEditar && !editando && (
          <>
            <button type="button" className="acao acao--fraca" onClick={() => setNovaSala({ nome: '', largura: '8', altura: '5' })}>
              + Sala
            </button>
            {salaAtual && (
              <Button type="button" onClick={entrar}>
                Editar planta
              </Button>
            )}
          </>
        )}
      </div>

      {editando && (
        <div className="planta__barra planta__barra--edicao">
          <label className="planta__campo">
            <span>Nome da sala</span>
            <input value={rascunho.nome} maxLength={60} onChange={(e) => mudarSala({ nome: e.target.value })} />
          </label>
          <label className="planta__campo planta__campo--num">
            <span>Largura (m)</span>
            <input
              type="number"
              step="0.1"
              min={SALA_MINIMA / 100}
              max={SALA_MAXIMA / 100}
              value={rascunho.largura / 100}
              onChange={(e) => mudarSala({ largura: limitarSala(Number(e.target.value) * 100) })}
            />
          </label>
          <label className="planta__campo planta__campo--num">
            <span>Altura (m)</span>
            <input
              type="number"
              step="0.1"
              min={SALA_MINIMA / 100}
              max={SALA_MAXIMA / 100}
              value={rascunho.altura / 100}
              onChange={(e) => mudarSala({ altura: limitarSala(Number(e.target.value) * 100) })}
            />
          </label>
          <div className="planta__incluir" role="group" aria-label="Incluir na sala">
            {INCLUIR.map((tipo) => (
              <button key={tipo} type="button" onClick={() => incluir(tipo)}>
                + {ROTULO_ELEMENTO[tipo]}
              </button>
            ))}
          </div>
          <span className="planta__espaco" />
          <button type="button" className="acao acao--fraca planta__perigo" onClick={() => setExcluindo(true)}>
            Excluir sala
          </button>
          <button type="button" className="formobra__cancelar" onClick={cancelar}>
            Cancelar
          </button>
          <Button type="button" onClick={() => salvar()} loading={salvando}>
            Salvar
          </Button>
        </div>
      )}

      {conflito && (
        <div className="planta__aviso" role="alert">
          <span>Alguém salvou esta sala enquanto você editava.</span>
          <button
            type="button"
            className="acao acao--fraca"
            onClick={() => {
              cancelar()
              ler()
            }}
          >
            Recarregar (perde o que mudou)
          </button>
          <button type="button" className="acao" onClick={() => salvar(true)}>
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
          <span>{podeEditar ? 'Use "+ Sala" para desenhar a primeira.' : 'Quando alguém desenhar as salas, elas aparecem aqui.'}</span>
        </div>
      ) : (
        <div className={`planta__corpo ${editando ? 'is-editando' : ''}`.trim()}>
          <PlantaDesenho
            sala={mostrada}
            editando={editando}
            selecionado={selecionado}
            aoSelecionar={setSelecionado}
            aoMudar={mudarElemento}
            aoAbrirPosto={(id) => {
              setPostoId(id)
              setPrevia(null)
            }}
            aoPrevia={setPrevia}
            itensDoPosto={itensDoPosto}
            rotuloDoPosto={rotuloDoPosto}
            postoAberto={postoId}
            zoom={zoom}
          >
            {previa && !editando && (
              <Previa
                previa={previa}
                nome={(() => {
                  const alvo = mostrada.elementos.find((e) => e.id === previa.id)
                  return alvo ? nomeDoPosto(alvo) : ''
                })()}
                itens={itensDoPosto(previa.id)}
              />
            )}
          </PlantaDesenho>

          {editando && (
            <Inspetor
              el={el}
              itens={el ? itensDoPosto(el.id) : []}
              aoMudar={(campos) => mudarElemento(el.id, campos)}
              aoGirar={(graus) => girarElemento(el.id, graus)}
              aoDuplicar={() => duplicar(el.id)}
              aoExcluir={() => excluirElemento(el.id)}
            />
          )}
        </div>
      )}

      {mostrada && !editando && (
        <p className="planta__dica">
          Clique num posto (o ponto preto) para ver quem senta ali e os itens do inventário que estão nele.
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

/** A previa do posto ao passar o mouse: quem e os itens (ate cinco). */
function Previa({ previa, nome, itens }) {
  return (
    <div className="planta__previa" style={{ left: previa.left, top: previa.top }} role="tooltip">
      <strong>{nome}</strong>
      {itens.length === 0 ? (
        <span className="planta__previavazia">Nenhum item aqui</span>
      ) : (
        <ul>
          {itens.slice(0, 5).map((i) => (
            <li key={i.id}>
              <IconeDoItem tipo={i.tipo} tamanho={14} />
              {nomeDoEquipamento(i)}
            </li>
          ))}
          {itens.length > 5 && <li className="planta__previamais">e mais {itens.length - 5}</li>}
        </ul>
      )}
    </div>
  )
}

/** O painel do elemento escolhido, na edicao. */
function Inspetor({ el, itens, aoMudar, aoGirar, aoDuplicar, aoExcluir }) {
  if (!el) {
    return (
      <aside className="planta__inspetor">
        <p className="planta__dica">
          Escolha um elemento no desenho, ou inclua um novo pelos botões de cima. Arraste para mover, puxe os cantos para
          mudar o tamanho e a bolinha de cima para girar (com Alt, sem a grade). Delete apaga; as setas empurram 1 cm
          (com Shift, 10).
        </p>
      </aside>
    )
  }
  const numero = (campo, min = 2) => (e) => {
    const n = Number(e.target.value)
    if (Number.isFinite(n)) aoMudar({ [campo]: Math.max(min, n) })
  }
  const espelhavel = ['cadeira', 'porta', 'mesa', 'bloco'].includes(el.tipo)
  return (
    <aside className="planta__inspetor" aria-label="Elemento escolhido">
      <header className="planta__insptopo">
        <strong>
          {ROTULO_ELEMENTO[el.tipo]}
          {el.tipo === 'cadeira' && el.posto ? ' com posto' : ''}
        </strong>
      </header>

      {(el.tipo === 'mesa' || el.tipo === 'bloco' || el.tipo === 'texto') && (
        <label className="planta__campo">
          <span>Escrito no desenho</span>
          <input value={el.rotulo ?? ''} maxLength={el.tipo === 'texto' ? 80 : 60} onChange={(e) => aoMudar({ rotulo: e.target.value })} />
        </label>
      )}
      {el.tipo === 'posto' && (
        <label className="planta__campo">
          <span>Nome do posto</span>
          <input value={el.nome ?? ''} maxLength={60} placeholder="Ex.: DECO (roteador)" onChange={(e) => aoMudar({ nome: e.target.value })} />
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
              onClick={() => aoMudar({ cor: c.cor })}
            />
          ))}
        </div>
      )}

      {temTamanho(el.tipo) && (
        <div className="planta__par">
          <label className="planta__campo planta__campo--num">
            <span>Largura (cm)</span>
            <input type="number" min="2" value={el.w} onChange={numero('w')} />
          </label>
          <label className="planta__campo planta__campo--num">
            <span>Altura (cm)</span>
            <input type="number" min="2" value={el.h} onChange={numero('h')} />
          </label>
        </div>
      )}
      {el.tipo === 'texto' && (
        <label className="planta__campo planta__campo--num">
          <span>Tamanho da letra (cm)</span>
          <input type="number" min="4" value={el.tam} onChange={numero('tam', 4)} />
        </label>
      )}

      {el.tipo !== 'posto' && (
        <div className="planta__par planta__par--giro">
          <label className="planta__campo planta__campo--num">
            <span>Giro (graus)</span>
            <input type="number" value={el.rot ?? 0} onChange={(e) => aoMudar({ rot: (((Number(e.target.value) || 0) % 360) + 360) % 360 })} />
          </label>
          <button type="button" className="planta__icone" onClick={() => aoGirar(-90)} aria-label="Girar 90 graus para a esquerda" title="Girar para a esquerda">
            <RotateCcw size={16} />
          </button>
          <button type="button" className="planta__icone" onClick={() => aoGirar(90)} aria-label="Girar 90 graus para a direita" title="Girar para a direita">
            <RotateCw size={16} />
          </button>
          {espelhavel && (
            <button
              type="button"
              className={`planta__icone ${el.espelho ? 'is-atual' : ''}`.trim()}
              onClick={() => aoMudar({ espelho: !el.espelho })}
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
                aoMudar(
                  e.target.checked
                    ? { posto: { apelido: el.apelido || '', usuarioId: null }, apelido: '' }
                    : { posto: null, apelido: el.posto?.apelido || '' },
                )
              }
            />
            <span>É um posto (o ponto preto: tem equipamento e quem senta)</span>
          </label>
          {el.posto ? (
            <label className="planta__campo">
              <span>Nome no desenho (até escolher a pessoa)</span>
              <input
                value={el.posto.apelido ?? ''}
                maxLength={40}
                onChange={(e) => aoMudar({ posto: { ...el.posto, apelido: e.target.value } })}
              />
            </label>
          ) : (
            <label className="planta__campo">
              <span>Nome embaixo da cadeira</span>
              <input value={el.apelido ?? ''} maxLength={40} onChange={(e) => aoMudar({ apelido: e.target.value })} />
            </label>
          )}
          {!el.posto && itens.length > 0 && (
            <p className="planta__aviso planta__aviso--pequeno">
              {itens.length === 1 ? 'O item deste posto fica' : `Os ${itens.length} itens deste posto ficam`} sem posto ao salvar.
            </p>
          )}
        </>
      )}
      {ehPosto(el) && <p className="planta__dica">Quem senta e os itens se escolhem fora da edição, clicando no posto.</p>}

      <div className="planta__botoes">
        <button type="button" className="acao acao--fraca" onClick={aoDuplicar}>
          <Copy size={15} /> Duplicar
        </button>
        <button type="button" className="acao acao--fraca planta__perigo" onClick={aoExcluir}>
          <Trash2 size={15} /> Excluir
        </button>
      </div>
      {ehPosto(el) && itens.length > 0 && (
        <p className="planta__dica">
          Excluir o posto deixa {itens.length === 1 ? 'o item dele' : `os ${itens.length} itens dele`} sem posto.
        </p>
      )}
    </aside>
  )
}
