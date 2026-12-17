import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import AppShell from '@/components/AppShell/AppShell'
import { pedirNovidades } from '@/components/AppShell/novidades'
import Button from '@/components/Button/Button'
import { CampoArea } from '@/components/Campo/Campo'
import Estrelas from '@/components/Estrelas/Estrelas'
import { ENCERRADAS, LIMITES_DEMANDA } from '@/domain/demandas'
import { agir, carregarDemanda, lerAnexo, tirarAnexo } from '@/services/demandasService'
import { dataBR, dataHora } from '@/utils/formato'
import {
  AreaDeArquivos,
  Conversa,
  Historico,
  LinhaDeArquivo,
  ModalTexto,
  SeloPrazo,
  SeloStatus,
  baixarArquivo,
  categoriaDe,
  prepararArquivo,
} from './pecas'
import './Demandas.css'

const EU = 'solicitante'

/** /app/solicitacoes/:id — a solicitacao do lado de quem pediu. */
export default function Solicitacao() {
  const { id } = useParams()
  const { state } = useLocation()
  const [dados, setDados] = useState(null)
  const [erro, setErro] = useState('')
  const [recado, setRecado] = useState(state?.recado ?? '')
  const [mensagem, setMensagem] = useState('')
  const [ocupado, setOcupado] = useState('')
  const [pedido, setPedido] = useState(null)

  useEffect(() => {
    setDados(null)
    carregarDemanda(id, EU)
      .then(setDados)
      .catch((falha) => setErro(falha.message))
  }, [id])

  /* faz, mostra o resultado e acerta o sino (a resposta ou a nota tira a pendencia) */
  const fazer = useCallback(async (nome, acao) => {
    setOcupado(nome)
    setErro('')
    try {
      setDados(await acao())
      pedirNovidades()
      return true
    } catch (falha) {
      setErro(falha.message)
      return false
    } finally {
      setOcupado('')
    }
  }, [])

  const d = dados?.demanda
  const aberta = d && !ENCERRADAS.includes(d.status)

  const anexar = (arquivos) =>
    fazer('anexo', async () => {
      let ultimo = dados
      for (const arquivo of arquivos) ultimo = await agir(id, 'anexos', await prepararArquivo(arquivo), EU)
      return ultimo
    })

  const enviarMensagem = async (e) => {
    e.preventDefault()
    if (!mensagem.trim()) return
    if (await fazer('mensagem', () => agir(id, 'mensagens', { texto: mensagem.trim() }, EU))) setMensagem('')
  }

  return (
    <AppShell>
      <section className="demandas demandas--estreita">
        <Link to="/app/solicitacoes" className="dvoltar">
          <ChevronLeft size={16} aria-hidden="true" />
          Minhas solicitações
        </Link>
        {recado && (
          <p className="recado" role="status">
            {recado}
            <button type="button" onClick={() => setRecado('')} aria-label="Fechar aviso">
              ×
            </button>
          </p>
        )}
        {erro && (
          <p className="demandas__erro" role="alert">
            {erro}
          </p>
        )}
        {!dados && !erro && <p className="dvazio">Carregando...</p>}

        {d && (
          <>
            <header className="dcaixa ddetalhe__topo">
              <div className="ddetalhe__linha">
                <span className="dcartao__numero">{d.numero}</span>
                <SeloStatus status={d.status} />
                <SeloPrazo d={d} />
              </div>
              <h1 className="ddetalhe__assunto">{d.assunto}</h1>
              <p className="ddetalhe__meta">
                {categoriaDe(d)} · aberta em {dataHora(d.criadoEm)}
                {d.responsavel && ` · com ${d.responsavel}`}
              </p>
              <p className="ddetalhe__texto">{d.descricao}</p>
              {aberta && !d.aprovada && (
                <div className="ddetalhe__acoes">
                  <button
                    type="button"
                    className="acao acao--fraca"
                    onClick={() =>
                      setPedido({
                        acao: 'cancelar',
                        titulo: 'Cancelar a solicitação?',
                        rotulo: 'Motivo (opcional)',
                        botao: 'Cancelar solicitação',
                        opcional: true,
                      })
                    }
                  >
                    Cancelar solicitação
                  </button>
                </div>
              )}
            </header>

            {d.resposta && (
              <section className="dcaixa ddestaque" data-tom={d.status === 'concluida' ? 'verde' : 'vermelho'}>
                <h2>{d.status === 'concluida' ? 'Resposta de conclusão' : 'Motivo'}</h2>
                <p className="ddetalhe__texto">{d.resposta}</p>
                {d.encerradaEm && <small>{dataHora(d.encerradaEm)}</small>}
              </section>
            )}

            {d.status === 'concluida' && <Avaliacao d={d} aoEnviar={(campos) => fazer('avaliacao', () => agir(id, 'avaliacao', campos, EU))} ocupado={ocupado === 'avaliacao'} />}

            <section className="dcaixa">
              <h2>Conversa com a Excelência</h2>
              <Conversa mensagens={dados.mensagens} vazio="Nenhuma mensagem ainda." />
              {aberta && (
                <form className="dform" onSubmit={enviarMensagem}>
                  <CampoArea
                    rotulo={d.status === 'aguardando_informacoes' ? 'Responda o que a Excelência perguntou' : 'Nova mensagem'}
                    linhas={2}
                    maxLength={LIMITES_DEMANDA.texto}
                    value={mensagem}
                    onChange={(e) => setMensagem(e.target.value)}
                  />
                  <footer className="dform__rodape">
                    <Button type="submit" loading={ocupado === 'mensagem'} disabled={!mensagem.trim()}>
                      Enviar
                    </Button>
                  </footer>
                </form>
              )}
            </section>

            <section className="dcaixa">
              <h2>Arquivos</h2>
              {dados.anexos.length > 0 ? (
                <ul className="darquivos">
                  {dados.anexos.map((a) => (
                    <LinhaDeArquivo
                      key={a.id}
                      nome={a.nome}
                      tipo={a.tipo}
                      tamanho={a.tamanho}
                      detalhe={a.autor}
                      aoBaixar={() => lerAnexo(id, a.id, EU).then(baixarArquivo).catch((f) => setErro(f.message))}
                      aoTirar={a.meu && aberta ? () => fazer('anexo', () => tirarAnexo(id, a.id, EU)) : undefined}
                    />
                  ))}
                </ul>
              ) : (
                <p className="dvazio">Nenhum arquivo.</p>
              )}
              {aberta && <AreaDeArquivos compacta aoEscolher={anexar} ocupado={ocupado === 'anexo'} />}
            </section>

            <section className="dcaixa">
              <h2>Andamento</h2>
              {d.prazo && <p className="ddetalhe__meta">Prazo do atendimento: {dataBR(d.prazo)}</p>}
              <Historico linhas={dados.historico} />
            </section>
          </>
        )}
      </section>

      <ModalTexto
        pedido={pedido}
        aoFechar={() => setPedido(null)}
        aoEnviar={async (acao, campos) => {
          setDados(await agir(id, acao, campos, EU))
          pedirNovidades()
        }}
      />
    </AppShell>
  )
}

/** "Como foi seu atendimento?": as estrelas e um comentario, uma vez so. */
function Avaliacao({ d, aoEnviar, ocupado }) {
  const [nota, setNota] = useState(0)
  const [comentario, setComentario] = useState('')
  if (d.nota) {
    return (
      <section className="dcaixa davaliacao">
        <h2>Sua avaliação</h2>
        <Estrelas nota={d.nota} tamanho={26} />
        <span className="sr-only">{d.nota} de 5</span>
        {d.notaComentario && <p className="ddetalhe__texto">{d.notaComentario}</p>}
      </section>
    )
  }
  return (
    <section className="dcaixa davaliacao">
      <h2>Como foi seu atendimento?</h2>
      <Estrelas nota={nota} tamanho={34} aoEscolher={setNota} rotulo="Nota do atendimento" />
      <CampoArea
        aria-label="Comentário sobre o atendimento"
        placeholder="Deixe um comentário sobre o atendimento (opcional)."
        linhas={3}
        maxLength={LIMITES_DEMANDA.texto}
        value={comentario}
        onChange={(e) => setComentario(e.target.value)}
      />
      <Button type="button" loading={ocupado} disabled={!nota} onClick={() => aoEnviar({ nota, comentario: comentario.trim() })}>
        Enviar avaliação
      </Button>
    </section>
  )
}
