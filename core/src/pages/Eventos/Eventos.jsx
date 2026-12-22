import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ImagePlus,
  Images,
  MapPin,
  Mic,
  Pencil,
  Plus,
  Ticket,
  Users,
  X,
} from 'lucide-react'
import {
  FaDeezer,
  FaFacebook,
  FaGlobe,
  FaInstagram,
  FaLinkedin,
  FaPinterest,
  FaPodcast,
  FaSpotify,
  FaThreads,
  FaTiktok,
  FaWhatsapp,
  FaXTwitter,
  FaYoutube,
} from 'react-icons/fa6'
import AppShell from '@/components/AppShell/AppShell'
import { useAcoesDoMais } from '@/components/AppShell/acoesDoMais'
import { pedirNovidades } from '@/components/AppShell/novidades'
import Modal from '@/components/Modal/Modal'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import { CampoArea, CampoPastilhas, CampoSelecao, CampoTexto } from '@/components/Campo/Campo'
import { CampoData, CampoHora } from '@/components/CampoData/CampoData'
import { useDados } from '@/context/DadosContext'
import { filiaisDaLWN } from '@/domain/clientes'
import {
  FILTROS_DE_EVENTO,
  MAXIMO_DE_FOTOS,
  MAXIMO_DE_LINKS,
  REDES,
  ROTULO_DA_REDE,
  ROTULO_DO_TIPO,
  TIPOS_DE_EVENTO,
  enderecoDaFilial,
  jaPassou,
  linkValido,
  redeDoLink,
  textoDoLocal,
} from '@/domain/eventos'
import {
  alterarEvento,
  buscarCapaDoLink,
  carregarEventos,
  criarEvento,
  enviarFotoDoEvento,
  excluirEvento,
  marcarEventosVistos,
} from '@/services/eventosService'
import { dataBR, hojeISO } from '@/utils/formato'
import { prepararIlustracao } from '@/utils/imagem'
import './Eventos.css'

/* ============================================================
   EVENTOS E LWN CAST (Excelência > Comunicação e Marketing,
   atualizacao 87)

   Os cards dos eventos internos, dos externos e dos episodios do LWN Cast,
   os proximos primeiro (do mais perto ao mais longe) e depois os que ja
   passaram. O card abre o evento inteiro: o banner, o local, a descricao,
   os links (cada um com o icone da rede) e as fotos, que se veem grandes.

   Com `editar_eventos`, a pessoa lanca, edita e exclui. Entrar aqui apaga
   o numero vermelho da aba no menu (server/eventosNoMenu.js).
   ============================================================ */

/* o icone de cada rede (as redes estao em domain/eventos.js) */
const ICONE_DA_REDE = {
  instagram: FaInstagram,
  youtube: FaYoutube,
  spotify: FaSpotify,
  linkedin: FaLinkedin,
  facebook: FaFacebook,
  tiktok: FaTiktok,
  pinterest: FaPinterest,
  x: FaXTwitter,
  threads: FaThreads,
  whatsapp: FaWhatsapp,
  apple_podcasts: FaPodcast,
  deezer: FaDeezer,
  site: FaGlobe,
}

function IconeDaRede({ rede, tamanho = 16 }) {
  const Desenho = ICONE_DA_REDE[rede] ?? FaGlobe
  return <Desenho size={tamanho} aria-hidden="true" />
}

const ICONE_DO_TIPO = { interno: Users, externo: Ticket, cast: Mic }

function SeloDoTipo({ tipo }) {
  const Desenho = ICONE_DO_TIPO[tipo] ?? CalendarDays
  return (
    <span className="evtipo" data-tipo={tipo}>
      <Desenho size={13} strokeWidth={2.2} aria-hidden="true" />
      {ROTULO_DO_TIPO[tipo] ?? 'Evento'}
    </span>
  )
}

/** '2027-01-15' + '19:00' -> 'Sex, 15/01/2027 · 19:00' (hoje e amanha pelo nome). */
function quando(evento, hoje) {
  if (!evento?.data) return ''
  const amanha = (() => {
    const d = new Date(`${hoje}T12:00:00`)
    d.setDate(d.getDate() + 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  })()
  let dia
  if (evento.data === hoje) dia = 'Hoje'
  else if (evento.data === amanha) dia = 'Amanhã'
  else {
    const semana = new Date(`${evento.data}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')
    dia = `${semana.charAt(0).toUpperCase()}${semana.slice(1)}, ${dataBR(evento.data)}`
  }
  return evento.hora ? `${dia} · ${evento.hora}` : dia
}

/**
 * A capa do card: o banner; sem ele, a primeira foto; sem nenhuma, o fundo
 * do tipo com o icone. 16:9, como a do treinamento.
 */
function Capa({ evento, imagem }) {
  const [falhou, setFalhou] = useState(false)
  const src = imagem !== undefined ? imagem : evento.banner || evento.fotos?.[0]?.url || null
  useEffect(() => setFalhou(false), [src])
  const Desenho = ICONE_DO_TIPO[evento.tipo] ?? CalendarDays
  return (
    <span className="evcapa" data-tipo={evento.tipo} aria-hidden="true">
      {src && !falhou ? (
        <img src={src} alt="" loading="lazy" onError={() => setFalhou(true)} />
      ) : (
        <span className="evcapa__vazia">
          <Desenho size={34} strokeWidth={1.6} />
        </span>
      )}
    </span>
  )
}

/** Os links como icones redondos (o card) ou como botoes com o nome da rede (o evento aberto). */
function Links({ links, grandes = false }) {
  if (!links?.length) return null
  return (
    <ul className={grandes ? 'evlinks' : 'evredes'}>
      {links.map((link, i) => (
        <li key={`${link.url}-${i}`}>
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className={grandes ? 'evlink' : 'evrede'}
            data-rede={link.rede}
            title={grandes ? link.url : ROTULO_DA_REDE[link.rede] ?? 'Link'}
            aria-label={grandes ? undefined : `${ROTULO_DA_REDE[link.rede] ?? 'Link'} (abre em outra aba)`}
          >
            <IconeDaRede rede={link.rede} tamanho={grandes ? 17 : 15} />
            {grandes && (
              <>
                <span>{ROTULO_DA_REDE[link.rede] ?? 'Link'}</span>
                <ExternalLink size={13} aria-hidden="true" />
              </>
            )}
          </a>
        </li>
      ))}
    </ul>
  )
}

export default function Eventos() {
  const { pode } = useDados()
  const podeEditar = pode('editar_eventos')
  const [lista, setLista] = useState(null)
  const [erro, setErro] = useState('')
  const [filtro, setFiltro] = useState('todos')
  /* por data: 'novos' (o padrao) ou 'antigos' primeiro */
  const [ordem, setOrdem] = useState('novos')
  /* o evento aberto (o id: segue a lista quando ela recarrega) e o editado */
  const [aberto, setAberto] = useState(null)
  const [editando, setEditando] = useState(null)
  const hoje = hojeISO()

  const ler = useCallback(async () => {
    try {
      setLista(await carregarEventos())
      setErro('')
    } catch (e) {
      setErro(e.message)
      setLista((atual) => atual ?? [])
    }
  }, [])

  /* abrir a tela e "ja vi": o numero vermelho da aba apaga na hora */
  useEffect(() => {
    ler()
    marcarEventosVistos()
      .then(() => pedirNovidades())
      .catch(() => {})
  }, [ler])

  useAcoesDoMais([podeEditar && lista !== null && { id: 'evento', rotulo: 'Novo evento', aoClicar: () => setEditando({}) }])

  const visiveis = useMemo(
    () => (lista ?? []).filter((e) => filtro === 'todos' || e.tipo === filtro),
    [lista, filtro],
  )
  /* pela data do evento, do mais novo ao mais antigo (ou o contrario): a
     ordem de cadastro nao conta, um evento antigo lancado hoje vai para o
     lugar da data dele. Sem data, no fim */
  const ordenados = useMemo(() => {
    const quando = (e) => `${e.data || ''}T${e.hora || ''}`
    return [...visiveis].sort((a, b) => {
      if (!a.data !== !b.data) return a.data ? -1 : 1
      const comparado = quando(a).localeCompare(quando(b))
      return ordem === 'novos' ? -comparado : comparado
    })
  }, [visiveis, ordem])
  const proximos = ordenados.filter((e) => !jaPassou(e, hoje))
  const passados = ordenados.filter((e) => jaPassou(e, hoje))
  const quantos = useMemo(() => {
    const conta = { todos: (lista ?? []).length }
    ;(lista ?? []).forEach((e) => {
      conta[e.tipo] = (conta[e.tipo] ?? 0) + 1
    })
    return conta
  }, [lista])

  const eventoAberto = aberto ? (lista ?? []).find((e) => e.id === aberto) ?? null : null

  const editar = (evento) => {
    setAberto(null)
    setEditando(evento)
  }

  return (
    <AppShell>
      <section className="ev">
        <header className="ev__topo">
          <h1 className="tela__titulo">Eventos e LWN Cast</h1>
          {podeEditar && (
            <button type="button" className="acao acao--padrao ev__novo" onClick={() => setEditando({})}>
              <Plus size={15} aria-hidden="true" /> Novo evento
            </button>
          )}
        </header>

        {(lista?.length ?? 0) > 0 && (
          <div className="ev__barra">
          <nav className="ev__filtros" aria-label="Tipo de evento">
            {FILTROS_DE_EVENTO.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`chip ${filtro === f.id ? 'is-atual' : ''}`.trim()}
                aria-pressed={filtro === f.id}
                onClick={() => setFiltro(f.id)}
              >
                {f.rotulo}
                <span className="ev__conta">{quantos[f.id] ?? 0}</span>
              </button>
            ))}
          </nav>
          <button
            type="button"
            className="chip ev__ordem"
            onClick={() => setOrdem((atual) => (atual === 'novos' ? 'antigos' : 'novos'))}
            title="Trocar a ordem por data"
            aria-label={`Ordem por data: ${ordem === 'novos' ? 'mais novos primeiro' : 'mais antigos primeiro'}. Trocar`}
          >
            {ordem === 'novos' ? <ArrowDownWideNarrow size={14} aria-hidden="true" /> : <ArrowUpNarrowWide size={14} aria-hidden="true" />}
            {ordem === 'novos' ? 'Mais novos primeiro' : 'Mais antigos primeiro'}
          </button>
          </div>
        )}

        {erro && <p className="ev__erro">{erro}</p>}
        {lista === null && <p className="ev__vazio">Carregando...</p>}
        {lista !== null && lista.length === 0 && !erro && (
          <p className="ev__vazio">
            Nenhum evento lançado ainda.
            {podeEditar ? ' Use “Novo evento” para lançar o primeiro.' : ''}
          </p>
        )}
        {lista !== null && lista.length > 0 && visiveis.length === 0 && (
          <p className="ev__vazio">Nenhum {ROTULO_DO_TIPO[filtro] ?? 'evento'} por aqui.</p>
        )}

        {/* mais antigos primeiro: os que ja passaram vem antes dos proximos */}
        {(ordem === 'novos'
          ? [['Próximos', proximos], ['Anteriores', passados]]
          : [['Anteriores', passados], ['Próximos', proximos]]
        )
          .filter(([, eventos]) => eventos.length > 0)
          .map(([titulo, eventos]) => (
            <div key={titulo} className="ev__grupo">
              <h2 className="ev__secao">
                {titulo} ({eventos.length})
              </h2>
              <ul className="evgrade">
                {eventos.map((e) => (
                  <CardEvento
                    key={e.id}
                    evento={e}
                    hoje={hoje}
                    aoAbrir={() => setAberto(e.id)}
                    aoEditar={podeEditar ? () => editar(e) : null}
                  />
                ))}
              </ul>
            </div>
          ))}
      </section>

      <ModalDoEvento
        evento={eventoAberto}
        hoje={hoje}
        aoFechar={() => setAberto(null)}
        aoEditar={podeEditar && eventoAberto ? () => editar(eventoAberto) : null}
      />
      <ModalEvento evento={editando} aoFechar={() => setEditando(null)} aoSalvar={ler} />
    </AppShell>
  )
}

/* ------------------------------------------------------------
   O card
   ------------------------------------------------------------ */

function CardEvento({ evento: e, hoje, aoAbrir, aoEditar }) {
  const onde = textoDoLocal(e)
  return (
    <li>
      <article className="evcard" data-passou={jaPassou(e, hoje) || undefined}>
        <button type="button" className="evcard__abrir" onClick={aoAbrir}>
          <span className="evcard__capa">
            <Capa evento={e} />
            <SeloDoTipo tipo={e.tipo} />
            {e.fotos.length > 0 && (
              <span className="evcard__fotos" title={`${e.fotos.length} foto${e.fotos.length === 1 ? '' : 's'}`}>
                <Images size={13} aria-hidden="true" /> {e.fotos.length}
              </span>
            )}
          </span>
          <strong className="evcard__titulo">{e.titulo}</strong>
          <span className="evcard__linha">
            <CalendarDays size={14} aria-hidden="true" />
            {quando(e, hoje)}
          </span>
          {onde && (
            <span className="evcard__linha">
              <MapPin size={14} aria-hidden="true" />
              <span className="evcard__onde">{onde}</span>
            </span>
          )}
          {e.descricao && <span className="evcard__desc">{e.descricao}</span>}
        </button>
        {(e.links.length > 0 || aoEditar) && (
          <div className="evcard__base">
            <Links links={e.links} />
            {aoEditar && (
              <button type="button" className="evcard__editar" onClick={aoEditar} title="Editar evento" aria-label={`Editar ${e.titulo}`}>
                <Pencil size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </article>
    </li>
  )
}

/* ------------------------------------------------------------
   O evento aberto, com as fotos
   ------------------------------------------------------------ */

/**
 * Aberto, o evento usa duas colunas: o texto (descricao e fotos) a
 * esquerda e, a direita, o banner, a data, o local e os links, parados
 * no alto enquanto o texto rola: os links ficam a vista sem descer a tela.
 */
function ModalDoEvento({ evento: e, hoje, aoFechar, aoEditar }) {
  const [vendo, setVendo] = useState(null)
  useEffect(() => setVendo(null), [e?.id])
  if (!e) return null
  const endereco = e.local?.tipo === 'filial' ? enderecoDaFilial(e.local) : ''
  /* sem descricao nem fotos, nao ha o que por na coluna do texto */
  const temTexto = Boolean(e.descricao) || e.fotos.length > 0

  return (
    <>
      <Modal
        aberto
        aoFechar={aoFechar}
        titulo={e.titulo}
        subtitulo={ROTULO_DO_TIPO[e.tipo]}
        largura={temTexto ? 1240 : 720}
        acoes={
          aoEditar ? (
            <Button variant="ghost" onClick={aoEditar}>
              <Pencil size={15} aria-hidden="true" /> Editar
            </Button>
          ) : null
        }
      >
        <div className={`evver ${temTexto ? 'evver--duas' : ''}`.trim()}>
          <aside className="evver__lado">
            {e.banner && (
              <div className="evver__banner">
                <img src={e.banner} alt={`Banner de ${e.titulo}`} />
              </div>
            )}
            <div className="evver__meta">
              <SeloDoTipo tipo={e.tipo} />
              <span className="evver__item">
                <CalendarDays size={16} aria-hidden="true" />
                {quando(e, hoje)}
              </span>
              <span className="evver__item">
                <MapPin size={16} aria-hidden="true" />
                <span>
                  {textoDoLocal(e)}
                  {endereco && <em className="evver__endereco">{endereco}</em>}
                </span>
              </span>
            </div>
            {e.links.length > 0 && (
              <section className="evver__parte">
                <h3 className="evver__titulo">Links</h3>
                <Links links={e.links} grandes />
              </section>
            )}
            {!e.banner && !temTexto && e.links.length === 0 && (
              <p className="ev__nota">Este evento ainda não tem banner, descrição, links nem fotos.</p>
            )}
            {!temTexto && e.criadoPorNome && <p className="ev__nota">Lançado por {e.criadoPorNome}.</p>}
          </aside>
          {temTexto && (
            <div className="evver__texto">
              {e.descricao && (
                <p className="evver__descricao">
                  <TextoComLinks texto={e.descricao} />
                </p>
              )}
              {e.fotos.length > 0 && (
                <section className="evver__parte">
                  <h3 className="evver__titulo">Fotos ({e.fotos.length})</h3>
                  <ul className="evver__fotos">
                    {e.fotos.map((f, i) => (
                      <li key={f.id}>
                        <button type="button" onClick={() => setVendo(i)} aria-label={`Ver a foto ${i + 1} de ${e.fotos.length}`}>
                          <img src={f.url} alt="" loading="lazy" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {e.criadoPorNome && <p className="ev__nota">Lançado por {e.criadoPorNome}.</p>}
            </div>
          )}
        </div>
      </Modal>
      <VerFoto fotos={e.fotos} indice={vendo} aoMudar={setVendo} titulo={e.titulo} />
    </>
  )
}

/* um endereco no meio do texto: com http(s):// ou comecando por www. */
const LINK_NO_TEXTO = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi
/* a pontuacao colada no fim ("acesse o site.") nao faz parte do link */
const PONTA_SOLTA = /[.,;:!?'")\]}]+$/

/** "https://www.instagram.com/lwn/" -> "instagram.com/lwn" (o endereco inteiro fica no title). */
const enderecoCurto = (url) => url.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '')

/**
 * O texto da descricao com os enderecos clicaveis (abrem em outra aba).
 * O link de uma rede (Instagram, LinkedIn, YouTube...) leva o icone dela
 * a esquerda, na cor da rede; site comum fica so o link.
 */
function TextoComLinks({ texto }) {
  const partes = []
  let ultimo = 0
  for (const achado of texto.matchAll(LINK_NO_TEXTO)) {
    let bruto = achado[0]
    const sobra = bruto.match(PONTA_SOLTA)?.[0] ?? ''
    /* o ")" de fecho so sai quando nao ha "(" aberto dentro do link (wikipedia/X_(Y)) */
    if (sobra) {
      let corte = sobra.length
      if (sobra.startsWith(')') && (bruto.match(/\(/g)?.length ?? 0) >= (bruto.match(/\)/g)?.length ?? 0)) corte = 0
      bruto = corte ? bruto.slice(0, -corte) : bruto
    }
    if (!bruto) continue
    const url = /^https?:\/\//i.test(bruto) ? bruto : `https://${bruto}`
    if (!linkValido(url)) continue
    if (achado.index > ultimo) partes.push(texto.slice(ultimo, achado.index))
    const rede = redeDoLink(url)
    const daRede = rede && rede !== 'site'
    partes.push(
      <a
        key={achado.index}
        className={`evtexto__link ${daRede ? 'evtexto__link--rede' : ''}`.trim()}
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        title={url}
        data-rede={daRede ? rede : undefined}
      >
        {daRede && <IconeDaRede rede={rede} tamanho={13} />}
        {enderecoCurto(bruto)}
      </a>,
    )
    ultimo = achado.index + bruto.length
  }
  if (ultimo < texto.length) partes.push(texto.slice(ultimo))
  return partes
}

/** A foto grande, com as setas (e as do teclado) para a anterior e a proxima. */
function VerFoto({ fotos, indice, aoMudar, titulo }) {
  const total = fotos.length
  const aberto = indice !== null && indice >= 0 && indice < total
  useEffect(() => {
    if (!aberto) return undefined
    const teclar = (evento) => {
      if (evento.key === 'ArrowRight') aoMudar((indice + 1) % total)
      if (evento.key === 'ArrowLeft') aoMudar((indice - 1 + total) % total)
    }
    document.addEventListener('keydown', teclar)
    return () => document.removeEventListener('keydown', teclar)
  }, [aberto, indice, total, aoMudar])
  if (!aberto) return null
  const foto = fotos[indice]
  return (
    <Modal aberto nivel={1} aoFechar={() => aoMudar(null)} titulo={titulo} subtitulo={`Foto ${indice + 1} de ${total}`} largura={1200}>
      <div className="evfoto">
        <img src={foto.url} alt={`Foto ${indice + 1} de ${total}`} />
        {total > 1 && (
          <>
            <button type="button" className="evfoto__seta evfoto__seta--antes" onClick={() => aoMudar((indice - 1 + total) % total)} aria-label="Foto anterior">
              <ChevronLeft size={22} aria-hidden="true" />
            </button>
            <button type="button" className="evfoto__seta evfoto__seta--depois" onClick={() => aoMudar((indice + 1) % total)} aria-label="Próxima foto">
              <ChevronRight size={22} aria-hidden="true" />
            </button>
          </>
        )}
      </div>
      <a className="evfoto__original" href={foto.url} target="_blank" rel="noopener noreferrer">
        Abrir em tamanho real <ExternalLink size={13} aria-hidden="true" />
      </a>
    </Modal>
  )
}

/* ------------------------------------------------------------
   Lançar e editar
   ------------------------------------------------------------ */

/* sem local = online (22/12: "Sem local" virou "Online", "Filial da LWN" virou "LWN") */
const LOCAIS = [
  { valor: '', rotulo: 'Online' },
  { valor: 'filial', rotulo: 'LWN' },
  { valor: 'endereco', rotulo: 'Outro endereço' },
]

const TIPOS = TIPOS_DE_EVENTO.map((t) => ({ valor: t.id, rotulo: t.rotulo }))

const VAZIO = {
  tipo: 'interno',
  titulo: '',
  descricao: '',
  data: '',
  hora: '',
  localTipo: '',
  filialId: '',
  endereco: '',
  links: [],
}

let proximaChave = 1
const novaChave = () => `k${proximaChave++}`
/* a caixa do link ja vem aberta: sempre ha uma linha, mesmo sem link nenhum */
const linhaDeLink = (chave = novaChave()) => ({ chave, rede: '', url: '' })

/** As imagens de um arrasto ou de um Ctrl+V. */
const imagensDe = (lista) => [...(lista ?? [])].filter((f) => f.type?.startsWith('image/'))

function ModalEvento({ evento, aoFechar, aoSalvar }) {
  const { clientes } = useDados()
  const [form, setForm] = useState(VAZIO)
  /* o id do evento ja gravado: o de quem se edita, ou o recem-criado (se
     uma foto falhar, o Salvar seguinte edita em vez de criar outro) */
  const [id, setId] = useState(null)
  /* o banner: undefined = o de agora fica; '' = tirar; data URL = o novo */
  const [novoBanner, setNovoBanner] = useState(undefined)
  /* as fotos na ordem da tela: { chave, id, url } (gravada) ou { chave, imagem } (nova) */
  const [fotos, setFotos] = useState([])
  const [tirar, setTirar] = useState([])
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [andamento, setAndamento] = useState('')
  const [apagando, setApagando] = useState(false)
  /* a capa de cada link (url -> { estado: 'lendo' | 'pronta' | 'sem', imagem }):
     busca uma vez por endereco, e vale para os outros eventos tambem */
  const [capas, setCapas] = useState({})
  const pedidas = useRef(new Set())
  /* de onde veio o banner: a url do link cuja capa ele copia, 'arquivo' ou null */
  const [origemDoBanner, setOrigemDoBanner] = useState(null)
  /* a pessoa mexeu no banner (escolheu, colou, tirou ou escolheu a capa de
     um link): ele para de seguir o primeiro link sozinho */
  const [bannerNaMao, setBannerNaMao] = useState(false)

  useEffect(() => {
    if (!evento) return
    setForm(
      evento.id
        ? {
            tipo: evento.tipo,
            titulo: evento.titulo,
            descricao: evento.descricao ?? '',
            data: evento.data ?? '',
            hora: evento.hora ?? '',
            localTipo: evento.local?.tipo ?? '',
            filialId: evento.local?.filialId ?? '',
            endereco: evento.local?.tipo === 'endereco' ? evento.local.endereco : '',
            links: evento.links?.length ? evento.links.map((l) => ({ ...l, chave: novaChave() })) : [linhaDeLink()],
          }
        : { ...VAZIO, links: [linhaDeLink()] },
    )
    setId(evento.id ?? null)
    setNovoBanner(undefined)
    setOrigemDoBanner(null)
    setBannerNaMao(Boolean(evento.banner))
    setFotos((evento.fotos ?? []).map((f) => ({ ...f, chave: f.id })))
    setTirar([])
    setErro('')
    setAndamento('')
  }, [evento])

  /* os links com rede e endereco: os que tem capa para buscar */
  const linksComCapa = useMemo(() => {
    const vistos = new Set()
    return (form.links ?? [])
      .map((l) => ({ chave: l.chave, rede: l.rede, url: l.url.trim() }))
      .filter((l) => l.rede && linkValido(l.url) && !vistos.has(l.url) && vistos.add(l.url))
  }, [form.links])
  const enderecos = linksComCapa.map((l) => l.url).join('\n')

  /* busca a capa de cada link novo, um pouco depois de parar de digitar */
  useEffect(() => {
    if (!enderecos) return undefined
    const espera = setTimeout(() => {
      for (const url of enderecos.split('\n')) {
        if (pedidas.current.has(url)) continue
        pedidas.current.add(url)
        setCapas((atual) => ({ ...atual, [url]: { estado: 'lendo' } }))
        buscarCapaDoLink(url)
          .then((imagem) => preparar(new File([imagem], 'capa', { type: imagem.type })))
          .then((imagem) => setCapas((atual) => ({ ...atual, [url]: { estado: 'pronta', imagem } })))
          .catch(() => setCapas((atual) => ({ ...atual, [url]: { estado: 'sem' } })))
      }
    }, 700)
    return () => clearTimeout(espera)
  }, [enderecos])

  /* sem escolha da pessoa, o banner e a capa do primeiro link que tem uma */
  useEffect(() => {
    if (!evento || bannerNaMao) return
    const primeiro = linksComCapa.find((l) => capas[l.url]?.estado === 'pronta')
    if (primeiro) {
      if (origemDoBanner !== primeiro.url) {
        setNovoBanner(capas[primeiro.url].imagem)
        setOrigemDoBanner(primeiro.url)
      }
    } else if (origemDoBanner) {
      setNovoBanner(undefined)
      setOrigemDoBanner(null)
    }
  }, [evento, bannerNaMao, linksComCapa, capas, origemDoBanner])

  /* as filiais de Clientes; a escolhida que saiu de la continua na lista */
  const filiais = useMemo(() => {
    const opcoes = filiaisDaLWN(clientes).map((c) => ({ valor: String(c.id), rotulo: c.nome }))
    const atual = evento?.local?.tipo === 'filial' ? evento.local : null
    if (atual?.filialId && !opcoes.some((o) => o.valor === atual.filialId)) {
      opcoes.push({ valor: atual.filialId, rotulo: atual.nome || 'Filial escolhida' })
    }
    return opcoes
  }, [clientes, evento])

  if (!evento) return null
  const editando = Boolean(id)
  const banner = novoBanner === undefined ? (evento.banner ?? null) : novoBanner || null

  const mudar = (campo, valor) => {
    setForm((atual) => ({ ...atual, [campo]: valor }))
    setErro('')
  }

  /* o banner escolhido pela pessoa: um arquivo, a capa de um link ou nenhum */
  const escolherBanner = (imagem) => {
    setBannerNaMao(true)
    setOrigemDoBanner('arquivo')
    setNovoBanner(imagem)
  }
  const usarCapa = (url) => {
    if (capas[url]?.estado !== 'pronta') return
    setBannerNaMao(true)
    setOrigemDoBanner(url)
    setNovoBanner(capas[url].imagem)
  }
  const tirarBanner = () => {
    setBannerNaMao(true)
    setOrigemDoBanner(null)
    setNovoBanner('')
  }

  const salvar = async () => {
    if (!form.titulo.trim()) return setErro('Dê um título ao evento.')
    if (!form.data) return setErro('Escolha a data do evento.')
    const ruim = form.links.find((l) => l.url.trim() && !linkValido(l.url))
    if (ruim) return setErro(`O link "${ruim.url.trim().slice(0, 60)}" precisa começar com https://`)
    setSalvando(true)
    setErro('')
    const campos = {
      tipo: form.tipo,
      titulo: form.titulo,
      descricao: form.descricao,
      data: form.data,
      hora: form.hora || null,
      local:
        form.localTipo === 'filial'
          ? { tipo: 'filial', filialId: form.filialId }
          : form.localTipo === 'endereco'
            ? { tipo: 'endereco', endereco: form.endereco }
            : null,
      links: form.links
        .filter((l) => l.url.trim())
        .map((l) => ({ rede: l.rede || 'site', url: l.url.trim() })),
      /* o banner so vai quando mudou */
      ...(novoBanner !== undefined ? { banner: novoBanner || null } : {}),
    }
    let alvo = id
    try {
      if (alvo) await alterarEvento(alvo, { ...campos, ...(tirar.length ? { tirarFotos: tirar } : {}) })
      else {
        alvo = (await criarEvento(campos)).id
        setId(alvo)
      }
      setNovoBanner(undefined)
      setTirar([])
      /* as fotos novas, uma por vez: o album inteiro nao cabe num pedido so */
      const novas = fotos.filter((f) => f.imagem)
      for (let i = 0; i < novas.length; i += 1) {
        setAndamento(`Enviando as fotos: ${i + 1} de ${novas.length}...`)
        const gravada = await enviarFotoDoEvento(alvo, novas[i].imagem)
        setFotos((atual) => atual.map((f) => (f.chave === novas[i].chave ? { ...gravada, chave: f.chave } : f)))
      }
      await aoSalvar()
      aoFechar()
    } catch (e) {
      setErro(alvo && !id ? `O evento foi salvo, mas faltou terminar: ${e.message}` : e.message)
      await aoSalvar()
    } finally {
      setSalvando(false)
      setAndamento('')
    }
  }

  const apagar = async () => {
    await excluirEvento(id)
    await aoSalvar()
    aoFechar()
  }

  return (
    <>
      <Modal aberto aoFechar={aoFechar} titulo={editando ? 'Editar evento' : 'Novo evento'} largura={960}>
        <ColarImagem banner={banner} aoBanner={escolherBanner} aoFotos={(lista) => setFotos((atual) => [...atual, ...lista])} />
        <div className="evform">
          <CampoPastilhas rotulo="Tipo" valor={form.tipo} aoMudar={(v) => mudar('tipo', v)} opcoes={TIPOS} largo />
          <CampoTexto rotulo="Título" value={form.titulo} onChange={(e) => mudar('titulo', e.target.value)} maxLength={150} largo />
          <div className="evform__linha">
            <CampoData rotulo="Data" valor={form.data} aoMudar={(v) => mudar('data', v ?? '')} />
            <div className="evform__hora">
              <CampoHora rotulo="Hora (opcional)" valor={form.hora} aoMudar={(v) => mudar('hora', v ?? '')} vazio="Sem hora" />
              {form.hora && (
                <button type="button" className="evform__limpar" onClick={() => mudar('hora', '')}>
                  Tirar hora
                </button>
              )}
            </div>
            <div className="evform__local">
              <CampoPastilhas rotulo="Local" valor={form.localTipo} aoMudar={(v) => mudar('localTipo', v)} opcoes={LOCAIS} />
            </div>
          </div>
          {form.localTipo === 'filial' && (
            <CampoSelecao
              largo
              rotulo="Unidade da LWN"
              vazio="Escolha a unidade"
              opcoes={filiais}
              value={form.filialId}
              onChange={(e) => mudar('filialId', e.target.value)}
              dica={filiais.length ? undefined : 'Cadastre as filiais (LWN Santana, LWN Anápolis...) em Clientes.'}
            />
          )}
          {form.localTipo === 'endereco' && (
            <CampoTexto
              rotulo="Endereço"
              value={form.endereco}
              onChange={(e) => mudar('endereco', e.target.value)}
              maxLength={300}
              placeholder="Rua, número, bairro, cidade"
              largo
            />
          )}
          <div className="evform__midia">
            <CampoBanner
              evento={evento}
              tipo={form.tipo}
              banner={banner}
              capas={linksComCapa.map((l) => ({ ...l, ...(capas[l.url] ?? { estado: 'lendo' }) }))}
              origem={origemDoBanner}
              aoEscolher={escolherBanner}
              aoUsarCapa={usarCapa}
              aoTirar={tirarBanner}
            />
            <CampoFotos
              fotos={fotos}
              aoAcrescentar={(lista) => setFotos((atual) => [...atual, ...lista])}
              aoTirar={(foto) => {
                setFotos((atual) => atual.filter((f) => f.chave !== foto.chave))
                if (foto.id) setTirar((atual) => [...atual, foto.id])
              }}
            />
          </div>
          <CampoLinks links={form.links} aoMudar={(links) => mudar('links', links)} />
          <CampoArea
            rotulo="Descrição"
            value={form.descricao}
            onChange={(e) => mudar('descricao', e.target.value)}
            maxLength={4000}
            linhas={3}
            largo
          />

          {erro && <p className="ev__erro">{erro}</p>}
          {andamento && <p className="ev__nota">{andamento}</p>}
          <footer className="evform__acoes">
            {editando && (
              <Button variant="ghost" onClick={() => setApagando(true)} disabled={salvando}>
                Excluir
              </Button>
            )}
            <span className="evform__espaco" />
            <Button variant="ghost" onClick={aoFechar}>
              Cancelar
            </Button>
            <Button onClick={salvar} loading={salvando}>
              Salvar
            </Button>
          </footer>
        </div>
      </Modal>
      <Confirma
        aberto={apagando}
        nivel={1}
        titulo="Excluir este evento?"
        mensagem="O evento, o banner e as fotos saem, e não dá para desfazer."
        rotuloConfirmar="Excluir"
        aoConfirmar={apagar}
        aoFechar={() => setApagando(false)}
      />
    </>
  )
}

/* uma imagem pronta para subir: ate 1600 px, sem recortar */
const preparar = (arquivo) => prepararIlustracao(arquivo, { lado: 1600 })

/**
 * O Ctrl+V de uma imagem com o formulario aberto: vira o banner quando
 * ainda nao ha banner, e foto quando ja ha (ou quando vem mais de uma).
 * Colar texto nos campos continua normal.
 */
function ColarImagem({ banner, aoBanner, aoFotos }) {
  const atual = useRef({ banner, aoBanner, aoFotos })
  useEffect(() => {
    atual.current = { banner, aoBanner, aoFotos }
  })
  useEffect(() => {
    const colar = async (evento) => {
      const imagens = imagensDe(evento.clipboardData?.files)
      if (imagens.length === 0) return
      evento.preventDefault()
      const { banner: tem, aoBanner: paraBanner, aoFotos: paraFotos } = atual.current
      try {
        if (!tem && imagens.length === 1) paraBanner(await preparar(imagens[0]))
        else paraFotos(await Promise.all(imagens.map(async (f) => ({ chave: novaChave(), imagem: await preparar(f) }))))
      } catch {
        /* imagem que nao se le: o campo de cada uma avisa quando escolhida pelo botao */
      }
    }
    document.addEventListener('paste', colar)
    return () => document.removeEventListener('paste', colar)
  }, [])
  return null
}

/** Arrastar arquivos para cima de uma area: { arrastando, props }. */
function useArrastar(aoSoltar) {
  const [arrastando, setArrastando] = useState(false)
  const temArquivo = (evento) => [...(evento.dataTransfer?.types ?? [])].includes('Files')
  return {
    arrastando,
    props: {
      onDragOver: (e) => {
        if (!temArquivo(e)) return
        e.preventDefault()
        setArrastando(true)
      },
      onDragLeave: (e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setArrastando(false)
      },
      onDrop: (e) => {
        if (!temArquivo(e)) return
        e.preventDefault()
        setArrastando(false)
        aoSoltar(imagensDe(e.dataTransfer.files))
      },
    },
  }
}

/**
 * O banner: escolher, arrastar ou colar, ou a capa de um dos links (a
 * miniatura do YouTube, a capa do Spotify...). A previa e a capa do card,
 * como ela vai aparecer.
 */
function CampoBanner({ evento, tipo, banner, capas, origem, aoEscolher, aoUsarCapa, aoTirar }) {
  const entrada = useRef(null)
  const [erro, setErro] = useState('')
  const [lendo, setLendo] = useState(false)

  const usar = async (arquivo) => {
    if (!arquivo) return
    setErro('')
    setLendo(true)
    try {
      aoEscolher(await preparar(arquivo))
    } catch (e) {
      setErro(e.message)
    } finally {
      setLendo(false)
    }
  }
  const { arrastando, props } = useArrastar((lista) => usar(lista[0]))
  const copiada = capas.find((c) => c.url === origem) ?? null

  return (
    <div className={`evbanner ${arrastando ? 'is-arrastando' : ''}`.trim()} {...props}>
      <span className="evbanner__previa">
        <Capa evento={{ ...evento, tipo }} imagem={banner} />
      </span>
      <div className="evbanner__lado">
        <span className="campo__rotulo">Banner</span>
        <p className="ev__nota">
          {banner && copiada
            ? `Capa copiada do link ${rotuloDaRede(copiada.rede)}. Escolha outra abaixo ou insira um banner.`
            : banner
              ? 'A capa do evento no card. Aberto, o evento mostra o banner inteiro.'
              : 'Sem banner, o card usa a primeira foto. Arraste ou cole (Ctrl+V) uma imagem aqui.'}
        </p>
        <div className="evbanner__acoes">
          <Button variant="ghost" onClick={() => entrada.current?.click()} loading={lendo}>
            <ImagePlus size={16} aria-hidden="true" /> {banner ? 'Trocar banner' : 'Inserir banner'}
          </Button>
          {banner && (
            <Button variant="ghost" onClick={aoTirar}>
              Tirar
            </Button>
          )}
        </div>
        {erro && <p className="ev__erro">{erro}</p>}
      </div>
      {capas.length > 0 && (
        <div className="evbanner__links">
          <span className="campo__rotulo">Capa dos links</span>
          <ul>
            {capas.map((c) => {
              const nome = rotuloDaRede(c.rede)
              return (
                <li key={c.url}>
                  <button
                    type="button"
                    className={`evlinkcapa ${origem === c.url ? 'is-atual' : ''}`.trim()}
                    data-rede={c.rede}
                    data-estado={c.estado}
                    disabled={c.estado !== 'pronta'}
                    aria-pressed={origem === c.url}
                    title={c.estado === 'pronta' ? `Usar a capa do link ${nome}` : c.estado === 'lendo' ? 'Buscando a capa...' : `O link ${nome} não tem capa`}
                    onClick={() => aoUsarCapa(c.url)}
                  >
                    {c.estado === 'pronta' ? (
                      <img src={c.imagem} alt={`Capa do link ${nome}`} />
                    ) : (
                      <span className="evlinkcapa__vazia">{c.estado === 'lendo' ? 'Buscando...' : 'Sem capa'}</span>
                    )}
                    <span className="evlinkcapa__rede">
                      <IconeDaRede rede={c.rede} tamanho={11} />
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      <input
        ref={entrada}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
        hidden
        onChange={(e) => {
          usar(e.target.files?.[0])
          e.target.value = ''
        }}
      />
    </div>
  )
}

/** As fotos: varias de uma vez (escolher, arrastar ou colar); o X tira. */
function CampoFotos({ fotos, aoAcrescentar, aoTirar }) {
  const entrada = useRef(null)
  const [erro, setErro] = useState('')
  const [lendo, setLendo] = useState(false)
  const cabem = MAXIMO_DE_FOTOS - fotos.length

  const usar = async (arquivos) => {
    const lista = imagensDe(arquivos)
    if (lista.length === 0) return
    setErro('')
    if (lista.length > cabem) setErro(`Um evento tem até ${MAXIMO_DE_FOTOS} fotos: ${cabem > 0 ? `entraram só ${cabem}.` : 'tire alguma antes.'}`)
    setLendo(true)
    try {
      const prontas = []
      for (const arquivo of lista.slice(0, Math.max(0, cabem))) {
        prontas.push({ chave: novaChave(), imagem: await preparar(arquivo) })
      }
      if (prontas.length) aoAcrescentar(prontas)
    } catch (e) {
      setErro(e.message)
    } finally {
      setLendo(false)
    }
  }
  const { arrastando, props } = useArrastar(usar)

  return (
    <div className={`evfotos ${arrastando ? 'is-arrastando' : ''}`.trim()} {...props}>
      <div className="evfotos__topo">
        <span className="campo__rotulo">Fotos {fotos.length > 0 ? `(${fotos.length})` : ''}</span>
        <Button variant="ghost" onClick={() => entrada.current?.click()} loading={lendo} disabled={cabem <= 0}>
          <Images size={16} aria-hidden="true" /> Adicionar fotos
        </Button>
      </div>
      {fotos.length === 0 ? (
        <p className="ev__nota">Nenhuma foto. Escolha várias de uma vez, ou arraste para cá.</p>
      ) : (
        <ul className="evfotos__grade">
          {fotos.map((f, i) => (
            <li key={f.chave} className={f.imagem ? 'is-nova' : ''}>
              <img src={f.imagem ?? f.url} alt={`Foto ${i + 1}`} />
              <button type="button" className="evfotos__tirar" onClick={() => aoTirar(f)} aria-label={`Tirar a foto ${i + 1}`} title="Tirar">
                <X size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {erro && <p className="ev__erro">{erro}</p>}
      <input
        ref={entrada}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
        multiple
        hidden
        onChange={(e) => {
          usar(e.target.files)
          e.target.value = ''
        }}
      />
    </div>
  )
}

/* "Site" no card; na escolha, "Outros" */
const ROTULO_NA_ESCOLHA = { site: 'Outros' }
const rotuloDaRede = (rede) => (rede === 'site' ? 'do site' : `do ${ROTULO_DA_REDE[rede] ?? 'site'}`)

/**
 * A rede do link, no comeco da caixa: o icone da escolhida e a lista com
 * os icones de todas. Sem rede, a caixa do endereco fica fechada.
 */
function EscolherRede({ valor, aoEscolher, numero, focar }) {
  const [aberta, setAberta] = useState(false)
  const caixa = useRef(null)
  const botao = useRef(null)

  useEffect(() => {
    if (focar) botao.current?.focus()
  }, [focar])

  useEffect(() => {
    if (!aberta) return undefined
    const fora = (e) => {
      if (!caixa.current?.contains(e.target)) setAberta(false)
    }
    const esc = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setAberta(false)
        botao.current?.focus()
      }
    }
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', esc, true)
    return () => {
      document.removeEventListener('mousedown', fora)
      document.removeEventListener('keydown', esc, true)
    }
  }, [aberta])

  const rotulo = valor ? (ROTULO_NA_ESCOLHA[valor] ?? ROTULO_DA_REDE[valor] ?? valor) : ''
  return (
    <div className="evescolha" ref={caixa}>
      <button
        ref={botao}
        type="button"
        className={`evescolha__botao ${valor ? '' : 'is-vazia'}`.trim()}
        data-rede={valor || undefined}
        aria-haspopup="listbox"
        aria-expanded={aberta}
        aria-label={valor ? `Rede do link ${numero}: ${rotulo}. Trocar` : `Escolha a rede do link ${numero}`}
        title={valor ? rotulo : 'Escolha a rede'}
        onClick={() => setAberta((a) => !a)}
      >
        {valor ? <IconeDaRede rede={valor} tamanho={17} /> : <span className="evescolha__texto">Rede</span>}
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {aberta && (
        <ul className="evescolha__lista" role="listbox" aria-label={`Rede do link ${numero}`}>
          {REDES.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                role="option"
                aria-selected={valor === r.id}
                className={valor === r.id ? 'is-atual' : ''}
                data-rede={r.id}
                onClick={() => {
                  setAberta(false)
                  aoEscolher(r.id)
                }}
              >
                <span className="evescolha__icone">
                  <IconeDaRede rede={r.id} tamanho={16} />
                </span>
                {ROTULO_NA_ESCOLHA[r.id] ?? r.rotulo}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/**
 * Os links: a caixa ja vem aberta. A rede vem antes (obrigatoria: so
 * depois de escolher, a caixa libera o endereco), e com o endereco
 * escrito aparece o + no fim da caixa, para mais um link.
 */
function CampoLinks({ links, aoMudar }) {
  /* a linha que acabou de entrar: o foco vai para a escolha da rede dela */
  const [novaLinha, setNovaLinha] = useState(null)
  const mudarUm = (chave, mudanca) => aoMudar(links.map((l) => (l.chave === chave ? { ...l, ...mudanca } : l)))
  const acrescentar = () => {
    const linha = linhaDeLink()
    setNovaLinha(linha.chave)
    aoMudar([...links, linha])
  }
  const tirar = (chave) => {
    const resto = links.filter((l) => l.chave !== chave)
    aoMudar(resto.length ? resto : [linhaDeLink()])
  }
  const escolher = (chave, rede) => {
    mudarUm(chave, { rede })
    /* escolheu a rede: o cursor vai para o endereco */
    requestAnimationFrame(() => document.getElementById(`evlink-${chave}`)?.focus())
  }

  return (
    <div className="evlinksform">
      <span className="campo__rotulo">Links (opcional)</span>
      {links.map((l, i) => {
        const ultima = i === links.length - 1
        const podeMais = ultima && l.rede && l.url.trim() && links.length < MAXIMO_DE_LINKS
        const podeTirar = links.length > 1 || l.rede || l.url
        return (
          <div key={l.chave} className={`evcampolink ${l.rede ? '' : 'is-sem-rede'}`.trim()}>
            <EscolherRede valor={l.rede} numero={i + 1} focar={l.chave === novaLinha} aoEscolher={(rede) => escolher(l.chave, rede)} />
            <input
              id={`evlink-${l.chave}`}
              className="evcampolink__url"
              value={l.url}
              placeholder={l.rede ? 'https://...' : 'Escolha a rede ao lado para colar o link'}
              maxLength={600}
              inputMode="url"
              disabled={!l.rede}
              aria-label={`Endereço do link ${i + 1}`}
              onChange={(e) => mudarUm(l.chave, { url: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && podeMais) {
                  e.preventDefault()
                  acrescentar()
                }
              }}
            />
            {podeMais && (
              <button type="button" className="evcampolink__botao evcampolink__botao--mais" onClick={acrescentar} aria-label="Inserir outro link" title="Inserir outro link">
                <Plus size={17} aria-hidden="true" />
              </button>
            )}
            {podeTirar && (
              <button type="button" className="evcampolink__botao" onClick={() => tirar(l.chave)} aria-label={`Tirar o link ${i + 1}`} title="Tirar">
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
