import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Ban, CheckCircle2, CircleDot, Hourglass, MessageSquare, PlayCircle, Plus, Send } from 'lucide-react'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import Modal from '@/components/Modal/Modal'
import { CampoArea, CampoPastilhas, CampoSelecao, CampoTexto } from '@/components/Campo/Campo'
import { Busca, Cartoes, Erro, Selo, Tela, emOpcoes, useCarregar, useEnvio, usePessoas } from '@/components/Quadro/Quadro'
import { useAcoesDoMais } from '@/components/AppShell/acoesDoMais'
import { pedirNovidades } from '@/components/AppShell/novidades'
import { useDados } from '@/context/DadosContext'
import { simples } from '@/domain/demandas'
import {
  CATEGORIAS_CHAMADO,
  CATEGORIA_POR_ID,
  CHAMADO_ENCERRADO,
  PRIORIDADES_TI,
  PRIORIDADE_TI_POR_ID,
  SITUACOES_CHAMADO,
  SITUACAO_CHAMADO_POR_ID,
  numeroDoChamado,
  pesoDaPrioridade,
} from '@/domain/chamados'
import { dataHora } from '@/utils/formato'
import {
  abrirChamado,
  cancelarChamado,
  carregarChamado,
  carregarChamados,
  escreverNoChamado,
  mudarChamado,
  salvarItem,
} from '@/services/tecnologiaService'

/* ============================================================
   CHAMADOS DE TI. Atualizacao 93. A mesma tela em dois lugares:

   /app/suporte (Seu espaço, `meus`)      cada um abre o seu, acompanha e
                                          responde quem atende
   /app/excelencia/chamados (Tecnologia)  todos; `chamados_atender` assume,
                                          muda a situacao e resolve

   ?chamado=<id> ja abre o chamado (o endereco que o sino usa).
   ============================================================ */

const ICONES = { aberto: CircleDot, em_atendimento: PlayCircle, aguardando: Hourglass, resolvido: CheckCircle2, cancelado: Ban }
/* os que esperam atendimento primeiro, do mais urgente ao menos */
const ordem = (a, b) =>
  CHAMADO_ENCERRADO.includes(a.situacao) - CHAMADO_ENCERRADO.includes(b.situacao) ||
  (CHAMADO_ENCERRADO.includes(a.situacao) ? 0 : pesoDaPrioridade(b.prioridade) - pesoDaPrioridade(a.prioridade)) ||
  Number(b.id) - Number(a.id)

export default function Chamados({ meus = false }) {
  const ler = useCallback(() => carregarChamados(meus), [meus])
  const { dados, erro, ler: reler } = useCarregar(ler)
  const [parametros, setParametros] = useSearchParams()
  const aberto = parametros.get('chamado')
  const [situacao, setSituacao] = useState('')
  const [categoria, setCategoria] = useState('')
  const [busca, setBusca] = useState('')
  const [abrindo, setAbrindo] = useState(false)
  useAcoesDoMais([dados && { id: 'chamado', rotulo: 'Abrir chamado', aoClicar: () => setAbrindo(true) }])

  const mostrar = (id) => setParametros(id ? { chamado: id } : {}, { replace: true })
  const mudou = () => {
    reler()
    pedirNovidades()
  }
  const filtrados = useMemo(() => {
    const termos = simples(busca).split(/\s+/).filter(Boolean)
    return (dados?.chamados ?? [])
      .filter((c) => {
        const texto = simples([numeroDoChamado(c.id), c.titulo, c.descricao, c.solicitante, c.responsavel].join(' '))
        return (!categoria || c.categoria === categoria) && termos.every((t) => texto.includes(t))
      })
      .sort(ordem)
  }, [dados, busca, categoria])
  const visiveis = filtrados.filter((c) => !situacao || c.situacao === situacao)

  return (
    <Tela
      titulo={meus ? 'Suporte de TI' : 'Chamados'}
      lead={meus ? 'Computador, internet, acesso ou o site com problema? Abra um chamado e acompanhe por aqui.' : 'Tecnologia e Segurança'}
      dados={dados}
      erro={erro}
      acoes={
        <button type="button" className="acao acao--padrao" onClick={() => setAbrindo(true)}>
          <Plus size={16} aria-hidden="true" />
          <span>Abrir chamado</span>
        </button>
      }
    >
      {dados && (
        <>
          <Cartoes
            itens={SITUACOES_CHAMADO.map((s) => ({ ...s, Icone: ICONES[s.id], total: filtrados.filter((c) => c.situacao === s.id).length }))}
            atual={situacao}
            aoEscolher={setSituacao}
          />
          <div className="quadro__filtros">
            <Busca valor={busca} aoMudar={setBusca} rotulo="Pesquisar chamado..." />
            <CampoSelecao
              aria-label="Categoria"
              opcoes={[{ valor: '', rotulo: 'Todas as categorias' }, ...emOpcoes(CATEGORIAS_CHAMADO)]}
              vazio="Todas as categorias"
              value={categoria}
              onChange={(e) => setCategoria(e.target.value)}
            />
          </div>
          {visiveis.length === 0 ? (
            <p className="dvazio">
              {dados.chamados.length ? 'Nenhum chamado com esses filtros.' : meus ? 'Você ainda não abriu nenhum chamado.' : 'Nenhum chamado aberto ainda.'}
            </p>
          ) : (
            <ul className="quadro__lista">
              {visiveis.map((c) => (
                <li key={c.id}>
                  <button type="button" className="cartaoq" onClick={() => mostrar(c.id)}>
                    <span className="cartaoq__topo">
                      <span className="cartaoq__titulo">{c.titulo}</span>
                      <Selo tom={SITUACAO_CHAMADO_POR_ID[c.situacao].tom}>{SITUACAO_CHAMADO_POR_ID[c.situacao].rotulo}</Selo>
                    </span>
                    <span className="cartaoq__meta">
                      <span>{numeroDoChamado(c.id)}</span>
                      <Selo tom={PRIORIDADE_TI_POR_ID[c.prioridade].tom}>{PRIORIDADE_TI_POR_ID[c.prioridade].rotulo}</Selo>
                      <span>{CATEGORIA_POR_ID[c.categoria]?.rotulo}</span>
                      {!meus && <span>{c.solicitante}</span>}
                      <span>{dataHora(c.criadoEm)}</span>
                      <span>{c.responsavel ? `Com ${c.responsavel}` : 'Sem responsável'}</span>
                      {c.mensagens > 0 && (
                        <span aria-label={`${c.mensagens} mensagens`}>
                          <MessageSquare size={13} aria-hidden="true" />
                          {c.mensagens}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {abrindo && (
        <ModalAbrir
          aoAbrir={() => {
            mudou()
            setAbrindo(false)
          }}
          aoFechar={() => setAbrindo(false)}
        />
      )}
      {aberto && <ModalChamado key={aberto} id={aberto} atende={!meus && Boolean(dados?.pode.atender)} aoMudar={mudou} aoFechar={() => mostrar(null)} />}
    </Tela>
  )
}

function ModalAbrir({ aoAbrir, aoFechar }) {
  const [form, setForm] = useState({ titulo: '', descricao: '', categoria: '', prioridade: 'media' })
  const { enviando, erro, enviar } = useEnvio()
  const mudar = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e?.target ? e.target.value : e }))
  return (
    <Modal aberto aoFechar={aoFechar} titulo="Abrir chamado" largura={560}>
      <form
        className="quadro-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          enviar(async () => {
            await abrirChamado(form)
            aoAbrir()
          })
        }}
      >
        <CampoTexto rotulo="Assunto" value={form.titulo} onChange={mudar('titulo')} maxLength={120} placeholder="A impressora do 2º andar não imprime" />
        <CampoSelecao rotulo="Categoria" vazio="Escolha a categoria" opcoes={emOpcoes(CATEGORIAS_CHAMADO)} value={form.categoria} onChange={mudar('categoria')} />
        <CampoPastilhas
          rotulo="Urgência"
          opcoes={emOpcoes(PRIORIDADES_TI)}
          valor={form.prioridade}
          aoMudar={mudar('prioridade')}
          dica={PRIORIDADE_TI_POR_ID[form.prioridade].ajuda}
        />
        <CampoArea
          rotulo="O que está acontecendo"
          value={form.descricao}
          onChange={mudar('descricao')}
          maxLength={4000}
          linhas={5}
          dica="Diga quando começou, em qual computador e a mensagem de erro, se aparecer. Não escreva senhas aqui."
        />
        <Erro>{erro}</Erro>
        <footer className="quadro-form__rodape">
          <Button type="submit" loading={enviando} disabled={!form.titulo.trim() || !form.descricao.trim() || !form.categoria}>
            Abrir chamado
          </Button>
        </footer>
      </form>
    </Modal>
  )
}

function ModalChamado({ id, atende, aoMudar, aoFechar }) {
  const { pode } = useDados()
  const pessoas = usePessoas()
  const ler = useCallback(() => carregarChamado(id), [id])
  const { dados: chamado, setDados: setChamado, erro: erroAoLer } = useCarregar(ler)
  const [texto, setTexto] = useState('')
  const [interna, setInterna] = useState(false)
  const [resolvendo, setResolvendo] = useState(false)
  const [solucao, setSolucao] = useState('')
  const [cancelando, setCancelando] = useState(false)
  const [levado, setLevado] = useState(false)
  const { enviando, erro, enviar } = useEnvio()

  if (!chamado) {
    return (
      <Modal aberto aoFechar={aoFechar} titulo="Chamado" largura={640}>
        {erroAoLer ? <Erro>{erroAoLer}</Erro> : <p className="dvazio">Carregando...</p>}
      </Modal>
    )
  }
  const encerrado = CHAMADO_ENCERRADO.includes(chamado.situacao)
  const fazer = (acao) =>
    enviar(async () => {
      setChamado(await acao())
      aoMudar()
    })
  const mudar = (campos) => fazer(() => mudarChamado(id, campos))
  const situacao = SITUACAO_CHAMADO_POR_ID[chamado.situacao]

  return (
    <Modal aberto aoFechar={aoFechar} titulo={chamado.titulo} subtitulo={`${numeroDoChamado(id)} · ${chamado.solicitante} · ${dataHora(chamado.criadoEm)}`} largura={680}>
      <div className="quadro-form">
        <div className="cartaoq__meta">
          <Selo tom={situacao.tom}>{situacao.rotulo}</Selo>
          <Selo tom={PRIORIDADE_TI_POR_ID[chamado.prioridade].tom}>Urgência {PRIORIDADE_TI_POR_ID[chamado.prioridade].rotulo.toLowerCase()}</Selo>
          <span>{CATEGORIA_POR_ID[chamado.categoria]?.rotulo}</span>
          <span>{chamado.responsavel ? `Com ${chamado.responsavel}` : 'Ainda sem responsável'}</span>
        </div>
        <p className="cartaoq__texto">{chamado.descricao}</p>

        {atende && (
          <div className="quadro-form__dupla">
            <CampoSelecao
              rotulo="Situação"
              opcoes={emOpcoes(SITUACOES_CHAMADO)}
              value={chamado.situacao}
              disabled={enviando}
              onChange={(e) => (e.target.value === 'resolvido' ? setResolvendo(true) : mudar({ situacao: e.target.value }))}
            />
            <CampoSelecao
              rotulo="Responsável"
              vazio="Ninguém"
              opcoes={[{ valor: '', rotulo: 'Ninguém' }, ...pessoas]}
              busca="Procurar colaborador"
              value={chamado.responsavelId}
              disabled={enviando}
              onChange={(e) => mudar({ responsavelId: e.target.value })}
            />
            <CampoSelecao rotulo="Urgência" opcoes={emOpcoes(PRIORIDADES_TI)} value={chamado.prioridade} disabled={enviando} onChange={(e) => mudar({ prioridade: e.target.value })} />
            <CampoSelecao rotulo="Categoria" opcoes={emOpcoes(CATEGORIAS_CHAMADO)} value={chamado.categoria} disabled={enviando} onChange={(e) => mudar({ categoria: e.target.value })} />
          </div>
        )}

        {resolvendo && !encerrado && (
          <>
            <CampoArea rotulo="Como foi resolvido" value={solucao} onChange={(e) => setSolucao(e.target.value)} maxLength={4000} linhas={3} dica="Quem abriu o chamado recebe este texto." />
            <footer className="quadro-form__rodape">
              <Button variant="ghost" onClick={() => setResolvendo(false)}>
                Voltar
              </Button>
              <Button loading={enviando} disabled={!solucao.trim()} onClick={() => mudar({ situacao: 'resolvido', solucao }).then((ok) => ok && setResolvendo(false))}>
                Encerrar como resolvido
              </Button>
            </footer>
          </>
        )}
        {chamado.situacao === 'resolvido' && chamado.solucao && (
          <div>
            <strong className="cartaoq__titulo">Como foi resolvido</strong>
            <p className="cartaoq__texto">{chamado.solucao}</p>
          </div>
        )}

        {chamado.conversa.length > 0 && (
          <ul className="qconversa">
            {chamado.conversa.map((m) => (
              <li key={m.id} className={m.interna ? 'is-interna' : ''}>
                <small>
                  {m.autor} · {dataHora(m.em)}
                  {m.interna && ' · nota interna, quem abriu não vê'}
                </small>
                {m.texto}
              </li>
            ))}
          </ul>
        )}
        {!encerrado && (chamado.meu || atende) && !resolvendo && (
          <form
            className="quadro-form"
            onSubmit={(e) => {
              e.preventDefault()
              fazer(() => escreverNoChamado(id, texto, interna)).then((ok) => ok && setTexto(''))
            }}
          >
            <CampoArea rotulo="Escrever" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={4000} linhas={2} />
            <footer className="quadro-form__rodape">
              {atende && (
                <label className="dmarcar quadro-form__esquerda">
                  <input type="checkbox" checked={interna} onChange={(e) => setInterna(e.target.checked)} />
                  Nota interna
                </label>
              )}
              <button type="submit" className="acao acao--padrao" disabled={enviando || !texto.trim()}>
                <Send size={15} aria-hidden="true" />
                Enviar
              </button>
            </footer>
          </form>
        )}
        <Erro>{erro}</Erro>

        <footer className="quadro-form__rodape">
          {chamado.meu && !encerrado && (
            <button type="button" className="acao acao--fraca quadro-form__esquerda" onClick={() => setCancelando(true)}>
              Cancelar chamado
            </button>
          )}
          {atende && pode('desenvolvimento_editar') && (
            <button
              type="button"
              className="acao acao--fraca"
              disabled={enviando || levado}
              onClick={() =>
                enviar(async () => {
                  await salvarItem(null, {
                    titulo: chamado.titulo,
                    descricao: chamado.descricao,
                    tipo: 'melhoria',
                    prioridade: chamado.prioridade,
                    chamadoId: chamado.id,
                  })
                  setLevado(true)
                })
              }
            >
              {levado ? 'Está no quadro de Desenvolvimento' : 'Levar para Desenvolvimento'}
            </button>
          )}
          {atende && chamado.situacao === 'aberto' && (
            <button type="button" className="acao acao--padrao" disabled={enviando} onClick={() => mudar({ situacao: 'em_atendimento' })}>
              Começar a atender
            </button>
          )}
        </footer>
      </div>
      <Confirma
        aberto={cancelando}
        nivel={1}
        titulo="Cancelar o chamado"
        mensagem="Ninguém mais vai atender este pedido. Se precisar, abra outro."
        rotuloConfirmar="Cancelar chamado"
        aoConfirmar={() => fazer(() => cancelarChamado(id))}
        aoFechar={() => setCancelando(false)}
      />
    </Modal>
  )
}
