import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, ChevronLeft, Copy, Plus, Trash2 } from 'lucide-react'
import Avatar from '@/components/Avatar/Avatar'
import Button from '@/components/Button/Button'
import { CampoArea, CampoPastilhas, CampoSelecao, CampoTexto } from '@/components/Campo/Campo'
import { CampoData } from '@/components/CampoData/CampoData'
import { Busca, Erro, Tela, emOpcoes, useEnvio } from '@/components/Quadro/Quadro'
import { pedirNovidades } from '@/components/AppShell/novidades'
import { useDados } from '@/context/DadosContext'
import { simples } from '@/domain/demandas'
import { LIMITES_PROVA, TIPOS_PERGUNTA, erroParaPublicar, limparPerguntas, opcoesDe } from '@/domain/desempenho'
import { carregarProva, fazerNaProva, salvarProva } from '@/services/desempenhoService'
import './Desempenho.css'

/* ============================================================
   MONTAR A AVALIACAO (/app/excelencia/avaliacao-de-desempenho/nova e /:id).
   Atualizacao 93. As perguntas com a resposta certa marcada, quem responde,
   o cronometro e o prazo. So o rascunho se edita.
   ============================================================ */

const BASE = '/app/excelencia/avaliacao-de-desempenho'
const novoId = () => Math.random().toString(36).slice(2, 10)
const novaPergunta = () => ({
  id: novoId(),
  tipo: 'unica',
  titulo: '',
  pontos: 1,
  explicacao: '',
  opcoes: [
    { id: novoId(), texto: '' },
    { id: novoId(), texto: '' },
  ],
  certas: [],
  aceitas: [''],
})
const VAZIA = { titulo: '', descricao: '', publico: 'todos', setores: [], pessoas: [], tempoMin: '', prazo: '' }

const PUBLICOS = [
  { valor: 'todos', rotulo: 'Toda a equipe' },
  { valor: 'setores', rotulo: 'Setores' },
  { valor: 'pessoas', rotulo: 'Pessoas' },
]

export default function EditorProva() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [form, setForm] = useState(VAZIA)
  const [perguntas, setPerguntas] = useState(() => [novaPergunta()])
  const [pronta, setPronta] = useState(!id)
  const [erroAoLer, setErroAoLer] = useState('')
  const [mudou, setMudou] = useState(false)
  const [recado, setRecado] = useState('')
  const idAtual = useRef(id ?? null)
  const { enviando, erro, enviar } = useEnvio()

  useEffect(() => {
    /* a prova criada agora ja esta na tela: so o endereco mudou */
    if (!id || idAtual.current === `${id}:lida`) return
    carregarProva(id)
      .then((p) => {
        if (p.situacao !== 'rascunho') {
          navigate(`${BASE}/${id}/resultados`, { replace: true })
          return
        }
        idAtual.current = `${id}:lida`
        setForm({ ...VAZIA, ...Object.fromEntries(Object.keys(VAZIA).map((c) => [c, p[c] ?? VAZIA[c]])) })
        setPerguntas(p.perguntas.length ? p.perguntas.map((q) => ({ ...novaPergunta(), ...q, aceitas: q.aceitas?.length ? q.aceitas : [''] })) : [novaPergunta()])
        setPronta(true)
      })
      .catch((falha) => setErroAoLer(falha.message))
  }, [id, navigate])

  /* fechar a aba com o que nao foi salvo pede confirmacao */
  useEffect(() => {
    if (!mudou) return undefined
    const segurar = (e) => e.preventDefault()
    window.addEventListener('beforeunload', segurar)
    return () => window.removeEventListener('beforeunload', segurar)
  }, [mudou])

  const mexer = () => {
    setMudou(true)
    setRecado('')
  }
  const mudar = (campo) => (e) => {
    mexer()
    setForm((f) => ({ ...f, [campo]: e?.target ? e.target.value : (e ?? '') }))
  }
  const mudarPergunta = (n, campos) => {
    mexer()
    setPerguntas((l) => l.map((p, i) => (i === n ? { ...p, ...campos } : p)))
  }
  const mover = (n, para) => {
    mexer()
    setPerguntas((l) => {
      const nova = [...l]
      nova.splice(para, 0, nova.splice(n, 1)[0])
      return nova
    })
  }

  const salvar = async (publicar) => {
    const limpas = limparPerguntas(perguntas)
    const falta = publicar ? erroParaPublicar(limpas) : ''
    if (falta) {
      setRecado(falta)
      return
    }
    await enviar(async () => {
      const prova = await salvarProva(id, { ...form, tempoMin: form.tempoMin || null, perguntas: limpas })
      setMudou(false)
      idAtual.current = `${prova.id}:lida`
      if (publicar) {
        /* o publicar recusado (ninguem no publico) deixa o rascunho salvo */
        if (!id) navigate(`${BASE}/${prova.id}`, { replace: true })
        await fazerNaProva(prova.id, 'publicar')
        pedirNovidades()
        navigate(BASE)
        return
      }
      setRecado('Rascunho salvo.')
      if (!id) navigate(`${BASE}/${prova.id}`, { replace: true })
    })
  }

  return (
    <Tela titulo={id ? 'Editar avaliação' : 'Nova avaliação'} lead="Avaliação de Desempenho" estreita dados={pronta} erro={erroAoLer}>
      <Link className="dvoltar" to={BASE}>
        <ChevronLeft size={16} aria-hidden="true" />
        Avaliações
      </Link>
      <section className="dcaixa">
        <CampoTexto rotulo="Título" value={form.titulo} onChange={mudar('titulo')} maxLength={LIMITES_PROVA.titulo} placeholder="Avaliação de segurança do trabalho" />
        <CampoArea rotulo="Instruções" value={form.descricao} onChange={mudar('descricao')} maxLength={2000} linhas={2} />
        <div className="quadro-form__dupla">
          <CampoTexto
            rotulo="Cronômetro (minutos)"
            inputMode="numeric"
            value={form.tempoMin}
            onChange={(e) => mudar('tempoMin')(e.target.value.replace(/\D/g, '').slice(0, 3))}
            placeholder="Sem cronômetro"
            dica="O tempo começa quando a pessoa abre as perguntas. No fim, a avaliação é enviada sozinha."
          />
          <CampoData rotulo="Responder até" valor={form.prazo} aoMudar={mudar('prazo')} vazio="Sem prazo" />
        </div>
        <CampoPastilhas rotulo="Quem responde" opcoes={PUBLICOS} valor={form.publico} aoMudar={mudar('publico')} />
        {form.publico !== 'todos' && <Publico form={form} aoMudar={mudar} />}
      </section>

      {perguntas.map((p, n) => (
        <Pergunta
          key={p.id}
          pergunta={p}
          n={n}
          total={perguntas.length}
          aoMudar={(campos) => mudarPergunta(n, campos)}
          aoMover={(para) => mover(n, para)}
          aoCopiar={() => {
            mexer()
            setPerguntas((l) => l.toSpliced(n + 1, 0, { ...structuredClone(p), id: novoId() }))
          }}
          aoTirar={() => {
            mexer()
            setPerguntas((l) => l.filter((_, i) => i !== n))
          }}
        />
      ))}
      {perguntas.length < LIMITES_PROVA.perguntas && (
        <button
          type="button"
          className="acao acao--fraca prova__mais"
          onClick={() => {
            mexer()
            setPerguntas((l) => [...l, novaPergunta()])
          }}
        >
          <Plus size={16} aria-hidden="true" />
          Mais uma pergunta
        </button>
      )}

      <Erro>{erro}</Erro>
      {recado && (
        <p className={recado === 'Rascunho salvo.' ? 'quadro-form__aviso' : 'demandas__erro'} role="status">
          {recado}
        </p>
      )}
      <footer className="quadro-form__rodape">
        <Button variant="ghost" loading={enviando} disabled={!form.titulo.trim()} onClick={() => salvar(false)}>
          Salvar rascunho
        </Button>
        <Button loading={enviando} disabled={!form.titulo.trim()} onClick={() => salvar(true)}>
          Salvar e publicar
        </Button>
      </footer>
    </Tela>
  )
}

function Publico({ form, aoMudar }) {
  const { cargos, equipe } = useDados()
  const [busca, setBusca] = useState('')
  const campo = form.publico
  const lista = useMemo(() => {
    if (campo === 'setores') return cargos.filter((c) => !c.painelTv).map((c) => ({ id: c.chave, nome: c.nome }))
    return equipe
      .filter((u) => u.ativo !== false)
      .map((u) => ({ id: String(u.id), nome: u.nome, foto: u.foto }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  }, [campo, cargos, equipe])
  const marcar = (id) => aoMudar(campo)(form[campo].includes(id) ? form[campo].filter((x) => x !== id) : [...form[campo], id])
  return (
    <div className="prova__publico">
      {campo === 'pessoas' && <Busca valor={busca} aoMudar={setBusca} rotulo="Procurar pessoa..." />}
      <ul>
        {lista
          .filter((x) => simples(x.nome).includes(simples(busca).trim()))
          .map((x) => (
            <li key={x.id}>
              <label className="dmarcar">
                <input type="checkbox" checked={form[campo].includes(x.id)} onChange={() => marcar(x.id)} />
                {campo === 'pessoas' && <Avatar nome={x.nome} foto={x.foto} tamanho={24} />}
                {x.nome}
              </label>
            </li>
          ))}
      </ul>
      <p className="quadro-form__aviso">
        {form[campo].length} escolhid{campo === 'setores' ? 'o' : 'a'}
        {form[campo].length === 1 ? '' : 's'}
      </p>
    </div>
  )
}

function Pergunta({ pergunta: p, n, total, aoMudar, aoMover, aoCopiar, aoTirar }) {
  const opcoes = opcoesDe(p)
  const marcar = (id) =>
    aoMudar({ certas: p.tipo === 'multipla' ? (p.certas.includes(id) ? p.certas.filter((c) => c !== id) : [...p.certas, id]) : [id] })
  return (
    <section className="dcaixa" aria-label={`Pergunta ${n + 1}`}>
      <div className="dcaixa__topo">
        <h2>Pergunta {n + 1}</h2>
        <div className="prova__botoes">
          <button type="button" className="dicone" disabled={n === 0} onClick={() => aoMover(n - 1)} aria-label="Subir a pergunta" title="Subir">
            <ArrowUp size={16} aria-hidden="true" />
          </button>
          <button type="button" className="dicone" disabled={n === total - 1} onClick={() => aoMover(n + 1)} aria-label="Descer a pergunta" title="Descer">
            <ArrowDown size={16} aria-hidden="true" />
          </button>
          <button type="button" className="dicone" onClick={aoCopiar} aria-label="Duplicar a pergunta" title="Duplicar">
            <Copy size={16} aria-hidden="true" />
          </button>
          <button type="button" className="dicone dicone--perigo" disabled={total === 1} onClick={aoTirar} aria-label="Excluir a pergunta" title="Excluir">
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
      <CampoArea rotulo="Enunciado" value={p.titulo} onChange={(e) => aoMudar({ titulo: e.target.value })} maxLength={LIMITES_PROVA.enunciado} linhas={2} />
      <div className="quadro-form__dupla">
        <CampoSelecao rotulo="Tipo" opcoes={emOpcoes(TIPOS_PERGUNTA)} value={p.tipo} onChange={(e) => aoMudar({ tipo: e.target.value, certas: [] })} />
        <CampoTexto
          rotulo="Peso na nota"
          inputMode="numeric"
          value={p.pontos}
          onChange={(e) => aoMudar({ pontos: e.target.value.replace(/\D/g, '').slice(0, 2) })}
          dica="De 1 a 10. Peso 2 vale o dobro."
        />
      </div>

      {p.tipo === 'curta' ? (
        <div>
          <span className="campo__rotulo">Respostas aceitas</span>
          <ul className="qacoes">
            {p.aceitas.map((a, i) => (
              <li key={i}>
                <CampoTexto
                  aria-label={`Resposta aceita ${i + 1}`}
                  value={a}
                  maxLength={LIMITES_PROVA.texto}
                  onChange={(e) => aoMudar({ aceitas: p.aceitas.map((x, k) => (k === i ? e.target.value : x)) })}
                />
                {p.aceitas.length > 1 && (
                  <button type="button" className="dicone dicone--perigo" aria-label="Tirar" onClick={() => aoMudar({ aceitas: p.aceitas.filter((_, k) => k !== i) })}>
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {p.aceitas.length < LIMITES_PROVA.aceitas && (
            <button type="button" className="dlink" onClick={() => aoMudar({ aceitas: [...p.aceitas, ''] })}>
              <Plus size={14} aria-hidden="true" />
              Outra forma de escrever a resposta
            </button>
          )}
          <p className="quadro-form__aviso">Maiúsculas e acentos não fazem diferença na correção.</p>
        </div>
      ) : (
        <div>
          <span className="campo__rotulo">{p.tipo === 'multipla' ? 'Opções (marque todas as certas)' : 'Opções (marque a certa)'}</span>
          <ul className="qacoes">
            {opcoes.map((o, i) => (
              <li key={o.id}>
                <input
                  type={p.tipo === 'multipla' ? 'checkbox' : 'radio'}
                  name={`certa-${p.id}`}
                  className="prova__marca"
                  checked={p.certas.includes(o.id)}
                  onChange={() => marcar(o.id)}
                  aria-label={`${o.texto || `Opção ${i + 1}`} é a certa`}
                />
                {p.tipo === 'vf' ? (
                  <span>{o.texto}</span>
                ) : (
                  <>
                    <CampoTexto
                      aria-label={`Opção ${i + 1}`}
                      placeholder={`Opção ${i + 1}`}
                      value={o.texto}
                      maxLength={LIMITES_PROVA.texto}
                      onChange={(e) => aoMudar({ opcoes: p.opcoes.map((x) => (x.id === o.id ? { ...x, texto: e.target.value } : x)) })}
                    />
                    {p.opcoes.length > 2 && (
                      <button
                        type="button"
                        className="dicone dicone--perigo"
                        aria-label={`Tirar a opção ${i + 1}`}
                        onClick={() => aoMudar({ opcoes: p.opcoes.filter((x) => x.id !== o.id), certas: p.certas.filter((c) => c !== o.id) })}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
          {p.tipo !== 'vf' && p.opcoes.length < LIMITES_PROVA.opcoes && (
            <button type="button" className="dlink" onClick={() => aoMudar({ opcoes: [...p.opcoes, { id: novoId(), texto: '' }] })}>
              <Plus size={14} aria-hidden="true" />
              Mais uma opção
            </button>
          )}
        </div>
      )}
      <CampoArea
        rotulo="Explicação (opcional)"
        value={p.explicacao}
        onChange={(e) => aoMudar({ explicacao: e.target.value })}
        maxLength={LIMITES_PROVA.enunciado}
        linhas={1}
        dica="Aparece na correção, depois que a pessoa termina."
      />
    </section>
  )
}
