import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import Avatar from '@/components/Avatar/Avatar'
import Modal from '@/components/Modal/Modal'
import { useDados } from '@/context/DadosContext'
import { resumoDasAvaliacoes } from '@/domain/avaliacoesObra'
import { notaEmTexto, respostaEmTexto } from '@/domain/formularioEquipe'
import { FORMULARIOS, perguntasERespostas } from '@/domain/formularios'
import { dataHora } from '@/utils/formato'
import './ModalAvaliacoesObra.css'

/* ============================================================
   O botao "Avaliações" da obra (atualizacao 77): quem avaliou, separado
   por tipo — os colaboradores e o cliente —, com a nota. O clique no nome
   abre as respostas, para quem pode ver (a API so as manda a essas pessoas).
   ============================================================ */

/** As respostas como [pergunta, resposta], do cliente ou do colaborador. */
function pares(avaliacao) {
  if (!avaliacao.respostas) return []
  if (avaliacao.tipo) return perguntasERespostas(avaliacao.tipo, avaliacao.respostas)
  return avaliacao.respostas.map((r) => [r.titulo, respostaEmTexto(r)])
}

function Avaliacao({ avaliacao, foto }) {
  const [aberta, setAberta] = useState(false)
  const respostas = pares(avaliacao)
  const linha = (
    <>
      <Avatar nome={avaliacao.nome} foto={foto} tamanho={34} />
      <span className="avob__quem">
        <strong>{avaliacao.nome}</strong>
        <em>
          {avaliacao.formulario ?? FORMULARIOS[avaliacao.tipo]?.nome} · {dataHora(avaliacao.respondidoEm)}
        </em>
      </span>
      <span className="avob__nota">{avaliacao.nota ? notaEmTexto(avaliacao.nota) : 'respondida'}</span>
    </>
  )
  if (respostas.length === 0) return <li className="avob__linha">{linha}</li>
  return (
    <li>
      <button type="button" className="avob__linha" onClick={() => setAberta((v) => !v)} aria-expanded={aberta}>
        {linha}
        <ChevronDown className="avob__seta" size={17} aria-hidden="true" />
      </button>
      {aberta && (
        <dl className="avob__respostas">
          {respostas.map(([pergunta, resposta], i) => (
            // eslint-disable-next-line react/no-array-index-key
            <div key={i}>
              <dt>{pergunta}</dt>
              <dd>{resposta}</dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  )
}

function Grupo({ titulo, lista, fotoDe }) {
  if (lista.length === 0) return null
  const respondidas = lista.filter((a) => a.respondidoEm)
  const aguardando = lista.filter((a) => !a.respondidoEm)
  const { nota } = resumoDasAvaliacoes(lista)
  return (
    <section className="avob__grupo">
      <header>
        <h3>{titulo}</h3>
        <span>
          {respondidas.length} {respondidas.length === 1 ? 'resposta' : 'respostas'}
          {nota && respondidas.length > 1 && ` · média ${notaEmTexto(nota)}`}
        </span>
      </header>
      {respondidas.length > 0 && (
        <ul>
          {respondidas.map((a) => (
            <Avaliacao key={a.id} avaliacao={a} foto={fotoDe?.(a)} />
          ))}
        </ul>
      )}
      {aguardando.length > 0 && (
        <p className="avob__falta">Aguardando resposta: {[...new Set(aguardando.map((a) => a.nome))].join(', ')}</p>
      )}
    </section>
  )
}

/** `colaboradores` e `clientes`: as duas listas da obra (src/domain/avaliacoesObra.js). */
export default function ModalAvaliacoesObra({ aberto, aoFechar, obra, colaboradores, clientes, aoAbrir }) {
  const { pessoaPorId } = useDados()
  /* a resposta pode ter chegado com a obra ja aberta na tela */
  useEffect(() => {
    if (aberto) aoAbrir?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto])

  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Avaliações" subtitulo={obra} largura={580}>
      <div className="avob">
        <Grupo titulo="Avaliação de colaborador" lista={colaboradores} fotoDe={(a) => pessoaPorId(a.usuarioId)?.foto} />
        <Grupo titulo="Avaliação de cliente" lista={clientes} />
      </div>
    </Modal>
  )
}
