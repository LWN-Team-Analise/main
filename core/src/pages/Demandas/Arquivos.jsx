import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, ExternalLink, FileText, Film, Image as Imagem, Music, Trash2 } from 'lucide-react'
import Modal from '@/components/Modal/Modal'

/* ============================================================
   OS ARQUIVOS DE UMA SOLICITACAO

   Ficam no banco (demanda_anexo), dentro da propria solicitacao: quem
   pediu e a Excelencia veem os mesmos. Cada um mostra a previa ao ser
   clicado, sem baixar.

   So abre aqui dentro o que o navegador mostra sem executar nada: imagem,
   PDF, video, audio e texto puro. O tipo da previa sai desta lista, e nunca
   do arquivo: uma pagina HTML anexada aparece como "sem previa".
   ============================================================ */

const FINAL = (nome) => /\.([a-z0-9]{1,5})$/i.exec(nome ?? '')?.[1]?.toLowerCase() ?? ''

/** 'imagem' | 'pdf' | 'video' | 'audio' | 'texto' | null (sem previa) */
function especieDe({ nome, tipo = '' }) {
  if (/^image\/(png|jpe?g|gif|webp|bmp|avif|svg\+xml)$/.test(tipo)) return 'imagem'
  if (tipo === 'application/pdf' || FINAL(nome) === 'pdf') return 'pdf'
  if (/^video\/(mp4|webm|ogg|quicktime)$/.test(tipo)) return 'video'
  if (/^audio\//.test(tipo)) return 'audio'
  if (/^text\/(plain|csv)$/.test(tipo) || ['txt', 'csv', 'log'].includes(FINAL(nome))) return 'texto'
  return null
}

const DESENHO = { imagem: Imagem, video: Film, audio: Music }

const bytesDe = (conteudo) => Uint8Array.from(atob(conteudo.slice(conteudo.indexOf(',') + 1)), (c) => c.charCodeAt(0))

/** O texto do arquivo; o que nao e UTF-8 e o do Excel antigo do Windows. */
function textoDe(conteudo) {
  const bytes = bytesDe(conteudo)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/** Baixa o arquivo, sem nunca abrir ele como pagina. */
function baixarArquivo({ nome, conteudo }) {
  const url = URL.createObjectURL(new Blob([bytesDe(conteudo)], { type: 'application/octet-stream' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

const tamanhoLegivel = (bytes) =>
  !bytes ? '' : bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`

/**
 * A lista de arquivos, com a miniatura das imagens, a previa e o baixar.
 *
 * `arquivos`: [{ id, nome, tipo, tamanho, detalhe, podeTirar }]. `aoLer(id)`
 * devolve o conteudo (data URL): do servidor, ou do proprio aparelho na
 * solicitacao que ainda nao foi enviada. O que ja foi lido nao e lido de novo.
 */
export function ListaDeArquivos({ arquivos, aoLer, aoTirar }) {
  const lidos = useRef(new Map())
  const lerAtual = useRef(aoLer)
  useEffect(() => {
    lerAtual.current = aoLer
  })
  const ler = useCallback((id) => {
    if (!lidos.current.has(id)) {
      const pedido = Promise.resolve(lerAtual.current(id))
      pedido.catch(() => lidos.current.delete(id))
      lidos.current.set(id, pedido)
    }
    return lidos.current.get(id)
  }, [])

  const [vendo, setVendo] = useState(null)
  const [erro, setErro] = useState('')
  const aberto = arquivos.findIndex((a) => a.id === vendo)

  const baixar = (a) =>
    ler(a.id)
      .then((conteudo) => baixarArquivo({ nome: a.nome, conteudo }))
      .catch((falha) => setErro(falha.message))

  return (
    <>
      <ul className="darquivos">
        {arquivos.map((a) => (
          <li key={a.id} className="darquivo">
            <button type="button" className="darquivo__abrir" onClick={() => setVendo(a.id)} title="Ver o arquivo">
              <Miniatura arquivo={a} ler={ler} />
              <span className="darquivo__nome">
                <strong>{a.nome}</strong>
                <small>{[tamanhoLegivel(a.tamanho), a.detalhe].filter(Boolean).join(' · ')}</small>
              </span>
            </button>
            <button type="button" className="dicone" onClick={() => baixar(a)} title="Baixar" aria-label={`Baixar ${a.nome}`}>
              <Download size={16} aria-hidden="true" />
            </button>
            {a.podeTirar && (
              <button type="button" className="dicone dicone--perigo" onClick={() => aoTirar(a)} title="Tirar" aria-label={`Tirar ${a.nome}`}>
                <Trash2 size={15} aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {erro && (
        <p className="demandas__erro" role="alert">
          {erro}
        </p>
      )}
      {aberto >= 0 && (
        <Previa
          key={vendo}
          arquivo={arquivos[aberto]}
          ler={ler}
          posicao={arquivos.length > 1 ? `${aberto + 1} de ${arquivos.length}` : ''}
          aoAndar={arquivos.length > 1 ? (n) => setVendo(arquivos[(aberto + n + arquivos.length) % arquivos.length].id) : null}
          aoBaixar={() => baixar(arquivos[aberto])}
          aoFechar={() => setVendo(null)}
        />
      )}
    </>
  )
}

/** A propria imagem, pequena; nos outros arquivos, o desenho do tipo. */
function Miniatura({ arquivo, ler }) {
  const especie = especieDe(arquivo)
  const [conteudo, setConteudo] = useState('')
  const { id } = arquivo
  useEffect(() => {
    if (especie !== 'imagem') return undefined
    let vale = true
    ler(id)
      .then((c) => vale && setConteudo(c))
      .catch(() => {})
    return () => {
      vale = false
    }
  }, [id, especie, ler])
  const Desenho = DESENHO[especie] ?? FileText
  return (
    <span className="darquivo__mini" aria-hidden="true">
      {conteudo ? <img src={conteudo} alt="" /> : <Desenho size={19} strokeWidth={1.7} />}
    </span>
  )
}

/** O arquivo aberto por cima da tela. As setas do teclado passam para o proximo. */
function Previa({ arquivo, ler, posicao, aoAndar, aoBaixar, aoFechar }) {
  const especie = especieDe(arquivo)
  const [conteudo, setConteudo] = useState(null)
  const [url, setUrl] = useState('')
  const [erro, setErro] = useState('')
  const { id, nome, tipo } = arquivo

  useEffect(() => {
    if (!especie) return undefined
    let vale = true
    let endereco = ''
    ler(id)
      .then((lido) => {
        if (!vale) return
        /* o PDF, o video e o audio abrem por um endereco so desta janela */
        if (['pdf', 'video', 'audio'].includes(especie)) {
          endereco = URL.createObjectURL(new Blob([bytesDe(lido)], { type: especie === 'pdf' ? 'application/pdf' : tipo }))
          setUrl(endereco)
        }
        setConteudo(especie === 'texto' ? textoDe(lido).slice(0, 200000) : lido)
      })
      .catch((falha) => vale && setErro(falha.message))
    return () => {
      vale = false
      if (endereco) URL.revokeObjectURL(endereco)
    }
  }, [id, especie, tipo, ler])

  const andar = useRef(aoAndar)
  useEffect(() => {
    andar.current = aoAndar
  })
  useEffect(() => {
    const tecla = (e) => {
      if (e.key === 'ArrowRight') andar.current?.(1)
      else if (e.key === 'ArrowLeft') andar.current?.(-1)
    }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [])

  return (
    <Modal aberto aoFechar={aoFechar} titulo={nome} subtitulo={posicao || undefined} largura={especie ? 900 : 460}>
      <div className="dprevia">
        {erro ? (
          <p className="demandas__erro" role="alert">
            {erro}
          </p>
        ) : !especie ? (
          <p className="dvazio">Este tipo de arquivo não abre aqui. Baixe para ver.</p>
        ) : conteudo === null ? (
          <p className="dvazio">Abrindo...</p>
        ) : especie === 'imagem' ? (
          <img className="dprevia__imagem" src={conteudo} alt={nome} />
        ) : especie === 'pdf' ? (
          <iframe className="dprevia__pdf" src={url} title={nome} />
        ) : especie === 'video' ? (
          <video className="dprevia__imagem" src={url} controls />
        ) : especie === 'audio' ? (
          <audio src={url} controls />
        ) : (
          <pre className="dprevia__texto">{conteudo}</pre>
        )}
        <footer className="dprevia__rodape">
          {aoAndar && (
            <span className="dprevia__andar">
              <button type="button" className="dicone" onClick={() => aoAndar(-1)} aria-label="Arquivo anterior" title="Anterior">
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
              <button type="button" className="dicone" onClick={() => aoAndar(1)} aria-label="Próximo arquivo" title="Próximo">
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </span>
          )}
          {especie === 'pdf' && url && (
            <a className="acao acao--fraca" href={url} target="_blank" rel="noreferrer">
              <ExternalLink size={15} aria-hidden="true" /> Abrir em outra aba
            </a>
          )}
          <button type="button" className="acao acao--padrao" onClick={aoBaixar}>
            <Download size={15} aria-hidden="true" /> Baixar
          </button>
        </footer>
      </div>
    </Modal>
  )
}
