import { useCallback, useEffect, useMemo, useState } from 'react'
import AppShell from '@/components/AppShell/AppShell'
import Button from '@/components/Button/Button'
import { marcaDoEquipamento, quemUsaOEquipamento, tipoDoEquipamento } from '@/domain/equipamentos'
import { TIPOS_DE_MOVIMENTACAO, juntarEventos, linhasDoEvento, nomeDoItem, tiposDoEvento, tituloDoEvento } from '@/domain/movimentacoes'
import { carregarEquipamentos, carregarMovimentacoes } from '@/services/equipamentosService'
import { EventoDoItem, ModalHistorico } from './HistoricoDoItem'
import './Movimentacoes.css'

const semAcento = (t) =>
  String(t ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

/* "Hoje", "Ontem" ou "segunda-feira, 21 de dezembro de 2026" */
const DIA = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const chaveDoDia = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
function nomeDoDia(iso) {
  const d = new Date(iso)
  const hoje = new Date()
  const ontem = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1)
  if (chaveDoDia(d) === chaveDoDia(hoje)) return 'Hoje'
  if (chaveDoDia(d) === chaveDoDia(ontem)) return 'Ontem'
  return DIA.format(d)
}

/* o texto em que a busca procura, num evento */
const textoDoEvento = (e) =>
  semAcento(
    [
      nomeDoItem(e.item),
      tituloDoEvento(e),
      e.por?.nome,
      e.nota,
      ...linhasDoEvento(e).flatMap((l) => [l.de, l.para]),
    ]
      .filter(Boolean)
      .join(' '),
  )

/**
 * MOVIMENTACOES (Excelencia > Inventario, atualizacao 89): o historico de
 * todos os itens do inventario, do mais novo para o mais antigo, dia a dia
 * — de quem para quem, de que mesa da planta para qual, que situacao, as
 * manutencoes, o cadastro, a edicao e a exclusao, com quem fez cada uma.
 *
 * A busca acha o item (pela TAG, marca, tipo ou pessoa) e abre o historico
 * completo dele; os filtros separam o tipo de mudanca. As de antes da 89
 * vem do Historico geral, como "Registro antigo".
 */
export default function Movimentacoes() {
  const [eventos, setEventos] = useState(null)
  const [proximo, setProximo] = useState(null)
  const [erro, setErro] = useState('')
  const [mais, setMais] = useState(false)
  const [tipo, setTipo] = useState('todas')
  const [busca, setBusca] = useState('')
  const [itens, setItens] = useState([])
  const [aberto, setAberto] = useState(null) // { id, item }: o historico no pop-up

  const ler = useCallback(async () => {
    try {
      const r = await carregarMovimentacoes()
      setEventos(r.eventos ?? [])
      setProximo(r.proximo ?? null)
      setErro('')
    } catch (falha) {
      setErro(falha.message)
      setEventos([])
    }
  }, [])

  useEffect(() => {
    ler()
    carregarEquipamentos()
      .then(setItens)
      .catch(() => setItens([]))
  }, [ler])

  const carregarMais = async () => {
    if (!proximo) return
    setMais(true)
    try {
      const r = await carregarMovimentacoes(proximo)
      setEventos((atual) => {
        const vistos = new Set((atual ?? []).map((e) => e.id))
        return [...(atual ?? []), ...(r.eventos ?? []).filter((e) => !vistos.has(e.id))]
      })
      setProximo(r.proximo ?? null)
    } catch (falha) {
      setErro(falha.message)
    } finally {
      setMais(false)
    }
  }

  const alvo = semAcento(busca.trim())
  const visiveis = useMemo(
    () =>
      juntarEventos(eventos ?? []).filter(
        (e) => (tipo === 'todas' || tiposDoEvento(e).has(tipo)) && (!alvo || textoDoEvento(e).includes(alvo)),
      ),
    [eventos, tipo, alvo],
  )

  /* os itens que a busca acha: os de hoje e os excluidos que aparecem na lista */
  const achados = useMemo(() => {
    if (!alvo) return []
    const todos = new Map(
      itens.map((i) => [
        String(i.id),
        {
          id: String(i.id),
          item: i,
          texto: semAcento([tipoDoEquipamento(i), marcaDoEquipamento(i), i.patrimonio, i.numeroSerie, quemUsaOEquipamento(i)].join(' ')),
        },
      ]),
    )
    for (const e of eventos ?? []) {
      if (e.excluido && !todos.has(e.equipamentoId)) {
        todos.set(e.equipamentoId, { id: e.equipamentoId, item: e.item, excluido: true, texto: semAcento(nomeDoItem(e.item)) })
      }
    }
    return [...todos.values()].filter((i) => i.texto.includes(alvo)).slice(0, 10)
  }, [alvo, itens, eventos])

  /* os eventos dia a dia */
  const dias = useMemo(() => {
    const grupos = []
    for (const e of visiveis) {
      const nome = nomeDoDia(e.em)
      const ultimo = grupos[grupos.length - 1]
      if (ultimo?.nome === nome) ultimo.eventos.push(e)
      else grupos.push({ nome, eventos: [e] })
    }
    return grupos
  }, [visiveis])

  return (
    <AppShell>
      <section className="mov">
        <header className="mov__topo">
          <div>
            <h1 className="tela__titulo">Movimentações</h1>
            <p className="tela__lead">
              O histórico de cada equipamento: com quem esteve, em que mesa da planta, em que situação e quem mudou.
            </p>
          </div>
        </header>

        <div className="mov__filtros">
          <label className="procura">
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar item por TAG, marca, tipo ou pessoa..."
              aria-label="Buscar item ou movimentação"
            />
          </label>
          <div className="mov__chips" role="group" aria-label="Tipo de movimentação">
            {TIPOS_DE_MOVIMENTACAO.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`chip ${tipo === t.id ? 'is-atual' : ''}`.trim()}
                aria-pressed={tipo === t.id}
                onClick={() => setTipo(t.id)}
              >
                {t.rotulo}
              </button>
            ))}
          </div>
        </div>

        {achados.length > 0 && (
          <div className="mov__achados" role="group" aria-label="Itens encontrados">
            <span>Abrir o histórico de:</span>
            {achados.map((a) => (
              <button key={a.id} type="button" className="mov__achado" onClick={() => setAberto({ id: a.id, item: a.item })}>
                {nomeDoItem(a.item)}
                {a.excluido ? ' (excluído)' : ''}
              </button>
            ))}
          </div>
        )}

        {erro && (
          <p className="mov__erro" role="alert">
            {erro}
          </p>
        )}

        {eventos === null ? (
          <p className="mov__vazio">Carregando as movimentações...</p>
        ) : dias.length === 0 ? (
          <div className="mov__caixa">
            <strong>{eventos.length === 0 ? 'Nenhuma movimentação registrada' : 'Nada com esse filtro'}</strong>
            <span>
              {eventos.length === 0
                ? 'Cada mudança num equipamento (pessoa, mesa, situação, manutenção, cadastro) aparece aqui.'
                : proximo
                  ? 'Mude o filtro ou a busca, ou carregue as mais antigas.'
                  : 'Mude o filtro ou a busca.'}
            </span>
          </div>
        ) : (
          dias.map((dia) => (
            <section key={dia.nome} className="mov__dia">
              <h2>{dia.nome}</h2>
              <ol className="mov__linha">
                {dia.eventos.map((e) => (
                  <EventoDoItem key={e.id} evento={e} comItem aoAbrirItem={(ev) => setAberto({ id: ev.equipamentoId, item: ev.item })} />
                ))}
              </ol>
            </section>
          ))
        )}

        {proximo && (
          <div className="mov__mais">
            <Button type="button" variant="ghost" loading={mais} onClick={carregarMais}>
              Carregar as mais antigas
            </Button>
          </div>
        )}
      </section>

      <ModalHistorico alvo={aberto} aoFechar={() => setAberto(null)} />
    </AppShell>
  )
}
