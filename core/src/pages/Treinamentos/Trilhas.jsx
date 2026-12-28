import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Award, Check, ChevronDown, Lock, Play, Plus, Trash2, TriangleAlert } from 'lucide-react'
import Avatar from '@/components/Avatar/Avatar'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import Modal from '@/components/Modal/Modal'
import { CampoArea, CampoPastilhas, CampoTexto } from '@/components/Campo/Campo'
import { CampoData } from '@/components/CampoData/CampoData'
import Seletor from '@/components/Seletor/Seletor'
import { useAcoesDoMais } from '@/components/AppShell/acoesDoMais'
import { Busca, Erro, useEnvio } from '@/components/Quadro/Quadro'
import { useDados } from '@/context/DadosContext'
import { simples } from '@/domain/demandas'
import { LIMITES_TRILHA, SITUACAO_NA_TRILHA } from '@/domain/treinamentos'
import { carregarCertificado, carregarTrilhas, excluirTrilha, salvarTrilha } from '@/services/treinamentosService'
import Publico from '@/pages/Desempenho/Publico'
import { dataBR } from '@/utils/formato'

/* ============================================================
   AS TRILHAS DE APRENDIZAGEM (atualizacao 94)

   CardTrilha             em "Meus treinamentos": os treinamentos na ordem,
                          a situacao de cada um e quanto falta;
   AcompanhamentoTrilhas  em Acompanhamento > Trilhas: montar a trilha e
                          ver como cada pessoa esta nela.
   ============================================================ */

const Progresso = ({ pct, rotulo }) => (
  <span className="tr__barra trilha__barra" role="img" aria-label={rotulo}>
    <span style={{ width: `${pct}%` }} data-situacao="concluido" />
  </span>
)

const ICONES = { concluido: Check, pendente: TriangleAlert, disponivel: Play, bloqueado: Lock }

function Situacao({ item }) {
  const Icone = ICONES[item.situacao]
  return (
    <span className="trilha__situacao" data-situacao={item.situacao}>
      <Icone size={13} strokeWidth={2.4} aria-hidden="true" />
      {SITUACAO_NA_TRILHA[item.situacao]}
    </span>
  )
}

/* ------------------------------------------------------------
   A trilha de quem assiste
   ------------------------------------------------------------ */

/** `titulos`: Map id -> treinamento. `aoAbrir(id)` abre o video. */
export function CardTrilha({ trilha: r, titulos, aoAbrir }) {
  const { enviando, erro, enviar } = useEnvio()
  /* a terminada nasce fechada: os videos continuam la para rever */
  const [aberta, setAberta] = useState(!r.concluida)
  const proximo = r.itens.find((i) => i.situacao === 'pendente' || i.situacao === 'disponivel')

  /* so aqui o PDF e a biblioteca dele descem */
  const certificado = () =>
    enviar(async () => {
      const [dados, { baixarCertificado }] = await Promise.all([carregarCertificado(r.id), import('./certificado')])
      await baixarCertificado(dados)
    })

  return (
    <li className="trilha" data-concluida={r.concluida || undefined}>
      <div className="trilha__topo">
        <div className="trilha__nome">
          {r.assunto && <span className="trilha__assunto">{r.assunto}</span>}
          <h3>Trilha — {r.titulo}</h3>
          <span className="trilha__meta">
            {r.itens.length} {r.itens.length === 1 ? 'treinamento' : 'treinamentos'}
            {r.prazo && !r.concluida && (
              <em className={r.atrasada ? 'is-atrasado' : ''}>
                {' '}
                · {r.atrasada ? 'atrasada, ' : ''}até {dataBR(r.prazo)}
              </em>
            )}
            {r.sequencial && !r.concluida && ' · na ordem'}
          </span>
        </div>
        <div className="trilha__acoes">
          {r.certificado && (
            <button type="button" className="acao acao--fraca" disabled={enviando} onClick={certificado}>
              <Award size={16} aria-hidden="true" />
              {enviando ? 'Gerando...' : 'Certificado'}
            </button>
          )}
          {proximo && !r.concluida && (
            <button type="button" className="acao acao--padrao" onClick={() => aoAbrir(proximo.treinamentoId)}>
              {r.feitos > 0 || proximo.situacao === 'pendente' ? 'Continuar' : 'Começar'}
            </button>
          )}
        </div>
      </div>
      <div className="trilha__andamento">
        <Progresso pct={r.percentual} rotulo={`${r.percentual}% da trilha`} />
        <strong>{r.percentual}%</strong>
      </div>
      {r.descricao && <p className="trcard__desc">{r.descricao}</p>}
      <Erro>{erro}</Erro>
      <button type="button" className="trilha__abrir" aria-expanded={aberta} onClick={() => setAberta((v) => !v)}>
        {aberta ? 'Ocultar treinamentos' : 'Ver treinamentos'}
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {aberta && (
        <ol className="trilha__itens">
          {r.itens.map((i, n) => (
            <li key={i.treinamentoId}>
              <button type="button" disabled={i.situacao === 'bloqueado'} onClick={() => aoAbrir(i.treinamentoId)}>
                <span className="trilha__numero">{n + 1}.</span>
                <span className="trilha__titulo">
                  {titulos.get(i.treinamentoId)?.titulo ?? 'Treinamento'}
                  {(!i.obrigatorio || (i.prazo && i.prazo !== r.prazo && i.situacao !== 'concluido')) && (
                    <small className={i.atrasado ? 'is-atrasado' : ''}>
                      {[!i.obrigatorio && 'opcional', i.prazo && i.prazo !== r.prazo && i.situacao !== 'concluido' && `até ${dataBR(i.prazo)}`]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  )}
                </span>
                <Situacao item={i} />
              </button>
            </li>
          ))}
        </ol>
      )}
    </li>
  )
}

/* ------------------------------------------------------------
   Montar e acompanhar
   ------------------------------------------------------------ */

const PUBLICOS = [
  { valor: 'todos', rotulo: 'Toda a equipe' },
  { valor: 'setores', rotulo: 'Setores' },
  { valor: 'pessoas', rotulo: 'Pessoas' },
  { valor: 'novos', rotulo: 'Novos colaboradores' },
]

/**
 * `treinamentos`: todos os cadastrados, para montar a trilha. `partes`: o
 * "Treinamentos | Trilhas" da tela.
 */
export function AcompanhamentoTrilhas({ treinamentos, partes }) {
  const { cargoPorChave } = useDados()
  const [lista, setLista] = useState(null)
  const [erro, setErro] = useState('')
  const [editando, setEditando] = useState(null)
  const [vendo, setVendo] = useState(null)

  const ler = useCallback(async () => {
    try {
      setLista(await carregarTrilhas())
      setErro('')
    } catch (e) {
      setErro(e.message)
      setLista((atual) => atual ?? [])
    }
  }, [])

  useEffect(() => {
    ler()
  }, [ler])

  useAcoesDoMais([lista !== null && { id: 'trilha', rotulo: 'Nova trilha', aoClicar: () => setEditando({}) }])

  const publicoDe = (r) =>
    r.publico === 'setores'
      ? r.setores.map((c) => cargoPorChave(c)?.nome ?? c).join(', ')
      : r.publico === 'pessoas'
        ? `${r.pessoas.length} ${r.pessoas.length === 1 ? 'pessoa' : 'pessoas'}`
        : PUBLICOS.find((p) => p.valor === r.publico).rotulo

  /* os assuntos em ordem alfabetica; as sem assunto no fim */
  const grupos = useMemo(() => {
    const de = new Map()
    ;(lista ?? []).forEach((r) => de.set(r.assunto, [...(de.get(r.assunto) ?? []), r]))
    return [...de].sort(([a], [b]) => (a === '') - (b === '') || a.localeCompare(b, 'pt-BR'))
  }, [lista])

  if (lista === null) return <p className="tr__vazio">Carregando...</p>
  const aberta = lista.find((r) => r.id === vendo) ?? null

  return (
    <>
      <div className="tr__barra-acoes">
        {partes}
        <Button onClick={() => setEditando({})}>
          <Plus size={16} aria-hidden="true" /> Nova trilha
        </Button>
      </div>
      {erro && <p className="tr__erro">{erro}</p>}
      {lista.length === 0 && !erro && (
        <p className="tr__vazio">Nenhuma trilha ainda. Uma trilha junta vários treinamentos na ordem que você escolher.</p>
      )}
      {grupos.map(([assunto, trilhas]) => (
        <section key={assunto} className="tr__grupo">
          {(assunto || grupos.length > 1) && <h2 className="tr__secao">{assunto || 'Sem assunto'}</h2>}
          <ul className="tr__lista">
            {trilhas.map((r) => {
              const concluiram = r.participantes.filter((p) => p.concluida).length
              const atrasados = r.participantes.filter((p) => p.atrasada).length
              return (
                <li key={r.id} className={`tracomp ${r.ativo ? '' : 'is-inativo'}`.trim()}>
                  <div className="tracomp__topo">
                    <button type="button" className="tracomp__titulo" onClick={() => setVendo(r.id)} title="Ver andamento">
                      <strong>{r.titulo}</strong>
                      <span>
                        {[
                          publicoDe(r),
                          `${r.itens.length} ${r.itens.length === 1 ? 'treinamento' : 'treinamentos'}`,
                          r.sequencial && 'na ordem',
                          r.prazo && `até ${dataBR(r.prazo)}`,
                          r.publico === 'novos' && r.prazoDias && `${r.prazoDias} dias para concluir`,
                          !r.ativo && 'desativada',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </button>
                    <div className="tracomp__contagem">
                      <span className="tr__situacao" data-situacao={concluiram ? 'concluido' : 'nao_iniciou'}>
                        {concluiram} de {r.participantes.length} {concluiram === 1 ? 'concluiu' : 'concluíram'}
                      </span>
                      {atrasados > 0 && (
                        <span className="tr__situacao" data-situacao="assistindo">
                          {atrasados} com atraso
                        </span>
                      )}
                    </div>
                    <div className="tracomp__acoes">
                      <Button variant="ghost" onClick={() => setVendo(r.id)}>
                        Ver andamento
                      </Button>
                      <Button variant="ghost" onClick={() => setEditando(r)}>
                        Editar
                      </Button>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      {editando && (
        <ModalTrilha
          key={editando.id ?? 'nova'}
          trilha={editando}
          treinamentos={treinamentos}
          assuntos={grupos.map(([a]) => a).filter(Boolean)}
          aoFechar={() => setEditando(null)}
          aoSalvar={ler}
        />
      )}
      {aberta && <ModalAndamento key={aberta.id} trilha={aberta} treinamentos={treinamentos} aoFechar={() => setVendo(null)} />}
    </>
  )
}

/** Cada pessoa da trilha: a porcentagem e, ao abrir, cada treinamento. */
function ModalAndamento({ trilha: r, treinamentos, aoFechar }) {
  const { pessoaPorId, cargoPorChave } = useDados()
  const [busca, setBusca] = useState('')
  const titulos = new Map(treinamentos.map((t) => [t.id, t.titulo]))
  const pessoas = r.participantes
    .map((p) => ({ ...p, pessoa: pessoaPorId(p.usuarioId) }))
    .filter((p) => simples(p.pessoa?.nome ?? '').includes(simples(busca).trim()))
    .sort((a, b) => b.percentual - a.percentual || String(a.pessoa?.nome ?? '').localeCompare(String(b.pessoa?.nome ?? ''), 'pt-BR'))

  return (
    <Modal aberto aoFechar={aoFechar} titulo="Andamento da trilha" subtitulo={r.titulo} largura={720}>
      <div className="trstat">
        {r.participantes.length === 0 && <p className="tr__vazio">Ninguém deve fazer esta trilha agora.</p>}
        {r.participantes.length > 8 && <Busca valor={busca} aoMudar={setBusca} rotulo="Procurar pessoa..." />}
        <ul className="trilha__pessoas">
          {pessoas.map((p) => (
            <li key={p.usuarioId}>
              <details>
                <summary>
                  <Avatar nome={p.pessoa?.nome ?? '?'} foto={p.pessoa?.foto} tamanho={34} />
                  <span className="trstat__nome">
                    <strong>{p.pessoa?.nome ?? 'Pessoa'}</strong>
                    <em>{cargoPorChave(p.pessoa?.cargo)?.nome ?? ''}</em>
                  </span>
                  <span className="trilha__quanto">
                    <span>
                      {p.concluida
                        ? `Concluiu${p.concluidaEm ? ` em ${new Date(p.concluidaEm).toLocaleDateString('pt-BR')}` : ''}`
                        : `${p.feitos} de ${p.total}`}
                      {p.atrasada && <em className="is-atrasado"> · com atraso</em>}
                    </span>
                    <Progresso pct={p.percentual} rotulo={`${p.percentual}%`} />
                  </span>
                  <strong className="trilha__pct">{p.percentual}%</strong>
                  <ChevronDown size={16} aria-hidden="true" />
                </summary>
                <ol className="trilha__itens trilha__itens--so-ler">
                  {r.itens.map((i, n) => (
                    <li key={i.treinamentoId}>
                      <span className="trilha__numero">{n + 1}.</span>
                      <span className="trilha__titulo">{titulos.get(i.treinamentoId) ?? 'Treinamento'}</span>
                      <Situacao item={{ situacao: p.situacoes[i.treinamentoId] }} />
                    </li>
                  ))}
                </ol>
              </details>
            </li>
          ))}
        </ul>
        {r.participantes.length > 0 && pessoas.length === 0 && <p className="tr__vazio">Ninguém com esse nome.</p>}
      </div>
    </Modal>
  )
}

const VAZIA = {
  titulo: '',
  descricao: '',
  assunto: '',
  sequencial: true,
  publico: 'todos',
  setores: [],
  pessoas: [],
  prazo: '',
  prazoDias: '',
  certificado: true,
  ativo: true,
  itens: [],
}

function ModalTrilha({ trilha, treinamentos, assuntos, aoFechar, aoSalvar }) {
  const [form, setForm] = useState(() => ({
    ...VAZIA,
    ...Object.fromEntries(Object.keys(VAZIA).map((c) => [c, trilha[c] ?? VAZIA[c]])),
  }))
  const [apagando, setApagando] = useState(false)
  const { enviando, erro, enviar } = useEnvio()
  const mudar = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e?.target ? e.target.value : (e ?? '') }))
  const marcar = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.checked }))

  const porId = new Map(treinamentos.map((t) => [t.id, t]))
  const livres = treinamentos.filter((t) => t.ativo && !form.itens.some((i) => i.treinamentoId === t.id))
  const mudarItem = (n, campos) => setForm((f) => ({ ...f, itens: f.itens.map((i, k) => (k === n ? { ...i, ...campos } : i)) }))
  const mover = (n, para) =>
    setForm((f) => {
      const itens = [...f.itens]
      itens.splice(para, 0, itens.splice(n, 1)[0])
      return { ...f, itens }
    })

  const salvar = () =>
    enviar(async () => {
      await salvarTrilha(trilha.id, { ...form, prazo: form.prazo || null, prazoDias: form.prazoDias || null })
      await aoSalvar()
      aoFechar()
    })

  return (
    <>
      <Modal aberto aoFechar={aoFechar} titulo={trilha.id ? 'Editar trilha' : 'Nova trilha'} largura={720}>
        <div className="trform">
          <CampoTexto rotulo="Nome da trilha" value={form.titulo} onChange={mudar('titulo')} maxLength={LIMITES_TRILHA.titulo} placeholder="Explicando a Atmosfera" />
          <CampoTexto
            rotulo="Assunto, finalidade ou departamento (opcional)"
            value={form.assunto}
            onChange={mudar('assunto')}
            maxLength={LIMITES_TRILHA.assunto}
            list="trilha-assuntos"
            placeholder="Integração, Segurança, Comercial..."
            dica="As trilhas aparecem agrupadas por este nome."
          />
          <datalist id="trilha-assuntos">
            {assuntos.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
          <CampoArea rotulo="Descrição (opcional)" value={form.descricao} onChange={mudar('descricao')} maxLength={LIMITES_TRILHA.descricao} linhas={2} />

          <div className="trilha__montar">
            <span className="campo__rotulo">Treinamentos, na ordem</span>
            {form.itens.length > 0 && (
              <ol>
                {form.itens.map((i, n) => (
                  <li key={i.treinamentoId}>
                    <span className="trilha__numero">{n + 1}.</span>
                    <strong>{porId.get(i.treinamentoId)?.titulo ?? 'Treinamento'}</strong>
                    <span className="trilha__botoes">
                      <button type="button" className="dicone" disabled={n === 0} onClick={() => mover(n, n - 1)} aria-label="Subir" title="Subir">
                        <ArrowUp size={16} aria-hidden="true" />
                      </button>
                      <button type="button" className="dicone" disabled={n === form.itens.length - 1} onClick={() => mover(n, n + 1)} aria-label="Descer" title="Descer">
                        <ArrowDown size={16} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="dicone dicone--perigo"
                        onClick={() => setForm((f) => ({ ...f, itens: f.itens.filter((_, k) => k !== n) }))}
                        aria-label="Tirar da trilha"
                        title="Tirar da trilha"
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </span>
                    <div className="trilha__opcoes">
                      <label className="dmarcar">
                        <input type="checkbox" checked={i.obrigatorio} onChange={(e) => mudarItem(n, { obrigatorio: e.target.checked })} />
                        Obrigatório
                      </label>
                      <CampoData valor={i.prazo ?? ''} aoMudar={(v) => mudarItem(n, { prazo: v || null })} vazio="Sem prazo próprio" />
                      {i.prazo && (
                        <button type="button" className="trform__limpar" onClick={() => mudarItem(n, { prazo: null })}>
                          Tirar prazo
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
            {livres.length > 0 && form.itens.length < LIMITES_TRILHA.itens ? (
              <Seletor
                valor=""
                largo
                busca="Procurar treinamento..."
                opcoes={[{ valor: '', rotulo: 'Adicionar treinamento...' }, ...livres.map((t) => ({ valor: t.id, rotulo: t.titulo }))]}
                aoMudar={(id) => id && setForm((f) => ({ ...f, itens: [...f.itens, { treinamentoId: id, obrigatorio: true, prazo: null }] }))}
              />
            ) : (
              treinamentos.length === 0 && <p className="quadro-form__aviso">Cadastre os treinamentos antes de montar a trilha.</p>
            )}
          </div>
          <label className="dmarcar">
            <input type="checkbox" checked={form.sequencial} onChange={marcar('sequencial')} />
            Seguir a ordem: o próximo só abre depois do anterior obrigatório
          </label>

          <CampoPastilhas rotulo="Quem faz" opcoes={PUBLICOS} valor={form.publico} aoMudar={mudar('publico')} />
          {(form.publico === 'setores' || form.publico === 'pessoas') && <Publico key={form.publico} form={form} aoMudar={mudar} />}
          {form.publico === 'novos' ? (
            <CampoTexto
              rotulo="Prazo, em dias a partir da entrada"
              inputMode="numeric"
              value={form.prazoDias}
              onChange={(e) => mudar('prazoDias')(e.target.value.replace(/\D/g, '').slice(0, 3))}
              placeholder="Sem prazo"
              dica="Quem entrar na empresa recebe a trilha sozinho. Vale também para quem entrou nos 30 dias antes de ela ser criada."
            />
          ) : (
            <div className="trform__prazo">
              <CampoData rotulo="Prazo da trilha" valor={form.prazo ?? ''} aoMudar={mudar('prazo')} vazio="Sem prazo" />
              {form.prazo && (
                <button type="button" className="trform__limpar" onClick={() => mudar('prazo')('')}>
                  Tirar prazo
                </button>
              )}
            </div>
          )}
          <label className="dmarcar">
            <input type="checkbox" checked={form.certificado} onChange={marcar('certificado')} />
            Dar certificado a quem concluir
          </label>
          {trilha.id && (
            <label className="dmarcar">
              <input type="checkbox" checked={form.ativo} onChange={marcar('ativo')} />
              Ativa (desmarcada, sai da lista de todos)
            </label>
          )}
          <Erro>{erro}</Erro>
          <footer className="trform__acoes">
            {trilha.id && (
              <Button variant="ghost" onClick={() => setApagando(true)}>
                Excluir
              </Button>
            )}
            <span className="trform__espaco" />
            <Button variant="ghost" onClick={aoFechar}>
              Cancelar
            </Button>
            <Button onClick={salvar} loading={enviando} disabled={!form.titulo.trim() || form.itens.length === 0}>
              Salvar
            </Button>
          </footer>
        </div>
      </Modal>
      <Confirma
        aberto={apagando}
        nivel={1}
        titulo="Excluir esta trilha?"
        mensagem="Os treinamentos e o que cada pessoa já assistiu ficam. Os certificados desta trilha deixam de existir, e não dá para desfazer."
        rotuloConfirmar="Excluir"
        aoConfirmar={async () => {
          await excluirTrilha(trilha.id)
          await aoSalvar()
          aoFechar()
        }}
        aoFechar={() => setApagando(false)}
      />
    </>
  )
}
