import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AppShell from '@/components/AppShell/AppShell'
import Avatar from '@/components/Avatar/Avatar'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import Seletor from '@/components/Seletor/Seletor'
import { useAuth } from '@/context/AuthContext'
import { useDados } from '@/context/DadosContext'
import { ALMOX_SUBABAS, ALTERACAO, GRUPOS, TODAS, normalizar, normalizarEspecificas } from '@/domain/permissoes'
import * as equipeApi from '@/services/equipeService'
import './ModalCargos.css'
import './SetorPagina.css'
import './PermissoesEspecificas.css'

/* ============================================================
   PERMISSOES ESPECIFICAS (atualizacao 63) — /app/usuarios/permissoes-especificas

   Uma permissao a mais para UM cargo ou para UMA pessoa, sem mexer no
   setor (e sem que o setor inteiro ganhe junto). O que a pessoa pode
   passa a ser a soma: o do setor + o do cargo dela + o dela.

   A tela e a lista de quem tem (cada pessoa e cada cargo, com as
   permissoes que ganhou) e o editor: "Incluir" escolhe a pessoa ou o
   cargo e marca as permissoes; "Editar" muda; "Excluir" tira todas.

   Na pessoa, o que ja vem do setor aparece marcado e travado ("vem do
   setor"): nao ha o que dar a mais ali. Marcar uma alteracao marca a
   aba dela junto quando a aba nao vem do setor — senao nao valeria.

   Quem mexe e quem edita setor (`editar_cargo`); as SUAS e as do seu
   cargo so quem tem acesso total (a API confere igual).
   ============================================================ */

const PERMISSAO = Object.fromEntries(TODAS.map((p) => [p.chave, p]))
const DEPENDE = Object.fromEntries(ALTERACAO.filter((p) => p.dependeDe).map((p) => [p.chave, p.dependeDe]))

/** "Obras › Criar obra"; a aba sozinha vira "Aba Obras". */
function rotuloComAba(chave) {
  const p = PERMISSAO[chave]
  if (!p) return chave
  if (!p.dependeDe) return `Aba ${p.rotulo}`
  return `${PERMISSAO[p.dependeDe]?.rotulo ?? 'Aba'} › ${p.rotulo}`
}

/* as alteracoes marcadas so com a aba que ja vem do setor nao repetem a
   aba na lista do card: "Obras › Criar obra" ja diz tudo */
function paraMostrar(lista) {
  const alts = new Set(lista.filter((c) => DEPENDE[c]).map((c) => DEPENDE[c]))
  return lista.filter((c) => !alts.has(c))
}

export default function PermissoesEspecificas() {
  const navegar = useNavigate()
  const { user } = useAuth()
  const { equipe, titulos, cargoPorChave, pessoaPorId, pode } = useDados()
  const podeEditar = pode('editar_cargo')
  const souTotal = Boolean(user?.acessoTotal)

  /* null = carregando */
  const [dados, setDados] = useState(null)
  const [erro, setErro] = useState('')
  const [recado, setRecado] = useState('')
  /* o editor aberto: { tipo: 'usuario'|'cargo', id, lista, novo } */
  const [editor, setEditor] = useState(null)
  const [salvando, setSalvando] = useState(false)
  const [tirando, setTirando] = useState(null)

  const carregar = useCallback(async () => {
    try {
      setDados(await equipeApi.carregarPermissoesEspecificas())
      setErro('')
    } catch (e) {
      setErro(e.message)
      setDados((atual) => atual ?? { disponivel: true, usuarios: [], cargos: [] })
    }
  }, [])

  useEffect(() => {
    carregar()
  }, [carregar])

  const titulo = useCallback((id) => titulos.find((t) => String(t.id) === String(id)) ?? null, [titulos])

  /* a lista da tela: as pessoas e os cargos que tem alguma, por nome */
  const linhas = useMemo(() => {
    if (!dados) return []
    const pessoas = dados.usuarios
      .map((l) => ({ ...l, tipo: 'usuario', pessoa: pessoaPorId(l.id) }))
      .filter((l) => l.pessoa)
      .map((l) => ({ ...l, nome: l.pessoa.nome }))
    const cargos = dados.cargos
      .map((l) => ({ ...l, tipo: 'cargo', titulo: titulo(l.id) }))
      .filter((l) => l.titulo)
      .map((l) => ({ ...l, nome: l.titulo.nome }))
    const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR')
    return [...cargos.sort(porNome), ...pessoas.sort(porNome)]
  }, [dados, pessoaPorId, titulo])

  const nPessoas = linhas.filter((l) => l.tipo === 'usuario').length
  const nCargos = linhas.filter((l) => l.tipo === 'cargo').length

  /* o que e "meu": as minhas e as do meu cargo so com acesso total */
  const ehMinha = (tipo, id) =>
    !souTotal &&
    (tipo === 'usuario'
      ? String(id) === String(user?.id)
      : Boolean(user?.cargoTituloId) && String(id) === String(user.cargoTituloId))

  const abrirNovo = () => {
    setEditor({ tipo: 'usuario', id: '', lista: [], novo: true })
    setErro('')
    setRecado('')
  }

  const abrirEdicao = (linha) => {
    setEditor({ tipo: linha.tipo, id: linha.id, lista: linha.permissoes, novo: false })
    setErro('')
    setRecado('')
  }

  const gravar = async (tipo, id, lista) => {
    setSalvando(true)
    setErro('')
    try {
      const feito = await equipeApi.gravarPermissoesEspecificas(tipo, id, lista)
      await carregar()
      return feito
    } finally {
      setSalvando(false)
    }
  }

  const salvar = async () => {
    if (!editor?.id) {
      setErro(editor?.tipo === 'cargo' ? 'Escolha o cargo.' : 'Escolha a pessoa.')
      return
    }
    try {
      const feito = await gravar(editor.tipo, editor.id, editor.lista)
      const nome =
        editor.tipo === 'usuario' ? pessoaPorId(editor.id)?.nome ?? 'a pessoa' : titulo(editor.id)?.nome ?? 'o cargo'
      setRecado(
        feito?.permissoes?.length
          ? `Permissões específicas de ${nome} salvas. Já valem ${editor.tipo === 'usuario' ? 'para a pessoa' : 'para quem tem o cargo'}.`
          : `${nome} ficou sem permissões específicas.`,
      )
      setEditor(null)
    } catch (e) {
      setErro(e.message)
    }
  }

  const tirar = async () => {
    const alvo = tirando
    setTirando(null)
    try {
      await gravar(alvo.tipo, alvo.id, [])
      setRecado(`${alvo.nome} ficou sem permissões específicas.`)
      if (editor && editor.tipo === alvo.tipo && String(editor.id) === String(alvo.id)) setEditor(null)
    } catch (e) {
      setErro(e.message)
    }
  }

  const voltar = () => navegar('/app/usuarios')

  return (
    <AppShell semChat>
      <section className="setorpag especificas">
        <header className="setorpag__topo">
          <button type="button" className="setorpag__voltar" onClick={voltar}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 12H5M11 18l-6-6 6-6" />
            </svg>
            Voltar
          </button>
          <div className="setorpag__titulos">
            <h1 className="setorpag__titulo">Permissões específicas</h1>
            <p className="setorpag__sub">
              Uma permissão a mais para um cargo ou para uma pessoa, sem mudar o setor inteiro
              {dados && ` · ${nPessoas} pessoa${nPessoas === 1 ? '' : 's'} e ${nCargos} cargo${nCargos === 1 ? '' : 's'}`}
            </p>
          </div>
          {podeEditar && dados?.disponivel && !editor && (
            <span className="especificas__incluir">
              <Button type="button" onClick={abrirNovo}>
                + Incluir
              </Button>
            </span>
          )}
        </header>

        {dados && !dados.disponivel && (
          <p className="perm__nota perm__nota--total">
            O banco ainda não tem as permissões específicas: falta rodar a <strong>atualização 63</strong> (npm run
            db:atualizar).
          </p>
        )}

        {recado && (
          <p className="setorpag__recado especificas__recado" role="status">
            {recado}
          </p>
        )}
        {erro && !editor && (
          <p className="cargos__erro" role="alert">
            {erro}
          </p>
        )}

        {editor ? (
          <Editor
            editor={editor}
            aoMudar={(campos) => {
              setEditor((atual) => ({ ...atual, ...campos }))
              setErro('')
            }}
            equipe={equipe}
            titulos={titulos}
            cargoPorChave={cargoPorChave}
            pessoaPorId={pessoaPorId}
            linhas={linhas}
            ehMinha={ehMinha}
            erro={erro}
            salvando={salvando}
            aoSalvar={salvar}
            aoCancelar={() => {
              setEditor(null)
              setErro('')
            }}
          />
        ) : (
          <div className="setorpag__cartao vidro">
            {dados === null ? (
              <p className="setorpag__vazio">Carregando...</p>
            ) : linhas.length === 0 ? (
              <p className="setorpag__vazio">
                Ninguém tem permissão específica ainda.
                {podeEditar && dados.disponivel && ' Use o "+ Incluir" para dar uma permissão a um cargo ou a uma pessoa.'}
              </p>
            ) : (
              <ul className="especificas__lista">
                {linhas.map((l) => {
                  const setor = l.tipo === 'usuario' ? cargoPorChave(l.pessoa.cargo) : null
                  const quantos = l.tipo === 'cargo' ? equipe.filter((p) => String(p.cargoTituloId) === String(l.id)).length : 0
                  const travada = ehMinha(l.tipo, l.id)
                  return (
                    <li key={`${l.tipo}-${l.id}`} className="especificas__linha">
                      <div className="especificas__quem">
                        {l.tipo === 'usuario' ? (
                          <Avatar nome={l.pessoa.nome} foto={l.pessoa.foto} tamanho={38} />
                        ) : (
                          <span className="especificas__selo" aria-hidden="true">
                            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                              <rect x="3.5" y="7" width="17" height="12.5" rx="2.2" />
                              <path d="M9 7V5.6A1.6 1.6 0 0 1 10.6 4h2.8A1.6 1.6 0 0 1 15 5.6V7M3.5 12.5h17" />
                            </svg>
                          </span>
                        )}
                        <span className="especificas__nome">
                          <strong>{l.nome}</strong>
                          <span className="especificas__info">
                            {l.tipo === 'usuario' ? (
                              <>
                                Pessoa
                                {setor && (
                                  <>
                                    {' · '}
                                    <span className="especificas__setor" style={{ '--cargo-cor': setor.cor }}>
                                      {setor.nome}
                                    </span>
                                  </>
                                )}
                                {l.pessoa.cargoTitulo && ` · ${l.pessoa.cargoTitulo}`}
                              </>
                            ) : (
                              `Cargo · ${quantos} pessoa${quantos === 1 ? '' : 's'} com ele`
                            )}
                          </span>
                        </span>
                      </div>

                      <ul className="especificas__chips">
                        {paraMostrar(l.permissoes).map((c) => (
                          <li key={c}>{rotuloComAba(c)}</li>
                        ))}
                      </ul>

                      {podeEditar && (
                        <span className="especificas__acoes">
                          <button
                            type="button"
                            className="setores__botao"
                            onClick={() => abrirEdicao(l)}
                            disabled={travada}
                            title={travada ? 'Só quem tem acesso total muda as suas permissões (e as do seu cargo).' : undefined}
                          >
                            Alterar
                          </button>
                          <button
                            type="button"
                            className="setores__botao setores__botao--perigo"
                            onClick={() => setTirando(l)}
                            disabled={travada}
                            title={travada ? 'Só quem tem acesso total muda as suas permissões (e as do seu cargo).' : undefined}
                          >
                            Excluir
                          </button>
                        </span>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )}
      </section>

      <Confirma
        aberto={Boolean(tirando)}
        titulo="Excluir as permissões específicas?"
        mensagem={
          tirando
            ? `${tirando.nome} perde as ${tirando.permissoes.length} permissões específicas e fica só com ${
                tirando.tipo === 'usuario' ? 'as do setor (e as do cargo, se houver)' : 'as do setor de cada pessoa'
              }.`
            : ''
        }
        rotuloConfirmar="Excluir"
        aoConfirmar={tirar}
        aoFechar={() => setTirando(null)}
      />
    </AppShell>
  )
}

/**
 * O editor: quem (pessoa ou cargo) e as permissoes, no mesmo quadro de
 * abas da tela do setor.
 */
function Editor({
  editor,
  aoMudar,
  equipe,
  titulos,
  cargoPorChave,
  pessoaPorId,
  linhas,
  ehMinha,
  erro,
  salvando,
  aoSalvar,
  aoCancelar,
}) {
  const { tipo, id, lista, novo } = editor
  const pessoa = tipo === 'usuario' && id ? pessoaPorId(id) : null
  const setor = pessoa ? cargoPorChave(pessoa.cargo) : null
  /* o que a pessoa ja tem pelo setor: marcado e travado */
  const base = useMemo(() => (setor && !setor.acessoTotal ? normalizar(setor.permissoes ?? []) : []), [setor])
  const tem = useMemo(() => new Set(lista), [lista])
  const doSetor = useMemo(() => new Set(base), [base])

  /* quem ja tem uma linha na lista entra pelo "Alterar" dela: no Incluir
     ele nao aparece de novo */
  const jaTem = new Set(linhas.filter((l) => l.tipo === tipo).map((l) => String(l.id)))

  const opcoes = (() => {
    if (tipo === 'usuario') {
      return equipe
        .filter((p) => p.ativo !== false && !cargoPorChave(p.cargo)?.painelTv)
        .filter((p) => !novo || !jaTem.has(String(p.id)))
        .map((p) => ({
          valor: String(p.id),
          rotulo: `${p.nome}${p.cargoNome ? ` (${p.cargoNome})` : ''}${ehMinha('usuario', p.id) ? ' — você' : ''}`,
        }))
        .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'))
    }
    return titulos
      .filter((t) => !novo || !jaTem.has(String(t.id)))
      .map((t) => ({ valor: String(t.id), rotulo: t.nome }))
      .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'))
  })()

  /* marca/desmarca uma: a alteracao leva a aba junto quando a aba nao vem
     do setor; desmarcar a aba (que nao vem do setor) leva as de dentro */
  const alternar = (chave) => {
    const nova = new Set(lista)
    if (nova.has(chave)) {
      nova.delete(chave)
      if (!DEPENDE[chave] && !doSetor.has(chave)) {
        ALTERACAO.filter((p) => p.dependeDe === chave).forEach((p) => nova.delete(p.chave))
      }
    } else {
      nova.add(chave)
    }
    aoMudar({ lista: normalizarEspecificas([...nova], base) })
  }

  const travadaPorMim = id && ehMinha(tipo, id)
  const acessoTotal = Boolean(setor?.acessoTotal)
  const contagem = lista.length

  const chip = (chave, rotulo, extra = '') => {
    /* o que vem do setor fica marcado e travado — a nao ser que tambem
       esteja na lista especifica (ai da para tirar dela) */
    const vem = doSetor.has(chave) && !tem.has(chave)
    const marcada = vem || tem.has(chave)
    return (
      <label
        className={`perm__chip ${extra} ${vem ? 'is-travada especificas__dosetor' : ''}`.replace(/\s+/g, ' ').trim()}
        title={vem ? `Já vem do setor ${setor?.nome ?? ''}`.trim() : undefined}
      >
        <input type="checkbox" checked={marcada} disabled={vem || !id} onChange={() => alternar(chave)} />
        <span>
          {rotulo ?? PERMISSAO[chave]?.rotulo ?? chave}
          {vem && <em className="especificas__vem"> · do setor</em>}
        </span>
      </label>
    )
  }

  return (
    <div className="setorpag__cartao vidro especificas__editor">
      <header className="perm__topo">
        <h3>
          {novo
            ? 'Incluir permissão específica'
            : `Permissões específicas de ${tipo === 'usuario' ? pessoa?.nome ?? 'pessoa' : titulos.find((t) => String(t.id) === String(id))?.nome ?? 'cargo'}`}
        </h3>
        <span className="perm__contagem">{contagem} marcada{contagem === 1 ? '' : 's'}</span>
      </header>

      {novo && (
        <div className="especificas__escolha">
          <div className="especificas__tipo" role="group" aria-label="Para quem">
            {[
              ['usuario', 'Para uma pessoa'],
              ['cargo', 'Para um cargo'],
            ].map(([valor, rotulo]) => (
              <button
                key={valor}
                type="button"
                className={tipo === valor ? 'is-atual' : ''}
                aria-pressed={tipo === valor}
                onClick={() => aoMudar({ tipo: valor, id: '', lista: [] })}
              >
                {rotulo}
              </button>
            ))}
          </div>
          <div className="especificas__quemsel">
            <Seletor
              valor={id}
              aoMudar={(valor) => aoMudar({ id: valor, lista: [] })}
              vazio={tipo === 'usuario' ? 'Escolha a pessoa' : 'Escolha o cargo'}
              opcoes={opcoes}
              largo
              aria-label={tipo === 'usuario' ? 'Pessoa' : 'Cargo'}
            />
          </div>
        </div>
      )}

      {tipo === 'usuario' && pessoa && (
        <p className="perm__nota">
          {acessoTotal
            ? `${pessoa.nome} está num setor com acesso total: já passa por todas as permissões.`
            : `O que já vem do setor ${setor?.nome ?? ''} aparece marcado e travado. Marque só o que ${pessoa.nome} precisa a mais.`}
        </p>
      )}
      {tipo === 'cargo' && id && (
        <p className="perm__nota">
          Vale para todos que têm este cargo, em qualquer setor, somado ao que o setor de cada um já dá.
        </p>
      )}
      {travadaPorMim && (
        <p className="perm__trava">Só quem tem acesso total muda as suas permissões (e as do seu cargo).</p>
      )}

      <div className={`perm perm--solta ${!id || travadaPorMim ? 'is-travada' : ''}`.trim()} inert={!id || travadaPorMim ? '' : undefined}>
        <p className="perm__legenda">
          Marcar uma permissão de dentro de uma aba marca a aba junto: sem ela, a permissão não valeria.
        </p>
        <div className="perm__grupos">
          {GRUPOS.map((grupo) => {
            const aba = grupo.visualizacao
            const almox = aba?.chave === 'ver_almoxarife'
            return (
              <section key={aba?.chave ?? grupo.rotulo} className={`perm__grupo ${almox ? 'perm__grupo--areas' : ''}`.trim()}>
                <div className="perm__aba">
                  {aba ? chip(aba.chave, null, 'perm__chip--aba') : <span className="perm__chip perm__chip--fixo">{grupo.rotulo}</span>}
                </div>
                {almox ? (
                  <div className="perm__subabas">
                    {ALMOX_SUBABAS.map((sub) => (
                      <div key={sub.chave ?? sub.rotulo} className="perm__subaba">
                        {sub.chave ? (
                          chip(sub.chave, sub.rotulo, 'perm__chip--subaba')
                        ) : (
                          <span className="perm__chip perm__chip--fixo perm__chip--subaba">{sub.rotulo}</span>
                        )}
                        {sub.alteracoes.length > 0 && (
                          <ul className="perm__chips">
                            {sub.alteracoes.map((c) => (
                              <li key={c}>{chip(c)}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  grupo.alteracoes.length > 0 && (
                    <ul className="perm__chips">
                      {grupo.alteracoes.map((p) => (
                        <li key={p.chave}>{chip(p.chave)}</li>
                      ))}
                    </ul>
                  )
                )}
              </section>
            )
          })}
        </div>
      </div>

      <footer className="setorpag__rodape vidro especificas__rodape">
        <div className="setorpag__recados">
          {erro && (
            <p className="cargos__erro" role="alert">
              {erro}
            </p>
          )}
        </div>
        <button type="button" className="formobra__cancelar" onClick={aoCancelar}>
          Cancelar
        </button>
        <Button type="button" onClick={aoSalvar} loading={salvando} disabled={!id || travadaPorMim}>
          Salvar
        </Button>
      </footer>
    </div>
  )
}
