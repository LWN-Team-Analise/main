import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AppShell from '@/components/AppShell/AppShell'
import { useAcoesDoMais } from '@/components/AppShell/acoesDoMais'
import Modal from '@/components/Modal/Modal'
import Button from '@/components/Button/Button'
import { CampoArea } from '@/components/Campo/Campo'
import { useDados } from '@/context/DadosContext'
import { dataHora } from '@/utils/formato'
import { carregarPedidos, pedirInsumos, responderPedido } from '@/services/insumosService'
import './Insumos.css'

/* no banco a situacao continua 'atendido' e 'recusado'; a tela diz
   aprovado e reprovado */
const SITUACAO = {
  pendente: 'Pendente',
  atendido: 'Aprovado',
  recusado: 'Reprovado',
}

/* os filtros da lista de todos: os pendentes primeiro, que sao o trabalho */
const FILTROS = [
  { id: 'pendente', rotulo: 'Pendentes' },
  { id: 'atendido', rotulo: 'Aprovados' },
  { id: 'recusado', rotulo: 'Reprovados' },
  { id: 'todos', rotulo: 'Todos' },
]

const Mais = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M12 5v14M5 12h14" />
  </svg>
)

/**
 * INSUMOS — os pedidos de material (atualizacao 57).
 *
 * Duas telas no menu por area:
 *
 *   "Pedir insumos" (/app/insumos, no Seu espaco): o Novo pedido (o que
 *   precisa, quantos e uma observacao) e a lista dos proprios pedidos,
 *   com a situacao no canto e a resposta de quem decidiu. Pedido
 *   nenhum se apaga: o historico do que foi pedido fica.
 *
 *   "Insumos" (/app/insumos/pedidos, `equipe`, na Area admin): os pedidos
 *   de todo mundo, para quem tem `gerenciar_insumos` aprovar ou reprovar
 *   com o motivo — e reabrir. Nao ha excluir nem cancelar: o pedido
 *   respondido fica no historico do que foi pedido.
 */
export default function Insumos({ equipe = false }) {
  const { pode } = useDados()
  const podeDecidir = pode('gerenciar_insumos')
  const [pedidos, setPedidos] = useState(null)
  const [erro, setErro] = useState('')
  const [filtro, setFiltro] = useState('pendente')
  const [novo, setNovo] = useState(false)
  /* o pedido sendo respondido: { pedido, situacao } */
  const [respondendo, setRespondendo] = useState(null)
  const [aviso, setAviso] = useState('')

  const ler = useCallback(async () => {
    setErro('')
    try {
      setPedidos(await carregarPedidos({ todos: equipe }))
    } catch (falha) {
      setErro(falha.message)
      setPedidos([])
    }
  }, [equipe])

  useEffect(() => {
    ler()
  }, [ler])

  useEffect(() => {
    if (!aviso) return undefined
    const t = setTimeout(() => setAviso(''), 6000)
    return () => clearTimeout(t)
  }, [aviso])

  /* troca o pedido que mudou, sem ler a lista de novo */
  const trocar = (atualizado) => setPedidos((lista) => (lista ?? []).map((p) => (p.id === atualizado.id ? atualizado : p)))

  const contagem = useMemo(() => {
    const c = { pendente: 0, atendido: 0, recusado: 0, todos: 0 }
    for (const p of pedidos ?? []) {
      c[p.situacao] += 1
      c.todos += 1
    }
    return c
  }, [pedidos])

  const visiveis = useMemo(
    () => (!equipe || filtro === 'todos' ? pedidos ?? [] : (pedidos ?? []).filter((p) => p.situacao === filtro)),
    [pedidos, filtro, equipe],
  )

  const reabrir = async (pedido) => {
    try {
      trocar(await responderPedido(pedido.id, { situacao: 'pendente' }))
      setAviso(`O pedido de ${pedido.usuarioNome} voltou para os pendentes.`)
    } catch (falha) {
      setAviso(falha.message)
    }
  }

  useAcoesDoMais([!equipe && { id: 'insumo', rotulo: 'Novo pedido de insumos', aoClicar: () => setNovo(true) }])

  return (
    <AppShell>
      <section className="insumos">
        <header className="insumos__topo">
          <div>
            <h1 className="tela__titulo">{equipe ? 'Insumos' : 'Pedir insumos'}</h1>
            <p className="tela__lead">
              {equipe
                ? 'Os pedidos de material da equipe. Aprove ou reprove cada um; a reprovação pede o motivo.'
                : 'Peça o material de que precisa e acompanhe aqui a resposta.'}
            </p>
          </div>
          {!equipe && (
            <Button type="button" onClick={() => setNovo(true)}>
              <Mais />
              Novo pedido
            </Button>
          )}
        </header>

        {equipe && (
          <div className="insumos__filtros" role="group" aria-label="Quais pedidos mostrar">
            {FILTROS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`chip ${filtro === f.id ? 'is-atual' : ''}`.trim()}
                aria-pressed={filtro === f.id}
                onClick={() => setFiltro(f.id)}
              >
                {f.rotulo}
                <span className="insumos__conta">{contagem[f.id]}</span>
              </button>
            ))}
          </div>
        )}

        {aviso && (
          <p className="recado" role="status">
            {aviso}
            <button type="button" onClick={() => setAviso('')} aria-label="Fechar aviso">
              ×
            </button>
          </p>
        )}

        {erro && (
          <p className="insumos__erro" role="alert">
            {erro}
          </p>
        )}

        {pedidos === null ? (
          <p className="insumos__vazio">Carregando os pedidos...</p>
        ) : visiveis.length === 0 ? (
          <div className="insumos__vazio">
            <strong>{equipe ? 'Nenhum pedido aqui' : 'Nenhum pedido ainda'}</strong>
            <span>
              {equipe
                ? 'Quando alguém pedir um insumo, o pedido aparece nesta lista.'
                : 'Use "Novo pedido" para pedir o material de que você precisa.'}
            </span>
          </div>
        ) : (
          <ul className="insumos__lista">
            {visiveis.map((p) => {
              const pendente = p.situacao === 'pendente'
              const decide = equipe && podeDecidir
              return (
                <li key={p.id} className="pedido" data-situacao={p.situacao}>
                  {/* a situacao no canto de cima, a direita: Pendente ate a
                      decisao, e depois o resultado */}
                  <div className="pedido__cabeca">
                    <p className="pedido__item">
                      <strong>{p.item}</strong>
                      <span className="pedido__qtd">
                        {p.quantidade} {p.quantidade === 1 ? 'unidade' : 'unidades'}
                      </span>
                    </p>
                    <span className="pedido__situacao" data-situacao={p.situacao}>
                      {SITUACAO[p.situacao]}
                    </span>
                  </div>
                  <p className="pedido__meta">
                    {equipe && <span className="pedido__quem">{p.usuarioNome}</span>}
                    <span>Pedido em {dataHora(p.criadoEm)}</span>
                  </p>
                  {p.observacao && <p className="pedido__obs">{p.observacao}</p>}
                  {!pendente && (
                    <p className="pedido__resposta">
                      {p.respondidoPorNome ? `Por ${p.respondidoPorNome}` : 'Respondido'}
                      {p.respondidoEm ? ` em ${dataHora(p.respondidoEm)}` : ''}
                      {p.resposta ? ` — ${p.resposta}` : ''}
                    </p>
                  )}

                  {decide && (
                    <div className="pedido__acoes">
                      {pendente && (
                        <>
                          <button
                            type="button"
                            className="acao acao--padrao"
                            onClick={() => setRespondendo({ pedido: p, situacao: 'atendido' })}
                          >
                            Aprovar
                          </button>
                          <button
                            type="button"
                            className="acao acao--fraca"
                            onClick={() => setRespondendo({ pedido: p, situacao: 'recusado' })}
                          >
                            Reprovar
                          </button>
                        </>
                      )}
                      {!pendente && (
                        <button type="button" className="acao acao--fraca" onClick={() => reabrir(p)}>
                          Reabrir
                        </button>
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <ModalNovoPedido
        aberto={novo}
        aoFechar={() => setNovo(false)}
        aoPedir={(novos) => {
          /* os mais novos em cima, na ordem em que foram escritos */
          setPedidos((lista) => [...novos, ...(lista ?? [])])
          setAviso(
            novos.length > 1
              ? `${novos.length} itens pedidos. A resposta de cada um aparece aqui.`
              : 'Pedido enviado. A resposta aparece aqui.',
          )
        }}
      />

      <ModalResposta
        alvo={respondendo}
        aoFechar={() => setRespondendo(null)}
        aoResponder={(pedido) => {
          trocar(pedido)
          setAviso(`Pedido de ${pedido.usuarioNome} ${pedido.situacao === 'atendido' ? 'aprovado' : 'reprovado'}.`)
        }}
      />

    </AppShell>
  )
}

/* quantos itens cabem num envio (o servidor confere o mesmo) */
const ITENS_POR_ENVIO = 30

let ultimaLinha = 0
const linhaNova = () => ({ id: `l${++ultimaLinha}`, item: '', quantidade: '1' })

/**
 * O formulario do pedido: um ou mais itens (o que e quantos) no mesmo
 * envio, e uma observacao que vale para todos. Cada item vira um pedido,
 * aprovado ou reprovado a parte; quem tem a notificacao no Teams recebe
 * uma mensagem so, com a lista.
 *
 * "Adicionar outro item" (ou o Enter no ultimo item preenchido) abre a
 * linha de baixo; a linha deixada em branco nao conta.
 */
function ModalNovoPedido({ aberto, aoFechar, aoPedir }) {
  const [linhas, setLinhas] = useState(() => [linhaNova()])
  const [observacao, setObservacao] = useState('')
  /* { [idDaLinha]: { item, quantidade }, observacao, geral } */
  const [erro, setErro] = useState({})
  const [salvando, setSalvando] = useState(false)
  const caixas = useRef({})
  const focarEm = useRef(null)

  useEffect(() => {
    if (!aberto) return
    const primeira = linhaNova()
    setLinhas([primeira])
    setObservacao('')
    setErro({})
    focarEm.current = primeira.id
  }, [aberto])

  /* a linha que acabou de nascer ganha o cursor */
  useEffect(() => {
    if (!focarEm.current) return
    caixas.current[focarEm.current]?.focus()
    focarEm.current = null
  }, [linhas])

  const mudar = (id, campo, valor) => {
    setLinhas((atual) => atual.map((l) => (l.id === id ? { ...l, [campo]: valor } : l)))
    setErro((atual) => ({ ...atual, [id]: undefined, geral: undefined }))
  }

  const adicionar = () => {
    if (linhas.length >= ITENS_POR_ENVIO) return
    const nova = linhaNova()
    focarEm.current = nova.id
    setLinhas((atual) => [...atual, nova])
  }

  const tirar = (id) => {
    const i = linhas.findIndex((l) => l.id === id)
    const resto = linhas.filter((l) => l.id !== id)
    if (resto.length === 0) return
    focarEm.current = resto[Math.max(0, i - 1)].id
    setLinhas(resto)
    setErro((atual) => ({ ...atual, [id]: undefined }))
  }

  /* Enter no item: vai para a linha de baixo (ou abre uma nova) */
  const noEnter = (evento, i) => {
    if (evento.key !== 'Enter' || evento.shiftKey || evento.nativeEvent.isComposing) return
    evento.preventDefault()
    const proxima = linhas[i + 1]
    if (proxima) caixas.current[proxima.id]?.focus()
    else if (linhas[i].item.trim()) adicionar()
  }

  const preenchidas = linhas.filter((l) => l.item.trim())

  const enviar = async (e) => {
    e.preventDefault()
    const erros = {}
    if (preenchidas.length === 0) erros[linhas[0].id] = { item: 'Diga o que você precisa.' }
    for (const l of preenchidas) {
      const quantidade = Number(l.quantidade)
      if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 9999) {
        erros[l.id] = { quantidade: 'De 1 a 9999.' }
      }
    }
    if (Object.keys(erros).length) return setErro(erros)

    setSalvando(true)
    try {
      const pedidos = await pedirInsumos({
        itens: linhas.map((l) => ({ item: l.item.trim(), quantidade: Number(l.quantidade) || 1 })),
        observacao: observacao.trim(),
      })
      aoPedir(pedidos)
      aoFechar()
    } catch (falha) {
      const linha = Number.isInteger(falha.indice) ? linhas[falha.indice] : null
      if (linha && (falha.campo === 'item' || falha.campo === 'quantidade')) {
        setErro({ [linha.id]: { [falha.campo]: falha.message } })
      } else {
        setErro({ [falha.campo === 'observacao' ? 'observacao' : 'geral']: falha.message })
      }
    } finally {
      setSalvando(false)
    }
  }

  const total = preenchidas.length

  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Novo pedido" subtitulo="Vai para quem atende os insumos" largura={540}>
      <form className="insumos__form" onSubmit={enviar} noValidate>
        <div className="insumos__itens" role="group" aria-label="Itens do pedido">
          <div className="insumos__itenscabeca" aria-hidden="true">
            <span>O que você precisa</span>
            <span>Quantidade</span>
          </div>
          <ol className="insumos__linhas">
            {linhas.map((l, i) => {
              const e = erro[l.id] ?? {}
              return (
                <li key={l.id} className="insumos__linha">
                  <span className="insumos__num" aria-hidden="true">
                    {i + 1}
                  </span>
                  <input
                    ref={(el) => {
                      if (el) caixas.current[l.id] = el
                      else delete caixas.current[l.id]
                    }}
                    className="campo__controle"
                    placeholder={i === 0 ? 'Ex.: Caixa de luvas nitrílicas' : 'Outro item'}
                    maxLength={120}
                    value={l.item}
                    onChange={(ev) => mudar(l.id, 'item', ev.target.value)}
                    onKeyDown={(ev) => noEnter(ev, i)}
                    aria-label={`Item ${i + 1}: o que você precisa`}
                    aria-invalid={Boolean(e.item)}
                  />
                  <input
                    className="campo__controle insumos__qtd"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={9999}
                    step={1}
                    value={l.quantidade}
                    onChange={(ev) => mudar(l.id, 'quantidade', ev.target.value)}
                    aria-label={`Item ${i + 1}: quantidade`}
                    aria-invalid={Boolean(e.quantidade)}
                  />
                  <button
                    type="button"
                    className="insumos__tirar"
                    onClick={() => tirar(l.id)}
                    disabled={linhas.length === 1}
                    aria-label={`Tirar o item ${i + 1}`}
                    title="Tirar este item"
                  >
                    ×
                  </button>
                  {(e.item || e.quantidade) && (
                    <span className="campo__nota campo__nota--erro insumos__linhaerro" role="alert">
                      {e.item || e.quantidade}
                    </span>
                  )}
                </li>
              )
            })}
          </ol>
          {linhas.length < ITENS_POR_ENVIO ? (
            <button type="button" className="insumos__mais" onClick={adicionar}>
              <Mais />
              Adicionar outro item
            </button>
          ) : (
            <p className="insumos__dica">Um envio vai até {ITENS_POR_ENVIO} itens.</p>
          )}
        </div>

        <CampoArea
          rotulo="Observação (opcional, vale para todos os itens)"
          placeholder="Ex.: Tamanho M, para a obra da semana que vem"
          maxLength={500}
          value={observacao}
          onChange={(ev) => {
            setObservacao(ev.target.value)
            setErro((atual) => ({ ...atual, observacao: undefined }))
          }}
          erro={erro.observacao}
        />
        {erro.geral && (
          <p className="insumos__erro" role="alert">
            {erro.geral}
          </p>
        )}
        <footer className="insumos__rodape">
          <Button type="submit" loading={salvando}>
            {total > 1 ? `Enviar ${total} itens` : 'Enviar pedido'}
          </Button>
        </footer>
      </form>
    </Modal>
  )
}

/** Aprovar (com um recado opcional) ou reprovar (com o motivo). */
function ModalResposta({ alvo, aoFechar, aoResponder }) {
  const [resposta, setResposta] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const recusa = alvo?.situacao === 'recusado'

  useEffect(() => {
    if (!alvo) return
    setResposta('')
    setErro('')
  }, [alvo])

  const enviar = async (e) => {
    e.preventDefault()
    const texto = resposta.trim()
    if (recusa && !texto) return setErro('Diga o motivo da reprovação.')
    setSalvando(true)
    try {
      const pedido = await responderPedido(alvo.pedido.id, { situacao: alvo.situacao, resposta: texto })
      aoResponder(pedido)
      aoFechar()
    } catch (falha) {
      setErro(falha.message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal
      aberto={Boolean(alvo)}
      aoFechar={aoFechar}
      titulo={recusa ? 'Reprovar pedido' : 'Aprovar pedido'}
      subtitulo={alvo ? `${alvo.pedido.item} · ${alvo.pedido.usuarioNome}` : ''}
      largura={460}
    >
      <form className="insumos__form" onSubmit={enviar} noValidate>
        <CampoArea
          rotulo={recusa ? 'Motivo da reprovação' : 'Recado (opcional)'}
          placeholder={recusa ? 'Ex.: Já temos no almoxarife, retire lá' : 'Ex.: Deixei na sua mesa'}
          maxLength={500}
          value={resposta}
          onChange={(e) => {
            setResposta(e.target.value)
            setErro('')
          }}
          erro={erro}
          autoFocus
        />
        <footer className="insumos__rodape">
          <Button type="submit" loading={salvando}>
            {recusa ? 'Reprovar' : 'Aprovar'}
          </Button>
        </footer>
      </form>
    </Modal>
  )
}
