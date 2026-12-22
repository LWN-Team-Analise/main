import { useEffect, useRef, useState } from 'react'
import { Check, Globe, Loader2, Mail, Phone, Search } from 'lucide-react'
import { FaFacebook, FaInstagram, FaLinkedin, FaWhatsapp, FaYoutube } from 'react-icons/fa6'
import LinhaDaJornada from '@/components/LinhaDaJornada/LinhaDaJornada'
import { CONTATOS_DA_LWN, PROCESSO_VALIDO, processoDigitado } from '@/domain/jornada'
import '../pesquisa/pagina.css'
import './Rastreio.css'

const REDES = [
  { nome: 'LinkedIn', url: 'https://www.linkedin.com/company/lwnengenharia/', Icone: FaLinkedin },
  { nome: 'Instagram', url: 'https://www.instagram.com/lwnengenharia/', Icone: FaInstagram },
  { nome: 'Facebook', url: 'https://www.facebook.com/lwnengenharia', Icone: FaFacebook },
  { nome: 'YouTube', url: 'https://www.youtube.com/@LWNEngenharia', Icone: FaYoutube },
]

/* o pedido a API publica (server/routes/rastreio.js), sem sessao */
async function pedir(caminho, corpo) {
  let resposta
  try {
    resposta = await fetch(`/api/rastreio${caminho}`, corpo && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
    })
  } catch {
    throw new Error('Sem conexão. Confira a internet e tente de novo.')
  }
  const dados = await resposta.json().catch(() => ({}))
  if (!resposta.ok) {
    const erro = new Error(dados.erro ?? 'Não foi possível falar com o servidor. Tente de novo.')
    erro.robo = Boolean(dados.robo)
    throw erro
  }
  return dados
}

const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('')

/**
 * O "Nao sou um robo": acha o numero cujo SHA-256 (sal + numero) e o
 * desafio. Leva um ou dois segundos; um robo pagaria isso a cada consulta.
 */
async function resolver({ sal, desafio, maximo }) {
  const codificar = new TextEncoder()
  const LOTE = 400
  for (let inicio = 0; inicio <= maximo; inicio += LOTE) {
    const fim = Math.min(maximo, inicio + LOTE - 1)
    const tentativas = []
    for (let n = inicio; n <= fim; n += 1) tentativas.push(crypto.subtle.digest('SHA-256', codificar.encode(`${sal}${n}`)))
    const hashes = await Promise.all(tentativas)
    const achado = hashes.findIndex((h) => hex(h) === desafio)
    if (achado >= 0) return inicio + achado
  }
  throw new Error('Não foi possível confirmar. Tente de novo.')
}

/* ---------------- o reCAPTCHA do Google ---------------- */

let carregando = null
/** Carrega o script do reCAPTCHA uma vez so e devolve o grecaptcha. */
function carregarRecaptcha() {
  if (window.grecaptcha?.render) return Promise.resolve(window.grecaptcha)
  if (!carregando) {
    carregando = new Promise((pronto, falhou) => {
      window.__rastreioRecaptcha = () => pronto(window.grecaptcha)
      const script = document.createElement('script')
      script.src = 'https://www.google.com/recaptcha/api.js?onload=__rastreioRecaptcha&render=explicit&hl=pt-BR'
      script.async = true
      script.defer = true
      script.onerror = () => {
        carregando = null
        falhou(new Error('Não foi possível carregar o "Não sou um robô". Confira a internet e recarregue a página.'))
      }
      document.head.appendChild(script)
    })
  }
  return carregando
}

/**
 * A caixinha "Nao sou um robo" do Google: quando ele desconfia, abre as
 * imagens para selecionar. `aoMudar(token | null)`; `controle.current.limpar()`
 * desmarca (cada token vale uma consulta so).
 */
function CaixaDoGoogle({ chave, aoMudar, aoFalhar, controle }) {
  const lugar = useRef(null)
  const avisos = useRef({ aoMudar, aoFalhar })
  avisos.current = { aoMudar, aoFalhar }
  useEffect(() => {
    let id = null
    let vivo = true
    carregarRecaptcha()
      .then((g) => {
        if (!vivo || !lugar.current) return
        id = g.render(lugar.current, {
          sitekey: chave,
          callback: (token) => avisos.current.aoMudar(token),
          'expired-callback': () => avisos.current.aoMudar(null),
          'error-callback': () => avisos.current.aoMudar(null),
        })
        controle.current = { limpar: () => g.reset(id) }
      })
      .catch((falha) => avisos.current.aoFalhar(falha.message))
    return () => {
      vivo = false
    }
  }, [chave, controle])
  return <div className="rs__google" ref={lugar} />
}

/**
 * O RASTREIO PUBLICO DA OBRA (/core/rastreio, atualizacao 92).
 *
 * O cliente digita o numero do processo (XXXX-XXXX, que a LWN passa a ele),
 * marca o "Nao sou um robo" e ve a jornada da obra: a etapa, o % e as datas.
 * O "Nao sou um robo" e o reCAPTCHA do Google quando o servidor tem as
 * chaves (GET /api/rastreio/config); sem elas, a confirmacao propria.
 * No rodape, os contatos da LWN para duvidas ou contestacoes.
 */
export default function Rastreio({ inicial = '' }) {
  const [numero, setNumero] = useState(processoDigitado(inicial))
  /* undefined: ainda perguntando; null: a confirmacao propria; texto: a chave do Google */
  const [chaveGoogle, setChaveGoogle] = useState(undefined)
  const google = useRef(null)
  const [prova, setProva] = useState(null)
  const [conferindo, setConferindo] = useState(false)
  const [consultando, setConsultando] = useState(false)
  const [erro, setErro] = useState('')
  const [obra, setObra] = useState(null)
  const resultado = useRef(null)
  const valido = PROCESSO_VALIDO.test(numero)

  useEffect(() => {
    pedir('/config')
      .then((c) => setChaveGoogle(c.recaptcha || null))
      .catch(() => setChaveGoogle(null))
  }, [])

  const marcarRobo = async () => {
    if (prova || conferindo) return
    setErro('')
    setConferindo(true)
    try {
      const desafio = await pedir('/desafio')
      const achado = await resolver(desafio)
      setProva({ sal: desafio.sal, desafio: desafio.desafio, assinatura: desafio.assinatura, numero: achado })
    } catch (falha) {
      setErro(falha.message)
    } finally {
      setConferindo(false)
    }
  }

  const consultar = async (e) => {
    e.preventDefault()
    if (!valido) return setErro('Digite o número do processo completo, no formato XXXX-XXXX.')
    if (!prova) return setErro('Marque o "Não sou um robô" antes de consultar.')
    setErro('')
    setConsultando(true)
    try {
      const r = await pedir('', { numero, prova })
      setObra(r)
      requestAnimationFrame(() => resultado.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    } catch (falha) {
      setErro(falha.message)
    } finally {
      /* a confirmacao vale uma consulta so */
      setProva(null)
      google.current?.limpar()
      setConsultando(false)
    }
    return undefined
  }

  return (
    <div className="rs">
      <header className="rs__topo">
        <img className="rs__logo" src="/assets/LogoLWN.png" alt="LWN Team Análise" />
        <div>
          <h1>Rastreio da obra</h1>
          <p>Acompanhe em que etapa está o serviço contratado com a LWN.</p>
        </div>
      </header>

      <main className="rs__corpo">
        <form className="rs__busca" onSubmit={consultar} noValidate>
          <label className="rs__rotulo" htmlFor="rs-numero">
            Número do processo
          </label>
          <div className="rs__linha">
            <input
              id="rs-numero"
              className="rs__numero"
              type="text"
              inputMode="text"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="XXXX-XXXX"
              maxLength={9}
              value={numero}
              onChange={(e) => {
                setNumero(processoDigitado(e.target.value))
                setErro('')
              }}
            />
            {chaveGoogle === null && (
              <button type="button" className="rs__robo" data-estado={prova ? 'ok' : conferindo ? 'conferindo' : 'vazio'} onClick={marcarRobo} aria-pressed={Boolean(prova)} disabled={consultando}>
                <span className="rs__caixa" aria-hidden="true">
                  {prova ? <Check size={16} strokeWidth={3} /> : conferindo ? <Loader2 size={16} className="rs__gira" /> : null}
                </span>
                <span>{conferindo ? 'Conferindo...' : 'Não sou um robô'}</span>
              </button>
            )}
            <button type="submit" className="rs__consultar" disabled={consultando || conferindo || chaveGoogle === undefined}>
              {consultando ? <Loader2 size={17} className="rs__gira" aria-hidden="true" /> : <Search size={17} aria-hidden="true" />}
              Consultar
            </button>
          </div>
          <p className="rs__dica">O número está no e-mail ou na proposta enviada pela LWN. Tem 8 letras e números, como 7KQ3-M9XP.</p>
          {chaveGoogle && (
            <CaixaDoGoogle
              chave={chaveGoogle}
              controle={google}
              aoMudar={(token) => {
                setProva(token ? { recaptcha: token } : null)
                if (token) setErro('')
              }}
              aoFalhar={setErro}
            />
          )}
          {erro && (
            <p className="rs__erro" role="alert">
              {erro}
            </p>
          )}
        </form>

        {obra && (
          <section className="rs__resultado" ref={resultado} aria-live="polite">
            <header className="rs__obra">
              {obra.logo && <img className="rs__marca" src={obra.logo} alt="" />}
              <div>
                <h2>{obra.cliente}</h2>
                <p>
                  {obra.proposta ? `Proposta ${obra.proposta} · ` : ''}Processo {obra.processo}
                </p>
              </div>
            </header>
            <LinhaDaJornada j={obra} />
          </section>
        )}
      </main>

      <footer className="rs__rodape">
        <h2>Dúvidas ou contestações?</h2>
        <p>Fale com a {CONTATOS_DA_LWN.empresa}. Tenha o número do processo em mãos.</p>
        <ul className="rs__contatos">
          <li>
            <a href={CONTATOS_DA_LWN.whatsapp} target="_blank" rel="noopener noreferrer">
              <FaWhatsapp aria-hidden="true" /> WhatsApp
            </a>
          </li>
          <li>
            <a href={CONTATOS_DA_LWN.telefoneLink}>
              <Phone size={16} aria-hidden="true" /> {CONTATOS_DA_LWN.telefone}
            </a>
          </li>
          <li>
            <a href={`mailto:${CONTATOS_DA_LWN.email}`}>
              <Mail size={16} aria-hidden="true" /> {CONTATOS_DA_LWN.email}
            </a>
          </li>
          <li>
            <a href={CONTATOS_DA_LWN.site} target="_blank" rel="noopener noreferrer">
              <Globe size={16} aria-hidden="true" /> lwnengenharia.com.br
            </a>
          </li>
        </ul>
        <ul className="rs__redes" aria-label="Redes sociais da LWN">
          {REDES.map(({ nome, url, Icone }) => (
            <li key={nome}>
              <a href={url} target="_blank" rel="noopener noreferrer" aria-label={nome} title={nome}>
                <Icone aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
        <small>© {new Date().getFullYear()} {CONTATOS_DA_LWN.empresa}</small>
      </footer>
    </div>
  )
}
