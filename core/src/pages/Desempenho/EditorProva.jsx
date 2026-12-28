import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import Button from '@/components/Button/Button'
import { CampoArea, CampoPastilhas, CampoTexto } from '@/components/Campo/Campo'
import { CampoData } from '@/components/CampoData/CampoData'
import { Erro, Tela, useEnvio } from '@/components/Quadro/Quadro'
import { pedirNovidades } from '@/components/AppShell/novidades'
import { LIMITES_PROVA, erroParaPublicar, limparPerguntas } from '@/domain/desempenho'
import { carregarProva, fazerNaProva, salvarProva } from '@/services/desempenhoService'
import { EditorDePerguntas, novaPergunta, paraEditar } from './Perguntas'
import Publico from './Publico'
import './Desempenho.css'

/* ============================================================
   MONTAR A AVALIACAO (/app/excelencia/avaliacao-de-desempenho/nova e /:id).
   Atualizacao 93. As perguntas com a resposta certa marcada, quem responde,
   o cronometro e o prazo. So o rascunho se edita.
   ============================================================ */

const BASE = '/app/excelencia/avaliacao-de-desempenho'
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
        setPerguntas(p.perguntas.length ? p.perguntas.map(paraEditar) : [novaPergunta()])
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

      <EditorDePerguntas
        perguntas={perguntas}
        aoMudar={(lista) => {
          mexer()
          setPerguntas(lista)
        }}
      />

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
