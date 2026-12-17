import { useEffect, useMemo, useRef, useState } from 'react'
import { lerValor, numerosDasPerguntas, paginas } from '../../domain/formularioEquipe'
import Pergunta from './Pergunta'
import { comLinks } from './texto'
import './FormularioEquipe.css'

/* ============================================================
   O formulario montado no site sendo respondido (atualizacao 75): as
   paginas (uma por secao), a ramificacao, a conferencia e o envio. A pagina
   do link e a pre-visualizacao usam esta mesma tela — na previa nada sai
   daqui.
   ============================================================ */

/* o que ja foi escrito volta se a pagina recarregar, so nesta aba */
function lerRascunho(chave) {
  try {
    const r = JSON.parse(sessionStorage.getItem(chave) ?? 'null')
    return r && typeof r === 'object' ? r : null
  } catch {
    return null
  }
}

/**
 * `aoEnviar(respostas, segundos)`: promessa; o erro pode trazer `campo` (o
 * id da pergunta). `enviarArquivo(arquivo, pergunta)` -> { id, nome, tamanho }.
 * `rascunho`: a chave para lembrar o que foi escrito.
 */
export default function Responder({ formulario: f, aoEnviar, enviarArquivo, tirarArquivo, rascunho = null, previa = false }) {
  const guardado = useMemo(() => (rascunho ? lerRascunho(rascunho) : null), [rascunho])
  const [respostas, setRespostas] = useState(guardado?.respostas ?? {})
  const [arquivos, setArquivos] = useState(() => new Map(guardado?.arquivos ?? []))
  const [pagina, setPagina] = useState(0)
  const [erros, setErros] = useState({})
  const [falha, setFalha] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [pronto, setPronto] = useState(false)
  const comecou = useRef(Date.now())
  const topo = useRef(null)

  useEffect(() => {
    if (!rascunho) return
    try {
      if (pronto) sessionStorage.removeItem(rascunho)
      else sessionStorage.setItem(rascunho, JSON.stringify({ respostas, arquivos: [...arquivos] }))
    } catch {
      /* sem storage: so perde o rascunho */
    }
  }, [rascunho, respostas, arquivos, pronto])

  const numeros = useMemo(() => numerosDasPerguntas(f.perguntas), [f.perguntas])
  const lista = paginas(f.perguntas, respostas)
  const atual = lista[Math.min(pagina, lista.length - 1)] ?? { secao: null, perguntas: [] }
  const ultima = pagina >= lista.length - 1
  /* o cliente responde pela empresa, e nao com o nome dele */
  const doCliente = f.publico === 'cliente'

  const mudar = (id, valor) => {
    setRespostas((antes) => ({ ...antes, [id]: valor }))
    setErros(({ [id]: _resolvido, ...resto }) => resto)
    setFalha('')
  }

  const mostrar = (id) =>
    setTimeout(() => document.getElementById(`fq-p-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 30)
  const aoTopo = () => setTimeout(() => topo.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30)

  /** As perguntas desta pagina estao certas? Marca as que nao. */
  const confere = () => {
    const achados = {}
    for (const p of atual.perguntas) {
      const { erro } = lerValor(p, respostas[p.id], arquivos)
      if (erro) achados[p.id] = erro
    }
    setErros(achados)
    const primeira = atual.perguntas.find((p) => achados[p.id])
    if (primeira) mostrar(primeira.id)
    return !primeira
  }

  const ir = (passo) => {
    if (passo > 0 && !confere()) return
    setErros({})
    setPagina(Math.max(0, Math.min(pagina, lista.length - 1) + passo))
    aoTopo()
  }

  const enviar = async (evento) => {
    evento.preventDefault()
    if (enviando || !confere()) return
    setEnviando(true)
    setFalha('')
    try {
      await aoEnviar?.(respostas, Math.round((Date.now() - comecou.current) / 1000))
      setPronto(true)
      aoTopo()
    } catch (e) {
      const onde = e.campo ? lista.findIndex((pg) => pg.perguntas.some((p) => p.id === e.campo)) : -1
      if (onde >= 0) {
        setPagina(onde)
        setErros({ [e.campo]: e.message })
        mostrar(e.campo)
      } else if (e.campo) {
        /* a pergunta recusada nao esta aqui: alguem mexeu no formulario */
        setFalha('O formulário mudou enquanto você respondia. Recarregue a página: o que você escreveu fica guardado.')
      } else setFalha(e.message)
    } finally {
      setEnviando(false)
    }
  }

  const mandarArquivo = async (pergunta, arquivo) => {
    const novo = previa
      ? { id: crypto.randomUUID(), nome: arquivo.name, tamanho: arquivo.size }
      : await enviarArquivo(pergunta, arquivo)
    setArquivos((antes) => new Map(antes).set(novo.id, { nome: novo.nome, tamanho: novo.tamanho }))
    return novo.id
  }

  return (
    <div className="fq fq--claro" style={{ '--fq-cor': f.cor }} ref={topo}>
      <header className="fq__capa">
        {f.imagem && <img className="fq__capa-imagem" src={f.imagem} alt="" />}
        <h1>{f.titulo || 'Formulário sem título'}</h1>
        {f.descricao && pagina === 0 && !pronto && <p>{comLinks(f.descricao)}</p>}
      </header>

      {pronto ? (
        <div className="fq__fim" role="status">
          <strong>Obrigado!</strong>
          <p>{f.agradecimento ? comLinks(f.agradecimento) : 'Sua resposta foi enviada.'}</p>
          {previa && (
            <button
              type="button"
              className="fq__voltar"
              onClick={() => {
                setPronto(false)
                setRespostas({})
                setPagina(0)
              }}
            >
              Responder de novo
            </button>
          )}
        </div>
      ) : (
        <form className="fq__form" onSubmit={enviar} noValidate>
          {pagina === 0 && (!doCliente || f.empresa) && (
            <p className="fq__quem">
              {doCliente ? (
                <>
                  Empresa: <strong>{f.empresa}</strong>.
                </>
              ) : f.anonimo ? (
                'As respostas são anônimas: o seu nome não aparece para ninguém.'
              ) : (
                `${f.nome ? `Olá, ${f.nome}. ` : ''}A sua resposta vai com o seu nome.`
              )}
              {f.obra && (
                <>
                  {' '}
                  Obra: <strong>{f.obra}</strong>
                </>
              )}
            </p>
          )}

          {atual.secao && (
            <div className="fq__secao">
              <h2>{atual.secao.titulo || 'Seção sem título'}</h2>
              {atual.secao.descricao && <p>{comLinks(atual.secao.descricao)}</p>}
              {atual.secao.imagem && <img className="fq__imagem" src={atual.secao.imagem} alt="" />}
            </div>
          )}

          {atual.perguntas.map((p) => (
            <Pergunta
              key={p.id}
              pergunta={p}
              numero={numeros.get(p.id)}
              valor={respostas[p.id] ?? null}
              aoMudar={(v) => mudar(p.id, v)}
              erro={erros[p.id]}
              {...(p.tipo === 'arquivo' ? { arquivos, enviarArquivo: mandarArquivo, tirarArquivo: previa ? null : tirarArquivo } : {})}
            />
          ))}
          {f.perguntas.length === 0 && <p className="fq__dica">Este formulário ainda não tem perguntas.</p>}

          {falha && (
            <p className="fq__erro fq__erro--geral" role="alert">
              {falha}
            </p>
          )}

          <footer className="fq__pe">
            {pagina > 0 && (
              <button type="button" className="fq__voltar" onClick={() => ir(-1)} disabled={enviando}>
                Voltar
              </button>
            )}
            {/* as chaves impedem o clique em "Próxima" de virar o "Enviar" da
                pagina seguinte: sao dois botoes, e nao um que muda */}
            {ultima ? (
              <button key="enviar" type="submit" className="fq__enviar" disabled={enviando}>
                {enviando ? 'Enviando...' : 'Enviar'}
              </button>
            ) : (
              <button key="proxima" type="button" className="fq__enviar" onClick={() => ir(1)}>
                Próxima
              </button>
            )}
            {lista.length > 1 && (
              <span className="fq__paginas">
                Página {Math.min(pagina, lista.length - 1) + 1} de {lista.length}
              </span>
            )}
          </footer>
          {atual.perguntas.some((p) => p.obrigatoria) && <p className="fq__dica">* Obrigatória</p>}
        </form>
      )}
    </div>
  )
}
