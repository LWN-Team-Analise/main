import { useMemo, useState } from 'react'
import { CalendarDays, ChevronRight, ExternalLink, Plus } from 'lucide-react'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import Modal from '@/components/Modal/Modal'
import { CampoArea, CampoPastilhas, CampoSelecao, CampoTexto } from '@/components/Campo/Campo'
import { CampoData } from '@/components/CampoData/CampoData'
import { Busca, Erro, Selo, Tela, emOpcoes, useCarregar, useEnvio, usePessoas } from '@/components/Quadro/Quadro'
import { useAcoesDoMais } from '@/components/AppShell/acoesDoMais'
import { simples } from '@/domain/demandas'
import {
  PRIORIDADES_TI,
  PRIORIDADE_TI_POR_ID,
  SITUACOES_DESENVOLVIMENTO,
  TIPOS_DESENVOLVIMENTO,
  TIPO_DESENVOLVIMENTO_POR_ID,
  numeroDoChamado,
  pesoDaPrioridade,
} from '@/domain/chamados'
import { dataBR } from '@/utils/formato'
import { carregarDesenvolvimento, excluirItem, salvarItem } from '@/services/tecnologiaService'

/* ============================================================
   DESENVOLVIMENTO (/app/excelencia/desenvolvimento), em Tecnologia e
   Segurança. Atualizacao 93.

   O quadro do que muda no site: da ideia ate publicado. `desenvolvimento_editar`
   cria, arrasta de coluna (ou avanca pela seta, no celular) e exclui. O que
   nasceu de um chamado mostra o numero dele.
   ============================================================ */

export default function Desenvolvimento() {
  const { dados, setDados, erro, ler } = useCarregar(carregarDesenvolvimento)
  const [busca, setBusca] = useState('')
  const [tipo, setTipo] = useState('')
  const [editando, setEditando] = useState(null)
  const [arrastado, setArrastado] = useState(null)
  const [sobre, setSobre] = useState('')
  const mover = useEnvio()
  const editar = Boolean(dados?.pode.editar)
  useAcoesDoMais([editar && { id: 'item', rotulo: 'Novo item', aoClicar: () => setEditando({}) }])

  const visiveis = useMemo(() => {
    const termos = simples(busca).split(/\s+/).filter(Boolean)
    return (dados?.itens ?? [])
      .filter((i) => {
        const texto = simples([i.titulo, i.descricao, i.tela, i.versao, i.responsavel].join(' '))
        return (!tipo || i.tipo === tipo) && termos.every((t) => texto.includes(t))
      })
      .sort((a, b) => pesoDaPrioridade(b.prioridade) - pesoDaPrioridade(a.prioridade))
  }, [dados, busca, tipo])

  const levar = (item, situacao) => {
    if (!item || item.situacao === situacao) return
    /* muda na hora; se o servidor recusar, rele o que vale */
    setDados((d) => ({ ...d, itens: d.itens.map((i) => (i.id === item.id ? { ...i, situacao } : i)) }))
    mover.enviar(() => salvarItem(item.id, { situacao })).then((ok) => ok || ler())
  }

  return (
    <Tela
      titulo="Desenvolvimento"
      lead="O que está sendo criado, melhorado e corrigido no site"
      dados={dados}
      erro={erro || mover.erro}
      acoes={
        editar && (
          <button type="button" className="acao acao--padrao" onClick={() => setEditando({})}>
            <Plus size={16} aria-hidden="true" />
            <span>Novo item</span>
          </button>
        )
      }
    >
      <div className="quadro__filtros">
        <Busca valor={busca} aoMudar={setBusca} rotulo="Pesquisar no quadro..." />
        <CampoSelecao
          aria-label="Tipo"
          vazio="Todos os tipos"
          opcoes={[{ valor: '', rotulo: 'Todos os tipos' }, ...emOpcoes(TIPOS_DESENVOLVIMENTO)]}
          value={tipo}
          onChange={(e) => setTipo(e.target.value)}
        />
      </div>
      <div className="qcolunas">
        {SITUACOES_DESENVOLVIMENTO.map((s, n) => {
          const itens = visiveis.filter((i) => i.situacao === s.id)
          const proxima = SITUACOES_DESENVOLVIMENTO[n + 1]
          return (
            <section
              key={s.id}
              className={`qcoluna ${sobre === s.id ? 'is-sobre' : ''}`.trim()}
              aria-label={s.rotulo}
              onDragOver={(e) => {
                if (!arrastado) return
                e.preventDefault()
                setSobre(s.id)
              }}
              onDragLeave={() => setSobre('')}
              onDrop={(e) => {
                e.preventDefault()
                levar(arrastado, s.id)
                setArrastado(null)
                setSobre('')
              }}
            >
              <h2>
                {s.rotulo} <span>{itens.length}</span>
              </h2>
              <ul>
                {itens.map((i) => (
                  <li
                    key={i.id}
                    draggable={editar}
                    onDragStart={() => setArrastado(i)}
                    onDragEnd={() => {
                      setArrastado(null)
                      setSobre('')
                    }}
                  >
                    <article className="qcartao">
                      <div className="qcartao__meta">
                        <Selo tom={TIPO_DESENVOLVIMENTO_POR_ID[i.tipo].tom}>{TIPO_DESENVOLVIMENTO_POR_ID[i.tipo].rotulo}</Selo>
                      </div>
                      <strong className="qcartao__titulo">{i.titulo}</strong>
                      <div className="qcartao__meta">
                        <span>Prioridade {PRIORIDADE_TI_POR_ID[i.prioridade].rotulo.toLowerCase()}</span>
                        {i.tela && <span>{i.tela}</span>}
                        {i.responsavel && <span>{i.responsavel}</span>}
                        {i.versao && <span>Versão {i.versao}</span>}
                        {i.chamadoId && <span>{numeroDoChamado(i.chamadoId)}</span>}
                        {i.previstoEm && i.situacao !== 'publicado' && (
                          <span className={i.previstoEm < dados.hoje ? 'dprazo' : ''} data-situacao={i.previstoEm < dados.hoje ? 'vencido' : undefined}>
                            <CalendarDays size={13} aria-hidden="true" />
                            {dataBR(i.previstoEm)}
                          </span>
                        )}
                        {i.link && (
                          <a className="dlink" href={i.link} target="_blank" rel="noopener noreferrer">
                            <ExternalLink size={13} aria-hidden="true" />
                            Link
                          </a>
                        )}
                      </div>
                      <div className="qcartao__rodape">
                        <button type="button" className="dlink" onClick={() => setEditando(i)}>
                          {editar ? 'Editar' : 'Ver'}
                        </button>
                        {editar && proxima && (
                          <button type="button" className="dlink" onClick={() => levar(i, proxima.id)} aria-label={`Levar ${i.titulo} para ${proxima.rotulo}`}>
                            {proxima.rotulo}
                            <ChevronRight size={14} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </article>
                  </li>
                ))}
              </ul>
              {itens.length === 0 && <p className="dvazio">Nada aqui.</p>}
            </section>
          )
        })}
      </div>
      {editando && <ModalItem item={editando.id ? editando : null} editar={editar} aoMudar={ler} aoFechar={() => setEditando(null)} />}
    </Tela>
  )
}

const NOVO = { titulo: '', descricao: '', tipo: 'melhoria', situacao: 'ideia', prioridade: 'media', tela: '', versao: '', link: '', previstoEm: '', responsavelId: '' }

function ModalItem({ item, editar, aoMudar, aoFechar }) {
  const pessoas = usePessoas()
  const [form, setForm] = useState(() => Object.fromEntries(Object.keys(NOVO).map((c) => [c, item?.[c] ?? NOVO[c]])))
  const [excluindo, setExcluindo] = useState(false)
  const { enviando, erro, enviar } = useEnvio()
  const mudar = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e?.target ? e.target.value : (e ?? '') }))
  const terminar = (fazer) =>
    enviar(async () => {
      await fazer()
      await aoMudar()
      aoFechar()
    })

  if (!editar) {
    return (
      <Modal aberto aoFechar={aoFechar} titulo={item.titulo} largura={560}>
        <p className="qcartao__texto">{item.descricao || 'Sem descrição.'}</p>
      </Modal>
    )
  }
  return (
    <Modal aberto aoFechar={aoFechar} titulo={item ? 'Editar item' : 'Novo item'} largura={640}>
      <form
        className="quadro-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          terminar(() => salvarItem(item?.id, form))
        }}
      >
        <CampoTexto rotulo="Título" value={form.titulo} onChange={mudar('titulo')} maxLength={150} />
        <CampoPastilhas rotulo="Tipo" opcoes={emOpcoes(TIPOS_DESENVOLVIMENTO)} valor={form.tipo} aoMudar={mudar('tipo')} />
        <CampoArea rotulo="Descrição" value={form.descricao} onChange={mudar('descricao')} maxLength={4000} linhas={4} />
        <div className="quadro-form__dupla">
          <CampoSelecao rotulo="Etapa" opcoes={emOpcoes(SITUACOES_DESENVOLVIMENTO)} value={form.situacao} onChange={mudar('situacao')} />
          <CampoSelecao rotulo="Prioridade" opcoes={emOpcoes(PRIORIDADES_TI)} value={form.prioridade} onChange={mudar('prioridade')} />
          <CampoTexto rotulo="Tela do site" value={form.tela} onChange={mudar('tela')} maxLength={120} placeholder="Obras, Ponto, Login..." />
          <CampoSelecao
            rotulo="Responsável"
            vazio="Ninguém"
            opcoes={[{ valor: '', rotulo: 'Ninguém' }, ...pessoas]}
            busca="Procurar colaborador"
            value={form.responsavelId}
            onChange={mudar('responsavelId')}
          />
          <CampoData rotulo="Previsão" valor={form.previstoEm} aoMudar={mudar('previstoEm')} vazio="Sem previsão" />
          <CampoTexto rotulo="Versão" value={form.versao} onChange={mudar('versao')} maxLength={40} />
        </div>
        <CampoTexto rotulo="Link" type="url" value={form.link} onChange={mudar('link')} maxLength={1000} placeholder="https://" />
        <Erro>{erro}</Erro>
        <footer className="quadro-form__rodape">
          {item && (
            <button type="button" className="acao acao--fraca quadro-form__esquerda" onClick={() => setExcluindo(true)}>
              Excluir
            </button>
          )}
          <Button type="submit" loading={enviando} disabled={!form.titulo.trim()}>
            Salvar
          </Button>
        </footer>
      </form>
      <Confirma
        aberto={excluindo}
        nivel={1}
        titulo="Excluir o item"
        mensagem={`"${item?.titulo}" sai do quadro. Não dá para desfazer.`}
        rotuloConfirmar="Excluir"
        aoConfirmar={() => terminar(() => excluirItem(item.id))}
        aoFechar={() => setExcluindo(false)}
      />
    </Modal>
  )
}
