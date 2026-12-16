import { Check, GripVertical, KeyRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Modal from '@/components/Modal/Modal'
import Button from '@/components/Button/Button'
import { useDados } from '@/context/DadosContext'
import * as equipeApi from '@/services/equipeService'
import './ModalCargos.css'

/** As cores sugeridas para um setor (a lista e a tela do setor usam as mesmas). */
export const CORES_SETOR = [
  '#13b7c7', '#35b566', '#f2802a', '#3a63e8', '#9a5ce0',
  '#c2a23a', '#e0457b', '#0f9aa8', '#7a5c3e', '#5b6470',
]

/**
 * A lista dos SETORES (botao "Setor", em Usuarios), em cartoes de 3 em 3.
 *
 * No topo, dois botoes:
 *   - "Gerenciar permissões": a tela unica das permissoes, com todos os
 *     setores lado a lado (GerenciarPermissoes.jsx). As permissoes nao
 *     moram mais em cada setor: la se da uma permissao a varios de uma vez;
 *   - "Selecionar": cada clique marca um setor, e aparecem Renomear (com
 *     um marcado) e Excluir. Selecionando, os cartoes tambem se ARRASTAM
 *     para a ordem que se quiser (ou Alt+setas no cartao com o foco); a
 *     ordem grava na hora e o "Desfazer" volta a de antes.
 *
 * Fora da selecao, o clique num setor abre a tela dele
 * (/app/usuarios/setores/:id): nome, sigla, cor, acesso total e TV.
 *
 * Setor novo nasce so com as Obras e as notificacoes de fabrica (quem diz e
 * a API) e ja abre a tela das permissoes, com a coluna dele marcada, para
 * dar o que mais ele pode.
 *
 * Setor e o grupo da equipe, de onde saem as permissoes; o cargo de
 * cada pessoa (Analista, Coordenador) e o titulo dela dentro dele.
 * No banco o setor continua sendo a tabela `cargo`.
 */
export default function ModalCargos({ aberto, aoFechar }) {
  const navegar = useNavigate()
  const { cargos, equipe, adicionarCargo, atualizarCargo, removerCargo, recarregar } = useDados()

  const [selecionando, setSelecionando] = useState(false)
  const [marcados, setMarcados] = useState([])
  /* o que a barra da selecao esta fazendo: null, 'renomear' ou 'excluir' */
  const [acao, setAcao] = useState(null)
  const [nomeNovo, setNomeNovo] = useState('')
  const [criando, setCriando] = useState('')
  const [erro, setErro] = useState('')
  const [recado, setRecado] = useState('')
  const [ocupado, setOcupado] = useState(false)
  /* a ordem enquanto grava (sem esperar a volta do banco) e a de antes, para o Desfazer */
  const [ordemLocal, setOrdemLocal] = useState(null)
  const [ordemAntes, setOrdemAntes] = useState(null)
  const [arrastando, setArrastando] = useState(null)
  const [sobre, setSobre] = useState(null)

  useEffect(() => {
    if (aberto) return
    setSelecionando(false)
    setMarcados([])
    setAcao(null)
    setCriando('')
    setErro('')
    setRecado('')
    setOrdemAntes(null)
  }, [aberto])

  const lista = ordemLocal
    ? ordemLocal.map((id) => cargos.find((c) => String(c.id) === id)).filter(Boolean)
    : cargos
  const ids = lista.map((c) => String(c.id))
  const quantos = (chave) => equipe.filter((p) => p.cargo === chave).length
  const repetido = (nome, id = null) =>
    cargos.some((c) => c.id !== id && c.nome.trim().toLowerCase() === nome.trim().toLowerCase())
  const escolhidos = lista.filter((c) => marcados.includes(String(c.id)))

  const fazer = async (tarefa) => {
    setOcupado(true)
    setErro('')
    setRecado('')
    try {
      return await tarefa()
    } catch (e) {
      setErro(e.message)
      return null
    } finally {
      setOcupado(false)
    }
  }

  const abrirSetor = (cargo) => {
    aoFechar()
    navegar(`/app/usuarios/setores/${cargo.id}`)
  }

  const gerenciar = (id = null) => {
    aoFechar()
    navegar(`/app/usuarios/permissoes?por=setor${id ? `&id=${id}` : ''}`)
  }

  const alternarSelecao = () => {
    setSelecionando((s) => !s)
    setMarcados([])
    setAcao(null)
    setErro('')
  }

  const marcar = (cargo) => {
    const id = String(cargo.id)
    setMarcados((antes) => (antes.includes(id) ? antes.filter((i) => i !== id) : [...antes, id]))
    setAcao(null)
    setErro('')
  }

  /* ---------------- a ordem ---------------- */

  const gravarOrdem = async (nova, antes = ids) => {
    if (nova.join('|') === antes.join('|')) return false
    setOrdemLocal(nova)
    const feito = await fazer(async () => {
      await equipeApi.ordenarSetores(nova)
      await recarregar()
      return true
    })
    setOrdemLocal(null)
    return Boolean(feito)
  }

  const mover = async (de, para) => {
    if (!de || !para || de === para) return
    const antes = ids
    const nova = ids.filter((id) => id !== de)
    /* descendo, entra depois do alvo; subindo, antes dele */
    const depois = ids.indexOf(de) < ids.indexOf(para)
    nova.splice(nova.indexOf(para) + (depois ? 1 : 0), 0, de)
    if (await gravarOrdem(nova, antes)) {
      setOrdemAntes(antes)
      setRecado('Ordem salva.')
    }
  }

  const desfazerOrdem = async () => {
    const volta = ordemAntes.filter((id) => ids.includes(id))
    if (await gravarOrdem([...volta, ...ids.filter((id) => !volta.includes(id))])) {
      setOrdemAntes(null)
      setRecado('A ordem voltou à de antes.')
    }
  }

  /* Alt+setas no cartao com o foco: anda uma casa (para cima e para baixo, uma linha) */
  const teclaNoCartao = (evento, cargo) => {
    if (!selecionando || !evento.altKey) return
    const passo = { ArrowLeft: -1, ArrowUp: -3, ArrowRight: 1, ArrowDown: 3 }[evento.key]
    if (!passo) return
    evento.preventDefault()
    const id = String(cargo.id)
    const i = ids.indexOf(id)
    const j = Math.min(ids.length - 1, Math.max(0, i + passo))
    if (i === j) return
    const antes = ids
    const nova = ids.filter((x) => x !== id)
    nova.splice(j, 0, id)
    gravarOrdem(nova, antes).then((ok) => {
      if (!ok) return
      setOrdemAntes(antes)
      setRecado('Ordem salva.')
      /* o foco continua no cartao que andou */
      requestAnimationFrame(() => document.querySelector(`[data-setor="${id}"] .setores__abrir`)?.focus())
    })
  }

  /* ---------------- renomear, excluir e criar ---------------- */

  const renomear = async (evento) => {
    evento.preventDefault()
    const cargo = escolhidos[0]
    if (!cargo) return
    const nome = nomeNovo.trim()
    if (!nome) return setErro('Informe o nome do setor.')
    if (repetido(nome, cargo.id)) return setErro('Já existe um setor com esse nome.')
    if (nome === cargo.nome) return setAcao(null)
    const feito = await fazer(() => atualizarCargo(cargo.id, { nome }))
    if (feito !== null) {
      setAcao(null)
      setRecado(`${cargo.nome} agora é ${nome}.`)
    }
  }

  /* com gente dentro (ou usado pelas etapas da obra) o setor nao sai */
  const presos = escolhidos.filter((c) => c.fixo || quantos(c.chave) > 0)
  const soltos = escolhidos.filter((c) => !presos.includes(c))

  const excluir = async () => {
    const saiu = []
    const falhas = []
    setOcupado(true)
    setErro('')
    setRecado('')
    for (const cargo of soltos) {
      try {
        await removerCargo(cargo.id)
        saiu.push(String(cargo.id))
      } catch (e) {
        falhas.push(`${cargo.nome} (${e.message})`)
      }
    }
    setOcupado(false)
    setAcao(null)
    setMarcados((antes) => antes.filter((id) => !saiu.includes(id)))
    const nomes = soltos.filter((c) => saiu.includes(String(c.id))).map((c) => c.nome)
    if (falhas.length) setErro(`Não deu para excluir ${juntarNomes(falhas)}.`)
    else if (nomes.length) setRecado(`${juntarNomes(nomes)} ${nomes.length === 1 ? 'saiu' : 'saíram'} da lista.`)
  }

  const criar = async (evento) => {
    evento.preventDefault()
    const nome = criando.trim()
    if (!nome) return setErro('Escreva o nome do novo setor.')
    if (repetido(nome)) return setErro('Já existe um setor com esse nome.')
    const novo = await fazer(() =>
      adicionarCargo({
        nome,
        cor: CORES_SETOR[cargos.length % CORES_SETOR.length],
        curto: '',
        acessoTotal: false,
        permissoes: [],
      }),
    )
    if (novo?.id) {
      setCriando('')
      gerenciar(novo.id)
    }
  }

  const acoes = (
    <>
      <button type="button" className="setores__topo setores__topo--forte" onClick={() => gerenciar()}>
        <KeyRound size={15} aria-hidden="true" />
        Gerenciar permissões
      </button>
      <button
        type="button"
        className={`setores__topo ${selecionando ? 'is-ligado' : ''}`.trim()}
        onClick={alternarSelecao}
        aria-pressed={selecionando}
      >
        {selecionando ? 'Concluir' : 'Selecionar'}
      </button>
    </>
  )

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo="Setores"
      subtitulo={
        selecionando
          ? 'Clique para marcar. Arraste os cartões (ou Alt+setas) para mudar a ordem.'
          : 'Clique num setor para mudar nome, cor e acesso total.'
      }
      largura={820}
      acoes={acoes}
    >
      <div className="cargos">
        {/* a barra da selecao: o que fazer com os marcados */}
        {selecionando && (
          <div className="setores__selecao" role="toolbar" aria-label="Setores marcados">
            {acao === 'renomear' && escolhidos.length === 1 ? (
              <form className="setores__renomear" onSubmit={renomear}>
                <span className="setores__cor" style={{ '--cargo-cor': escolhidos[0].cor }} aria-hidden="true" />
                <input
                  value={nomeNovo}
                  onChange={(e) => {
                    setNomeNovo(e.target.value)
                    setErro('')
                  }}
                  aria-label={`Novo nome de ${escolhidos[0].nome}`}
                  autoFocus
                  maxLength={60}
                />
                <button type="submit" className="setores__botao setores__botao--forte" disabled={ocupado}>
                  Salvar
                </button>
                <button type="button" className="setores__botao" onClick={() => setAcao(null)}>
                  Cancelar
                </button>
              </form>
            ) : acao === 'excluir' && escolhidos.length > 0 ? (
              <div className="setores__confirma" role="alert">
                <span>
                  {soltos.length > 0 && (
                    <>
                      Excluir <strong>{juntarNomes(soltos.map((c) => c.nome))}</strong>? Não dá para desfazer.{' '}
                    </>
                  )}
                  {presos.length > 0 &&
                    `${presos.length === 1 ? 'Este não sai' : 'Estes não saem'}: ${presos
                      .map((c) =>
                        c.fixo
                          ? `${c.nome} (usado pelas etapas da obra)`
                          : `${c.nome} (${quantos(c.chave)} pessoa${quantos(c.chave) === 1 ? '' : 's'} nele: mude o setor delas antes)`,
                      )
                      .join(', ')}.`}
                </span>
                {soltos.length > 0 && (
                  <button type="button" className="setores__botao setores__botao--perigo-forte" onClick={excluir} disabled={ocupado}>
                    Excluir {soltos.length === 1 ? 'setor' : `${soltos.length} setores`}
                  </button>
                )}
                <button type="button" className="setores__botao" onClick={() => setAcao(null)}>
                  {soltos.length > 0 ? 'Cancelar' : 'Entendi'}
                </button>
              </div>
            ) : (
              <>
                <span className="setores__contagem">
                  {escolhidos.length === 0
                    ? 'Nenhum marcado'
                    : `${escolhidos.length} ${escolhidos.length === 1 ? 'marcado' : 'marcados'}`}
                </span>
                <button
                  type="button"
                  className="setores__botao"
                  onClick={() => setMarcados(escolhidos.length === lista.length ? [] : ids)}
                >
                  {escolhidos.length === lista.length ? 'Desmarcar todos' : 'Marcar todos'}
                </button>
                {escolhidos.length > 0 && (
                  <span className="setores__acoes">
                    {escolhidos.length === 1 && (
                      <button
                        type="button"
                        className="setores__botao"
                        onClick={() => {
                          setNomeNovo(escolhidos[0].nome)
                          setAcao('renomear')
                          setErro('')
                        }}
                      >
                        Renomear
                      </button>
                    )}
                    <button
                      type="button"
                      className="setores__botao setores__botao--perigo"
                      onClick={() => {
                        setAcao('excluir')
                        setErro('')
                      }}
                    >
                      Excluir
                    </button>
                  </span>
                )}
              </>
            )}
          </div>
        )}

        <ul className={`setores ${selecionando ? 'is-selecionando' : ''}`.trim()}>
          {lista.map((cargo) => {
            const id = String(cargo.id)
            const pessoas = quantos(cargo.chave)
            const marcado = marcados.includes(id)
            return (
              <li
                key={cargo.id}
                data-setor={id}
                className={`setores__cartao ${marcado ? 'is-marcado' : ''} ${arrastando === id ? 'is-arrastando' : ''} ${
                  sobre === id && arrastando && arrastando !== id ? 'is-alvo' : ''
                }`
                  .replace(/\s+/g, ' ')
                  .trim()}
                style={{ '--cargo-cor': cargo.cor }}
                draggable={selecionando && !ocupado}
                onDragStart={(e) => {
                  setArrastando(id)
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData('text/plain', id)
                }}
                onDragOver={(e) => {
                  if (!arrastando) return
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  if (sobre !== id) setSobre(id)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  mover(arrastando, id)
                  setArrastando(null)
                  setSobre(null)
                }}
                onDragEnd={() => {
                  setArrastando(null)
                  setSobre(null)
                }}
              >
                <button
                  type="button"
                  className="setores__abrir"
                  onClick={() => (selecionando ? marcar(cargo) : abrirSetor(cargo))}
                  onKeyDown={(e) => teclaNoCartao(e, cargo)}
                  aria-pressed={selecionando ? marcado : undefined}
                  title={selecionando ? (marcado ? `Desmarcar ${cargo.nome}` : `Marcar ${cargo.nome}`) : `Abrir ${cargo.nome}`}
                >
                  {selecionando ? (
                    <span className={`setores__marca ${marcado ? 'is-marcado' : ''}`.trim()} aria-hidden="true">
                      {marcado && <Check size={12} strokeWidth={3.2} />}
                    </span>
                  ) : (
                    <span className="setores__cor" aria-hidden="true" />
                  )}
                  <span className="setores__texto">
                    <span className="setores__nome">{cargo.nome}</span>
                    <span className="setores__info">
                      {pessoas} pessoa{pessoas === 1 ? '' : 's'}
                      {cargo.acessoTotal ? ' · acesso total' : ''}
                      {cargo.painelTv ? ' · TV' : ''}
                    </span>
                  </span>
                  {selecionando && <GripVertical size={16} className="setores__alca" aria-hidden="true" />}
                </button>
              </li>
            )
          })}
        </ul>

        <form className="setores__novo" onSubmit={criar}>
          <input
            value={criando}
            onChange={(e) => {
              setCriando(e.target.value)
              setErro('')
            }}
            placeholder="Nome do novo setor (ex.: Jurídico)"
            aria-label="Nome do novo setor"
            maxLength={60}
          />
          <Button type="submit" loading={ocupado && Boolean(criando.trim())}>
            Criar setor
          </Button>
        </form>

        {erro && (
          <p className="cargos__erro" role="alert">
            {erro}
          </p>
        )}
        {recado && !erro && (
          <p className="setores__recado" role="status">
            {recado}
            {ordemAntes && (
              <button type="button" className="setores__desfazer" onClick={desfazerOrdem} disabled={ocupado}>
                Desfazer
              </button>
            )}
          </p>
        )}
      </div>
    </Modal>
  )
}

/** "A", "A e B", "A, B e C" */
function juntarNomes(nomes) {
  if (nomes.length <= 1) return nomes.join('')
  return `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`
}
