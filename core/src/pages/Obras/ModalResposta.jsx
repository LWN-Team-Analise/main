import { useEffect, useRef, useState } from 'react'
import Modal from '@/components/Modal/Modal'
import Button from '@/components/Button/Button'
import CalendarioDias from '@/components/CalendarioDias/CalendarioDias'
import { diasDosPeriodos, listaDePeriodos, periodosDosDias } from '@/domain/hospedagem'
import { hojeISO } from '@/utils/formato'
import './ModalRoteiro.css'
import './ModalProposta.css'
import './ModalResposta.css'

/* desfazer/refazer dos dias: quantos passos para tras ficam guardados */
const PASSOS_GUARDADOS = 50

const ehDesfazer = (e) => (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z'
const ehRefazer = (e) =>
  (e.ctrlKey || e.metaKey) &&
  !e.altKey &&
  ((e.key.toLowerCase() === 'z' && e.shiftKey) || (e.key.toLowerCase() === 'y' && !e.shiftKey))

/**
 * A pergunta de um check de card Sim/Nao ("Hospedagem — há ou não?").
 *
 * Os dois botoes MARCAM o check: Sim com o tique de sempre, Nao com um
 * X e a palavra "Nao" do lado. O "nao" e uma resposta, nao uma
 * pendencia — a etapa anda igual.
 *
 * Check ja respondido abre aqui de novo para TROCAR a resposta ou
 * desmarcar; trocar mantem quem marcou primeiro.
 *
 * Check concluido SEM a resposta (`semInformacao`, atualizacao 36) abre
 * aqui para responder agora — a resposta tira a marca de "sem
 * informacao" — ou desmarcar.
 *
 * O check HOSPEDAGEM (`hospedagem`, atualizacao 71) tem um passo a mais:
 * o Sim abre o calendario de dias soltos, e so marca quando os dias sao
 * salvos (`aoSalvarDias`). Cada trecho de dias seguidos vira um check
 * abaixo dele — o resumo mostra quais antes de salvar. Respondido Sim, o
 * pop-up ja abre no calendario, com os dias de antes. No calendario:
 *
 *   Ctrl+Z            desfaz a ultima mudanca nos dias
 *   Ctrl+Y / Ctrl+Shift+Z   refaz
 *
 * (o clique, o arraste e o Shift + clique sao do proprio CalendarioDias)
 */
export default function ModalResposta({
  aberto,
  check,
  nomeCard,
  resposta = null,
  marcado = false,
  semInformacao = false,
  hospedagem = false,
  /* os periodos que o check Hospedagem ja tem: [{ de, ate, feitoEm }] */
  periodos = [],
  aoSalvarDias,
  aoResponder,
  aoDesmarcar,
  aoFechar,
}) {
  const respondeuSim = marcado && resposta === true
  const [passo, setPasso] = useState('pergunta')
  const [dias, setDias] = useState([])
  /* o calendario nasce de novo a cada abertura, ja no mes dos dias */
  const [abertura, setAbertura] = useState(0)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const historico = useRef({ passado: [], futuro: [] })
  const diasAgora = useRef(dias)
  diasAgora.current = dias

  /* cada abertura recomeca: no calendario, se ja respondeu Sim */
  useEffect(() => {
    if (!aberto) return
    setPasso(hospedagem && respondeuSim ? 'dias' : 'pergunta')
    setDias(diasDosPeriodos(periodos))
    historico.current = { passado: [], futuro: [] }
    setAbertura((n) => n + 1)
    setErro('')
    setSalvando(false)
    // so na abertura: os periodos que chegam depois de salvar nao mexem no que esta na tela
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto])

  const mudarDias = (novos) => {
    const { passado } = historico.current
    historico.current = { passado: [...passado, diasAgora.current].slice(-PASSOS_GUARDADOS), futuro: [] }
    setDias(novos)
    setErro('')
  }

  /* Ctrl+Z / Ctrl+Y nos dias, so enquanto o calendario esta na tela */
  useEffect(() => {
    if (!aberto || passo !== 'dias') return undefined
    const tecla = (e) => {
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, [contenteditable="true"]')) return
      const { passado, futuro } = historico.current
      if (ehDesfazer(e) && passado.length > 0) {
        e.preventDefault()
        historico.current = { passado: passado.slice(0, -1), futuro: [diasAgora.current, ...futuro] }
        setDias(passado[passado.length - 1])
        setErro('')
      } else if (ehRefazer(e) && futuro.length > 0) {
        e.preventDefault()
        historico.current = { passado: [...passado, diasAgora.current], futuro: futuro.slice(1) }
        setDias(futuro[0])
        setErro('')
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [aberto, passo])

  if (!check) return null

  const escolher = (valor) => {
    /* o Sim do Hospedagem vai para os dias: so marca quando eles sao salvos */
    if (valor === true && hospedagem) {
      setPasso('dias')
      return
    }
    aoResponder(valor)
    aoFechar()
  }

  const salvarDias = async (evento) => {
    evento.preventDefault()
    if (dias.length === 0) {
      setErro('Marque ao menos um dia da hospedagem.')
      return
    }
    setSalvando(true)
    setErro('')
    try {
      await aoSalvarDias(dias)
      aoFechar()
    } catch (e) {
      setErro(e?.message || 'Não foi possível salvar os dias da hospedagem.')
    } finally {
      setSalvando(false)
    }
  }

  const gerados = periodosDosDias(dias)
  const periodosAntes = periodos.length

  if (passo === 'dias') {
    return (
      <Modal aberto={aberto} aoFechar={aoFechar} titulo={check.titulo} subtitulo={nomeCard} largura={440}>
        <form className="formrot" onSubmit={salvarDias} noValidate>
          <p className="formrot__dica formrot__dica--colada">
            Marque os dias da hospedagem: clique em cada dia, ou clique e arraste para marcar um trecho. Os dias
            não precisam ser seguidos — cada trecho de dias seguidos vira um check abaixo do Hospedagem.
          </p>

          <CalendarioDias
            key={abertura}
            valor={dias}
            aoMudar={mudarDias}
            hoje={hojeISO()}
            rotulo="Dias da hospedagem"
          />

          {/* altura reservada, como no periodo de execucao: o pop-up nao
              se recentra no meio do arraste */}
          <div className="formrot__diasresumo" aria-live="polite">
            <strong data-vazio={dias.length === 0 ? 'sim' : undefined}>
              {dias.length === 0
                ? 'Nenhum dia marcado'
                : `${dias.length} dia${dias.length > 1 ? 's' : ''} · ${gerados.length} check${
                    gerados.length > 1 ? 's' : ''
                  } de hospedagem`}
            </strong>
            <span className="formrot__diasatalhos">
              {dias.length > 0 && (
                <button type="button" className="formrot__diasatalho" onClick={() => mudarDias([])}>
                  Limpar
                </button>
              )}
            </span>
            <span className="formrot__diastexto">{gerados.length > 0 && listaDePeriodos(gerados)}</span>
          </div>

          {erro && (
            <p className="formrot__erro" role="alert">
              {erro}
            </p>
          )}

          <footer className="formobra__acoes periodo__acoes">
            <button
              type="button"
              className="proposta__desmarcar"
              onClick={() => {
                setPasso('pergunta')
                setErro('')
              }}
              disabled={salvando}
            >
              {respondeuSim ? 'Trocar a resposta ou desmarcar' : 'Voltar'}
            </button>
            <Button type="submit" loading={salvando} disabled={dias.length === 0}>
              Salvar dias
            </Button>
          </footer>
        </form>
      </Modal>
    )
  }

  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo={check.titulo} subtitulo={nomeCard} largura={420}>
      <div className="resposta">
        <p className="resposta__pergunta">
          {marcado && semInformacao && resposta === null
            ? 'Concluído sem a resposta. Responda agora:'
            : marcado
              ? `Respondido: ${resposta === false ? 'Não' : 'Sim'}. Quer trocar a resposta?`
              : hospedagem
                ? 'Responda para marcar este check. Com Sim, você escolhe os dias da hospedagem.'
                : 'Responda para marcar este check:'}
        </p>

        <div className="resposta__opcoes">
          <button
            type="button"
            className={`resposta__opcao resposta__opcao--sim ${
              marcado && resposta !== false && !(semInformacao && resposta === null) ? 'is-atual' : ''
            }`.trim()}
            onClick={() => escolher(true)}
          >
            <span className="resposta__glifo" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <path d="m5 12.5 4.5 4.5L19 7" />
              </svg>
            </span>
            Sim
          </button>

          <button
            type="button"
            className={`resposta__opcao resposta__opcao--nao ${marcado && resposta === false ? 'is-atual' : ''}`.trim()}
            onClick={() => escolher(false)}
          >
            <span className="resposta__glifo" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
              </svg>
            </span>
            Não
          </button>
        </div>

        {/* o Nao (e o desmarcar) levam os periodos junto: avisa antes */}
        {hospedagem && periodosAntes > 0 && (
          <p className="resposta__aviso" role="note">
            Responder Não ou desmarcar apaga {periodosAntes > 1 ? `os ${periodosAntes} checks` : 'o check'} da
            hospedagem ({listaDePeriodos(periodos)}).
          </p>
        )}

        {marcado && (
          <button
            type="button"
            className="resposta__desmarcar"
            onClick={() => {
              aoDesmarcar()
              aoFechar()
            }}
          >
            Desmarcar o check
          </button>
        )}
      </div>
    </Modal>
  )
}
