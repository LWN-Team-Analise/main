import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Pencil, Plus, Settings2, Trash2, X } from 'lucide-react'
import Button from '@/components/Button/Button'
import { CampoArea, CampoArquivo, CampoSelecao, CampoTexto } from '@/components/Campo/Campo'
import { CampoData } from '@/components/CampoData/CampoData'
import Confirma from '@/components/Confirma/Confirma'
import Modal from '@/components/Modal/Modal'
import { useDados } from '@/context/DadosContext'
import {
  LIMITES_PROJETO,
  PRIORIDADES_PROJETO,
  SITUACAO_PROJETO_POR_ID,
  SITUACOES_PROJETO,
  avancoValido,
  semAcento,
  situacaoAoMudarAvanco,
} from '@/domain/projetos'
import { apagarTipo, criarTipo, mudarTipo } from '@/services/projetosService'
import { exportarControle, lerControle, pessoaPeloNome } from './planilhaProjetos'

/* Os pop-ups dos Projetos. Cada um so existe enquanto esta aberto: os campos
   ja nascem com os valores do projeto. `aoEnviar` grava e, dando certo, o
   pop-up fecha; o erro fica nele, no campo que a API apontou. */

/** O formulario de um pop-up: os campos, o erro de cada um e o envio. */
function useFormulario(inicial, aoEnviar, aoFechar) {
  const [campos, setCampos] = useState(inicial)
  const [erro, setErro] = useState({})
  const [enviando, setEnviando] = useState(false)
  const mudar = (campo, valor) => {
    setCampos((c) => ({ ...c, [campo]: valor }))
    setErro({})
  }
  const enviar = (montar) => async (e) => {
    e.preventDefault()
    setEnviando(true)
    try {
      await aoEnviar(montar ? montar(campos) : campos)
      aoFechar()
    } catch (falha) {
      setErro({ [falha.campo ?? 'geral']: falha.message })
      setEnviando(false)
    }
  }
  const ligar = (campo) => ({ value: campos[campo], onChange: (e) => mudar(campo, e.target.value), erro: erro[campo] })
  return { campos, mudar, ligar, erro, enviando, enviar }
}

function Rodape({ f, rotulo }) {
  return (
    <>
      {f.erro.geral && (
        <p className="demandas__erro" role="alert">
          {f.erro.geral}
        </p>
      )}
      <footer className="dform__rodape">
        <Button type="submit" loading={f.enviando}>
          {rotulo}
        </Button>
      </footer>
    </>
  )
}

/**
 * O campo que recebe o foco quando o pop-up abre. O Modal leva o foco para a
 * caixa dele depois que os campos montam (e o autoFocus perde): este vem
 * logo depois, e seleciona o que ja esta escrito.
 */
function useFocoInicial(ligado = true) {
  const campo = useRef(null)
  useEffect(() => {
    if (!ligado) return undefined
    const vez = setTimeout(() => {
      campo.current?.focus()
      campo.current?.select?.()
    }, 0)
    return () => clearTimeout(vez)
  }, [ligado])
  return campo
}

/** As pessoas ativas da equipe (e a ja escolhida, mesmo que tenha saido), em ordem. */
function usePessoas(escolhida) {
  const { equipe } = useDados()
  return useMemo(
    () =>
      equipe
        .filter((p) => p.ativo !== false || String(p.id) === String(escolhida))
        .map((p) => ({ valor: String(p.id), rotulo: p.nome }))
        .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR')),
    [equipe, escolhida],
  )
}

/** As opcoes do tipo: os ativos, e o do projeto mesmo que desativado ou excluido. */
function opcoesDeTipo(tipos, atualId, atualNome) {
  const opcoes = tipos.filter((t) => t.ativo && !t.excluido).map((t) => ({ valor: t.id, rotulo: t.nome }))
  if (atualId && !opcoes.some((o) => o.valor === atualId)) {
    const t = tipos.find((x) => x.id === atualId)
    const nome = t?.nome ?? atualNome ?? 'Tipo'
    opcoes.push({ valor: atualId, rotulo: `${nome} (${t?.excluido || !t ? 'excluído' : 'desativado'})` })
  }
  return [{ valor: '', rotulo: 'Sem tipo' }, ...opcoes]
}

/**
 * Criar (`p` vazio) ou editar um projeto: os dados, a situacao, a
 * prioridade e os campos da planilha "Controle de Entregas" (a entrega e a
 * validacao so na edicao). O "Gerenciar tipos" abre a lista de tipos por
 * cima, e o tipo novo ja aparece na escolha.
 */
export function ModalProjeto({ p, tipos, aoMudarTipos, aoFechar, aoEnviar }) {
  const novo = !p?.id
  const f = useFormulario(
    {
      tipoId: p?.tipoId ?? '',
      nome: p?.nome ?? '',
      descricao: p?.descricao ?? '',
      responsavelId: p?.responsavelId ?? '',
      inicio: p?.inicio ?? '',
      previsao: p?.previsao ?? '',
      novoPrazo: p?.novoPrazo ?? '',
      situacao: p?.situacao ?? 'nao_iniciado',
      prioridade: p?.prioridade ?? '',
      solicitadoEm: p?.solicitadoEm ?? '',
      resultado: p?.resultado ?? '',
      entregueEm: p?.entregueEm ?? '',
      linkEntrega: p?.linkEntrega ?? '',
      observacoes: p?.observacoes ?? '',
      validacao: p?.validacao ?? '',
      feedback: p?.feedback ?? '',
      avanco: '0',
    },
    aoEnviar,
    aoFechar,
  )
  const [gerindo, setGerindo] = useState(false)
  const pessoas = usePessoas(f.campos.responsavelId)
  const foco = useFocoInicial(novo)
  const opcoesTipo = opcoesDeTipo(tipos, f.campos.tipoId, p?.tipo)
  const enviar = f.enviar((c) => ({
    tipoId: c.tipoId || null,
    nome: c.nome.trim(),
    descricao: c.descricao.trim(),
    responsavelId: c.responsavelId || null,
    inicio: c.inicio || null,
    previsao: c.previsao || null,
    novoPrazo: c.novoPrazo || null,
    situacao: c.situacao,
    prioridade: c.prioridade || null,
    solicitadoEm: c.solicitadoEm || null,
    resultado: c.resultado.trim(),
    entregueEm: c.entregueEm || null,
    linkEntrega: c.linkEntrega.trim(),
    observacoes: c.observacoes.trim(),
    validacao: c.validacao.trim(),
    feedback: c.feedback.trim(),
    ...(novo ? { avanco: avancoValido(c.avanco) ?? 0 } : {}),
  }))
  return (
    <Modal aberto aoFechar={aoFechar} titulo={novo ? 'Novo projeto' : 'Dados do projeto'} subtitulo={novo ? undefined : p.nome} largura={780}>
      <form className="dform" onSubmit={enviar} noValidate>
        <CampoTexto rotulo="Nome *" maxLength={LIMITES_PROJETO.nome} ref={foco} {...f.ligar('nome')} />
        <div className="dform__tripla pform__tres">
          <div className="pform__tipo">
            <CampoSelecao rotulo="Tipo" vazio="Sem tipo" opcoes={opcoesTipo} busca={tipos.length > 8 ? 'Procurar tipo' : undefined} {...f.ligar('tipoId')} />
            {aoMudarTipos && (
              <button type="button" className="dlink pform__gerir" onClick={() => setGerindo(true)}>
                <Settings2 size={13} aria-hidden="true" /> Gerenciar tipos
              </button>
            )}
          </div>
          <CampoSelecao
            rotulo="Prioridade"
            vazio="Sem prioridade"
            opcoes={[{ valor: '', rotulo: 'Sem prioridade' }, ...PRIORIDADES_PROJETO.map((x) => ({ valor: x.id, rotulo: x.rotulo }))]}
            {...f.ligar('prioridade')}
          />
          <CampoSelecao rotulo="Situação" opcoes={SITUACOES_PROJETO.map((x) => ({ valor: x.id, rotulo: x.rotulo }))} {...f.ligar('situacao')} />
        </div>
        <div className="dform__dupla">
          <CampoSelecao
            rotulo="Responsável"
            vazio="Sem responsável"
            opcoes={[{ valor: '', rotulo: 'Sem responsável' }, ...pessoas]}
            busca="Procurar pessoa"
            {...f.ligar('responsavelId')}
          />
          <CampoData rotulo="Data da solicitação" valor={f.campos.solicitadoEm} aoMudar={(v) => f.mudar('solicitadoEm', v)} erro={f.erro.solicitadoEm} />
        </div>
        <div className={novo ? 'dform__dupla' : 'dform__tripla pform__tres'}>
          <CampoData rotulo="Início" valor={f.campos.inicio} aoMudar={(v) => f.mudar('inicio', v)} erro={f.erro.inicio} />
          <CampoData
            rotulo="Prazo de entrega"
            valor={f.campos.previsao}
            aoMudar={(v) => f.mudar('previsao', v)}
            min={f.campos.inicio || undefined}
            erro={f.erro.previsao}
          />
          {!novo && (
            <CampoData rotulo="Novo prazo" valor={f.campos.novoPrazo} aoMudar={(v) => f.mudar('novoPrazo', v)} min={f.campos.inicio || undefined} />
          )}
        </div>
        <CampoArea
          rotulo="Descrição da atividade"
          linhas={3}
          maxLength={LIMITES_PROJETO.descricao}
          placeholder="O objetivo, o escopo, o que entrega..."
          {...f.ligar('descricao')}
        />
        <CampoArea rotulo="Resultado esperado" linhas={2} maxLength={LIMITES_PROJETO.texto} {...f.ligar('resultado')} />
        {!novo && (
          <>
            <div className="dform__dupla">
              <CampoData rotulo="Data real da entrega" valor={f.campos.entregueEm} aoMudar={(v) => f.mudar('entregueEm', v)} />
              <CampoTexto rotulo="Link da entrega" maxLength={LIMITES_PROJETO.link} placeholder="https://..." {...f.ligar('linkEntrega')} />
            </div>
            <div className="dform__dupla">
              <CampoTexto rotulo="Validação" maxLength={LIMITES_PROJETO.validacao} placeholder="Ex.: Aprovado" {...f.ligar('validacao')} />
              <CampoTexto rotulo="Feedback" maxLength={LIMITES_PROJETO.texto} {...f.ligar('feedback')} />
            </div>
            <CampoArea rotulo="Observações" linhas={2} maxLength={LIMITES_PROJETO.texto} {...f.ligar('observacoes')} />
          </>
        )}
        {novo && (
          <CampoTexto
            rotulo="Avanço de hoje (%)"
            type="number"
            inputMode="numeric"
            min={0}
            max={100}
            dica="Quase sempre 0. Depois se muda a qualquer momento."
            {...f.ligar('avanco')}
          />
        )}
        <Rodape f={f} rotulo={novo ? 'Criar projeto' : 'Salvar'} />
      </form>
      {gerindo && (
        <ModalTipos
          tipos={tipos}
          nivel={1}
          aoMudar={aoMudarTipos}
          aoFechar={() => setGerindo(false)}
          aoCriar={(id) => f.mudar('tipoId', id)}
        />
      )}
    </Modal>
  )
}

const ATALHOS = [0, 25, 50, 75, 100]

/** O % de avanco de agora, com o porque (opcional). */
export function ModalAvanco({ p, aoFechar, aoEnviar }) {
  const f = useFormulario({ avanco: String(p.avanco), texto: '' }, aoEnviar, aoFechar)
  const valor = avancoValido(f.campos.avanco) ?? 0
  const mudou = valor !== p.avanco
  /* o % leva a situacao junto nos extremos (domain/projetos.js) */
  const situacao = mudou ? situacaoAoMudarAvanco(p.situacao, valor) : p.situacao
  const foco = useFocoInicial()
  const enviar = f.enviar((c) => ({ avanco: avancoValido(c.avanco), texto: c.texto.trim() }))
  return (
    <Modal aberto aoFechar={aoFechar} titulo="Mudar o avanço" subtitulo={p.nome} largura={480}>
      <form className="dform" onSubmit={enviar} noValidate>
        <div className="pavanco">
          <div className="pavanco__numero">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              aria-label="Avanço em porcentagem"
              value={f.campos.avanco}
              onChange={(e) => f.mudar('avanco', e.target.value)}
              onBlur={() => f.mudar('avanco', String(valor))}
              ref={foco}
            />
            <span aria-hidden="true">%</span>
          </div>
          <span className="pavanco__de">
            {mudou ? `Era ${p.avanco}% · ` : ''}
            {SITUACAO_PROJETO_POR_ID[situacao]?.rotulo}
          </span>
          <input
            type="range"
            className="pavanco__deslizar"
            min={0}
            max={100}
            step={1}
            aria-label="Avanço"
            value={valor}
            onChange={(e) => f.mudar('avanco', e.target.value)}
          />
          <div className="pavanco__atalhos" role="group" aria-label="Atalhos">
            {ATALHOS.map((n) => (
              <button key={n} type="button" aria-pressed={valor === n} onClick={() => f.mudar('avanco', String(n))}>
                {n}%
              </button>
            ))}
          </div>
          {f.erro.avanco && (
            <p className="demandas__erro" role="alert">
              {f.erro.avanco}
            </p>
          )}
        </div>
        <CampoArea
          rotulo="O que avançou? (opcional)"
          linhas={3}
          maxLength={LIMITES_PROJETO.texto}
          placeholder="Fica no acompanhamento do projeto, com o seu nome e a data."
          {...f.ligar('texto')}
        />
        <Rodape f={f} rotulo="Salvar o avanço" />
      </form>
    </Modal>
  )
}

/**
 * Os tipos de projeto (`projetos_editar`): cadastrar, renomear, ativar ou
 * desativar e excluir. O desativado sai da escolha do tipo, mas continua nos
 * projetos que ja o usam. O excluido sai da lista, com a confirmacao em dois
 * passos, e os projetos dele continuam com o nome. `aoMudar(tipos)` recebe a
 * lista nova; `aoCriar(id)` (opcional) o tipo que acabou de entrar.
 */
export function ModalTipos({ tipos, nivel = 0, aoMudar, aoFechar, aoCriar }) {
  const [nome, setNome] = useState('')
  const [editando, setEditando] = useState(null) // { id, nome }
  const [apagando, setApagando] = useState(null)
  const [ocupado, setOcupado] = useState('')
  const [erro, setErro] = useState('')
  const lista = tipos.filter((t) => !t.excluido)
  const foco = useFocoInicial()

  const fazer = async (qual, acao) => {
    setOcupado(qual)
    setErro('')
    try {
      const r = await acao()
      aoMudar(r.tipos)
      return r
    } catch (falha) {
      setErro(falha.message)
      return null
    } finally {
      setOcupado('')
    }
  }

  const adicionar = async (e) => {
    e.preventDefault()
    const limpo = nome.trim()
    if (!limpo) return setErro('Escreva o nome do tipo.')
    const r = await fazer('novo', () => criarTipo(limpo))
    if (r) {
      setNome('')
      aoCriar?.(r.id)
    }
    return undefined
  }

  const renomear = async (e) => {
    e.preventDefault()
    const r = await fazer(`nome-${editando.id}`, () => mudarTipo(editando.id, { nome: editando.nome.trim() }))
    if (r) setEditando(null)
  }

  return (
    <Modal aberto aoFechar={aoFechar} titulo="Tipos de projeto" subtitulo="Os ativos aparecem na escolha do tipo" largura={560} nivel={nivel}>
      <div className="ptipos">
        <form className="ptipos__novo" onSubmit={adicionar} noValidate>
          <input
            ref={foco}
            type="text"
            className="ptipos__campo"
            placeholder="Nome do tipo novo (ex.: Indicadores)"
            aria-label="Nome do tipo novo"
            maxLength={LIMITES_PROJETO.tipo}
            value={nome}
            onChange={(e) => setNome(e.target.value)}
          />
          <Button type="submit" loading={ocupado === 'novo'}>
            <Plus size={15} aria-hidden="true" /> Adicionar
          </Button>
        </form>
        {erro && (
          <p className="demandas__erro" role="alert">
            {erro}
          </p>
        )}
        {lista.length === 0 ? (
          <p className="dvazio">Nenhum tipo ainda.</p>
        ) : (
          <ul className="ptipos__lista">
            {lista.map((t) => (
              <li key={t.id} className={`ptipos__linha ${t.ativo ? '' : 'is-inativo'}`.trim()}>
                {editando?.id === t.id ? (
                  <form className="ptipos__renomear" onSubmit={renomear} noValidate>
                    <input
                      type="text"
                      className="ptipos__campo"
                      aria-label={`Novo nome de ${t.nome}`}
                      maxLength={LIMITES_PROJETO.tipo}
                      value={editando.nome}
                      autoFocus
                      onChange={(e) => setEditando({ ...editando, nome: e.target.value })}
                      onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setEditando(null))}
                    />
                    <button type="submit" className="dicone" title="Salvar o nome" aria-label="Salvar o nome" disabled={Boolean(ocupado)}>
                      <Check size={15} aria-hidden="true" />
                    </button>
                    <button type="button" className="dicone" title="Cancelar" aria-label="Cancelar" onClick={() => setEditando(null)}>
                      <X size={15} aria-hidden="true" />
                    </button>
                  </form>
                ) : (
                  <span className="ptipos__nome">
                    <strong>{t.nome}</strong>
                    <small>
                      {t.projetos === 0 ? 'nenhum projeto' : `${t.projetos} ${t.projetos === 1 ? 'projeto' : 'projetos'}`}
                      {t.ativo ? '' : ' · fora da escolha'}
                    </small>
                  </span>
                )}
                {editando?.id !== t.id && (
                  <span className="ptipos__acoes">
                    <label className="ptipos__ativo" title={t.ativo ? 'Ativo: aparece na escolha do tipo' : 'Desativado: não aparece na escolha'}>
                      <input
                        type="checkbox"
                        role="switch"
                        checked={t.ativo}
                        disabled={Boolean(ocupado)}
                        aria-label={`${t.nome} ativo`}
                        onChange={(e) => fazer(`ativo-${t.id}`, () => mudarTipo(t.id, { ativo: e.target.checked }))}
                      />
                      <span>{t.ativo ? 'Ativo' : 'Inativo'}</span>
                    </label>
                    <button
                      type="button"
                      className="dicone"
                      title="Renomear"
                      aria-label={`Renomear ${t.nome}`}
                      onClick={() => setEditando({ id: t.id, nome: t.nome })}
                    >
                      <Pencil size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="dicone dicone--perigo"
                      title="Excluir"
                      aria-label={`Excluir ${t.nome}`}
                      onClick={() => setApagando(t)}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <Confirma
        aberto={Boolean(apagando)}
        nivel={nivel + 1}
        titulo={apagando ? `Excluir o tipo "${apagando.nome}"?` : ''}
        mensagem={
          apagando?.projetos
            ? `Ele sai da lista de tipos. ${apagando.projetos === 1 ? 'O projeto que o usa continua' : `Os ${apagando.projetos} projetos que o usam continuam`} com o nome dele no histórico.`
            : 'Ele sai da lista de tipos. Nenhum projeto usa este tipo.'
        }
        aviso="Para só tirar o tipo da escolha, sem excluir, desligue o Ativo."
        ciencia="Entendi: o tipo sai da lista e não volta."
        rotuloConfirmar="Excluir o tipo"
        aoConfirmar={() => {
          const alvo = apagando
          setApagando(null)
          fazer(`apagar-${alvo.id}`, () => apagarTipo(alvo.id))
        }}
        aoFechar={() => setApagando(null)}
      />
    </Modal>
  )
}

/* ---------------- a planilha ---------------- */

/**
 * Exportar a planilha "Controle de Entregas": de todos (com a coluna
 * Responsavel) ou de uma pessoa.
 */
export function ModalExportar({ projetos, aoFechar }) {
  const { equipe } = useDados()
  const pessoas = useMemo(() => {
    const conta = new Map()
    for (const p of projetos) if (p.responsavelId) conta.set(p.responsavelId, (conta.get(p.responsavelId) ?? 0) + 1)
    return [...conta.entries()]
      .map(([id, n]) => ({ id, n, nome: projetos.find((p) => p.responsavelId === id)?.responsavel || equipe.find((x) => String(x.id) === id)?.nome || 'Alguém' }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  }, [projetos, equipe])
  const [quem, setQuem] = useState('')
  const [erro, setErro] = useState('')
  const escolhidos = quem ? projetos.filter((p) => p.responsavelId === quem) : projetos

  const exportar = (e) => {
    e.preventDefault()
    try {
      exportarControle(escolhidos, quem ? { nome: pessoas.find((x) => x.id === quem)?.nome ?? '' } : null)
      aoFechar()
    } catch (falha) {
      setErro(falha.message)
    }
  }

  return (
    <Modal aberto aoFechar={aoFechar} titulo="Exportar planilha" subtitulo="No modelo do Controle de Entregas (.xlsx)" largura={480}>
      <form className="dform" onSubmit={exportar} noValidate>
        <CampoSelecao
          rotulo="De quem"
          opcoes={[
            { valor: '', rotulo: `Todos (${projetos.length} ${projetos.length === 1 ? 'projeto' : 'projetos'})` },
            ...pessoas.map((x) => ({ valor: x.id, rotulo: `${x.nome} (${x.n})` })),
          ]}
          busca={pessoas.length > 8 ? 'Procurar pessoa' : undefined}
          dica={quem ? 'Só os projetos em que a pessoa é a responsável.' : 'Com todos, a planilha ganha a coluna Responsável no fim.'}
          value={quem}
          onChange={(e) => setQuem(e.target.value)}
        />
        {erro && (
          <p className="demandas__erro" role="alert">
            {erro}
          </p>
        )}
        <footer className="dform__rodape">
          <Button type="submit" disabled={escolhidos.length === 0}>
            Baixar a planilha
          </Button>
        </footer>
      </form>
    </Modal>
  )
}

/**
 * Importar a planilha "Controle de Entregas". So aceita o modelo; antes de
 * gravar mostra o que entra de novo, o que atualiza (a linha com o ID de um
 * projeto que tem o mesmo nome), os tipos novos e os avisos.
 */
export function ModalImportar({ projetos, aoFechar, aoImportar }) {
  const { equipe } = useDados()
  const [arquivo, setArquivo] = useState(null)
  const [lida, setLida] = useState(null)
  const [lendo, setLendo] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const [dono, setDono] = useState('')
  const pessoas = usePessoas(dono)

  const escolher = async (escolhido) => {
    /* o campo mostra o nome e o tamanho */
    setArquivo({ nome: escolhido.name, tamanho: escolhido.size })
    setLida(null)
    setErro('')
    setLendo(true)
    try {
      const r = await lerControle(escolhido)
      setLida(r)
      setDono(r.comResponsavel ? '' : String(pessoaPeloNome(r.dono, equipe)?.id ?? ''))
    } catch (falha) {
      setErro(falha.message)
    } finally {
      setLendo(false)
    }
  }

  /* cada linha: novo ou atualiza, e o responsavel achado */
  const plano = useMemo(() => {
    if (!lida) return null
    const porId = new Map(projetos.map((p) => [p.id, p]))
    const tiposNovos = new Set()
    const semDono = new Set()
    const linhas = lida.linhas.map((l) => {
      const existe = l.id && porId.get(l.id)
      const atualiza = Boolean(existe && semAcento(existe.nome) === semAcento(l.nome))
      let responsavelId = dono || null
      if (lida.comResponsavel) {
        responsavelId = l.responsavelNome ? (pessoaPeloNome(l.responsavelNome, equipe)?.id ?? null) : null
        if (l.responsavelNome && !responsavelId) semDono.add(l.responsavelNome)
      }
      return { ...l, atualiza, responsavelId: responsavelId ? String(responsavelId) : null }
    })
    return { linhas, tiposNovos, semDono: [...semDono] }
  }, [lida, projetos, dono, equipe])

  const importar = async () => {
    setEnviando(true)
    setErro('')
    try {
      const r = await aoImportar(
        plano.linhas.map(({ numero, atualiza, responsavelNome, ...l }) => l),
      )
      setLida(null)
      setArquivo(null)
      aoFechar(r)
    } catch (falha) {
      setErro(falha.message)
      setEnviando(false)
    }
  }

  const novos = plano?.linhas.filter((l) => !l.atualiza).length ?? 0
  const atualiza = plano?.linhas.filter((l) => l.atualiza).length ?? 0

  return (
    <Modal aberto aoFechar={() => aoFechar(null)} titulo="Importar planilha" subtitulo="Só no modelo do Controle de Entregas (.xlsx ou .csv)" largura={640}>
      <div className="dform">
        <CampoArquivo
          rotulo="Arquivo"
          largo
          arquivo={arquivo}
          aceita=".xlsx,.csv"
          ocupado={lendo}
          aoEscolher={escolher}
          aoRemover={() => {
            setArquivo(null)
            setLida(null)
            setErro('')
          }}
          dica="Use uma planilha exportada daqui (ou a mesma planilha do Controle de Entregas)."
        />
        {erro && (
          <p className="demandas__erro" role="alert">
            {erro}
          </p>
        )}
        {plano && (
          <>
            {!lida.comResponsavel && (
              <CampoSelecao
                rotulo="Responsável das tarefas"
                vazio="Sem responsável"
                opcoes={[{ valor: '', rotulo: 'Sem responsável' }, ...pessoas]}
                busca="Procurar pessoa"
                dica={lida.dono ? `O título da planilha diz "${lida.dono}".` : undefined}
                value={dono}
                onChange={(e) => setDono(e.target.value)}
              />
            )}
            <div className="pimportar">
              <p className="pimportar__resumo">
                <strong>{plano.linhas.length}</strong> {plano.linhas.length === 1 ? 'tarefa' : 'tarefas'}:{' '}
                {novos} {novos === 1 ? 'projeto novo' : 'projetos novos'}
                {atualiza > 0 && `, ${atualiza} ${atualiza === 1 ? 'atualiza o projeto' : 'atualizam os projetos'} de mesmo ID e nome`}.
              </p>
              <ul className="pimportar__lista">
                {plano.linhas.slice(0, 60).map((l) => (
                  <li key={l.numero}>
                    <span className="pimportar__selo" data-novo={!l.atualiza}>
                      {l.atualiza ? 'Atualiza' : 'Novo'}
                    </span>
                    <span className="pimportar__nome">{l.nome}</span>
                    <small>{[l.tipo, SITUACAO_PROJETO_POR_ID[l.situacao]?.rotulo, l.avanco !== null ? `${l.avanco}%` : ''].filter(Boolean).join(' · ')}</small>
                  </li>
                ))}
                {plano.linhas.length > 60 && <li className="pimportar__mais">e mais {plano.linhas.length - 60}</li>}
              </ul>
              {(lida.avisos.length > 0 || plano.semDono.length > 0) && (
                <ul className="pimportar__avisos">
                  {plano.semDono.map((n) => (
                    <li key={n}>Responsável "{n}" não encontrado na equipe: as tarefas dele ficam sem responsável.</li>
                  ))}
                  {lida.avisos.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              )}
              <p className="ddetalhe__meta">A categoria que ainda não existe vira um tipo novo. Tudo entra de uma vez, ou nada entra.</p>
            </div>
            <footer className="dform__rodape">
              <Button type="button" loading={enviando} onClick={importar}>
                Importar {plano.linhas.length} {plano.linhas.length === 1 ? 'tarefa' : 'tarefas'}
              </Button>
            </footer>
          </>
        )}
      </div>
    </Modal>
  )
}
