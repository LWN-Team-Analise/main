import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '@/context/AuthContext'
import { SemServidor, enviarGuardada } from '@/services/api'
import { registrarDecisaoSemInternet } from '@/services/atividadesService'
import {
  MUDOU_A_FILA,
  MUDOU_A_REDE,
  conferirFila,
  estaSemRede,
  lerFila,
  marcarRede,
  noApp,
  quantasNaFila,
  tirarDaFila,
} from '@/services/semInternet'
import './AvisoSemInternet.css'

/**
 * O AVISO DO QUE FOI FEITO SEM INTERNET — so no app do celular.
 *
 * Sem internet, o que a pessoa altera em qualquer tela fica guardado no
 * aparelho (services/semInternet.js). Enquanto isso, um selo embaixo diz
 * que ela esta sem internet e quantas alteracoes estao guardadas.
 *
 * Quando a internet volta, este aviso ocupa a tela inteira com a lista e
 * pergunta se manda para o sistema. A resposta pede confirmacao (a dupla
 * checagem) e vai para o historico da pessoa, com a lista: o que foi
 * enviado, o que o sistema recusou, ou que ela decidiu nao enviar.
 */
export default function AvisoSemInternet() {
  return noApp ? <Aviso /> : null
}

/* a internet voltou de verdade? (o Wi-Fi ligado nem sempre tem internet) */
async function temInternet() {
  try {
    const r = await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(6000) })
    return r.ok
  } catch {
    return false
  }
}

const dois = (n) => String(n).padStart(2, '0')
function quando(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)} às ${dois(d.getHours())}:${dois(d.getMinutes())}`
}
const alteracoes = (n) => (n === 1 ? '1 alteração' : `${n} alterações`)

function Aviso() {
  const { user } = useAuth()
  /* da sessao, e nao do aparelho: logo depois de entrar, ela ainda nao foi gravada la */
  const pessoa = user?.id ? String(user.id) : null
  const [semRede, setSemRede] = useState(estaSemRede)
  const [quantas, setQuantas] = useState(quantasNaFila)
  /* null | lista | confirmar-envio | confirmar-descarte | enviando | pronto */
  const [etapa, setEtapa] = useState(null)
  const [itens, setItens] = useState([])
  const [feito, setFeito] = useState(0)
  const [fim, setFim] = useState(null)
  const [erro, setErro] = useState('')
  const olhando = useRef(false)
  const primeiro = useRef(null)

  /* a rede e a fila mudam fora daqui (services/semInternet.js) */
  useEffect(() => {
    const rede = () => setSemRede(estaSemRede())
    const fila = (e) => setQuantas(e.detail?.quantas ?? quantasNaFila())
    const caiu = () => marcarRede(false)
    window.addEventListener(MUDOU_A_REDE, rede)
    window.addEventListener(MUDOU_A_FILA, fila)
    window.addEventListener('offline', caiu)
    return () => {
      window.removeEventListener(MUDOU_A_REDE, rede)
      window.removeEventListener(MUDOU_A_FILA, fila)
      window.removeEventListener('offline', caiu)
    }
  }, [])

  /* entrou na conta (ou trocou de pessoa): a fila e a dela */
  useEffect(() => {
    if (pessoa) conferirFila(pessoa).then(setQuantas)
  }, [pessoa])

  /* com algo guardado: a internet voltou? Se voltou, abre o aviso */
  const olhar = useCallback(async () => {
    if (olhando.current || etapa || !pessoa) return
    olhando.current = true
    try {
      const ok = await temInternet()
      marcarRede(ok)
      if (!ok) return
      const lista = await lerFila(pessoa)
      setQuantas(lista.length)
      if (lista.length) {
        setItens(lista)
        setErro('')
        setEtapa('lista')
      }
    } finally {
      olhando.current = false
    }
  }, [etapa, pessoa])

  useEffect(() => {
    if (!pessoa || (!quantas && !semRede)) return undefined
    olhar()
    const voltou = () => olhar()
    const visivel = () => {
      if (document.visibilityState === 'visible') olhar()
    }
    window.addEventListener('online', voltou)
    document.addEventListener('visibilitychange', visivel)
    const relogio = setInterval(olhar, 20_000)
    return () => {
      window.removeEventListener('online', voltou)
      document.removeEventListener('visibilitychange', visivel)
      clearInterval(relogio)
    }
  }, [pessoa, quantas, semRede, olhar])

  /* o botao principal de cada passo recebe o foco */
  useEffect(() => {
    primeiro.current?.focus()
  }, [etapa])

  const enviar = async () => {
    setEtapa('enviando')
    setErro('')
    setFeito(0)
    const feitos = []
    let parou = ''
    for (const item of itens) {
      try {
        await enviarGuardada(item)
        feitos.push({ item, resultado: 'enviado' })
      } catch (e) {
        if (e instanceof SemServidor) {
          parou = 'A internet caiu no meio do envio. O que faltou continua guardado e o aviso volta quando ela voltar.'
          marcarRede(false)
          break
        }
        if (/sess[aã]o/i.test(e.message)) {
          parou = 'Sua sessão expirou. Entre de novo para enviar o que faltou: continua guardado.'
          break
        }
        /* o sistema recusou (a obra foi concluida, o item nao existe mais...):
           nao adianta tentar de novo, e o motivo fica no historico */
        feitos.push({ item, resultado: 'recusado', motivo: e.message })
      }
      setFeito(feitos.length)
    }
    await tirarDaFila(feitos.map((f) => f.item.id)).catch(() => {})
    if (feitos.length) {
      await registrarDecisaoSemInternet(
        'enviou',
        feitos.map(({ item, resultado, motivo }) => ({ descricao: item.descricao, feitoEm: item.feitoEm, resultado, motivo })),
      ).catch(() => {})
    }
    setFim({
      enviados: feitos.filter((f) => f.resultado === 'enviado').length,
      recusados: feitos.filter((f) => f.resultado === 'recusado'),
      faltou: itens.length - feitos.length,
      parou,
    })
    setEtapa('pronto')
  }

  const descartar = async () => {
    setEtapa('enviando')
    setErro('')
    try {
      await registrarDecisaoSemInternet(
        'nao_enviou',
        itens.map((i) => ({ descricao: i.descricao, feitoEm: i.feitoEm })),
      )
    } catch (e) {
      setErro(e instanceof SemServidor ? 'A internet caiu. Nada foi apagado: tente de novo.' : e.message)
      setEtapa('confirmar-descarte')
      return
    }
    await tirarDaFila(itens.map((i) => i.id)).catch(() => {})
    setFim({ descartados: itens.length })
    setEtapa('pronto')
  }

  /* terminou: a tela inteira volta a ler do sistema */
  const fechar = () => {
    setEtapa(null)
    window.location.reload()
  }

  const selo =
    semRede && !etapa ? (
      <div className="semnet-selo" role="status">
        <span className="semnet-selo__ponto" aria-hidden="true" />
        {quantas > 0 ? `Sem internet · ${alteracoes(quantas)} guardada${quantas === 1 ? '' : 's'}` : 'Sem internet · mostrando o que está no aparelho'}
      </div>
    ) : null

  if (!etapa) return selo ? createPortal(selo, document.body) : null

  const n = itens.length
  return createPortal(
    <div className="semnet" role="dialog" aria-modal="true" aria-labelledby="semnet-titulo">
      <div className="semnet__caixa">
        {etapa === 'lista' && (
          <>
            <h2 id="semnet-titulo">A internet voltou</h2>
            <p className="semnet__texto">
              Você fez <b>{alteracoes(n)}</b> enquanto estava sem internet. Quer enviar para o sistema?
            </p>
            <ol className="semnet__lista">
              {itens.map((i) => (
                <li key={i.id}>
                  <span>{i.descricao}</span>
                  <em>{quando(i.feitoEm)}</em>
                </li>
              ))}
            </ol>
            <div className="semnet__botoes">
              <button ref={primeiro} type="button" className="acao acao--padrao" onClick={() => setEtapa('confirmar-envio')}>
                Enviar para o sistema
              </button>
              <button type="button" className="acao acao--fraca" onClick={() => setEtapa('confirmar-descarte')}>
                Não enviar
              </button>
            </div>
          </>
        )}

        {etapa === 'confirmar-envio' && (
          <>
            <h2 id="semnet-titulo">Confirma o envio?</h2>
            <p className="semnet__texto">
              {n === 1 ? 'A alteração vai' : `As ${n} alterações vão`} para o sistema na ordem em que você fez. O
              envio fica registrado no seu histórico, com a hora de cada uma.
            </p>
            <div className="semnet__botoes">
              <button ref={primeiro} type="button" className="acao acao--padrao" onClick={enviar}>
                Sim, enviar
              </button>
              <button type="button" className="acao acao--fraca" onClick={() => setEtapa('lista')}>
                Voltar
              </button>
            </div>
          </>
        )}

        {etapa === 'confirmar-descarte' && (
          <>
            <h2 id="semnet-titulo">Não enviar nada?</h2>
            <p className="semnet__texto">
              {n === 1 ? 'A alteração será apagada' : `As ${n} alterações serão apagadas`} deste aparelho e{' '}
              <b>não vão para o sistema</b>. Isso não tem volta, e fica registrado no seu histórico.
            </p>
            {erro && (
              <p className="semnet__erro" role="alert">
                {erro}
              </p>
            )}
            <div className="semnet__botoes">
              <button ref={primeiro} type="button" className="acao semnet__perigo" onClick={descartar}>
                Sim, não enviar
              </button>
              <button type="button" className="acao acao--fraca" onClick={() => setEtapa('lista')}>
                Voltar
              </button>
            </div>
          </>
        )}

        {etapa === 'enviando' && (
          <>
            <h2 id="semnet-titulo">Um instante...</h2>
            <p className="semnet__texto" aria-live="polite">
              {feito > 0 ? `${feito} de ${n} enviadas` : 'Falando com o sistema'}
            </p>
          </>
        )}

        {etapa === 'pronto' && fim && (
          <>
            <h2 id="semnet-titulo">
              {fim.descartados ? 'Nada foi enviado' : fim.enviados || fim.recusados.length ? 'Pronto' : 'Não deu para enviar'}
            </h2>
            {fim.descartados ? (
              <p className="semnet__texto">
                {alteracoes(fim.descartados)} {fim.descartados === 1 ? 'foi apagada' : 'foram apagadas'} do aparelho. A
                decisão ficou no seu histórico.
              </p>
            ) : (
              <>
                {(fim.enviados > 0 || !fim.parou) && (
                  <p className="semnet__texto">
                    {fim.enviados === 1 ? '1 alteração enviada' : `${fim.enviados} alterações enviadas`} para o sistema.
                  </p>
                )}
                {fim.recusados.length > 0 && (
                  <div className="semnet__recusadas">
                    <p>O sistema não aceitou {fim.recusados.length === 1 ? 'esta' : 'estas'}:</p>
                    <ul>
                      {fim.recusados.map(({ item, motivo }) => (
                        <li key={item.id}>
                          <span>{item.descricao}</span>
                          <b>{motivo}</b>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {fim.parou && <p className="semnet__erro">{fim.parou}</p>}
              </>
            )}
            <div className="semnet__botoes">
              <button ref={primeiro} type="button" className="acao acao--padrao" onClick={fechar}>
                Fechar e atualizar
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}
