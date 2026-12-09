import { useEffect, useState } from 'react'
import { COMO_CONHECEU, CONTATOS_PREFERIDOS, SETORES_DA_LWN, escala, lerResposta } from '../domain/formularios'
import './Pesquisa.css'

/* ============================================================
   O formulario que o cliente abre pelo link (atualizacao 67)

   /core/pesquisa/<token> — sem login. A pagina busca o cabecalho em
   GET /api/pesquisa/<token> e manda as respostas no POST do mesmo
   endereco (server/routes/pesquisa.js). As perguntas e a conferencia
   sao as de domain/formularios.js, as mesmas que a API usa.
   ============================================================ */

async function chamar(token, corpo) {
  const resposta = await fetch(`/api/pesquisa/${encodeURIComponent(token)}`, {
    method: corpo ? 'POST' : 'GET',
    headers: corpo ? { 'Content-Type': 'application/json' } : undefined,
    body: corpo ? JSON.stringify(corpo) : undefined,
  })
  const dados = await resposta.json().catch(() => ({}))
  if (!resposta.ok) {
    const erro = new Error(dados.erro ?? 'Não foi possível falar com o servidor. Tente de novo.')
    erro.status = resposta.status
    erro.campo = dados.campo
    throw erro
  }
  return dados
}

const VAZIO = {
  experiencia: { nome: '', conheceu: '', recomendacao: null, motivo: '' },
  satisfacao: {
    nome: '',
    setores: [],
    contatoPreferido: '',
    contatoNome: '',
    contatoValor: '',
    conhecimento: null,
    expectativa: null,
    satisfacao: null,
    prazos: null,
    melhorar: '',
    destaque: '',
  },
}

function Pergunta({ numero, titulo, obrigatoria, erro, children, id }) {
  return (
    <fieldset className={`pq__pergunta ${erro ? 'has-erro' : ''}`.trim()} id={id}>
      <legend>
        <span className="pq__numero">{numero}.</span> {titulo}
        {obrigatoria && <span className="pq__obrigatoria" aria-label="obrigatória"> *</span>}
      </legend>
      {children}
      {erro && (
        <p className="pq__erro" role="alert">
          {erro}
        </p>
      )}
    </fieldset>
  )
}

function Escala({ de, ate, valor, aoMudar, rotulos }) {
  return (
    <div className="pq__escala-caixa">
      <div className="pq__escala" role="radiogroup">
        {escala(de, ate).map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={valor === n}
            className={`pq__nota ${valor === n ? 'is-escolhida' : ''}`.trim()}
            onClick={() => aoMudar(n)}
          >
            {n}
          </button>
        ))}
      </div>
      {rotulos && (
        <div className="pq__escala-rotulos" aria-hidden="true">
          <span>{rotulos[0]}</span>
          <span>{rotulos[1]}</span>
        </div>
      )}
    </div>
  )
}

function SimNao({ valor, aoMudar, nome }) {
  return (
    <div className="pq__opcoes pq__opcoes--linha">
      {[
        [true, 'Sim'],
        [false, 'Não'],
      ].map(([v, rotulo]) => (
        <label key={rotulo} className={`pq__opcao ${valor === v ? 'is-escolhida' : ''}`.trim()}>
          <input type="radio" name={nome} checked={valor === v} onChange={() => aoMudar(v)} />
          {rotulo}
        </label>
      ))}
    </div>
  )
}

export default function Pesquisa({ token }) {
  const [cabecalho, setCabecalho] = useState(null)
  const [falha, setFalha] = useState('')
  const [form, setForm] = useState(null)
  const [erro, setErro] = useState({ campo: '', texto: '' })
  const [enviando, setEnviando] = useState(false)
  const [pronto, setPronto] = useState(false)
  /* o link aberto depois da resposta: expirou (as respostas ficam no Atmosfera) */
  const [expirou, setExpirou] = useState(false)

  useEffect(() => {
    let vivo = true
    chamar(token)
      .then((dados) => {
        if (!vivo) return
        setCabecalho(dados)
        setForm(VAZIO[dados.tipo] ?? null)
        if (dados.respondido) {
          setPronto(true)
          setExpirou(true)
        }
        document.title = `${dados.titulo} — LWN Team Análise`
      })
      .catch((e) => vivo && setFalha(e.message))
    return () => {
      vivo = false
    }
  }, [token])

  const mudar = (campo, valor) => {
    setForm((atual) => ({ ...atual, [campo]: valor }))
    if (erro.campo === campo) setErro({ campo: '', texto: '' })
  }

  const alternarSetor = (setor) => {
    const atual = form.setores
    mudar('setores', atual.includes(setor) ? atual.filter((s) => s !== setor) : [...atual, setor])
  }

  const enviar = async (evento) => {
    evento.preventDefault()
    const conferida = lerResposta(cabecalho.tipo, form)
    if (conferida.erro) {
      setErro({ campo: conferida.campo ?? '', texto: conferida.erro })
      document.getElementById(`pq-${conferida.campo}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
    setEnviando(true)
    setErro({ campo: '', texto: '' })
    try {
      await chamar(token, form)
      setPronto(true)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (e) {
      if (e.status === 409) {
        setPronto(true)
        setExpirou(true)
      }
      else setErro({ campo: e.campo ?? '', texto: e.message })
    } finally {
      setEnviando(false)
    }
  }

  const erroDe = (campo) => (erro.campo === campo ? erro.texto : '')

  return (
    <main className="pq">
      <div className="pq__cartao">
        <header className="pq__topo">
          <img className="pq__logo" src="/assets/LogoLWN.png" alt="LWN Team Análise" />
          {cabecalho && (
            <>
              <h1 className="pq__titulo">{cabecalho.titulo}</h1>
              <p className="pq__subtitulo">{cabecalho.subtitulo}</p>
              {cabecalho.empresa && <p className="pq__empresa">{cabecalho.empresa}</p>}
            </>
          )}
        </header>

        {!cabecalho && !falha && <p className="pq__carregando">Carregando...</p>}
        {falha && <p className="pq__falha">{falha}</p>}

        {pronto && (
          <div className="pq__obrigado">
            {expirou ? (
              <>
                <p className="pq__obrigado-titulo">Este link expirou</p>
                <p>O formulário já foi respondido. Obrigado pela participação!</p>
              </>
            ) : (
              <>
                <p className="pq__obrigado-titulo">Obrigado!</p>
                <p>Sua resposta foi recebida. Ela nos ajuda a evoluir a cada obra.</p>
                <p className="pq__expira">Este link expirou e não abre mais o formulário.</p>
              </>
            )}
          </div>
        )}

        {cabecalho && form && !pronto && (
          <form className="pq__form" onSubmit={enviar} noValidate>
            {cabecalho.tipo === 'experiencia' && (
              <>
                <Pergunta numero={1} titulo="Nome" id="pq-nome">
                  <input
                    className="pq__campo"
                    value={form.nome}
                    onChange={(e) => mudar('nome', e.target.value)}
                    maxLength={120}
                    placeholder="Opcional"
                    autoComplete="name"
                  />
                </Pergunta>
                <Pergunta numero={2} titulo="Através de qual forma você conheceu nossa empresa?" obrigatoria id="pq-conheceu" erro={erroDe('conheceu')}>
                  <div className="pq__opcoes">
                    {COMO_CONHECEU.map((o) => (
                      <label key={o} className={`pq__opcao ${form.conheceu === o ? 'is-escolhida' : ''}`.trim()}>
                        <input type="radio" name="conheceu" checked={form.conheceu === o} onChange={() => mudar('conheceu', o)} />
                        {o}
                      </label>
                    ))}
                  </div>
                </Pergunta>
                <Pergunta
                  numero={3}
                  titulo="Em uma escala de 0 a 10, qual a probabilidade de você recomendar a LWN Team Análise?"
                  obrigatoria
                  id="pq-recomendacao"
                  erro={erroDe('recomendacao')}
                >
                  <Escala de={0} ate={10} valor={form.recomendacao} aoMudar={(n) => mudar('recomendacao', n)} rotulos={['Nada provável', 'Muito provável']} />
                </Pergunta>
                <Pergunta numero={4} titulo="Qual o motivo da sua nota?" id="pq-motivo">
                  <textarea className="pq__campo pq__area" rows={4} value={form.motivo} onChange={(e) => mudar('motivo', e.target.value)} maxLength={2000} />
                </Pergunta>
              </>
            )}

            {cabecalho.tipo === 'satisfacao' && (
              <>
                <Pergunta numero={1} titulo="Nome" id="pq-nome">
                  <input
                    className="pq__campo"
                    value={form.nome}
                    onChange={(e) => mudar('nome', e.target.value)}
                    maxLength={120}
                    placeholder="Opcional"
                    autoComplete="name"
                  />
                </Pergunta>
                <Pergunta numero={2} titulo="Com quais setores você entrou em contato?" obrigatoria id="pq-setores" erro={erroDe('setores')}>
                  <div className="pq__opcoes">
                    {SETORES_DA_LWN.map((s) => (
                      <label key={s} className={`pq__opcao ${form.setores.includes(s) ? 'is-escolhida' : ''}`.trim()}>
                        <input type="checkbox" checked={form.setores.includes(s)} onChange={() => alternarSetor(s)} />
                        {s}
                      </label>
                    ))}
                  </div>
                </Pergunta>
                <Pergunta
                  numero={3}
                  titulo="Qual o seu contato preferido?"
                  obrigatoria
                  id="pq-contatoPreferido"
                  erro={erroDe('contatoPreferido') || erroDe('contatoNome') || erroDe('contatoValor')}
                >
                  <div className="pq__opcoes pq__opcoes--linha">
                    {CONTATOS_PREFERIDOS.map((p) => (
                      <label key={p.id} className={`pq__opcao ${form.contatoPreferido === p.id ? 'is-escolhida' : ''}`.trim()}>
                        <input
                          type="radio"
                          name="contatoPreferido"
                          checked={form.contatoPreferido === p.id}
                          onChange={() => mudar('contatoPreferido', p.id)}
                        />
                        {p.rotulo}
                      </label>
                    ))}
                  </div>
                  {form.contatoPreferido && (
                    <div className="pq__dupla">
                      <input
                        id="pq-contatoNome"
                        className="pq__campo"
                        placeholder="Nome do contato"
                        value={form.contatoNome}
                        onChange={(e) => mudar('contatoNome', e.target.value)}
                        maxLength={120}
                      />
                      <input
                        id="pq-contatoValor"
                        className="pq__campo"
                        type={form.contatoPreferido === 'email' ? 'email' : 'tel'}
                        inputMode={form.contatoPreferido === 'email' ? 'email' : 'tel'}
                        placeholder={form.contatoPreferido === 'email' ? 'E-mail' : 'Número com DDD'}
                        value={form.contatoValor}
                        onChange={(e) => mudar('contatoValor', e.target.value)}
                        maxLength={120}
                      />
                    </div>
                  )}
                </Pergunta>
                <Pergunta
                  numero={4}
                  titulo="De 1 a 10, qual seu nível de satisfação com o conhecimento técnico da equipe?"
                  obrigatoria
                  id="pq-conhecimento"
                  erro={erroDe('conhecimento')}
                >
                  <Escala de={1} ate={10} valor={form.conhecimento} aoMudar={(n) => mudar('conhecimento', n)} />
                </Pergunta>
                <Pergunta numero={5} titulo="Sua expectativa foi atendida?" obrigatoria id="pq-expectativa" erro={erroDe('expectativa')}>
                  <SimNao nome="expectativa" valor={form.expectativa} aoMudar={(v) => mudar('expectativa', v)} />
                </Pergunta>
                <Pergunta numero={6} titulo="Qual o seu nível de satisfação? (1 a 10)" obrigatoria id="pq-satisfacao" erro={erroDe('satisfacao')}>
                  <Escala de={1} ate={10} valor={form.satisfacao} aoMudar={(n) => mudar('satisfacao', n)} />
                </Pergunta>
                <Pergunta numero={7} titulo="Os prazos foram atendidos?" obrigatoria id="pq-prazos" erro={erroDe('prazos')}>
                  <SimNao nome="prazos" valor={form.prazos} aoMudar={(v) => mudar('prazos', v)} />
                </Pergunta>
                <Pergunta numero={8} titulo="O que podemos fazer para melhorar?" id="pq-melhorar">
                  <textarea className="pq__campo pq__area" rows={3} value={form.melhorar} onChange={(e) => mudar('melhorar', e.target.value)} maxLength={2000} />
                </Pergunta>
                <Pergunta numero={9} titulo="Algum aspecto do atendimento que gostaria de destacar?" id="pq-destaque">
                  <textarea className="pq__campo pq__area" rows={3} value={form.destaque} onChange={(e) => mudar('destaque', e.target.value)} maxLength={2000} />
                </Pergunta>
              </>
            )}

            {erro.texto && !erro.campo && (
              <p className="pq__erro pq__erro--geral" role="alert">
                {erro.texto}
              </p>
            )}
            <button type="submit" className="pq__enviar" disabled={enviando}>
              {enviando ? 'Enviando...' : 'Enviar respostas'}
            </button>
            <p className="pq__rodape">* Obrigatória</p>
          </form>
        )}
      </div>
    </main>
  )
}
