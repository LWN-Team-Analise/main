import { useMemo, useState } from 'react'
import { CalendarDays, CheckCircle2, AlertTriangle, Heart, PlayCircle, Plus, Trash2 } from 'lucide-react'
import Avatar from '@/components/Avatar/Avatar'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import Modal from '@/components/Modal/Modal'
import { CampoArea, CampoPastilhas, CampoSelecao, CampoTexto } from '@/components/Campo/Campo'
import { CampoData } from '@/components/CampoData/CampoData'
import { Busca, Cartoes, Erro, Selo, Tela, emOpcoes, useCarregar, useEnvio, usePessoas } from '@/components/Quadro/Quadro'
import { useAuth } from '@/context/AuthContext'
import { useDados } from '@/context/DadosContext'
import { simples } from '@/domain/demandas'
import { COMPETENCIAS, COMPETENCIA_POR_ID, SITUACOES_PLANO, VALORES, VALOR_POR_ID, andamentoDoPlano } from '@/domain/cultura'
import { dataBR, dataHora } from '@/utils/formato'
import { carregarCultura, excluirPlano, excluirReconhecimento, reconhecer, salvarPlano } from '@/services/culturaService'

/* ============================================================
   DESENVOLVIMENTO E CULTURA (/app/excelencia/desenvolvimento-e-cultura),
   em Pessoas e Cultura. Atualizacao 93.

   Planos           o plano de desenvolvimento de cada pessoa: o objetivo, a
                    competencia, o prazo e as acoes. `cultura_editar` cria e
                    marca o que foi feito.
   Reconhecimentos  o mural: quem ve a tela reconhece um colega por um valor
                    da empresa, e ele recebe no sino.
   ============================================================ */

const ABAS = [
  { id: 'planos', rotulo: 'Planos de desenvolvimento' },
  { id: 'mural', rotulo: 'Reconhecimentos' },
]
const ICONES = { andamento: PlayCircle, atrasado: AlertTriangle, concluido: CheckCircle2 }

export default function Cultura() {
  const { dados, setDados, erro, ler } = useCarregar(carregarCultura)
  const [aba, setAba] = useState('planos')
  const [editando, setEditando] = useState(null)
  const [reconhecendo, setReconhecendo] = useState(false)
  const editar = Boolean(dados?.pode.editar)
  return (
    <Tela
      titulo="Desenvolvimento e Cultura"
      lead="Pessoas e Cultura"
      dados={dados}
      erro={erro}
      acoes={
        dados && (
          <>
            {editar && (
              <button type="button" className="acao acao--fraca" onClick={() => setEditando({})}>
                <Plus size={16} aria-hidden="true" />
                <span>Novo plano</span>
              </button>
            )}
            <button type="button" className="acao acao--padrao" onClick={() => setReconhecendo(true)}>
              <Heart size={16} aria-hidden="true" />
              <span>Reconhecer um colega</span>
            </button>
          </>
        )
      }
    >
      <nav className="dabas" aria-label="Desenvolvimento e Cultura">
        {ABAS.map((a) => (
          <button key={a.id} type="button" className={`dabas__aba ${aba === a.id ? 'is-atual' : ''}`.trim()} aria-current={aba === a.id ? 'page' : undefined} onClick={() => setAba(a.id)}>
            {a.rotulo}
          </button>
        ))}
      </nav>
      {dados &&
        (aba === 'planos' ? (
          <Planos dados={dados} editar={editar} setDados={setDados} aoEditar={setEditando} />
        ) : (
          <Mural dados={dados} editar={editar} aoMudar={ler} />
        ))}
      {editando && <ModalPlano plano={editando.id ? editando : null} aoMudar={ler} aoFechar={() => setEditando(null)} />}
      {reconhecendo && (
        <ModalReconhecer
          aoFechar={() => setReconhecendo(false)}
          aoMudar={() => {
            setAba('mural')
            return ler()
          }}
        />
      )}
    </Tela>
  )
}

function Planos({ dados, editar, setDados, aoEditar }) {
  const { pessoaPorId } = useDados()
  const [situacao, setSituacao] = useState('')
  const [busca, setBusca] = useState('')
  const { enviando, erro, enviar } = useEnvio()
  const filtrados = useMemo(() => {
    const termos = simples(busca).split(/\s+/).filter(Boolean)
    return dados.planos
      .map((p) => ({ ...p, andamento: andamentoDoPlano(p, dados.hoje) }))
      .filter((p) => termos.every((t) => simples(`${p.pessoa} ${p.objetivo} ${COMPETENCIA_POR_ID[p.competencia]?.rotulo}`).includes(t)))
  }, [dados, busca])
  const visiveis = filtrados.filter((p) => !situacao || p.andamento.situacao === situacao)

  const marcar = (plano, n) =>
    enviar(async () => {
      const { andamento: _andamento, ...campos } = plano
      const acoes = plano.acoes.map((a, i) => (i === n ? { ...a, feita: !a.feita } : a))
      const salvo = await salvarPlano(plano.id, { ...campos, acoes })
      setDados((d) => ({ ...d, planos: d.planos.map((p) => (p.id === salvo.id ? salvo : p)) }))
    })

  return (
    <>
      <Cartoes
        itens={SITUACOES_PLANO.map((s) => ({ ...s, Icone: ICONES[s.id], total: filtrados.filter((p) => p.andamento.situacao === s.id).length }))}
        atual={situacao}
        aoEscolher={setSituacao}
      />
      <Busca valor={busca} aoMudar={setBusca} rotulo="Pesquisar pessoa ou objetivo..." />
      <Erro>{erro}</Erro>
      {visiveis.length === 0 ? (
        <p className="dvazio">{dados.planos.length ? 'Nenhum plano com esses filtros.' : 'Nenhum plano de desenvolvimento criado ainda.'}</p>
      ) : (
        <ul className="quadro__grade">
          {visiveis.map((p) => {
            const s = SITUACOES_PLANO.find((x) => x.id === p.andamento.situacao)
            return (
              <li key={p.id}>
                <article className="qcartao quadro-tom" data-tom={s.tom}>
                  <div className="qcartao__topo">
                    <div className="qmarca">
                      <Avatar nome={p.pessoa} foto={pessoaPorId(p.usuarioId)?.foto ?? null} tamanho={36} />
                      <div>
                        <strong className="qcartao__titulo">{p.pessoa}</strong>
                        <small>{COMPETENCIA_POR_ID[p.competencia]?.rotulo}</small>
                      </div>
                    </div>
                    {p.prazo && (
                      <span className="dprazo" data-situacao={s.id === 'atrasado' ? 'vencido' : undefined}>
                        <CalendarDays size={13} aria-hidden="true" />
                        {dataBR(p.prazo)}
                      </span>
                    )}
                  </div>
                  <p className="qcartao__texto">{p.objetivo}</p>
                  <div className="qbarra" role="img" aria-label={`${p.andamento.pct}% feito`}>
                    <span style={{ width: `${p.andamento.pct}%` }} />
                  </div>
                  <span className="qcartao__meta">
                    {p.andamento.feitas} de {p.andamento.total} ações ({p.andamento.pct}%)
                  </span>
                  <ul className="qacoes">
                    {p.acoes.map((a, n) => (
                      <li key={n}>
                        <label className={a.feita ? 'is-feita' : ''}>
                          <input type="checkbox" checked={a.feita} disabled={!editar || enviando} onChange={() => marcar(p, n)} />
                          {a.texto}
                        </label>
                      </li>
                    ))}
                  </ul>
                  {p.observacao && <p className="qcartao__texto">{p.observacao}</p>}
                  {editar && (
                    <div className="qcartao__rodape">
                      <button type="button" className="dlink" onClick={() => aoEditar(p)}>
                        Editar
                      </button>
                    </div>
                  )}
                </article>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}

function Mural({ dados, editar, aoMudar }) {
  const { user } = useAuth()
  const { pessoaPorId } = useDados()
  const [valor, setValor] = useState('')
  const [apagando, setApagando] = useState(null)
  const { erro, enviar } = useEnvio()
  const visiveis = dados.reconhecimentos.filter((r) => !valor || r.valor === valor)
  return (
    <>
      <Cartoes itens={VALORES.map((v) => ({ ...v, total: dados.reconhecimentos.filter((r) => r.valor === v.id).length }))} atual={valor} aoEscolher={setValor} />
      <Erro>{erro}</Erro>
      {visiveis.length === 0 ? (
        <p className="dvazio">Nenhum reconhecimento por aqui ainda. Que tal começar?</p>
      ) : (
        <ul className="quadro__grade">
          {visiveis.map((r) => (
            <li key={r.id}>
              <article className="qcartao">
                <div className="qcartao__topo">
                  <div className="qmarca">
                    <Avatar nome={r.para} foto={pessoaPorId(r.paraId)?.foto ?? null} tamanho={36} />
                    <div>
                      <strong className="qcartao__titulo">{r.para}</strong>
                      <small>por {r.de}</small>
                    </div>
                  </div>
                  <Selo tom={VALOR_POR_ID[r.valor]?.tom}>{VALOR_POR_ID[r.valor]?.rotulo}</Selo>
                </div>
                <p className="qcartao__texto">{r.mensagem}</p>
                <div className="qcartao__meta">
                  <span>{dataHora(r.em)}</span>
                  {(editar || r.deId === String(user?.id)) && (
                    <button type="button" className="dlink" onClick={() => setApagando(r)}>
                      Apagar
                    </button>
                  )}
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
      <Confirma
        aberto={Boolean(apagando)}
        titulo="Apagar o reconhecimento"
        mensagem={`A mensagem para ${apagando?.para} sai do mural.`}
        aoConfirmar={() =>
          enviar(async () => {
            await excluirReconhecimento(apagando.id)
            await aoMudar()
          })
        }
        aoFechar={() => setApagando(null)}
      />
    </>
  )
}

function ModalPlano({ plano, aoMudar, aoFechar }) {
  const pessoas = usePessoas()
  const [form, setForm] = useState(() => ({
    usuarioId: plano?.usuarioId ?? '',
    objetivo: plano?.objetivo ?? '',
    competencia: plano?.competencia ?? '',
    prazo: plano?.prazo ?? '',
    acoes: plano?.acoes ?? [{ texto: '', feita: false }],
    observacao: plano?.observacao ?? '',
  }))
  const [excluindo, setExcluindo] = useState(false)
  const { enviando, erro, enviar } = useEnvio()
  const mudar = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e?.target ? e.target.value : (e ?? '') }))
  const mudarAcoes = (fazer) => setForm((f) => ({ ...f, acoes: fazer(f.acoes) }))
  const terminar = (fazer) =>
    enviar(async () => {
      await fazer()
      await aoMudar()
      aoFechar()
    })
  return (
    <Modal aberto aoFechar={aoFechar} titulo={plano ? 'Editar plano' : 'Novo plano de desenvolvimento'} largura={600}>
      <form
        className="quadro-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          terminar(() => salvarPlano(plano?.id, form))
        }}
      >
        <CampoSelecao rotulo="Pessoa" vazio="Escolha a pessoa" opcoes={pessoas} busca="Procurar colaborador" value={form.usuarioId} onChange={mudar('usuarioId')} />
        <CampoArea rotulo="Objetivo" value={form.objetivo} onChange={mudar('objetivo')} maxLength={500} linhas={2} placeholder="Assumir sozinho os relatórios de ensaio" />
        <div className="quadro-form__dupla">
          <CampoSelecao rotulo="Competência" vazio="Escolha" opcoes={emOpcoes(COMPETENCIAS)} value={form.competencia} onChange={mudar('competencia')} />
          <CampoData rotulo="Prazo" valor={form.prazo} aoMudar={mudar('prazo')} vazio="Sem prazo" />
        </div>
        <div>
          <span className="campo__rotulo">Ações</span>
          <ul className="qacoes">
            {form.acoes.map((a, n) => (
              <li key={n}>
                <CampoTexto
                  aria-label={`Ação ${n + 1}`}
                  value={a.texto}
                  maxLength={300}
                  placeholder="Fazer o curso, acompanhar uma obra..."
                  onChange={(e) => mudarAcoes((l) => l.map((x, i) => (i === n ? { ...x, texto: e.target.value } : x)))}
                />
                <button type="button" className="dicone dicone--perigo" aria-label={`Tirar a ação ${n + 1}`} onClick={() => mudarAcoes((l) => l.filter((_, i) => i !== n))}>
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          {form.acoes.length < 30 && (
            <button type="button" className="dlink" onClick={() => mudarAcoes((l) => [...l, { texto: '', feita: false }])}>
              <Plus size={14} aria-hidden="true" />
              Mais uma ação
            </button>
          )}
        </div>
        <CampoArea rotulo="Observações" value={form.observacao} onChange={mudar('observacao')} maxLength={2000} linhas={2} />
        <Erro>{erro}</Erro>
        <footer className="quadro-form__rodape">
          {plano && (
            <button type="button" className="acao acao--fraca quadro-form__esquerda" onClick={() => setExcluindo(true)}>
              Excluir
            </button>
          )}
          <Button type="submit" loading={enviando} disabled={!form.usuarioId || !form.objetivo.trim() || !form.competencia || !form.acoes.some((a) => a.texto.trim())}>
            Salvar
          </Button>
        </footer>
      </form>
      <Confirma
        aberto={excluindo}
        nivel={1}
        titulo="Excluir o plano"
        mensagem={`O plano de ${plano?.pessoa} sai da lista, com as ações marcadas. Não dá para desfazer.`}
        rotuloConfirmar="Excluir"
        aoConfirmar={() => terminar(() => excluirPlano(plano.id))}
        aoFechar={() => setExcluindo(false)}
      />
    </Modal>
  )
}

function ModalReconhecer({ aoMudar, aoFechar }) {
  const { user } = useAuth()
  const pessoas = usePessoas().filter((p) => p.valor !== String(user?.id))
  const [form, setForm] = useState({ paraId: '', valor: 'colaboracao', mensagem: '' })
  const { enviando, erro, enviar } = useEnvio()
  const mudar = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e?.target ? e.target.value : e }))
  return (
    <Modal aberto aoFechar={aoFechar} titulo="Reconhecer um colega" largura={520}>
      <form
        className="quadro-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          enviar(async () => {
            await reconhecer(form)
            await aoMudar()
            aoFechar()
          })
        }}
      >
        <CampoSelecao rotulo="Pessoa" vazio="Escolha a pessoa" opcoes={pessoas} busca="Procurar colaborador" value={form.paraId} onChange={mudar('paraId')} />
        <CampoPastilhas rotulo="Valor" opcoes={emOpcoes(VALORES)} valor={form.valor} aoMudar={mudar('valor')} />
        <CampoArea rotulo="O que a pessoa fez" value={form.mensagem} onChange={mudar('mensagem')} maxLength={600} linhas={4} dica="A pessoa recebe esta mensagem no sino." />
        <Erro>{erro}</Erro>
        <footer className="quadro-form__rodape">
          <Button type="submit" loading={enviando} disabled={!form.paraId || !form.mensagem.trim()}>
            Enviar
          </Button>
        </footer>
      </form>
    </Modal>
  )
}
