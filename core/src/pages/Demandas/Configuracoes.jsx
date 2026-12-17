import { useCallback, useEffect, useState } from 'react'
import { Pencil, Plus, Trash2, X } from 'lucide-react'
import { useAcoesDoMais } from '@/components/AppShell/acoesDoMais'
import Button from '@/components/Button/Button'
import { CampoSelecao, CampoTexto } from '@/components/Campo/Campo'
import Confirma from '@/components/Confirma/Confirma'
import Modal from '@/components/Modal/Modal'
import { LIMITES_DEMANDA, PRIORIDADES, PRIORIDADE_POR_ID } from '@/domain/demandas'
import {
  apagarCategoria,
  apagarPrazo,
  apagarRegra,
  carregarConfig,
  criarCategoria,
  editarCategoria,
  gravarPrazo,
  gravarRegra,
} from '@/services/demandasService'
import { OPCOES_PRIORIDADE } from './ModaisDemanda'
import { SeloPrioridade } from './pecas'

const PARTES = [
  { id: 'categorias', rotulo: 'Categorias' },
  { id: 'regras', rotulo: 'Regras de prioridade' },
  { id: 'prazos', rotulo: 'Prazos de atendimento' },
]
const opcoes = (lista) => lista.map((x) => ({ valor: x.id, rotulo: x.nome }))
const diasUteis = (n) => (n === 0 ? 'no mesmo dia' : `${n} ${n === 1 ? 'dia útil' : 'dias úteis'}`)

/** As configuracoes da Central (`demandas_configurar`). */
export default function Configuracoes() {
  const [config, setConfig] = useState(null)
  const [erro, setErro] = useState('')
  const [parte, setParte] = useState('categorias')
  const [apagando, setApagando] = useState(null)

  useEffect(() => {
    carregarConfig()
      .then(setConfig)
      .catch((falha) => setErro(falha.message))
  }, [])

  /* cada gravacao devolve a lista que mudou */
  const gravar = useCallback(async (acao) => {
    const novo = await acao()
    setConfig((c) => ({ ...c, ...novo }))
    setErro('')
  }, [])
  const tentar = (acao) => gravar(acao).catch((falha) => setErro(falha.message))

  if (!config) {
    return erro ? (
      <p className="demandas__erro" role="alert">
        {erro}
      </p>
    ) : (
      <p className="dvazio">Carregando...</p>
    )
  }
  const Parte = { categorias: Categorias, regras: Regras, prazos: Prazos }[parte]
  return (
    <>
      <div className="dtrocar" role="tablist" aria-label="Configurações">
        {PARTES.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={parte === p.id}
            onClick={() => {
              setParte(p.id)
              setErro('')
            }}
          >
            {p.rotulo}
          </button>
        ))}
      </div>
      {erro && (
        <p className="demandas__erro" role="alert">
          {erro}
        </p>
      )}
      <Parte config={config} gravar={gravar} tentar={tentar} pedirApagar={setApagando} />
      <Confirma
        aberto={Boolean(apagando)}
        titulo={apagando?.titulo ?? ''}
        mensagem={apagando?.mensagem}
        aoConfirmar={() => {
          tentar(apagando.fazer)
          setApagando(null)
        }}
        aoFechar={() => setApagando(null)}
      />
    </>
  )
}

const Icones = ({ nome, aoEditar, aoApagar }) => (
  <span className="dlinha__acoes">
    {aoEditar && (
      <button type="button" className="dicone" title="Editar" aria-label={`Editar ${nome}`} onClick={aoEditar}>
        <Pencil size={14} aria-hidden="true" />
      </button>
    )}
    <button type="button" className="dicone dicone--perigo" title="Apagar" aria-label={`Apagar ${nome}`} onClick={aoApagar}>
      <Trash2 size={15} aria-hidden="true" />
    </button>
  </span>
)

/* ---------------- as categorias ---------------- */

function Categorias({ config, gravar, tentar, pedirApagar }) {
  const [editando, setEditando] = useState(null) // { titulo, nome, fazer }
  const novaCategoria = () => setEditando({ titulo: 'Nova categoria', nome: '', fazer: (nome) => criarCategoria(nome) })
  useAcoesDoMais([{ id: 'categoria', rotulo: 'Nova categoria', aoClicar: novaCategoria }])
  const linha = (c, sub) => (
    <div className={`dlinha ${sub ? 'dlinha--sub' : ''} ${c.ativa ? '' : 'is-inativa'}`.replace(/\s+/g, ' ').trim()}>
      <label className="dlinha__nome">
        <input type="checkbox" checked={c.ativa} onChange={(e) => tentar(() => editarCategoria(c.id, { ativa: e.target.checked }))} />
        <span>{c.nome}</span>
        {!c.ativa && <small>desativada</small>}
      </label>
      <Icones
        nome={c.nome}
        aoEditar={() => setEditando({ titulo: 'Mudar o nome', nome: c.nome, fazer: (nome) => editarCategoria(c.id, { nome }) })}
        aoApagar={() =>
          pedirApagar({
            titulo: `Apagar "${c.nome}"?`,
            mensagem: sub ? 'Ela sai da lista de quem pede.' : 'Ela e as subcategorias dela saem da lista de quem pede.',
            fazer: () => apagarCategoria(c.id),
          })
        }
      />
    </div>
  )
  return (
    <section className="dcaixa">
      <header className="dcaixa__topo">
        <h2>Categorias e subcategorias</h2>
        <button type="button" className="dlink" onClick={novaCategoria}>
          <Plus size={15} aria-hidden="true" /> Nova categoria
        </button>
      </header>
      <p className="ddetalhe__meta">Desmarcada, ela some da lista de quem pede e continua nas solicitações antigas.</p>
      <ul className="dlinhas">
        {config.categorias.map((c) => (
          <li key={c.id}>
            {linha(c, false)}
            {c.subcategorias.map((s) => (
              <div key={s.id}>{linha(s, true)}</div>
            ))}
            <button
              type="button"
              className="dlink dlinha--sub"
              onClick={() =>
                setEditando({ titulo: 'Nova subcategoria', subtitulo: `Em ${c.nome}`, nome: '', fazer: (nome) => criarCategoria(nome, c.id) })
              }
            >
              <Plus size={14} aria-hidden="true" /> Subcategoria
            </button>
          </li>
        ))}
      </ul>
      {editando && <ModalNome {...editando} aoFechar={() => setEditando(null)} aoEnviar={(nome) => gravar(() => editando.fazer(nome))} />}
    </section>
  )
}

function ModalNome({ titulo, subtitulo, nome: inicial, aoFechar, aoEnviar }) {
  const [nome, setNome] = useState(inicial)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const enviar = async (e) => {
    e.preventDefault()
    setEnviando(true)
    try {
      await aoEnviar(nome.trim())
      aoFechar()
    } catch (falha) {
      setErro(falha.message)
      setEnviando(false)
    }
  }
  return (
    <Modal aberto aoFechar={aoFechar} titulo={titulo} subtitulo={subtitulo} largura={420}>
      <form className="dform" onSubmit={enviar} noValidate>
        <CampoTexto
          rotulo="Nome *"
          maxLength={80}
          autoFocus
          value={nome}
          onChange={(e) => {
            setNome(e.target.value)
            setErro('')
          }}
          erro={erro}
        />
        <footer className="dform__rodape">
          <Button type="submit" loading={enviando}>
            Salvar
          </Button>
        </footer>
      </form>
    </Modal>
  )
}

/* ---------------- as regras ---------------- */

function Regras({ config, gravar, tentar, pedirApagar }) {
  const [editando, setEditando] = useState(null) // {} = nova
  useAcoesDoMais([{ id: 'regra', rotulo: 'Nova regra', aoClicar: () => setEditando({}) }])
  const categoria = (r) => {
    const c = config.categorias.find((x) => x.id === r.categoriaId)
    return [c?.nome, c?.subcategorias.find((s) => s.id === r.subcategoriaId)?.nome].filter(Boolean).join(' › ')
  }
  return (
    <section className="dcaixa">
      <header className="dcaixa__topo">
        <h2>Regras de prioridade</h2>
        <button type="button" className="dlink" onClick={() => setEditando({})}>
          <Plus size={15} aria-hidden="true" /> Nova regra
        </button>
      </header>
      <p className="ddetalhe__meta">
        A solicitação é classificada ao ser enviada. Se mais de uma regra servir, vale a mais crítica; se nenhuma servir, a supervisão
        define na aprovação.
      </p>
      {config.regras.length === 0 ? (
        <p className="dvazio">Nenhuma regra.</p>
      ) : (
        <ul className="dlinhas">
          {config.regras.map((r) => (
            <li key={r.id}>
              <div className={`dlinha ${r.ativa ? '' : 'is-inativa'}`.trim()}>
                <label className="dlinha__nome">
                  <input type="checkbox" checked={r.ativa} onChange={(e) => tentar(() => gravarRegra(r.id, { ...r, ativa: e.target.checked }))} />
                  <span>
                    {r.nome}
                    <small>
                      {[
                        categoria(r),
                        config.setores.find((s) => s.id === r.setorId)?.nome,
                        r.palavras.join(', '),
                        r.prazoDias !== null && `prazo: ${diasUteis(r.prazoDias)}`,
                        !r.ativa && 'desativada',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </span>
                </label>
                <SeloPrioridade prioridade={r.prioridade} comCodigo />
                <Icones
                  nome={r.nome}
                  aoEditar={() => setEditando(r)}
                  aoApagar={() => pedirApagar({ titulo: `Apagar a regra "${r.nome}"?`, mensagem: 'O que já foi classificado continua como está.', fazer: () => apagarRegra(r.id) })}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      {editando && (
        <ModalRegra regra={editando} config={config} aoFechar={() => setEditando(null)} aoEnviar={(c) => gravar(() => gravarRegra(editando.id, c))} />
      )}

      <h3>Como escolher a prioridade</h3>
      <dl className="dmatriz">
        {PRIORIDADES.map((p) => (
          <div key={p.id}>
            <dt>
              <SeloPrioridade prioridade={p.id} comCodigo />
            </dt>
            <dd>{p.criterio}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function ModalRegra({ regra, config, aoFechar, aoEnviar }) {
  const [c, setC] = useState({
    nome: regra.nome ?? '',
    categoriaId: regra.categoriaId ?? '',
    subcategoriaId: regra.subcategoriaId ?? '',
    setorId: regra.setorId ?? '',
    palavras: regra.palavras ?? [],
    prioridade: regra.prioridade ?? '',
    prazoDias: regra.prazoDias ?? '',
    ativa: regra.ativa ?? true,
  })
  const [palavra, setPalavra] = useState('')
  const [erro, setErro] = useState({})
  const [enviando, setEnviando] = useState(false)
  const mudar = (novo) => {
    setC((v) => ({ ...v, ...novo }))
    setErro({})
  }
  const subcategorias = config.categorias.find((x) => x.id === c.categoriaId)?.subcategorias ?? []
  /* as novas palavras, sem repetir; a virgula separa varias */
  const comAsNovas = () => [...new Set([...c.palavras, ...palavra.split(',').map((p) => p.trim()).filter(Boolean)])]
  const guardarPalavra = () => {
    if (!palavra.trim()) return
    mudar({ palavras: comAsNovas() })
    setPalavra('')
  }
  const enviar = async (e) => {
    e.preventDefault()
    setEnviando(true)
    try {
      /* a palavra digitada e nao confirmada vai junto */
      await aoEnviar({ ...c, palavras: comAsNovas() })
      aoFechar()
    } catch (falha) {
      setErro({ [falha.campo ?? 'geral']: falha.message })
      setEnviando(false)
    }
  }
  return (
    <Modal aberto aoFechar={aoFechar} titulo={regra.id ? 'Editar a regra' : 'Cadastro de regra de prioridade'} largura={560}>
      <form className="dform" onSubmit={enviar} noValidate>
        <CampoTexto
          rotulo="Nome da regra *"
          placeholder="Indisponibilidade da Atmosfera"
          maxLength={120}
          value={c.nome}
          onChange={(e) => mudar({ nome: e.target.value })}
          erro={erro.nome}
        />
        <div className="dform__dupla">
          <CampoSelecao
            rotulo="Categoria"
            opcoes={[{ valor: '', rotulo: 'Qualquer uma' }, ...opcoes(config.categorias)]}
            value={c.categoriaId}
            onChange={(e) => mudar({ categoriaId: e.target.value, subcategoriaId: '' })}
            erro={erro.categoriaId}
          />
          <CampoSelecao
            rotulo="Subcategoria"
            opcoes={[{ valor: '', rotulo: 'Qualquer uma' }, ...opcoes(subcategorias)]}
            value={c.subcategoriaId}
            onChange={(e) => mudar({ subcategoriaId: e.target.value })}
            erro={erro.subcategoriaId}
          />
        </div>
        <CampoSelecao
          rotulo="Departamento"
          opcoes={[{ valor: '', rotulo: 'Qualquer um' }, ...opcoes(config.setores)]}
          value={c.setorId}
          onChange={(e) => mudar({ setorId: e.target.value })}
        />
        <div>
          <CampoTexto
            rotulo="Palavras-chave"
            dica="Enter ou vírgula para adicionar. Basta uma delas aparecer no assunto ou na descrição."
            value={palavra}
            maxLength={200}
            onChange={(e) => {
              setPalavra(e.target.value)
              setErro({})
            }}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ',') && palavra.trim()) {
                e.preventDefault()
                guardarPalavra()
              }
            }}
            onBlur={guardarPalavra}
            erro={erro.palavras}
            disabled={c.palavras.length >= LIMITES_DEMANDA.palavras}
          />
          {c.palavras.length > 0 && (
            <ul className="dpalavras">
              {c.palavras.map((p) => (
                <li key={p}>
                  {p}
                  <button type="button" aria-label={`Tirar ${p}`} onClick={() => mudar({ palavras: c.palavras.filter((x) => x !== p) })}>
                    <X size={13} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="dform__dupla">
          <CampoSelecao
            rotulo="Prioridade atribuída *"
            vazio="Escolha a prioridade"
            opcoes={OPCOES_PRIORIDADE}
            value={c.prioridade}
            onChange={(e) => mudar({ prioridade: e.target.value })}
            erro={erro.prioridade}
            dica={PRIORIDADE_POR_ID[c.prioridade]?.criterio}
          />
          <CampoTexto
            rotulo="Prazo em dias úteis"
            inputMode="numeric"
            placeholder="O da configuração"
            value={c.prazoDias}
            onChange={(e) => mudar({ prazoDias: e.target.value.replace(/\D/g, '').slice(0, 3) })}
            erro={erro.prazoDias}
          />
        </div>
        <label className="dmarcar">
          <input type="checkbox" checked={c.ativa} onChange={(e) => mudar({ ativa: e.target.checked })} />
          Regra ativa
        </label>
        {erro.geral && (
          <p className="demandas__erro" role="alert">
            {erro.geral}
          </p>
        )}
        <footer className="dform__rodape">
          <Button type="submit" loading={enviando}>
            Salvar regra
          </Button>
        </footer>
      </form>
    </Modal>
  )
}

/* ---------------- os prazos ---------------- */

const TIPOS = [
  { valor: 'atendimento', rotulo: 'Atendimento' },
  { valor: 'retorno', rotulo: 'Primeiro retorno' },
]

function Prazos({ config, gravar, pedirApagar }) {
  const vazio = { tipo: 'atendimento', categoriaId: '', prioridade: '', dias: '' }
  const [c, setC] = useState(vazio)
  const [erro, setErro] = useState('')
  const mudar = (campo) => (e) => {
    setC((v) => ({ ...v, [campo]: campo === 'dias' ? e.target.value.replace(/\D/g, '').slice(0, 3) : e.target.value }))
    setErro('')
  }
  const salvar = async (e) => {
    e.preventDefault()
    try {
      await gravar(() => gravarPrazo(c))
      setC({ ...vazio, tipo: c.tipo })
    } catch (falha) {
      setErro(falha.message)
    }
  }
  const alvo = (p) =>
    [config.categorias.find((x) => x.id === p.categoriaId)?.nome, p.prioridade && `${p.prioridade} ${PRIORIDADE_POR_ID[p.prioridade].rotulo}`]
      .filter(Boolean)
      .join(' · ') || 'Todas as solicitações'

  return (
    <section className="dcaixa">
      <h2>Prazos de atendimento</h2>
      <p className="ddetalhe__meta">
        Em dias úteis: fim de semana e feriado não contam. Vale o mais específico, e a supervisão ainda pode mudar o prazo na aprovação.
      </p>
      <form className="dprazos" onSubmit={salvar} noValidate>
        <CampoSelecao rotulo="Prazo de" opcoes={TIPOS} value={c.tipo} onChange={mudar('tipo')} />
        <CampoSelecao
          rotulo="Categoria"
          opcoes={[{ valor: '', rotulo: 'Todas' }, ...opcoes(config.categorias)]}
          value={c.categoriaId}
          onChange={mudar('categoriaId')}
        />
        <CampoSelecao
          rotulo="Prioridade"
          opcoes={[{ valor: '', rotulo: 'Todas' }, ...OPCOES_PRIORIDADE]}
          value={c.prioridade}
          onChange={mudar('prioridade')}
        />
        <CampoTexto rotulo="Dias úteis" inputMode="numeric" value={c.dias} onChange={mudar('dias')} />
        <Button type="submit" disabled={c.dias === ''}>
          Salvar
        </Button>
      </form>
      {erro && (
        <p className="demandas__erro" role="alert">
          {erro}
        </p>
      )}
      {TIPOS.map((t) => {
        const linhas = config.prazos.filter((p) => p.tipo === t.valor)
        return (
          <div key={t.valor}>
            <h3>{t.rotulo}</h3>
            {linhas.length === 0 ? (
              <p className="dvazio">
                {t.valor === 'retorno' ? 'Nada cadastrado: valem 2 dias úteis.' : 'Nada cadastrado: a supervisão escolhe o dia na aprovação.'}
              </p>
            ) : (
              <ul className="dlinhas">
                {linhas.map((p) => (
                  <li key={p.id}>
                    <div className="dlinha">
                      <span className="dlinha__nome">{alvo(p)}</span>
                      <strong>{diasUteis(p.dias)}</strong>
                      <Icones
                        nome={alvo(p)}
                        aoEditar={() => setC({ tipo: p.tipo, categoriaId: p.categoriaId ?? '', prioridade: p.prioridade ?? '', dias: String(p.dias) })}
                        aoApagar={() => pedirApagar({ titulo: 'Apagar este prazo?', mensagem: `${alvo(p)}: ${diasUteis(p.dias)}.`, fazer: () => apagarPrazo(p.id) })}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      })}
    </section>
  )
}
