import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ChevronLeft, FilePlus2, MessageSquare, Paperclip, Pencil, Sparkles, Trash2, TrendingUp } from 'lucide-react'
import AppShell from '@/components/AppShell/AppShell'
import { useAcoesDoMais } from '@/components/AppShell/acoesDoMais'
import Avatar from '@/components/Avatar/Avatar'
import Confirma from '@/components/Confirma/Confirma'
import { useDados } from '@/context/DadosContext'
import {
  anexar,
  apagarObservacao,
  apagarProjeto,
  carregarProjeto,
  editarProjeto,
  escreverObservacao,
  lerAnexo,
  mudarAvanco,
  tirarAnexo,
} from '@/services/projetosService'
import { dataBR, dataHora } from '@/utils/formato'
import { ListaDeArquivos } from '../Demandas/Arquivos'
import { AreaDeArquivos, EscreverMensagem, SeloStatus, prepararArquivo } from '../Demandas/pecas'
import { ModalAvanco, ModalProjeto } from './ModaisProjeto'
import { PRIORIDADE_PROJETO_POR_ID } from '@/domain/projetos'
import { BarraAvanco, SeloAtrasado, SeloPrioridade, SeloSituacao, SeloTipo, enderecoDoLink } from './pecas'
import '../Demandas/Demandas.css'
import './Projetos.css'

/* o desenho de cada linha do acompanhamento */
const ICONE = { criado: Sparkles, avanco: TrendingUp, observacao: MessageSquare, dados: Pencil, anexo: Paperclip }

/** O dia de um carimbo (timestamp), no fuso de quem ve: '22/12/2026'. */
const diaDe = (carimbo) => dataHora(carimbo).split(' às ')[0]

/** Le o projeto ao abrir e ao voltar para a janela; `guardar` recebe o que cada acao devolve. */
function useProjeto(id) {
  const [dados, setDados] = useState(null)
  const [erro, setErro] = useState('')
  const vez = useRef(0)
  const guardar = useCallback((novo) => {
    vez.current += 1
    setDados(novo)
  }, [])
  useEffect(() => {
    let vale = true
    setDados(null)
    setErro('')
    const ler = async (primeira) => {
      const desta = vez.current
      try {
        const novo = await carregarProjeto(id)
        /* a leitura que comecou antes de uma acao traria de volta o que mudou */
        if (vale && desta === vez.current) setDados(novo)
      } catch (falha) {
        if (vale && primeira) setErro(falha.message)
      }
    }
    const deNovo = () => document.visibilityState === 'visible' && ler(false)
    ler(true)
    document.addEventListener('visibilitychange', deNovo)
    return () => {
      vale = false
      document.removeEventListener('visibilitychange', deNovo)
    }
  }, [id])
  return { dados, guardar, erro, setErro }
}

/**
 * /app/excelencia/projetos/:id — um projeto: o % com quem mudou e quando, a
 * descricao, o acompanhamento (cada mudanca do %, as observacoes e o que
 * mudou nos dados), os arquivos e as demandas da Central que viraram este
 * projeto. Quem so ve a aba escreve observacoes; o resto e de quem edita
 * (`pode.editar`, que a API manda).
 */
export default function Projeto() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { pode: podeNoSite, equipe } = useDados()
  const { dados, guardar, erro, setErro } = useProjeto(id)
  const [ocupado, setOcupado] = useState('')
  const [modal, setModal] = useState(null) // 'avanco' | 'dados'
  const [apagando, setApagando] = useState(null) // { titulo, mensagem, rotulo, fazer }

  /* a acao dos botoes: o erro aparece no alto da tela */
  const fazer = useCallback(
    async (nome, acao) => {
      setOcupado(nome)
      setErro('')
      try {
        guardar(await acao())
        return true
      } catch (falha) {
        setErro(falha.message)
        return false
      } finally {
        setOcupado('')
      }
    },
    [guardar, setErro],
  )

  const editar = Boolean(dados?.pode.editar)
  useAcoesDoMais([editar && { id: 'avanco', rotulo: 'Mudar o avanço', aoClicar: () => setModal('avanco') }])

  const foto = useMemo(
    () => (dados?.projeto.responsavelId ? equipe.find((x) => String(x.id) === dados.projeto.responsavelId)?.foto : null),
    [equipe, dados?.projeto.responsavelId],
  )

  if (!dados) {
    return (
      <AppShell>
        <section className="demandas projetos">
          <Voltar />
          {erro ? (
            <p className="demandas__erro" role="alert">
              {erro}
            </p>
          ) : (
            <p className="dvazio">Carregando...</p>
          )}
        </section>
      </AppShell>
    )
  }

  const { projeto: p, registros, anexos, demandas } = dados

  return (
    <AppShell>
      <section className="demandas projetos">
        <Voltar />
        {erro && (
          <p className="demandas__erro" role="alert">
            {erro}
          </p>
        )}

        <header className="dcaixa ddetalhe__topo">
          <div className="ddetalhe__linha">
            <SeloTipo p={p} />
            <SeloPrioridade p={p} />
            <SeloSituacao p={p} />
            <SeloAtrasado p={p} />
          </div>
          <h1 className="ddetalhe__assunto">{p.nome}</h1>
          <div className="pdestaque">
            <strong className="pdestaque__pct">{p.avanco}%</strong>
            <BarraAvanco p={p} grande />
            {editar && (
              <button type="button" className="acao acao--padrao" onClick={() => setModal('avanco')}>
                <TrendingUp size={16} aria-hidden="true" />
                <span>Mudar o avanço</span>
              </button>
            )}
          </div>
          <p className="ddetalhe__meta">
            {p.avancoEm
              ? `Avanço mudado em ${dataHora(p.avancoEm)}${p.avancoPor ? ` por ${p.avancoPor}` : ''}`
              : 'O avanço ainda não foi mudado.'}
          </p>
          {editar && (
            <div className="ddetalhe__acoes">
              <button type="button" className="acao acao--fraca" onClick={() => setModal('dados')}>
                <Pencil size={15} aria-hidden="true" />
                <span>Editar dados</span>
              </button>
              <button
                type="button"
                className="acao acao--fraca pperigo"
                onClick={() =>
                  setApagando({
                    titulo: `Excluir o projeto "${p.nome}"?`,
                    mensagem: `O acompanhamento e os arquivos dele saem junto.${
                      demandas.length ? ` ${demandas.length === 1 ? 'A demanda convertida nele fica' : 'As demandas convertidas nele ficam'} sem projeto.` : ''
                    }`,
                    rotulo: 'Excluir projeto',
                    fazer: async () => {
                      try {
                        await apagarProjeto(p.id)
                        navigate('/app/excelencia/projetos', { replace: true })
                      } catch (falha) {
                        setErro(falha.message)
                      }
                    },
                  })
                }
              >
                <Trash2 size={15} aria-hidden="true" />
                <span>Excluir</span>
              </button>
            </div>
          )}
        </header>

        <div className="dcolunas">
          <div className="dcolunas__principal">
            <section className="dcaixa">
              <h2>Descrição da atividade</h2>
              {p.descricao ? <p className="ddetalhe__texto">{p.descricao}</p> : <p className="dvazio">Sem descrição.</p>}
              {p.resultado && (
                <>
                  <h3 className="psubtitulo">Resultado esperado</h3>
                  <p className="ddetalhe__texto">{p.resultado}</p>
                </>
              )}
            </section>

            {(p.validacao || p.feedback || p.observacoes) && (
              <section className="dcaixa">
                <h2>Validação e feedback</h2>
                <dl className="ddados">
                  {p.validacao && (
                    <>
                      <dt>Validação</dt>
                      <dd>{p.validacao}</dd>
                    </>
                  )}
                  {p.feedback && (
                    <>
                      <dt>Feedback</dt>
                      <dd className="ddetalhe__texto">{p.feedback}</dd>
                    </>
                  )}
                  {p.observacoes && (
                    <>
                      <dt>Observações</dt>
                      <dd className="ddetalhe__texto">{p.observacoes}</dd>
                    </>
                  )}
                </dl>
              </section>
            )}

            <section className="dcaixa">
              <h2>Acompanhamento</h2>
              <EscreverMensagem
                rotulo="Escrever uma observação..."
                botao="Salvar a observação"
                ocupado={ocupado === 'observacao'}
                aoEnviar={(texto) => fazer('observacao', () => escreverObservacao(p.id, texto))}
              />
              <Acompanhamento
                registros={registros}
                podeApagar={(r) => r.tipo === 'observacao' && (r.meu || editar)}
                aoApagar={(r) =>
                  setApagando({
                    titulo: 'Apagar a observação?',
                    mensagem: r.texto,
                    rotulo: 'Apagar',
                    fazer: () => fazer('observacao', () => apagarObservacao(p.id, r.id)),
                  })
                }
              />
            </section>

            <section className="dcaixa">
              <h2>Arquivos</h2>
              {anexos.length > 0 ? (
                <ListaDeArquivos
                  arquivos={anexos.map((a) => ({ ...a, detalhe: [a.autor, diaDe(a.criadoEm)].filter(Boolean).join(' · '), podeTirar: editar }))}
                  aoLer={async (anexo) => (await lerAnexo(p.id, anexo)).conteudo}
                  aoTirar={(a) =>
                    setApagando({ titulo: 'Tirar o arquivo?', mensagem: a.nome, rotulo: 'Tirar', fazer: () => fazer('anexo', () => tirarAnexo(p.id, a.id)) })
                  }
                />
              ) : (
                <p className="dvazio">Nenhum arquivo.</p>
              )}
              {editar && (
                <AreaDeArquivos
                  compacta
                  ocupado={ocupado === 'anexo'}
                  aoEscolher={(arquivos) =>
                    fazer('anexo', async () => {
                      let ultimo = dados
                      for (const arquivo of arquivos) ultimo = await anexar(p.id, await prepararArquivo(arquivo))
                      return ultimo
                    })
                  }
                />
              )}
            </section>
          </div>

          <aside className="dcolunas__lado">
            <section className="dcaixa">
              <header className="dcaixa__topo">
                <h2>Dados</h2>
                {editar && (
                  <button type="button" className="dlink" onClick={() => setModal('dados')}>
                    <Pencil size={14} aria-hidden="true" /> Alterar
                  </button>
                )}
              </header>
              <dl className="ddados">
                <dt>Tipo</dt>
                <dd>
                  {p.tipo || 'Sem tipo'}
                  {p.tipoExcluido ? <small>excluído da lista</small> : p.tipo && !p.tipoAtivo ? <small>desativado</small> : null}
                </dd>
                <dt>Prioridade</dt>
                <dd>{PRIORIDADE_PROJETO_POR_ID[p.prioridade]?.rotulo ?? 'Sem prioridade'}</dd>
                <dt>Responsável</dt>
                <dd>
                  {p.responsavel ? (
                    <span className="pcartao__quem">
                      <Avatar nome={p.responsavel} foto={foto} tamanho={22} />
                      {p.responsavel}
                    </span>
                  ) : (
                    'Sem responsável'
                  )}
                </dd>
                <dt>Solicitação</dt>
                <dd>{p.solicitadoEm ? dataBR(p.solicitadoEm) : 'Sem data'}</dd>
                <dt>Início</dt>
                <dd>{p.inicio ? dataBR(p.inicio) : 'Sem data'}</dd>
                <dt>Prazo</dt>
                <dd>{p.previsao ? dataBR(p.previsao) : 'Sem data'}</dd>
                {p.novoPrazo && (
                  <>
                    <dt>Novo prazo</dt>
                    <dd>{dataBR(p.novoPrazo)}</dd>
                  </>
                )}
                <dt>Entrega</dt>
                <dd>{p.entregueEm ? dataBR(p.entregueEm) : 'Ainda não entregue'}</dd>
                {p.linkEntrega && (
                  <>
                    <dt>Link da entrega</dt>
                    <dd className="plink">
                      {enderecoDoLink(p.linkEntrega) ? (
                        <a href={enderecoDoLink(p.linkEntrega)} target="_blank" rel="noopener noreferrer">
                          {p.linkEntrega}
                        </a>
                      ) : (
                        p.linkEntrega
                      )}
                    </dd>
                  </>
                )}
                <dt>Criado</dt>
                <dd>
                  {diaDe(p.criadoEm)}
                  {p.criadoPor && <small>por {p.criadoPor}</small>}
                </dd>
              </dl>
            </section>

            {demandas.length > 0 && (
              <section className="dcaixa">
                <h2>Demandas da Central</h2>
                <p className="ddetalhe__meta">As solicitações à Excelência que viraram este projeto.</p>
                <ul className="dcurtas">
                  {demandas.map((d) => (
                    <li key={d.id}>
                      {podeNoSite('ver_exc_demandas') ? (
                        <Link to={`/app/excelencia/demandas/${d.id}`}>
                          <strong>{d.numero}</strong> {d.assunto}
                        </Link>
                      ) : (
                        <span>
                          <strong>{d.numero}</strong> {d.assunto}
                        </span>
                      )}
                      <SeloStatus status={d.status} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </aside>
        </div>
      </section>

      {modal === 'avanco' && (
        <ModalAvanco p={p} aoFechar={() => setModal(null)} aoEnviar={async (campos) => guardar(await mudarAvanco(p.id, campos))} />
      )}
      {modal === 'dados' && (
        <ModalProjeto
          p={p}
          tipos={dados.tipos}
          aoMudarTipos={editar ? (tipos) => guardar({ ...dados, tipos }) : undefined}
          aoFechar={() => setModal(null)}
          aoEnviar={async (campos) => guardar(await editarProjeto(p.id, campos))}
        />
      )}
      <Confirma
        aberto={Boolean(apagando)}
        titulo={apagando?.titulo ?? ''}
        mensagem={apagando?.mensagem}
        rotuloConfirmar={apagando?.rotulo ?? 'Apagar'}
        aoConfirmar={() => {
          const alvo = apagando
          setApagando(null)
          alvo.fazer()
        }}
        aoFechar={() => setApagando(null)}
      />
    </AppShell>
  )
}

/** Volta para a lista como ela estava (com os filtros), ou abre a lista. */
function Voltar() {
  const navigate = useNavigate()
  return (
    <Link
      to="/app/excelencia/projetos"
      className="dvoltar"
      onClick={(e) => {
        if ((window.history.state?.idx ?? 0) > 0) {
          e.preventDefault()
          navigate(-1)
        }
      }}
    >
      <ChevronLeft size={16} aria-hidden="true" />
      Projetos
    </Link>
  )
}

/** As linhas do acompanhamento, da mais nova para a mais antiga. */
function Acompanhamento({ registros, podeApagar, aoApagar }) {
  if (registros.length === 0) return <p className="dvazio">Nada ainda.</p>
  return (
    <ol className="pacomp">
      {registros.map((r) => {
        const Icone = ICONE[r.tipo] ?? FilePlus2
        return (
          <li key={r.id} data-tipo={r.tipo}>
            <span className="pacomp__icone" aria-hidden="true">
              <Icone size={14} />
            </span>
            <div className="pacomp__corpo">
              {r.tipo === 'avanco' ? (
                <p className="pacomp__titulo">
                  Avanço de <strong>{r.de}%</strong> para <strong>{r.para}%</strong>
                </p>
              ) : r.tipo === 'criado' ? (
                <p className="pacomp__titulo">Projeto criado{r.para ? ` com ${r.para}%` : ''}</p>
              ) : r.tipo === 'observacao' ? null : (
                <p className="pacomp__titulo">{r.texto}</p>
              )}
              {(r.tipo === 'avanco' || r.tipo === 'observacao') && r.texto && <p className="pacomp__texto">{r.texto}</p>}
              <small>
                {r.nome} · {dataHora(r.criadoEm)}
              </small>
            </div>
            {podeApagar(r) && (
              <button type="button" className="dicone dicone--perigo" title="Apagar" aria-label="Apagar a observação" onClick={() => aoApagar(r)}>
                <Trash2 size={14} aria-hidden="true" />
              </button>
            )}
          </li>
        )
      })}
    </ol>
  )
}
