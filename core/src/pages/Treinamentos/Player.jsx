import { useCallback, useEffect, useRef } from 'react'
import { tipoDoVideo } from '@/domain/treinamentos'
import { guardarProgresso } from '@/services/treinamentosService'

/* ============================================================
   O player do treinamento (atualizacao 67)

   Conta ate onde a pessoa assistiu SEM PULAR: o ponto so anda se o
   video chegou la tocando (um salto maior que SALTO segundos nao conta).
   A cada 15 s de video novo, na pausa, no fim, ao trocar de aba e ao
   fechar, o ponto vai para o servidor — que fica com o maior e conclui
   sozinho aos 95%.

     youtube  youtube-nocookie, conversando pelo postMessage do proprio
              player (o "listening" que a API do YouTube usa por dentro:
              sem carregar o script deles, que a CSP nao deixa);
     vimeo    o postMessage do player do Vimeo;
     arquivo  o <video> do navegador.
   ============================================================ */

const SALTO = 10
const A_CADA = 15000
const ORIGEM_YOUTUBE = 'https://www.youtube-nocookie.com'
const ORIGEM_VIMEO = 'https://player.vimeo.com'

function lerMensagem(dados) {
  if (typeof dados !== 'string') return dados
  try {
    return JSON.parse(dados)
  } catch {
    return null
  }
}

/**
 * `progresso`: o que o servidor ja tem (para continuar de onde parou).
 * `aoProgresso(progresso)`: a resposta de cada gravacao.
 */
export default function Player({ treinamento, progresso, aoProgresso }) {
  const video = tipoDoVideo(treinamento.videoUrl)
  const quadro = useRef(null)
  const assistido = useRef(Number(progresso?.assistidoSeg ?? 0))
  const duracao = useRef(progresso?.duracaoSeg ? Number(progresso.duracaoSeg) : null)
  const enviado = useRef({ assistido: assistido.current, duracao: duracao.current })
  const concluido = useRef(Boolean(progresso?.concluidoEm))
  const avisar = useRef(aoProgresso)
  avisar.current = aoProgresso

  /* de onde o video comeca: onde parou (concluido, do comeco) */
  const inicio = useRef(concluido.current || assistido.current < 5 ? 0 : Math.floor(assistido.current))

  const anotar = useCallback((atual, total) => {
    const t = Number(total)
    if (t > 0) duracao.current = t
    const agora = Number(atual)
    if (!Number.isFinite(agora)) return
    if (agora <= assistido.current + SALTO) assistido.current = Math.max(assistido.current, agora)
  }, [])

  const guardar = useCallback(
    async (forcar = false) => {
      if (concluido.current) return
      const mudou =
        Math.floor(assistido.current) !== Math.floor(enviado.current.assistido) ||
        duracao.current !== enviado.current.duracao
      if (!mudou && !forcar) return
      enviado.current = { assistido: assistido.current, duracao: duracao.current }
      try {
        const novo = await guardarProgresso(treinamento.id, {
          assistidoSeg: Math.floor(assistido.current),
          duracaoSeg: duracao.current ? Math.round(duracao.current) : null,
        })
        if (novo?.concluidoEm) concluido.current = true
        avisar.current?.(novo)
      } catch {
        /* sem rede: a proxima gravacao leva o ponto mais novo */
        enviado.current = { assistido: -1, duracao: null }
      }
    },
    [treinamento.id],
  )

  /* a cada 15 s, ao trocar de aba e ao fechar */
  useEffect(() => {
    const relogio = setInterval(() => guardar(), A_CADA)
    const aba = () => {
      if (document.visibilityState === 'hidden') guardar()
    }
    document.addEventListener('visibilitychange', aba)
    return () => {
      clearInterval(relogio)
      document.removeEventListener('visibilitychange', aba)
      guardar()
    }
  }, [guardar])

  /* YouTube e Vimeo falam pelo postMessage */
  useEffect(() => {
    if (video.tipo !== 'youtube' && video.tipo !== 'vimeo') return undefined
    const origem = video.tipo === 'youtube' ? ORIGEM_YOUTUBE : ORIGEM_VIMEO
    const ouvir = (evento) => {
      if (evento.origin !== origem || evento.source !== quadro.current?.contentWindow) return
      const m = lerMensagem(evento.data)
      if (!m) return
      if (video.tipo === 'youtube') {
        const info = m.info
        if (!info || typeof info !== 'object') return
        if ('currentTime' in info || 'duration' in info) anotar(info.currentTime ?? assistido.current, info.duration)
        /* 0 = terminou, 2 = pausado */
        if (info.playerState === 0 || info.playerState === 2) guardar()
        return
      }
      if (m.event === 'ready') {
        for (const nome of ['timeupdate', 'pause', 'ended']) {
          quadro.current?.contentWindow?.postMessage(JSON.stringify({ method: 'addEventListener', value: nome }), ORIGEM_VIMEO)
        }
        return
      }
      if (m.event === 'timeupdate') anotar(m.data?.seconds, m.data?.duration)
      if (m.event === 'pause' || m.event === 'ended') guardar()
    }
    window.addEventListener('message', ouvir)
    return () => window.removeEventListener('message', ouvir)
  }, [video.tipo, anotar, guardar])

  /* o YouTube so comeca a mandar o andamento depois do "listening" */
  const carregou = () => {
    if (video.tipo !== 'youtube') return
    const janela = quadro.current?.contentWindow
    if (!janela) return
    const pedir = () => janela.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), ORIGEM_YOUTUBE)
    pedir()
    /* o player as vezes ainda nao esta pronto no load: mais uma vez, logo depois */
    setTimeout(pedir, 1200)
  }

  if (video.tipo === 'youtube') {
    const busca = new URLSearchParams({
      enablejsapi: '1',
      rel: '0',
      modestbranding: '1',
      playsinline: '1',
      origin: window.location.origin,
    })
    if (inicio.current > 0) busca.set('start', String(inicio.current))
    return (
      <div className="tr__video">
        <iframe
          ref={quadro}
          src={`${ORIGEM_YOUTUBE}/embed/${video.id}?${busca}`}
          title={treinamento.titulo}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={carregou}
        />
      </div>
    )
  }

  if (video.tipo === 'vimeo') {
    return (
      <div className="tr__video">
        <iframe
          ref={quadro}
          src={`${ORIGEM_VIMEO}/video/${video.id}?dnt=1&title=0&byline=0${inicio.current > 0 ? `#t=${inicio.current}s` : ''}`}
          title={treinamento.titulo}
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
        />
      </div>
    )
  }

  if (video.tipo === 'arquivo') {
    return (
      <div className="tr__video">
        <video
          src={treinamento.videoUrl}
          controls
          playsInline
          preload="metadata"
          onLoadedMetadata={(e) => {
            anotar(0, e.currentTarget.duration)
            if (inicio.current > 0) e.currentTarget.currentTime = inicio.current
          }}
          onTimeUpdate={(e) => anotar(e.currentTarget.currentTime, e.currentTarget.duration)}
          onPause={() => guardar()}
          onEnded={() => guardar()}
        />
      </div>
    )
  }

  return null
}
