import { useEffect, useRef, useState } from 'react'
import { CalendarClock, Download, FileText, Image as Imagem, Lock, Paperclip, Trash2, UploadCloud } from 'lucide-react'
import Button from '@/components/Button/Button'
import Modal from '@/components/Modal/Modal'
import { CampoArea } from '@/components/Campo/Campo'
import { LIMITES_DEMANDA, PRIORIDADE_POR_ID, STATUS_POR_ID } from '@/domain/demandas'
import { dataBR, dataHora } from '@/utils/formato'
import { prepararImagem } from '@/utils/imagem'

/* As pecas que a tela de quem pede e a da Central dividem. */

export function SeloStatus({ status }) {
  const s = STATUS_POR_ID[status]
  if (!s) return null
  return (
    <span className="dselo" data-tom={s.tom} title={s.descricao}>
      {s.rotulo}
    </span>
  )
}

export function SeloPrioridade({ prioridade, comCodigo = false }) {
  const p = PRIORIDADE_POR_ID[prioridade]
  return (
    <span className="dselo" data-prioridade={prioridade ?? 'nenhuma'} title={p?.criterio ?? 'A supervisão define na aprovação'}>
      {p ? `${comCodigo ? `${p.id} ` : ''}${p.rotulo}` : 'Sem classificação'}
    </span>
  )
}

const FRASE_PRAZO = {
  atendimento: { vencido: 'Vencido em', proximo: 'Vence em', ok: 'Até' },
  retorno: { vencido: 'Retorno vencido em', proximo: 'Retorno até', ok: 'Retorno até' },
}

/** O prazo que esta correndo, na cor da situacao: vermelho vencido, laranja perto. */
export function SeloPrazo({ d }) {
  if (!d.prazoDia) return null
  return (
    <span className="dprazo" data-situacao={d.situacaoPrazo}>
      <CalendarClock size={13} aria-hidden="true" />
      {FRASE_PRAZO[d.prazoTipo][d.situacaoPrazo]} {dataBR(d.prazoDia)}
    </span>
  )
}

export const categoriaDe = (d) => [d.categoria, d.subcategoria].filter(Boolean).join(' › ') || 'Sem categoria'

export const tamanhoLegivel = (bytes) =>
  !bytes ? '' : bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`

/* ---------------- os arquivos ---------------- */

const emDataUrl = (arquivo) =>
  new Promise((certo, falhou) => {
    const leitor = new FileReader()
    leitor.onload = () => certo(leitor.result)
    leitor.onerror = () => falhou(new Error(`Não foi possível ler "${arquivo.name}".`))
    leitor.readAsDataURL(arquivo)
  })

/** O File pronto para subir: { nome, tipo, conteudo }. A foto grande e reduzida. */
export async function prepararArquivo(arquivo) {
  if (arquivo.size > LIMITES_DEMANDA.bytesDoAnexo) {
    if (!arquivo.type.startsWith('image/')) throw new Error(`"${arquivo.name}" passa de 5 MB.`)
    return { nome: arquivo.name, tipo: arquivo.type, conteudo: await prepararImagem(arquivo, { lado: 2200 }) }
  }
  let conteudo = await emDataUrl(arquivo)
  /* o arquivo de tipo desconhecido vem sem o tipo na data URL */
  if (!/^data:[^,]*;base64,/.test(conteudo)) conteudo = `data:application/octet-stream;base64,${conteudo.split(',')[1] ?? ''}`
  return { nome: arquivo.name, tipo: arquivo.type, conteudo }
}

/** A area tracejada: escolher, arrastar ou colar (Ctrl+V) fotos, prints e documentos. */
export function AreaDeArquivos({ aoEscolher, ocupado = false, compacta = false }) {
  const entrada = useRef(null)
  const [arrastando, setArrastando] = useState(false)
  const entregar = (lista) => {
    const arquivos = [...(lista ?? [])]
    if (arquivos.length && !ocupado) aoEscolher(arquivos)
  }

  /* o print colado na pagina entra direto como arquivo */
  const colar = useRef(entregar)
  useEffect(() => {
    colar.current = entregar
  })
  useEffect(() => {
    const aoColar = (e) => {
      if (e.clipboardData?.files?.length) {
        e.preventDefault()
        colar.current(e.clipboardData.files)
      }
    }
    document.addEventListener('paste', aoColar)
    return () => document.removeEventListener('paste', aoColar)
  }, [])

  return (
    <button
      type="button"
      className={`dsoltar ${compacta ? 'dsoltar--compacta' : ''} ${arrastando ? 'is-arrastando' : ''}`.replace(/\s+/g, ' ').trim()}
      disabled={ocupado}
      onClick={() => entrada.current?.click()}
      onDragOver={(e) => {
        e.preventDefault()
        setArrastando(true)
      }}
      onDragLeave={() => setArrastando(false)}
      onDrop={(e) => {
        e.preventDefault()
        setArrastando(false)
        entregar(e.dataTransfer?.files)
      }}
    >
      {compacta ? <Paperclip size={16} aria-hidden="true" /> : <UploadCloud size={28} strokeWidth={1.6} aria-hidden="true" />}
      <strong>{ocupado ? 'Enviando...' : 'Anexar arquivos'}</strong>
      {!compacta && <span>Fotos, prints e documentos, de até 5 MB cada</span>}
      <input
        ref={entrada}
        type="file"
        multiple
        className="sr-only"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          entregar(e.target.files)
          e.target.value = ''
        }}
      />
    </button>
  )
}

/** Um arquivo na lista: o nome (que baixa, quando ja esta no servidor) e o tirar. */
export function LinhaDeArquivo({ nome, tipo, tamanho, detalhe, aoBaixar, aoTirar }) {
  const Desenho = tipo?.startsWith('image/') ? Imagem : FileText
  return (
    <li className="darquivo">
      <Desenho size={17} aria-hidden="true" />
      <span className="darquivo__nome">
        <strong>{nome}</strong>
        <small>{[tamanhoLegivel(tamanho), detalhe].filter(Boolean).join(' · ')}</small>
      </span>
      {aoBaixar && (
        <button type="button" className="dicone" onClick={aoBaixar} title="Baixar" aria-label={`Baixar ${nome}`}>
          <Download size={16} aria-hidden="true" />
        </button>
      )}
      {aoTirar && (
        <button type="button" className="dicone dicone--perigo" onClick={aoTirar} title="Tirar" aria-label={`Tirar ${nome}`}>
          <Trash2 size={15} aria-hidden="true" />
        </button>
      )}
    </li>
  )
}

/** Baixa o arquivo lido do servidor, sem nunca abrir ele dentro do site. */
export async function baixarArquivo({ nome, conteudo }) {
  const bytes = Uint8Array.from(atob(conteudo.slice(conteudo.indexOf(',') + 1)), (c) => c.charCodeAt(0))
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

/* ---------------- a conversa e o historico ---------------- */

export function Conversa({ mensagens, vazio }) {
  if (mensagens.length === 0) return <p className="dvazio">{vazio}</p>
  return (
    <ol className="dconversa">
      {mensagens.map((m) => (
        <li key={m.id} className={`dfala ${m.minha ? 'is-minha' : ''} ${m.interna ? 'is-interna' : ''}`.replace(/\s+/g, ' ').trim()}>
          <p className="dfala__quem">
            <strong>{m.nome}</strong>
            <span>{dataHora(m.criadoEm)}</span>
            {m.interna && (
              <span className="dfala__interna">
                <Lock size={11} aria-hidden="true" /> Observação interna
              </span>
            )}
          </p>
          <p className="dfala__texto">{m.texto}</p>
        </li>
      ))}
    </ol>
  )
}

export function Historico({ linhas }) {
  return (
    <ol className="dhistorico">
      {linhas.map((h) => (
        <li key={h.id}>
          <p>{h.texto}</p>
          {h.justificativa && <p className="dhistorico__motivo">{h.justificativa}</p>}
          <small>
            {h.nome} · {dataHora(h.criadoEm)}
          </small>
        </li>
      ))}
    </ol>
  )
}

/* ---------------- o pop-up de um texto so ----------------
   Rejeitar, pedir informacoes, aguardar terceiros, concluir, cancelar e
   reabrir: muda o titulo e o que se pede. `pedido` null = fechado. */
export function ModalTexto({ pedido, aoFechar, aoEnviar }) {
  const [texto, setTexto] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    setTexto('')
    setErro('')
  }, [pedido])

  const enviar = async (e) => {
    e.preventDefault()
    if (!pedido.opcional && !texto.trim()) return setErro(pedido.falta ?? 'Escreva o texto.')
    setEnviando(true)
    try {
      await aoEnviar(pedido.acao, { texto: texto.trim() })
      aoFechar()
    } catch (falha) {
      setErro(falha.message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Modal aberto={Boolean(pedido)} aoFechar={aoFechar} titulo={pedido?.titulo ?? ''} subtitulo={pedido?.subtitulo} largura={500}>
      <form className="dform" onSubmit={enviar} noValidate>
        <CampoArea
          rotulo={pedido?.rotulo}
          placeholder={pedido?.exemplo}
          linhas={4}
          maxLength={LIMITES_DEMANDA.texto}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value)
            setErro('')
          }}
          erro={erro}
          autoFocus
        />
        <footer className="dform__rodape">
          <Button type="submit" loading={enviando}>
            {pedido?.botao}
          </Button>
        </footer>
      </form>
    </Modal>
  )
}
