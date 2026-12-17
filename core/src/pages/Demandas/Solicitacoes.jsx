import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Mic, MicOff } from 'lucide-react'
import AppShell from '@/components/AppShell/AppShell'
import { useAcoesDoMais } from '@/components/AppShell/acoesDoMais'
import { pedirNovidades } from '@/components/AppShell/novidades'
import Button from '@/components/Button/Button'
import { CampoArea, CampoSelecao, CampoTexto } from '@/components/Campo/Campo'
import Estrelas from '@/components/Estrelas/Estrelas'
import { LIMITES_DEMANDA } from '@/domain/demandas'
import useDitado from '@/hooks/useDitado'
import { abrirSolicitacao, agir, carregarMinhas, carregarOpcoes } from '@/services/demandasService'
import { dataHora } from '@/utils/formato'
import { ListaDeArquivos } from './Arquivos'
import { AreaDeArquivos, SeloPrazo, SeloStatus, categoriaDe, emDataUrl, prepararArquivo } from './pecas'
import './Demandas.css'

/** As duas abas de quem pede: as minhas e a nova. */
function Abas({ atual }) {
  return (
    <nav className="dabas" aria-label="Solicitações à Excelência">
      <Link to="/app/solicitacoes" className={`dabas__aba ${atual === 'minhas' ? 'is-atual' : ''}`.trim()}>
        Minhas solicitações
      </Link>
      <Link to="/app/solicitacoes/nova" className={`dabas__aba ${atual === 'nova' ? 'is-atual' : ''}`.trim()}>
        Nova solicitação
      </Link>
    </nav>
  )
}

/**
 * SOLICITACOES A EXCELENCIA (/app/solicitacoes, no Seu espaco): o que a
 * pessoa pediu, com o status, o prazo, a resposta e a nota. Cada uma abre em
 * Solicitacao.jsx.
 */
export default function Solicitacoes() {
  const navegar = useNavigate()
  useAcoesDoMais([{ id: 'solicitacao', rotulo: 'Nova solicitação', aoClicar: () => navegar('/app/solicitacoes/nova') }])
  const [lista, setLista] = useState(null)
  const [erro, setErro] = useState('')

  useEffect(() => {
    carregarMinhas()
      .then(setLista)
      .catch((falha) => {
        setErro(falha.message)
        setLista([])
      })
  }, [])

  return (
    <AppShell>
      <section className="demandas demandas--estreita">
        <header className="demandas__topo">
          <h1 className="tela__titulo">Solicitações à Excelência</h1>
        </header>
        <Abas atual="minhas" />

        {erro && (
          <p className="demandas__erro" role="alert">
            {erro}
          </p>
        )}
        {lista === null ? (
          <p className="dvazio">Carregando...</p>
        ) : lista.length === 0 ? (
          !erro && (
            <p className="dvazio">
              Você ainda não pediu nada à Excelência.{' '}
              <Link to="/app/solicitacoes/nova" className="dlink">
                Fazer a primeira solicitação
              </Link>
            </p>
          )
        ) : (
          <ul className="dlista">
            {lista.map((d) => (
              <li key={d.id}>
                <Link to={`/app/solicitacoes/${d.id}`} className="dcartao">
                  <span className="dcartao__topo">
                    <span className="dcartao__numero">{d.numero}</span>
                    <SeloStatus status={d.status} />
                  </span>
                  <strong className="dcartao__assunto">{d.assunto}</strong>
                  <span className="dcartao__meta">
                    <span>{categoriaDe(d)}</span>
                    <span>Aberta em {dataHora(d.criadoEm)}</span>
                    <SeloPrazo d={d} />
                  </span>
                  {d.status === 'aguardando_informacoes' && <span className="dcartao__pede">Responda para o atendimento continuar</span>}
                  {d.resposta && <span className="dcartao__resposta">{d.resposta}</span>}
                  {d.status === 'concluida' &&
                    (d.nota ? (
                      <span className="dcartao__nota">
                        Sua avaliação: <Estrelas nota={d.nota} tamanho={14} /> <span className="sr-only">{d.nota} de 5</span>
                      </span>
                    ) : (
                      <span className="dcartao__pede">Avalie o atendimento</span>
                    ))}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AppShell>
  )
}

/**
 * A NOVA SOLICITACAO: quem pede e o setor vem do login; o numero, a data e a
 * prioridade, do servidor. A descricao pode ser ditada.
 */
export function NovaSolicitacao() {
  const navegar = useNavigate()
  const [opcoes, setOpcoes] = useState(null)
  const [campos, setCampos] = useState({ categoriaId: '', subcategoriaId: '', assunto: '', descricao: '' })
  const [arquivos, setArquivos] = useState([]) // { id, arquivo }
  const contador = useRef(0)
  const [erro, setErro] = useState({})
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    carregarOpcoes()
      .then(setOpcoes)
      .catch((falha) => setErro({ geral: falha.message }))
  }, [])

  const mudar = (campo, valor) => {
    setCampos((c) => ({ ...c, [campo]: valor, ...(campo === 'categoriaId' ? { subcategoriaId: '' } : {}) }))
    setErro((e) => ({ ...e, [campo]: undefined, geral: undefined }))
  }

  /* cada trecho falado entra no fim da descricao, que continua editavel */
  const ditado = useDitado((trecho) => {
    if (!trecho) return
    setErro((e) => ({ ...e, descricao: undefined }))
    setCampos((c) => {
      const antes = c.descricao.trimEnd()
      const frase = antes && !/[.!?:]$/.test(antes) ? trecho : trecho.charAt(0).toUpperCase() + trecho.slice(1)
      return { ...c, descricao: `${antes}${antes ? ' ' : ''}${frase}`.slice(0, LIMITES_DEMANDA.descricao) }
    })
  })

  const categorias = (opcoes?.categorias ?? []).filter((c) => c.ativa)
  const subcategorias = (categorias.find((c) => c.id === campos.categoriaId)?.subcategorias ?? []).filter((s) => s.ativa)

  const anexar = (novos) => {
    const cabem = LIMITES_DEMANDA.anexos - arquivos.length
    const grande = novos.find((a) => a.size > LIMITES_DEMANDA.bytesDoAnexo && !a.type.startsWith('image/'))
    setErro((e) => ({
      ...e,
      arquivos: grande
        ? `"${grande.name}" passa de 5 MB.`
        : novos.length > cabem
          ? `São até ${LIMITES_DEMANDA.anexos} arquivos por solicitação.`
          : undefined,
    }))
    setArquivos((a) => [
      ...a,
      ...novos
        .filter((n) => n !== grande)
        .slice(0, cabem)
        .map((arquivo) => ({ id: (contador.current += 1), arquivo })),
    ])
  }

  const enviar = async (e) => {
    e.preventDefault()
    const falta = {}
    if (!campos.categoriaId) falta.categoriaId = 'Escolha a categoria.'
    if (subcategorias.length > 0 && !campos.subcategoriaId) falta.subcategoriaId = 'Escolha a subcategoria.'
    if (!campos.assunto.trim()) falta.assunto = 'Diga o assunto da solicitação.'
    if (!campos.descricao.trim()) falta.descricao = 'Descreva a solicitação.'
    if (Object.keys(falta).length) return setErro(falta)

    ditado.parar()
    setEnviando(true)
    let demanda
    try {
      demanda = await abrirSolicitacao(campos)
    } catch (falha) {
      setErro({ [falha.campo ?? 'geral']: falha.message })
      setEnviando(false)
      return
    }
    /* a solicitacao ja existe: o arquivo que falhar se manda de novo la dentro */
    const falharam = []
    for (const { arquivo } of arquivos) {
      try {
        await agir(demanda.id, 'anexos', await prepararArquivo(arquivo), 'solicitante')
      } catch (falha) {
        falharam.push(`${arquivo.name} (${falha.message})`)
      }
    }
    navegar(`/app/solicitacoes/${demanda.id}`, {
      replace: true,
      state: {
        recado: falharam.length
          ? `Solicitação ${demanda.numero} enviada, mas não deu para anexar: ${falharam.join(', ')}. Anexe de novo aqui.`
          : `Solicitação ${demanda.numero} enviada. A Excelência já foi avisada.`,
      },
    })
    pedirNovidades()
  }

  return (
    <AppShell>
      <section className="demandas demandas--estreita">
        <header className="demandas__topo">
          <h1 className="tela__titulo">Nova solicitação</h1>
        </header>
        <Abas atual="nova" />

        <form className="dcaixa dform" onSubmit={enviar} noValidate>
          <div className="dform__dupla">
            <CampoTexto rotulo="Solicitante" value={opcoes?.eu.nome ?? ''} readOnly tabIndex={-1} />
            <CampoTexto rotulo="Departamento" value={opcoes?.eu.departamento ?? ''} readOnly tabIndex={-1} />
          </div>
          <div className={subcategorias.length > 0 ? 'dform__dupla' : undefined}>
            <CampoSelecao
              rotulo="Categoria *"
              vazio="Selecione uma categoria"
              opcoes={categorias.map((c) => ({ valor: c.id, rotulo: c.nome }))}
              value={campos.categoriaId}
              onChange={(e) => mudar('categoriaId', e.target.value)}
              erro={erro.categoriaId}
            />
            {subcategorias.length > 0 && (
              <CampoSelecao
                rotulo="Subcategoria *"
                vazio="Selecione uma subcategoria"
                opcoes={subcategorias.map((s) => ({ valor: s.id, rotulo: s.nome }))}
                value={campos.subcategoriaId}
                onChange={(e) => mudar('subcategoriaId', e.target.value)}
                erro={erro.subcategoriaId}
              />
            )}
          </div>
          <CampoTexto
            rotulo="Assunto *"
            placeholder="Informe o assunto da solicitação"
            maxLength={LIMITES_DEMANDA.assunto}
            value={campos.assunto}
            onChange={(e) => mudar('assunto', e.target.value)}
            erro={erro.assunto}
          />
          <CampoArea
            rotulo="Descrição *"
            placeholder="Descreva sua solicitação ou use a transcrição por voz."
            linhas={5}
            maxLength={LIMITES_DEMANDA.descricao}
            value={campos.descricao}
            onChange={(e) => mudar('descricao', e.target.value)}
            erro={erro.descricao}
          />

          <div className="dditado">
            <button
              type="button"
              className={`dditado__botao ${ditado.ouvindo ? 'is-ouvindo' : ''}`.trim()}
              onClick={ditado.alternar}
              disabled={!ditado.disponivel}
              aria-pressed={ditado.ouvindo}
              aria-label={ditado.ouvindo ? 'Parar de ditar' : 'Ditar a descrição'}
            >
              {ditado.disponivel ? <Mic size={20} aria-hidden="true" /> : <MicOff size={20} aria-hidden="true" />}
            </button>
            <span className="dditado__texto" aria-live="polite">
              {ditado.erro ? (
                <span className="dditado__erro">{ditado.erro}</span>
              ) : !ditado.disponivel ? (
                'Este navegador não transcreve a voz. Use o Chrome ou o Edge, ou escreva.'
              ) : ditado.ouvindo ? (
                ditado.parcial || 'Ouvindo... fale e clique de novo para parar.'
              ) : (
                'Ditar descrição'
              )}
            </span>
          </div>

          <AreaDeArquivos aoEscolher={anexar} ocupado={enviando} />
          {erro.arquivos && (
            <p className="demandas__erro" role="alert">
              {erro.arquivos}
            </p>
          )}
          {arquivos.length > 0 && (
            <ListaDeArquivos
              arquivos={arquivos.map(({ id, arquivo }) => ({
                id,
                nome: arquivo.name,
                tipo: arquivo.type,
                tamanho: arquivo.size,
                podeTirar: !enviando,
              }))}
              aoLer={(id) => emDataUrl(arquivos.find((a) => a.id === id).arquivo)}
              aoTirar={({ id }) => setArquivos((l) => l.filter((a) => a.id !== id))}
            />
          )}

          {erro.geral && (
            <p className="demandas__erro" role="alert">
              {erro.geral}
            </p>
          )}
          <Button type="submit" loading={enviando}>
            Enviar solicitação
          </Button>
        </form>
      </section>
    </AppShell>
  )
}
