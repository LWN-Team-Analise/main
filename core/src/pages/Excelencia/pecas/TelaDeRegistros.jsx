import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarDays, CircleAlert, MessageSquare, Plus } from 'lucide-react'
import { CampoSelecao } from '@/components/Campo/Campo'
import { useAcoesDoMais } from '@/components/AppShell/acoesDoMais'
import { Busca, Cartoes, Erro, Selo, Tela, emOpcoes, useCarregar } from '@/components/Quadro/Quadro'
import { TELAS_EXCELENCIA } from '@/domain/excelencia'
import { simples } from '@/domain/demandas'
import { MODULO_POR_ID, atrasado, encerrado, situacaoDe } from '@/domain/registrosExcelencia'
import { carregarTela, mudarRegistro } from '@/services/excelenciaService'
import { dataBR } from '@/utils/formato'
import Detalhe from './Detalhe'
import Formulario from './Formulario'
import { useEmTexto, useSetores } from './valores'
import '../Excelencia.css'

/* ============================================================
   A tela de um tipo de registro da Excelencia: le, pesquisa, filtra, cria,
   abre e edita. O miolo (lista, quadro, calendario, matriz...) vem de cada
   tela, em `children(ctx)`:

     ctx.visiveis    os registros com a busca e os filtros
     ctx.registros   todos
     ctx.abrir(id)   abre o detalhe (fica em ?registro=, para o sino e o link)
     ctx.novo(ini)   abre o formulario em branco (ou com `inicial`), ou com `ini`
     ctx.mudar(r, campos)   grava na hora; se o servidor recusar, desfaz
     ctx.trocar(r)   o registro que voltou do servidor
   ============================================================ */

const NENHUM = []

/* os que contam em toda tela, quando ela nao diz outros */
const PADRAO = (modulo) => [
  ...modulo.situacoes.filter((s) => !s.fim).map((s) => ({ id: s.id, rotulo: s.rotulo, tom: s.tom, vale: (r) => r.situacao === s.id })),
  ...(modulo.prazo ? [{ id: 'atrasados', rotulo: 'Atrasados', tom: 'vermelho', Icone: CircleAlert, vale: (r, { hoje }) => atrasado(r, hoje) }] : []),
]

export default function TelaDeRegistros({ id, filtros = NENHUM, cartoes, abas, inicial, extraDoDetalhe, antes, vazio, children }) {
  const modulo = MODULO_POR_ID[id]
  const navegar = useNavigate()
  const [params, setParams] = useSearchParams()
  const { dados, setDados, erro, ler } = useCarregar(useCallback(() => carregarTela(id), [id]))
  const [busca, setBusca] = useState('')
  const [cartao, setCartao] = useState('')
  const [escolhidos, setEscolhidos] = useState({})
  const [form, setForm] = useState(null) // { registro } | { modulo, inicial }
  const [falha, setFalha] = useState('')
  const setores = useSetores()
  const emTexto = useEmTexto(dados?.opcoes)

  const abrir = useCallback(
    (registro) => {
      if (registro) setFalha('')
      setParams(
        (p) => {
          const novo = new URLSearchParams(p)
          if (registro) novo.set('registro', registro)
          else novo.delete('registro')
          return novo
        },
        { replace: true },
      )
    },
    [setParams],
  )
  const excluido = useRef('')
  const trocar = useCallback(
    (r) => setDados((d) => d && { ...d, registros: d.registros.some((x) => x.id === r.id) ? d.registros.map((x) => (x.id === r.id ? r : x)) : [r, ...d.registros] }),
    [setDados],
  )
  const novo = (ja = inicial ?? {}) => setForm({ modulo: id, inicial: ja })
  const criar = Boolean(dados?.pode.criar)
  useAcoesDoMais([criar && { id: `exc-${id}`, rotulo: modulo.novo, aoClicar: () => novo() }])

  const buscados = useMemo(() => {
    const termos = simples(busca).split(/\s+/).filter(Boolean)
    return (dados?.registros ?? []).filter((r) => {
      if (filtros.some((f) => escolhidos[f] && r.dados[f] !== escolhidos[f])) return false
      if (termos.length === 0) return true
      const texto = simples([r.titulo, r.cliente, r.obra, r.responsavel, ...modulo.campos.map((c) => emTexto(c, r))].join(' '))
      return termos.every((t) => texto.includes(t))
    })
  }, [dados, busca, escolhidos, filtros, modulo, emTexto])

  const lista = cartoes ?? PADRAO(modulo)
  const conta = { hoje: dados?.hoje, eu: dados?.eu }
  const atual = lista.find((c) => c.id === cartao)
  const visiveis = atual ? buscados.filter((r) => atual.vale(r, conta)) : buscados

  const ctx = dados && {
    ...conta,
    modulo,
    pode: dados.pode,
    opcoes: dados.opcoes,
    aprovam: dados.aprovam,
    registros: dados.registros,
    visiveis,
    buscados,
    cartao,
    emTexto,
    abrir,
    novo,
    trocar,
    ler,
    tirar: (registro) => {
      excluido.current = registro
      setDados((d) => ({ ...d, registros: d.registros.filter((x) => x.id !== registro) }))
    },
    editar: (registro) => setForm({ registro }),
    criarEm: (outro, inicial) => setForm({ modulo: outro, inicial }),
    irPara: (l) => navegar(`/app/excelencia/${l.modulo}?registro=${l.id}`),
    podeMover: (r) => dados.pode.editar || r.responsavelId === dados.eu,
    mudar: async (r, campos) => {
      setFalha('')
      trocar({ ...r, ...campos, dados: { ...r.dados, ...campos.dados } })
      try {
        trocar(await mudarRegistro(r, campos))
      } catch (e) {
        trocar(r)
        setFalha(e.message)
      }
    },
  }
  const pedido = params.get('registro')
  const aberto = dados?.registros.find((r) => r.id === pedido)
  const sumiu = Boolean(dados && pedido && !aberto)
  useEffect(() => {
    if (!sumiu) return
    /* o que a propria pessoa acabou de excluir some sem recado */
    if (excluido.current !== pedido) setFalha('Este registro não existe mais.')
    abrir('')
  }, [sumiu, pedido, abrir])

  return (
    <Tela
      titulo={TELAS_EXCELENCIA.find((t) => t.id === id).rotulo}
      lead={modulo.lead}
      dados={dados}
      erro={erro || falha}
      acoes={
        criar && (
          <button type="button" className="acao acao--padrao" onClick={() => novo()}>
            <Plus size={16} aria-hidden="true" />
            <span>{modulo.novo}</span>
          </button>
        )
      }
    >
      {ctx && (
        <>
          {abas && <Abas {...abas} />}
          {antes?.(ctx)}
          {lista.length > 0 && (
            <Cartoes itens={lista.map((c) => ({ ...c, total: buscados.filter((r) => c.vale(r, conta)).length }))} atual={cartao} aoEscolher={setCartao} />
          )}
          <div className="exc-filtros">
            <Busca valor={busca} aoMudar={setBusca} rotulo="Pesquisar..." />
            {filtros.map((f) => {
              const campo = modulo.campos.find((c) => c.id === f)
              const todos = `${campo.rotulo}: qualquer`
              return (
                <CampoSelecao
                  key={f}
                  aria-label={campo.rotulo}
                  vazio={todos}
                  opcoes={[{ valor: '', rotulo: todos }, ...(campo.tipo === 'setor' ? setores : emOpcoes(campo.opcoes))]}
                  value={escolhidos[f] ?? ''}
                  onChange={(e) => setEscolhidos((x) => ({ ...x, [f]: e.target.value }))}
                />
              )
            })}
          </div>
          {dados.registros.length === 0 && vazio !== false ? (
            <p className="dvazio">Nada cadastrado ainda.{criar ? ` Comece por "${modulo.novo}".` : ''}</p>
          ) : (
            children(ctx)
          )}
        </>
      )}
      {aberto && !form && <Detalhe registro={aberto} ctx={ctx} extra={extraDoDetalhe && ((r) => extraDoDetalhe(r, ctx))} aoFechar={() => abrir('')} />}
      {form && (
        <Formulario
          key={form.registro?.id ?? form.modulo}
          modulo={form.registro ? id : form.modulo}
          registro={form.registro}
          inicial={form.inicial}
          contexto={!form.modulo || form.modulo === id ? ctx : undefined}
          aoFechar={() => setForm(null)}
          aoSalvar={(salvo) => {
            const daqui = salvo.modulo === id
            if (daqui) trocar(salvo)
            setForm(null)
            /* o que nasceu em outra tela aparece em "Ligados a este" */
            if (!daqui) ler()
          }}
        />
      )}
    </Tela>
  )
}

/** As partes de uma tela. { itens: [{ id, rotulo }], atual, aoMudar } */
export function Abas({ itens, atual, aoMudar }) {
  return (
    <div className="dabas" role="tablist">
      {itens.map((a) => (
        <button
          key={a.id}
          type="button"
          role="tab"
          aria-selected={atual === a.id}
          className={`dabas__aba ${atual === a.id ? 'is-atual' : ''}`.trim()}
          onClick={() => aoMudar(a.id)}
        >
          {a.rotulo}
        </button>
      ))}
    </div>
  )
}

export const Vazio = ({ children = 'Nada com esses filtros.' }) => <p className="dvazio">{children}</p>

/** O prazo, em vermelho quando passou. */
export function Prazo({ registro: r, hoje, rotulo }) {
  if (!r.prazo) return null
  const passou = atrasado(r, hoje)
  return (
    <span className="dprazo" data-situacao={passou ? 'vencido' : undefined}>
      <CalendarDays size={13} aria-hidden="true" />
      {rotulo && `${rotulo}: `}
      {dataBR(r.prazo)}
      {passou && ' (atrasado)'}
    </span>
  )
}

/**
 * O cartao de um registro. Clicar em qualquer lugar dele abre o detalhe; os
 * botoes de dentro (`rodape`) ficam por cima.
 */
export function Cartao({ registro: r, ctx, selos, meta, rotuloDoPrazo, semSituacao = false, children, rodape }) {
  const s = situacaoDe(r)
  return (
    <article className={`cartaoq exc-cartao ${encerrado(r) ? 'is-fim' : ''}`.trim()}>
      <div className="cartaoq__topo">
        <button type="button" className="cartaoq__titulo exc-cartao__abrir" onClick={() => ctx.abrir(r.id)}>
          {r.titulo}
        </button>
        {!semSituacao && <Selo tom={s.tom}>{s.rotulo}</Selo>}
      </div>
      {selos && <div className="cartaoq__meta">{selos}</div>}
      {children}
      <div className="cartaoq__meta">
        {meta}
        {r.cliente && <span>{r.cliente}</span>}
        {r.responsavel && <span>{r.responsavel}</span>}
        <Prazo registro={r} hoje={ctx.hoje} rotulo={rotuloDoPrazo} />
        {r.comentarios > 0 && (
          <span title={`${r.comentarios} ${r.comentarios === 1 ? 'comentário' : 'comentários'}`}>
            <MessageSquare size={13} aria-hidden="true" />
            {r.comentarios}
          </span>
        )}
      </div>
      {rodape && <div className="cartaoq__rodape">{rodape}</div>}
    </article>
  )
}

export function Grade({ registros, children }) {
  if (registros.length === 0) return <Vazio />
  return (
    <ul className="quadro__grade">
      {registros.map((r) => (
        <li key={r.id}>{children(r)}</li>
      ))}
    </ul>
  )
}

const NA_COLUNA = 12

/**
 * O quadro de colunas: arrastar, ou a seta no celular, muda de coluna.
 * `colunas`: [{ id, rotulo, nota? }]; `colunaDe(r)`; `aoLevar(r, coluna)`.
 */
export function ColunasDeRegistros({ ctx, colunas, colunaDe, aoLevar, podeMover = ctx.podeMover, children }) {
  const [arrastado, setArrastado] = useState(null)
  const [sobre, setSobre] = useState('')
  const [inteiras, setInteiras] = useState([])
  const soltar = () => {
    setArrastado(null)
    setSobre('')
  }
  return (
    <div className="qcolunas">
      {colunas.map((coluna, n) => {
        const itens = ctx.visiveis.filter((r) => colunaDe(r) === coluna.id)
        const mostrados = inteiras.includes(coluna.id) ? itens : itens.slice(0, NA_COLUNA)
        const proxima = colunas[n + 1]
        return (
          <section
            key={coluna.id}
            className={`qcoluna ${sobre === coluna.id ? 'is-sobre' : ''}`.trim()}
            aria-label={coluna.rotulo}
            onDragOver={(e) => {
              if (!arrastado) return
              e.preventDefault()
              setSobre(coluna.id)
            }}
            onDragLeave={() => setSobre('')}
            onDrop={(e) => {
              e.preventDefault()
              if (arrastado && colunaDe(arrastado) !== coluna.id) aoLevar(arrastado, coluna.id)
              soltar()
            }}
          >
            <h2>
              {coluna.rotulo}
              {coluna.nota} <span>{itens.length}</span>
            </h2>
            <ul>
              {mostrados.map((r) => (
                <li key={r.id} draggable={podeMover(r)} onDragStart={() => setArrastado(r)} onDragEnd={soltar}>
                  {children(r, podeMover(r) && proxima ? { rotulo: proxima.rotulo, levar: () => aoLevar(r, proxima.id) } : null)}
                </li>
              ))}
            </ul>
            {itens.length === 0 && <p className="dvazio">Nada aqui.</p>}
            {itens.length > mostrados.length && (
              <button type="button" className="dlink" onClick={() => setInteiras((x) => [...x, coluna.id])}>
                Ver mais {itens.length - mostrados.length}
              </button>
            )}
          </section>
        )
      })}
    </div>
  )
}

/** As situacoes da tela como colunas; mover muda a situacao. */
export function QuadroDeSituacoes({ ctx, children }) {
  return (
    <ColunasDeRegistros ctx={ctx} colunas={ctx.modulo.situacoes} colunaDe={(r) => r.situacao} aoLevar={(r, situacao) => ctx.mudar(r, { situacao })}>
      {children}
    </ColunasDeRegistros>
  )
}

/** "Levar para a proxima coluna", no pe do cartao. */
export const Levar = ({ registro, proxima }) =>
  proxima && (
    <button type="button" className="dlink" aria-label={`Levar ${registro.titulo} para ${proxima.rotulo}`} onClick={proxima.levar}>
      {proxima.rotulo} →
    </button>
  )

/** Uma barra de 0 a 100, com um risco onde deveria estar (`alvo`). */
export function Barra({ valor, tom = 'azul', alvo, rotulo }) {
  return (
    <div className="exc-barra quadro-tom" data-tom={tom} role="img" aria-label={rotulo}>
      <span style={{ width: `${Math.max(0, Math.min(100, valor))}%` }} />
      {alvo !== undefined && alvo > 0 && alvo < 100 && <i style={{ left: `${alvo}%` }} />}
    </div>
  )
}
