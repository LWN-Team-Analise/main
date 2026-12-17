import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ChevronLeft, Pencil, Play, Plus, Square, Trash2 } from 'lucide-react'
import AppShell from '@/components/AppShell/AppShell'
import { useAcoesDoMais } from '@/components/AppShell/acoesDoMais'
import { pedirNovidades } from '@/components/AppShell/novidades'
import { CampoTexto } from '@/components/Campo/Campo'
import Confirma from '@/components/Confirma/Confirma'
import Estrelas from '@/components/Estrelas/Estrelas'
import { EM_ATENDIMENTO, ENCERRADAS, duracao } from '@/domain/demandas'
import {
  agir,
  apagarHora,
  apagarTarefa,
  carregarOpcoes,
  desvincular,
  editarDemanda,
  editarHora,
  lerAnexo,
  marcarTarefa,
  tirarAnexo,
} from '@/services/demandasService'
import { dataBR, dataHora } from '@/utils/formato'
import { ListaDeArquivos } from './Arquivos'
import { ModalAprovar, ModalEditar, ModalHoras, ModalProjeto, ModalTarefa, ModalTerceiros } from './ModaisDemanda'
import {
  AreaDeArquivos,
  Conversa,
  EscreverMensagem,
  Historico,
  ModalTexto,
  SeloPrazo,
  SeloPrioridade,
  SeloStatus,
  categoriaDe,
  prepararArquivo,
} from './pecas'
import useDetalhe from './useDetalhe'
import './Demandas.css'

/* as acoes que so pedem um texto */
const PEDIDOS = {
  rejeitar: { acao: 'rejeitar', titulo: 'Rejeitar a solicitação', subtitulo: 'Quem pediu recebe o motivo.', rotulo: 'Motivo *', botao: 'Rejeitar' },
  informacoes: {
    acao: 'informacoes',
    titulo: 'Solicitar informações',
    subtitulo: 'A demanda espera a resposta de quem pediu.',
    rotulo: 'O que falta saber? *',
    botao: 'Enviar pergunta',
  },
  concluir: {
    acao: 'concluir',
    titulo: 'Concluir o atendimento',
    subtitulo: 'Quem pediu recebe a resposta e pode avaliar.',
    rotulo: 'Resposta de conclusão *',
    botao: 'Concluir',
  },
  cancelar: { acao: 'cancelar', titulo: 'Cancelar a demanda', subtitulo: 'Quem pediu recebe o motivo.', rotulo: 'Motivo *', botao: 'Cancelar demanda' },
  reabrir: { acao: 'reabrir', titulo: 'Reabrir a demanda', rotulo: 'Motivo *', botao: 'Reabrir' },
}

/** Os minutos de um cronometro correndo, atualizados sozinhos. */
function useCorrendo(inicio) {
  const [agora, setAgora] = useState(() => Date.now())
  useEffect(() => {
    if (!inicio) return undefined
    setAgora(Date.now())
    const relogio = setInterval(() => setAgora(Date.now()), 20000)
    return () => clearInterval(relogio)
  }, [inicio])
  return inicio ? Math.max(0, Math.floor((agora - Date.parse(inicio)) / 60000)) : 0
}

/**
 * /app/excelencia/demandas/:id — a demanda do lado de quem atende. O que a
 * pessoa pode vem da API (`pode`): a supervisao decide; quem recebeu executa.
 */
export default function Demanda() {
  const { id } = useParams()
  const { dados, guardar, erro, setErro } = useDetalhe(id)
  const [opcoes, setOpcoes] = useState(null)
  const [ocupado, setOcupado] = useState('')
  const [pedido, setPedido] = useState(null)
  const [modal, setModal] = useState(null) // { tipo, hora? }
  const [apagando, setApagando] = useState(null) // { titulo, mensagem, fazer }

  useEffect(() => {
    carregarOpcoes().then(setOpcoes).catch(() => setOpcoes({ categorias: [], responsaveis: [], projetos: [] }))
  }, [])

  /* a acao dos botoes e das listas: o erro aparece no alto da tela */
  const fazer = useCallback(async (nome, acao) => {
    setOcupado(nome)
    setErro('')
    try {
      guardar(await acao())
      pedirNovidades()
      return true
    } catch (falha) {
      setErro(falha.message)
      return false
    } finally {
      setOcupado('')
    }
  }, [guardar, setErro])
  /* a dos pop-ups: o erro fica no proprio pop-up */
  const gravar = useCallback(async (acao) => {
    guardar(await acao())
    pedirNovidades()
  }, [guardar])

  const podeTarefa = Boolean(dados?.pode.atender && dados.demanda.aprovada && EM_ATENDIMENTO.includes(dados.demanda.status))
  useAcoesDoMais([
    podeTarefa && { id: 'tarefa', rotulo: 'Nova tarefa', aoClicar: () => setModal({ tipo: 'tarefa' }) },
    dados && { id: 'horas', rotulo: 'Registrar horas', aoClicar: () => setModal({ tipo: 'horas', hora: null }) },
  ])

  if (!dados) {
    return (
      <AppShell>
        <section className="demandas">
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

  const { demanda: d, pode } = dados
  const aberta = !ENCERRADAS.includes(d.status)
  const emAtendimento = d.aprovada && EM_ATENDIMENTO.includes(d.status)
  const decidir = aberta && !d.aprovada && pode.gerenciar

  const botao = (chave, rotulo, forte = false) => (
    <button key={chave} type="button" className={`acao ${forte ? 'acao--padrao' : 'acao--fraca'}`} onClick={() => setPedido(PEDIDOS[chave])}>
      <span>{rotulo}</span>
    </button>
  )

  return (
    <AppShell>
      <section className="demandas">
        <Voltar />
        {erro && (
          <p className="demandas__erro" role="alert">
            {erro}
          </p>
        )}

        <header className="dcaixa ddetalhe__topo">
          <div className="ddetalhe__linha">
            <span className="dcartao__numero">{d.numero}</span>
            <SeloPrioridade prioridade={d.prioridade} comCodigo />
            <SeloStatus status={d.status} />
            <SeloPrazo d={d} />
          </div>
          <h1 className="ddetalhe__assunto">{d.assunto}</h1>
          <p className="ddetalhe__meta">
            {d.solicitante}
            {d.departamento && ` · ${d.departamento}`} · {dataHora(d.criadoEm)}
          </p>
          {d.aguardando && (
            <p className="ddetalhe__aguardando">
              Aguardando <strong>{d.aguardando}</strong>
            </p>
          )}
          <div className="ddetalhe__acoes">
            {decidir && (
              <button type="button" className="acao acao--padrao" onClick={() => setModal({ tipo: 'aprovar' })}>
                <span>Aprovar</span>
              </button>
            )}
            {decidir && botao('rejeitar', 'Rejeitar')}
            {emAtendimento && pode.atender && d.status !== 'em_andamento' && (
              <button
                type="button"
                className="acao acao--padrao"
                disabled={Boolean(ocupado)}
                onClick={() => fazer('iniciar', () => agir(id, 'iniciar'))}
              >
                <span>{d.status === 'aprovada' ? 'Iniciar atendimento' : 'Retomar atendimento'}</span>
              </button>
            )}
            {emAtendimento && pode.atender && botao('concluir', 'Concluir', d.status === 'em_andamento')}
            {aberta &&
              d.status !== 'aguardando_informacoes' &&
              (pode.gerenciar || (pode.atender && pode.conversar)) &&
              botao('informacoes', 'Solicitar informações')}
            {emAtendimento && pode.atender && d.status !== 'aguardando_terceiros' && (
              <button type="button" className="acao acao--fraca" onClick={() => setModal({ tipo: 'terceiros' })}>
                Aguardar terceiros
              </button>
            )}
            {emAtendimento && pode.gerenciar && (
              <button type="button" className="acao acao--fraca" onClick={() => setModal({ tipo: 'projeto' })}>
                {d.projetoId ? 'Mudar de projeto' : 'Converter em projeto'}
              </button>
            )}
            {aberta && pode.gerenciar && botao('cancelar', 'Cancelar')}
            {!aberta && pode.gerenciar && botao('reabrir', 'Reabrir')}
          </div>
        </header>

        <div className="dcolunas">
          <div className="dcolunas__principal">
            <section className="dcaixa">
              <h2>Descrição</h2>
              <p className="ddetalhe__texto">{d.descricao}</p>
            </section>

            {d.resposta && (
              <section className="dcaixa ddestaque" data-tom={d.status === 'concluida' ? 'verde' : 'vermelho'}>
                <h2>{d.status === 'concluida' ? 'Resposta de conclusão' : 'Motivo'}</h2>
                <p className="ddetalhe__texto">{d.resposta}</p>
                {d.encerradaEm && <small>{dataHora(d.encerradaEm)}</small>}
              </section>
            )}
            {d.nota && (
              <section className="dcaixa davaliacao">
                <h2>Avaliação de quem pediu</h2>
                <Estrelas nota={d.nota} tamanho={24} />
                <span className="sr-only">{d.nota} de 5</span>
                {d.notaComentario && <p className="ddetalhe__texto">{d.notaComentario}</p>}
              </section>
            )}

            <Mensagens d={d} pode={pode} mensagens={dados.mensagens} aberta={aberta} ocupado={ocupado === 'mensagem'} aoEnviar={(campos) => fazer('mensagem', () => agir(id, 'mensagens', campos))} />

            <Horas
              d={d}
              pode={pode}
              horas={dados.horas}
              podeContar={aberta && d.aprovada}
              ocupado={ocupado === 'cronometro'}
              aoLigar={(ligar) => fazer('cronometro', () => agir(id, 'cronometro', { ligar }))}
              aoAbrir={(hora) => setModal({ tipo: 'horas', hora })}
              aoApagar={(h) =>
                setApagando({
                  titulo: 'Apagar o registro de horas?',
                  mensagem: `${duracao(h.minutos)} de ${h.nome}, em ${dataBR(h.dia)}.`,
                  fazer: () => fazer('hora', () => apagarHora(id, h.id)),
                })
              }
            />

            <section className="dcaixa">
              <header className="dcaixa__topo">
                <h2>Tarefas</h2>
                {podeTarefa && (
                  <button type="button" className="dlink" onClick={() => setModal({ tipo: 'tarefa' })}>
                    <Plus size={15} aria-hidden="true" /> Nova tarefa
                  </button>
                )}
              </header>
              {dados.tarefas.length === 0 ? (
                <p className="dvazio">Nenhuma tarefa.</p>
              ) : (
                <ul className="dtarefas">
                  {dados.tarefas.map((t) => (
                    <li key={t.id} className={t.feita ? 'is-feita' : ''}>
                      <label>
                        <input
                          type="checkbox"
                          checked={t.feita}
                          disabled={Boolean(ocupado) || !(pode.atender || t.minha)}
                          onChange={(e) => {
                            const feita = e.target.checked
                            fazer('tarefa', () => marcarTarefa(id, t.id, feita))
                          }}
                        />
                        <span>
                          <strong>{t.titulo}</strong>
                          <small>{[t.responsavel || 'Sem responsável', t.prazo && `até ${dataBR(t.prazo)}`].filter(Boolean).join(' · ')}</small>
                        </span>
                      </label>
                      {pode.atender && (
                        <button
                          type="button"
                          className="dicone dicone--perigo"
                          title="Apagar"
                          aria-label={`Apagar a tarefa ${t.titulo}`}
                          onClick={() =>
                            setApagando({ titulo: 'Apagar a tarefa?', mensagem: t.titulo, fazer: () => fazer('tarefa', () => apagarTarefa(id, t.id)) })
                          }
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="dcaixa">
              <h2>Arquivos</h2>
              {dados.anexos.length > 0 ? (
                <ListaDeArquivos
                  arquivos={dados.anexos.map((a) => ({ ...a, detalhe: a.autor, podeTirar: aberta && (a.meu || pode.gerenciar) }))}
                  aoLer={async (anexo) => (await lerAnexo(id, anexo)).conteudo}
                  aoTirar={(a) =>
                    setApagando({ titulo: 'Tirar o arquivo?', mensagem: a.nome, fazer: () => fazer('anexo', () => tirarAnexo(id, a.id)) })
                  }
                />
              ) : (
                <p className="dvazio">Nenhum arquivo.</p>
              )}
              {aberta && (
                <AreaDeArquivos
                  compacta
                  ocupado={ocupado === 'anexo'}
                  aoEscolher={(arquivos) =>
                    fazer('anexo', async () => {
                      let ultimo = dados
                      for (const arquivo of arquivos) ultimo = await agir(id, 'anexos', await prepararArquivo(arquivo))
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
                {aberta && pode.gerenciar && (
                  <button type="button" className="dlink" onClick={() => setModal({ tipo: 'editar' })}>
                    <Pencil size={14} aria-hidden="true" /> Alterar
                  </button>
                )}
              </header>
              <dl className="ddados">
                <dt>Categoria</dt>
                <dd>{categoriaDe(d)}</dd>
                <dt>Prioridade</dt>
                <dd>
                  <SeloPrioridade prioridade={d.prioridade} comCodigo />
                  {d.automatica && !d.aprovada && <small>classificação automática</small>}
                </dd>
                <dt>Responsável</dt>
                <dd>
                  {d.responsavel || 'A definir na aprovação'}
                  {pode.assumir && (
                    <button
                      type="button"
                      className="dlink"
                      title="Você passa a ser o responsável por esta demanda"
                      disabled={Boolean(ocupado)}
                      onClick={() => fazer('assumir', () => editarDemanda(id, { assumir: true }))}
                    >
                      Assumir
                    </button>
                  )}
                </dd>
                <dt>Primeiro retorno</dt>
                <dd>{d.primeiroRetornoEm ? dataHora(d.primeiroRetornoEm) : d.prazoRetorno ? `até ${dataBR(d.prazoRetorno)}` : 'Sem prazo'}</dd>
                <dt>Prazo</dt>
                <dd>{d.prazo ? dataBR(d.prazo) : 'A definir na aprovação'}</dd>
                <dt>Horas</dt>
                <dd>{duracao(d.minutos)}</dd>
                {d.projeto && (
                  <>
                    <dt>Projeto</dt>
                    <dd>{d.projeto}</dd>
                  </>
                )}
              </dl>
              {dados.doProjeto.length > 0 && (
                <>
                  <h3>Do mesmo projeto</h3>
                  <Curtas lista={dados.doProjeto} />
                </>
              )}
            </section>

            <Vinculos
              vinculos={dados.vinculos}
              podeMexer={pode.atender}
              aoVincular={(demandaId) => gravar(() => agir(id, 'vinculos', { demandaId }))}
              aoTirar={(outra) => fazer('vinculo', () => desvincular(id, outra))}
            />

            <section className="dcaixa">
              <h2>Histórico</h2>
              <Historico linhas={dados.historico} />
            </section>
          </aside>
        </div>
      </section>

      <ModalTexto pedido={pedido} aoFechar={() => setPedido(null)} aoEnviar={(acao, campos) => gravar(() => agir(id, acao, campos))} />
      {modal?.tipo === 'aprovar' && (
        <ModalAprovar d={d} opcoes={opcoes} sugestao={dados.sugestaoDePrazo} aoFechar={() => setModal(null)} aoEnviar={(c) => gravar(() => agir(id, 'aprovar', c))} />
      )}
      {modal?.tipo === 'terceiros' && (
        <ModalTerceiros opcoes={opcoes} aoFechar={() => setModal(null)} aoEnviar={(c) => gravar(() => agir(id, 'terceiros', c))} />
      )}
      {modal?.tipo === 'editar' && (
        <ModalEditar d={d} opcoes={opcoes} aoFechar={() => setModal(null)} aoEnviar={(c) => gravar(() => editarDemanda(id, c))} />
      )}
      {modal?.tipo === 'projeto' && (
        <ModalProjeto
          d={d}
          opcoes={opcoes}
          aoFechar={() => setModal(null)}
          aoEnviar={async (c) => {
            await gravar(() => agir(id, 'projeto', c))
            /* o projeto novo ja entra na lista da proxima conversao */
            carregarOpcoes().then(setOpcoes).catch(() => {})
          }}
        />
      )}
      {modal?.tipo === 'tarefa' && (
        <ModalTarefa opcoes={opcoes} aoFechar={() => setModal(null)} aoEnviar={(c) => gravar(() => agir(id, 'tarefas', c))} />
      )}
      {modal?.tipo === 'horas' && (
        <ModalHoras
          hora={modal.hora}
          opcoes={pode.gerenciar ? opcoes : null}
          aoFechar={() => setModal(null)}
          aoEnviar={(c) => gravar(() => (modal.hora ? editarHora(id, modal.hora.id, c) : agir(id, 'horas', c)))}
        />
      )}
      <Confirma
        aberto={Boolean(apagando)}
        titulo={apagando?.titulo ?? ''}
        mensagem={apagando?.mensagem}
        aoConfirmar={() => {
          apagando.fazer()
          setApagando(null)
        }}
        aoFechar={() => setApagando(null)}
      />
    </AppShell>
  )
}

const Voltar = () => (
  <Link to="/app/excelencia/demandas" className="dvoltar">
    <ChevronLeft size={16} aria-hidden="true" />
    Central de Demandas
  </Link>
)

function Curtas({ lista, aoTirar }) {
  return (
    <ul className="dcurtas">
      {lista.map((v) => (
        <li key={v.id}>
          <Link to={`/app/excelencia/demandas/${v.id}`}>
            <strong>{v.numero}</strong> {v.assunto}
          </Link>
          <SeloStatus status={v.status} />
          {aoTirar && (
            <button type="button" className="dicone dicone--perigo" title="Tirar" aria-label={`Tirar o vínculo com a ${v.numero}`} onClick={() => aoTirar(v.id)}>
              <Trash2 size={14} aria-hidden="true" />
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

/** A conversa com quem pediu e, na outra aba, as observacoes internas. */
function Mensagens({ d, pode, mensagens, aberta, ocupado, aoEnviar }) {
  const [interna, setInterna] = useState(false)
  const lista = mensagens.filter((m) => m.interna === interna)
  const internas = mensagens.filter((m) => m.interna).length
  const podeEscrever = interna || (pode.conversar && aberta)

  return (
    <section className="dcaixa">
      <div className="dtrocar" role="tablist" aria-label="Mensagens">
        <button type="button" role="tab" aria-selected={!interna} onClick={() => setInterna(false)}>
          Conversa com {d.solicitante.split(' ')[0]} ({mensagens.length - internas})
        </button>
        <button type="button" role="tab" aria-selected={interna} onClick={() => setInterna(true)}>
          Observações internas ({internas})
        </button>
      </div>
      <Conversa key={interna ? 'internas' : 'conversa'} mensagens={lista} vazio={interna ? 'Nenhuma observação. Só a Excelência vê o que estiver aqui.' : 'Nenhuma mensagem ainda.'} />
      {podeEscrever ? (
        <EscreverMensagem
          key={interna ? 'interna' : 'conversa'}
          rotulo={interna ? 'Nova observação interna' : `Mensagem para ${d.solicitante.split(' ')[0]}`}
          botao={interna ? 'Salvar observação' : 'Enviar'}
          ocupado={ocupado}
          aoEnviar={(texto) => aoEnviar({ texto, interna })}
        />
      ) : (
        aberta && <p className="dvazio">A conversa com quem pediu é da supervisão ou de quem tem essa permissão.</p>
      )}
    </section>
  )
}

/** As horas: o cronometro da propria pessoa e os registros de todos. */
function Horas({ d, pode, horas, podeContar, ocupado, aoLigar, aoAbrir, aoApagar }) {
  const minha = horas.find((h) => h.correndo && h.minha)
  const correndo = useCorrendo(minha?.inicio)
  return (
    <section className="dcaixa">
      <header className="dcaixa__topo">
        <h2>
          Horas <span className="dcaixa__total">{duracao(d.minutos)}</span>
        </h2>
        <div className="dcaixa__acoes">
          {(minha || podeContar) && (
            <button type="button" className={`dcronometro ${minha ? 'is-correndo' : ''}`.trim()} disabled={ocupado} onClick={() => aoLigar(!minha)}>
              {minha ? <Square size={13} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
              {minha ? `Parar (${duracao(correndo)})` : 'Iniciar cronômetro'}
            </button>
          )}
          <button type="button" className="dlink" onClick={() => aoAbrir(null)}>
            <Plus size={15} aria-hidden="true" /> Registrar horas
          </button>
        </div>
      </header>
      {horas.length === 0 ? (
        <p className="dvazio">Nenhuma hora registrada.</p>
      ) : (
        <ul className="dhoras">
          {horas.map((h) => (
            <li key={h.id}>
              <strong>{h.correndo ? 'Contando' : duracao(h.minutos)}</strong>
              <span>
                <span>{h.correndo ? 'Em atendimento agora' : h.descricao || 'Sem descrição'}</span>
                <small>
                  {h.nome} · {dataBR(h.dia)}
                  {h.automatico && ' · cronômetro'}
                </small>
              </span>
              {!h.correndo && (h.minha || pode.gerenciar) && (
                <span className="dhoras__acoes">
                  <button type="button" className="dicone" title="Corrigir" aria-label="Corrigir o registro" onClick={() => aoAbrir(h)}>
                    <Pencil size={14} aria-hidden="true" />
                  </button>
                  <button type="button" className="dicone dicone--perigo" title="Apagar" aria-label="Apagar o registro" onClick={() => aoApagar(h)}>
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Vinculos({ vinculos, podeMexer, aoVincular, aoTirar }) {
  const [numero, setNumero] = useState('')
  const [erro, setErro] = useState('')
  const enviar = async (e) => {
    e.preventDefault()
    if (!numero.trim()) return
    try {
      await aoVincular(numero)
      setNumero('')
    } catch (falha) {
      setErro(falha.message)
    }
  }
  return (
    <section className="dcaixa">
      <h2>Demandas relacionadas</h2>
      {vinculos.length > 0 ? <Curtas lista={vinculos} aoTirar={podeMexer ? aoTirar : undefined} /> : <p className="dvazio">Nenhuma.</p>}
      {podeMexer && (
        <form className="dvincular" onSubmit={enviar}>
          <CampoTexto
            aria-label="Número da outra demanda"
            placeholder="Número, como #012"
            value={numero}
            onChange={(e) => {
              setNumero(e.target.value)
              setErro('')
            }}
            erro={erro}
          />
          <button type="submit" className="acao acao--fraca" disabled={!numero.trim()}>
            Vincular
          </button>
        </form>
      )}
    </section>
  )
}
