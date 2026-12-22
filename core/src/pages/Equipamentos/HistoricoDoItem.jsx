import { useEffect, useMemo, useState } from 'react'
import Modal from '@/components/Modal/Modal'
import { juntarEventos, linhasDoEvento, nomeDoItem, rotuloDaOrigem, tiposDoEvento, tituloDoEvento } from '@/domain/movimentacoes'
import { carregarHistorico } from '@/services/equipamentosService'
import { dataHora } from '@/utils/formato'
import './Movimentacoes.css'

/* a cor do ponto na linha do tempo */
function tomDoEvento(e) {
  if (e.acao === 'excluido') return 'excluido'
  if (e.acao === 'cadastrado') return 'cadastrado'
  const tipos = tiposDoEvento(e)
  if (tipos.has('manutencao')) return 'manutencao'
  if (tipos.has('pessoa')) return 'pessoa'
  if (tipos.has('lugar')) return 'lugar'
  return 'outro'
}

/* quem fez: a pessoa, a conta automatica ou o registro antigo sem autor */
function autorDoEvento(e) {
  if (e.por?.nome) return `por ${e.por.nome}`
  if (e.origem === 'automatica') return 'automático'
  if (e.antigo) return 'quem fez não ficou registrado'
  return 'sem autor registrado'
}

/**
 * UM EVENTO da linha do tempo: o titulo ("Enviado para manutenção"), quando,
 * o que mudou (de → para), o motivo e quem fez. `comItem`: mostra tambem o
 * item (a lista de todas as movimentacoes), um botao que abre o historico
 * dele.
 */
export function EventoDoItem({ evento: e, comItem = false, aoAbrirItem }) {
  const linhas = linhasDoEvento(e)
  return (
    <li className="mov__evento" data-tom={tomDoEvento(e)}>
      <span className="mov__ponto" aria-hidden="true" />
      <div className="mov__corpo">
        <div className="mov__cabeca">
          <strong className="mov__titulo">{tituloDoEvento(e)}</strong>
          <time className="mov__quando" dateTime={e.em}>
            {dataHora(e.em)}
          </time>
        </div>
        {comItem && (
          <button type="button" className="mov__item" onClick={() => aoAbrirItem?.(e)} title="Ver o histórico completo deste item">
            {nomeDoItem(e.item)}
            {e.excluido && <span className="mov__excluido"> (excluído)</span>}
          </button>
        )}
        {linhas.length > 0 && (
          <dl className="mov__mudancas">
            {linhas.map((l) => (
              <div key={l.chave}>
                <dt>{l.rotulo}</dt>
                <dd>
                  {l.de != null && <span className={l.para != null ? 'mov__de' : undefined}>{l.de}</span>}
                  {l.de != null && l.para != null && (
                    <span className="mov__seta" aria-label="para">
                      →
                    </span>
                  )}
                  {l.para != null && <span className="mov__para">{l.para}</span>}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {e.nota && (
          <p className="mov__nota">
            <span>Motivo:</span> {e.nota}
          </p>
        )}
        <p className="mov__rodape">
          <span>{autorDoEvento(e)}</span>
          {e.origem && !e.antigo && <span className="mov__origem">{rotuloDaOrigem(e.origem)}</span>}
          {e.antigo && <span className="mov__origem">Registro antigo</span>}
        </p>
      </div>
    </li>
  )
}

/**
 * O HISTORICO DE UM ITEM (atualizacao 89): tudo o que aconteceu com ele,
 * do mais novo para o mais antigo — o cadastro, cada pessoa, cada lugar da
 * planta, cada situacao, as manutencoes, a exclusao. Os pedacos de um mesmo
 * gesto viram um evento so (domain/movimentacoes.js). `versao` muda quando
 * o item mudou e a lista precisa ser lida de novo.
 */
export default function HistoricoDoItem({ id, versao = 0 }) {
  const [lido, setLido] = useState(null) // { eventos } | { erro }
  useEffect(() => {
    if (!id) return undefined
    let vivo = true
    setLido(null)
    carregarHistorico(id)
      .then((r) => vivo && setLido({ eventos: r.eventos ?? [] }))
      .catch((falha) => vivo && setLido({ erro: falha.message }))
    return () => {
      vivo = false
    }
  }, [id, versao])

  const eventos = useMemo(() => juntarEventos(lido?.eventos ?? []), [lido])

  if (!lido) return <p className="mov__vazio">Carregando o histórico...</p>
  if (lido.erro) {
    return (
      <p className="mov__erro" role="alert">
        {lido.erro}
      </p>
    )
  }
  if (!eventos.length) return <p className="mov__vazio">Nada registrado ainda.</p>
  return (
    <ol className="mov__linha" aria-label="Histórico do item">
      {eventos.map((e) => (
        <EventoDoItem key={e.id} evento={e} />
      ))}
    </ol>
  )
}

/** O historico do item num pop-up: `alvo` = { id, item } (null = fechado). */
export function ModalHistorico({ alvo, aoFechar, nivel = 0 }) {
  return (
    <Modal
      aberto={Boolean(alvo)}
      aoFechar={aoFechar}
      titulo={alvo ? nomeDoItem(alvo.item) : ''}
      subtitulo="Histórico do item"
      largura={600}
      nivel={nivel}
    >
      {alvo && <HistoricoDoItem id={alvo.id} />}
    </Modal>
  )
}
