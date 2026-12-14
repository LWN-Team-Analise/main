import { ArrowLeft, Check, Lock, Redo2, Search, Undo2 } from 'lucide-react'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AppShell from '@/components/AppShell/AppShell'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import { useAuth } from '@/context/AuthContext'
import { useDados } from '@/context/DadosContext'
import {
  ALTERACAO,
  CANAIS_AVISO,
  CHAVES,
  VISUALIZACAO,
  areasDoQuadro,
  canalValendo,
  dependentes,
  limparGuardadas,
  normalizar,
  normalizarCanal,
  rotuloCurto,
  separar,
} from '@/domain/permissoes'
import * as equipeApi from '@/services/equipeService'
import './SetorPagina.css'
import './PermissoesSetores.css'

/**
 * PERMISSOES EM VARIOS SETORES (/app/usuarios/permissoes-setores, 14/12).
 *
 * A tabela de todos os setores de uma vez: cada linha e uma permissao (do
 * jeito do quadro do setor: por area e por tela), cada coluna um setor. Dar
 * "Criar obra" a quatro setores e marcar quatro caixas na mesma linha — ou
 * a caixa "Todos" do comeco dela — e salvar uma vez, sem entrar e sair de
 * setor por setor.
 *
 * As mesmas regras da tela do setor:
 *
 *   - marcar uma permissao de dentro de uma tela marca a tela junto (sem
 *     ela a permissao nao valeria);
 *   - desmarcar a tela deixa as de dentro GUARDADAS (apagadas na tabela),
 *     e elas voltam a valer com a tela (atualizacao 45);
 *   - o seu proprio setor so muda para quem tem acesso total (a API
 *     confere igual, setor por setor).
 *
 * A aba Notificações faz o mesmo com as notificacoes, por canal (Teams,
 * E-mail, WhatsApp — atualizacao 73).
 *
 * Nada grava ate o Salvar, que confere tudo antes. Ctrl+Z desfaz, Ctrl+Y
 * (ou Ctrl+Shift+Z) refaz e Ctrl+S salva.
 */

const PERMISSAO = Object.fromEntries([...VISUALIZACAO, ...ALTERACAO].map((p) => [p.chave, p]))
const CANAIS_EXTRAS = CANAIS_AVISO.filter((c) => c.campo)

/** Sem acento e em minusculas, para a busca. */
const simples = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

/** As marcadas de um setor: as que valem e as guardadas, juntas. */
function marcadasDo(setor) {
  const permissoes = normalizar(setor?.permissoes ?? [])
  return [...permissoes, ...limparGuardadas(setor?.permissoesGuardadas ?? [], permissoes)]
}

/** O setor como esta gravado, no formato da tabela. */
function baseDo(setor) {
  return {
    marcadas: CHAVES.filter((c) => marcadasDo(setor).includes(c)),
    ...Object.fromEntries(CANAIS_EXTRAS.map((c) => [c.campo, normalizarCanal(setor[c.campo] ?? [])])),
  }
}

/** A tela (e a tela da tela) de que uma chave depende. */
function telasDe(chave) {
  const telas = []
  let tela = PERMISSAO[chave]?.dependeDe
  while (tela && !telas.includes(tela)) {
    telas.push(tela)
    tela = PERMISSAO[tela]?.dependeDe
  }
  return telas
}

const iguais = (a, b) => a.join('|') === b.join('|')

/** "Obras › Criar obra"; a tela sozinha vira "Aba Obras". */
function rotuloComAba(chave) {
  const p = PERMISSAO[chave]
  if (!p) return chave
  if (!p.dependeDe) return `Aba ${p.rotulo}`
  return `${PERMISSAO[p.dependeDe]?.rotulo ?? 'Aba'} › ${p.rotulo}`
}

export default function PermissoesSetores() {
  const navegar = useNavigate()
  const { cargos, equipe, recarregar } = useDados()
  const { user } = useAuth()

  /* o que foi mexido, por setor (so os mexidos); e a historia do Ctrl+Z */
  const [rascunho, setRascunho] = useState({})
  const historia = useRef({ passado: [], futuro: [] })
  const [, setVersaoHistoria] = useState(0)

  const [abaId, setAbaId] = useState('principais')
  const [canalId, setCanalId] = useState('teams')
  const [busca, setBusca] = useState('')
  const [conferindo, setConferindo] = useState(false)
  const [saindo, setSaindo] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [recado, setRecado] = useState('')

  useEffect(() => {
    if (!recado) return undefined
    const t = setTimeout(() => setRecado(''), 6000)
    return () => clearTimeout(t)
  }, [recado])

  const souTotal = Boolean(user?.acessoTotal)
  const setores = cargos
  const travado = (setor) => Boolean(user?.cargoId) && String(user.cargoId) === String(setor.id) && !souTotal
  const guarda = (setor) => setor.permissoesGuardadas !== null && setor.permissoesGuardadas !== undefined
  /* cada setor como esta gravado (a conta sai uma vez, e nao por caixa) */
  const bases = useMemo(() => Object.fromEntries(setores.map((s) => [s.id, baseDo(s)])), [setores])
  const atual = (setor) => rascunho[setor.id] ?? bases[setor.id] ?? baseDo(setor)
  /* as que valem de cada setor, por desenho */
  const valemCache = new Map()
  const valemDo = (setor) => {
    if (!valemCache.has(setor.id)) valemCache.set(setor.id, separar(atual(setor).marcadas).permissoes)
    return valemCache.get(setor.id)
  }

  /* os canais que o banco ja tem (atualizacao 73) */
  const canais = CANAIS_AVISO.filter((c) => !c.campo || setores.some((s) => Array.isArray(s[c.campo])))
  const canal = canais.find((c) => c.id === canalId) ?? canais[0]
  const campoDoCanal = abaId === 'avisos' && canal?.campo ? canal.campo : null

  /* ---------------- mexer ---------------- */

  /** Troca o rascunho guardando o de antes para o Ctrl+Z. */
  const aplicar = useCallback((fazer) => {
    setRascunho((antes) => {
      const depois = fazer(antes)
      if (depois === antes) return antes
      historia.current = { passado: [...historia.current.passado.slice(-99), antes], futuro: [] }
      setVersaoHistoria((v) => v + 1)
      return depois
    })
    setErro('')
    setRecado('')
  }, [])

  /** O setor depois de pôr (ou tirar) a `chave` na lista do canal aberto. */
  const comChave = (setor, estado, chave, ligar) => {
    const marcadas = new Set(estado.marcadas)
    const proximo = { ...estado }
    if (campoDoCanal) {
      const lista = new Set(estado[campoDoCanal] ?? [])
      if (ligar) {
        lista.add(chave)
        telasDe(chave).forEach((t) => marcadas.add(t))
      } else lista.delete(chave)
      proximo[campoDoCanal] = normalizarCanal([...lista])
    } else if (ligar) {
      marcadas.add(chave)
      telasDe(chave).forEach((t) => marcadas.add(t))
    } else {
      marcadas.delete(chave)
      /* sem as guardadas no banco, desmarcar a tela derruba as de dentro */
      if (!guarda(setor)) dependentes(chave).forEach((c) => marcadas.delete(c))
    }
    proximo.marcadas = CHAVES.filter((c) => marcadas.has(c))
    return proximo
  }

  /** Grava `estado` no rascunho; igual ao banco, o setor sai do rascunho. */
  const guardarNo = (rasc, setor, estado) => {
    const base = baseDo(setor)
    const igual =
      iguais(estado.marcadas, base.marcadas) && CANAIS_EXTRAS.every((c) => iguais(estado[c.campo] ?? [], base[c.campo] ?? []))
    const novo = { ...rasc }
    if (igual) delete novo[setor.id]
    else novo[setor.id] = estado
    return novo
  }

  const listaDe = (estado) => (campoDoCanal ? estado[campoDoCanal] ?? [] : estado.marcadas)

  const alternar = (setor, chave) => {
    if (travado(setor)) return
    aplicar((antes) => {
      const estado = antes[setor.id] ?? baseDo(setor)
      const ligar = !listaDe(estado).includes(chave)
      return guardarNo(antes, setor, comChave(setor, estado, chave, ligar))
    })
  }

  /** A caixa "Todos" da linha: marca em todos os setores livres (ou tira de todos). */
  const alternarLinha = (chave) => {
    aplicar((antes) => {
      const livres = setores.filter((s) => !travado(s))
      const todos = livres.every((s) => listaDe(antes[s.id] ?? baseDo(s)).includes(chave))
      return livres.reduce((rasc, setor) => {
        const estado = rasc[setor.id] ?? baseDo(setor)
        if (listaDe(estado).includes(chave) === !todos) return rasc
        return guardarNo(rasc, setor, comChave(setor, estado, chave, !todos))
      }, antes)
    })
  }

  const desfazer = useCallback(() => {
    const { passado, futuro } = historia.current
    if (passado.length === 0) return
    setRascunho((agora) => {
      historia.current = { passado: passado.slice(0, -1), futuro: [agora, ...futuro] }
      return passado[passado.length - 1]
    })
    setVersaoHistoria((v) => v + 1)
  }, [])

  const refazer = useCallback(() => {
    const { passado, futuro } = historia.current
    if (futuro.length === 0) return
    setRascunho((agora) => {
      historia.current = { passado: [...passado, agora], futuro: futuro.slice(1) }
      return futuro[0]
    })
    setVersaoHistoria((v) => v + 1)
  }, [])

  /* ---------------- o que mudou ---------------- */

  const mudancas = setores
    .filter((s) => rascunho[s.id])
    .map((setor) => {
      const base = baseDo(setor)
      const agora = rascunho[setor.id]
      const antes = separar(base.marcadas)
      const depois = separar(agora.marcadas)
      const canaisMudados = CANAIS_EXTRAS.filter((c) => Array.isArray(setor[c.campo]))
        .map((c) => ({
          ...c,
          entram: (agora[c.campo] ?? []).filter((k) => !(base[c.campo] ?? []).includes(k)),
          saem: (base[c.campo] ?? []).filter((k) => !(agora[c.campo] ?? []).includes(k)),
        }))
        .filter((c) => c.entram.length + c.saem.length > 0)
      const entram = depois.permissoes.filter((c) => !antes.permissoes.includes(c))
      const saem = antes.permissoes.filter((c) => !depois.permissoes.includes(c))
      return {
        setor,
        estado: agora,
        entram,
        saem,
        guardadas: depois.guardadas,
        canais: canaisMudados,
        mais: entram.length + canaisMudados.reduce((n, c) => n + c.entram.length, 0),
        menos: saem.length + canaisMudados.reduce((n, c) => n + c.saem.length, 0),
      }
    })
  const porSetor = Object.fromEntries(mudancas.map((m) => [m.setor.id, m]))
  const totalMudancas = mudancas.reduce((n, m) => n + m.mais + m.menos, 0)
  const temRascunho = mudancas.length > 0

  /* sair com coisa por salvar: o navegador avisa */
  useEffect(() => {
    if (!temRascunho) return undefined
    const segurar = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', segurar)
    return () => window.removeEventListener('beforeunload', segurar)
  }, [temRascunho])

  /* os atalhos: desfazer, refazer e salvar */
  useEffect(() => {
    const tecla = (e) => {
      if (!(e.ctrlKey || e.metaKey) || conferindo || saindo) return
      const k = e.key.toLowerCase()
      const digitando = /^(input|textarea)$/i.test(e.target?.tagName ?? '') && e.target.type !== 'checkbox'
      if (k === 'z' && !e.shiftKey && !digitando) {
        e.preventDefault()
        desfazer()
      } else if ((k === 'y' || (k === 'z' && e.shiftKey)) && !digitando) {
        e.preventDefault()
        refazer()
      } else if (k === 's') {
        e.preventDefault()
        if (temRascunho) setConferindo(true)
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [desfazer, refazer, temRascunho, conferindo, saindo])

  const gravar = async () => {
    setSalvando(true)
    const feitos = []
    const falhas = []
    for (const { setor, estado } of mudancas) {
      const { permissoes, guardadas } = separar(estado.marcadas)
      try {
        await equipeApi.editarCargo(setor.id, {
          permissoes,
          ...(guarda(setor) ? { permissoesGuardadas: guardadas } : {}),
          ...Object.fromEntries(
            CANAIS_EXTRAS.filter((c) => Array.isArray(setor[c.campo])).map((c) => [c.campo, estado[c.campo] ?? []]),
          ),
        })
        feitos.push(setor)
      } catch (e) {
        falhas.push(`${setor.nome} (${e.message})`)
      }
    }
    await recarregar()
    /* o que salvou sai do rascunho; o que falhou fica, para tentar de novo */
    setRascunho((antes) => {
      const resto = { ...antes }
      feitos.forEach((s) => delete resto[s.id])
      return resto
    })
    historia.current = { passado: [], futuro: [] }
    setVersaoHistoria((v) => v + 1)
    setSalvando(false)
    if (falhas.length > 0) {
      setErro(
        `${feitos.length ? `${juntarNomes(feitos.map((s) => s.nome))} salvo${feitos.length === 1 ? '' : 's'}, mas não` : 'Não'} deu em ${juntarNomes(falhas)}.`,
      )
    } else {
      setRecado(`Salvo em ${juntarNomes(feitos.map((s) => s.nome))}. Já vale para quem está ${feitos.length === 1 ? 'nele' : 'neles'}.`)
    }
  }

  const voltar = () => (temRascunho ? setSaindo(true) : navegar('/app/usuarios', { state: { abrir: 'setores' } }))

  /* ---------------- as linhas ---------------- */

  const termo = simples(busca.trim())
  const areas = useMemo(() => {
    const todas = areasDoQuadro(abaId)
    const rotulo = (chave) => (abaId === 'avisos' ? rotuloCurto(chave) : PERMISSAO[chave]?.rotulo ?? chave)
    return todas
      .map((area) => {
        const daArea = simples(area.rotulo).includes(termo)
        const telas = area.telas
          .map((tela) => {
            const daTela = daArea || simples(tela.rotulo).includes(termo)
            const alteracoes = tela.alteracoes.filter((c) => daTela || simples(rotulo(c)).includes(termo))
            const mostraTela = daTela || alteracoes.length > 0
            return mostraTela ? { ...tela, alteracoes } : null
          })
          .filter(Boolean)
        const areaBate = abaId === 'principais' && area.chave && (daArea || simples(PERMISSAO[area.chave]?.rotulo).includes(termo))
        if (telas.length === 0 && !areaBate) return null
        return { ...area, telas, rotulo: area.rotulo, rotuloDe: rotulo }
      })
      .filter(Boolean)
  }, [abaId, termo])

  /* ---------------- desenho ---------------- */

  const pessoasNo = (setor) => equipe.filter((p) => p.cargo === setor.chave).length

  const celula = (setor, chave) => {
    const estado = atual(setor)
    const base = bases[setor.id] ?? baseDo(setor)
    const lista = listaDe(estado)
    const listaBase = campoDoCanal ? base[campoDoCanal] ?? [] : base.marcadas
    const marcada = lista.includes(chave)
    const mudou = marcada !== listaBase.includes(chave)
    const valem = valemDo(setor)
    const guardada = marcada && (campoDoCanal ? canalValendo([chave], valem).length === 0 : !valem.includes(chave))
    const preso = travado(setor)
    const tela = PERMISSAO[chave]?.dependeDe
    const titulo = preso
      ? 'Seu setor: só quem tem acesso total muda'
      : guardada
        ? `Guardada em ${setor.nome}: não vale enquanto "${PERMISSAO[tela]?.rotulo ?? 'a tela'}" estiver desmarcada.`
        : `${marcada ? 'Tirar de' : 'Dar a'} ${setor.nome}${!marcada && tela && !valem.includes(tela) ? ` (marca "${PERMISSAO[tela]?.rotulo}" junto)` : ''}`
    return (
      <td
        key={setor.id}
        className={`psetores__celula ${mudou ? 'is-mudou' : ''} ${guardada ? 'is-guardada' : ''}`.replace(/\s+/g, ' ').trim()}
        style={{ '--cargo-cor': setor.cor }}
      >
        <input
          type="checkbox"
          checked={marcada}
          disabled={preso}
          onChange={() => alternar(setor, chave)}
          title={titulo}
          aria-label={titulo}
        />
      </td>
    )
  }

  const linha = (chave, rotulo, tipo, area) => {
    const livres = setores.filter((s) => !travado(s))
    const n = livres.filter((s) => listaDe(atual(s)).includes(chave)).length
    const todos = livres.length > 0 && n === livres.length
    return (
      <tr key={`${area}-${chave}`} className={`psetores__linha psetores__linha--${tipo}`}>
        <th scope="row" className="psetores__rotulo">
          <span>{rotulo}</span>
        </th>
        <td className="psetores__celula psetores__celula--todos">
          <input
            type="checkbox"
            checked={todos}
            ref={(el) => {
              if (el) el.indeterminate = n > 0 && !todos
            }}
            onChange={() => alternarLinha(chave)}
            title={todos ? `Tirar "${rotulo}" de todos os setores` : `Dar "${rotulo}" a todos os setores`}
            aria-label={todos ? `Tirar ${rotulo} de todos os setores` : `Dar ${rotulo} a todos os setores`}
          />
        </td>
        {setores.map((s) => celula(s, chave))}
      </tr>
    )
  }

  const titulo = (texto, tipo, chaveLinha) => (
    <tr key={chaveLinha} className={`psetores__linha psetores__linha--${tipo}`}>
      <th scope="rowgroup" colSpan={setores.length + 2} className="psetores__titulo">
        <span>{texto}</span>
      </th>
    </tr>
  )

  const { passado, futuro } = historia.current

  return (
    <AppShell semChat>
      <section className="setorpag psetores">
        <header className="setorpag__topo">
          <button type="button" className="setorpag__voltar" onClick={voltar}>
            <ArrowLeft size={18} aria-hidden="true" />
            Voltar
          </button>
          <div className="setorpag__titulos">
            <h1 className="setorpag__titulo">Permissões em vários setores</h1>
            <p className="setorpag__sub">
              Marque na linha da permissão os setores que devem ter ela, ou a caixa “Todos”. Nada grava até o Salvar.
            </p>
          </div>
        </header>

        <div className="setorpag__cartao vidro psetores__cartao">
          <div className="psetores__barra">
            <div className="setorpag__abas" role="tablist" aria-label="Permissões ou notificações">
              {[
                { id: 'principais', rotulo: 'Permissões' },
                { id: 'avisos', rotulo: 'Notificações' },
              ].map((a) => (
                <button
                  key={a.id}
                  type="button"
                  role="tab"
                  aria-selected={a.id === abaId}
                  className={`setorpag__aba ${a.id === abaId ? 'is-atual' : ''}`.trim()}
                  onClick={() => setAbaId(a.id)}
                >
                  {a.rotulo}
                </button>
              ))}
            </div>

            {abaId === 'avisos' && canais.length > 1 && (
              <div className="setorpag__canais" role="radiogroup" aria-label="Canal da notificação">
                <span className="setorpag__canaisrotulo">Receber por</span>
                {canais.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="radio"
                    aria-checked={c.id === canal.id}
                    className={`setorpag__canal ${c.id === canal.id ? 'is-atual' : ''}`.trim()}
                    onClick={() => setCanalId(c.id)}
                  >
                    {c.rotulo}
                  </button>
                ))}
              </div>
            )}

            <label className="psetores__busca">
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder={abaId === 'avisos' ? 'Buscar notificação' : 'Buscar permissão (ex.: criar obra)'}
                aria-label="Buscar"
              />
            </label>
          </div>

          <div className="psetores__rolagem">
            <table className="psetores__tabela">
              <thead>
                <tr>
                  <th scope="col" className="psetores__canto">
                    {abaId === 'avisos' ? 'Notificação' : 'Permissão'}
                  </th>
                  <th scope="col" className="psetores__setor psetores__setor--todos">
                    Todos
                  </th>
                  {setores.map((setor) => {
                    const m = porSetor[setor.id]
                    const preso = travado(setor)
                    return (
                      <th
                        key={setor.id}
                        scope="col"
                        className={`psetores__setor ${preso ? 'is-travado' : ''}`.trim()}
                        style={{ '--cargo-cor': setor.cor }}
                        title={
                          preso
                            ? 'Seu setor: só quem tem acesso total muda'
                            : `${setor.nome} · ${pessoasNo(setor)} pessoa${pessoasNo(setor) === 1 ? '' : 's'}${setor.acessoTotal ? ' · acesso total' : ''}`
                        }
                      >
                        <span className="psetores__setorcor" aria-hidden="true" />
                        <span className="psetores__setornome">{setor.nome}</span>
                        {preso && <Lock size={12} aria-label="travado" />}
                        {setor.acessoTotal && <span className="psetores__total">total</span>}
                        {m && (
                          <span className="psetores__conta">
                            {m.mais > 0 && <b className="is-mais">+{m.mais}</b>}
                            {m.menos > 0 && <b className="is-menos">−{m.menos}</b>}
                          </span>
                        )}
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody>
                {areas.length === 0 && (
                  <tr>
                    <td colSpan={setores.length + 2} className="psetores__nada">
                      Nenhuma {abaId === 'avisos' ? 'notificação' : 'permissão'} com “{busca}”.
                    </td>
                  </tr>
                )}
                {areas.map((area) => (
                  <Fragment key={area.id}>
                    {abaId === 'principais' && area.chave
                      ? linha(area.chave, `Área ${area.rotulo.toLowerCase()}`, 'area', area.id)
                      : titulo(area.rotulo, 'area', `area-${area.id}`)}
                    {area.telas.map((tela) => (
                      <Fragment key={tela.id}>
                        {abaId === 'principais' && tela.chave
                          ? linha(tela.chave, tela.rotulo, 'tela', area.id)
                          : tela.rotulo !== area.rotulo && titulo(tela.rotulo, 'tela', `tela-${area.id}-${tela.id}`)}
                        {tela.alteracoes.map((chave) => linha(chave, area.rotuloDe(chave), 'alteracao', `${area.id}-${tela.id}`))}
                      </Fragment>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* ---------------- os botoes flutuantes ---------------- */}
        <div className="setorpag__flutuante">
          {(erro || recado || temRascunho) && (
            <div className="setorpag__balao vidro" role={erro ? 'alert' : 'status'}>
              {erro && <p className="cargos__erro">{erro}</p>}
              {recado && <p className="setorpag__recado">{recado}</p>}
              {!erro && !recado && temRascunho && (
                <p className="psetores__pendente">
                  {totalMudancas} {totalMudancas === 1 ? 'mudança' : 'mudanças'} em {mudancas.length}{' '}
                  {mudancas.length === 1 ? 'setor' : 'setores'}, ainda sem salvar
                </p>
              )}
            </div>
          )}
          <div className="setorpag__botoes vidro" role="toolbar" aria-label="Ações">
            <button type="button" className="formobra__cancelar" onClick={desfazer} disabled={passado.length === 0} title="Desfazer (Ctrl+Z)">
              <Undo2 size={15} aria-hidden="true" />
              Desfazer
            </button>
            <button
              type="button"
              className="formobra__cancelar psetores__refazer"
              onClick={refazer}
              disabled={futuro.length === 0}
              title="Refazer (Ctrl+Y)"
              aria-label="Refazer"
            >
              <Redo2 size={15} aria-hidden="true" />
            </button>
            <button type="button" className="formobra__cancelar" onClick={voltar}>
              <ArrowLeft size={15} aria-hidden="true" />
              Voltar
            </button>
            <Button
              loading={salvando}
              disabled={!temRascunho}
              onClick={() => setConferindo(true)}
              title={temRascunho ? 'Salvar (Ctrl+S)' : 'Nada mudou: não há o que salvar'}
            >
              {!salvando && <Check size={16} strokeWidth={2.4} aria-hidden="true" />}
              {mudancas.length > 1 ? `Salvar ${mudancas.length} setores` : 'Salvar'}
            </Button>
          </div>
        </div>
      </section>

      <Confirma
        aberto={conferindo}
        tom="acao"
        largura={720}
        titulo={mudancas.length === 1 ? `Salvar ${mudancas[0]?.setor.nome}?` : `Salvar ${mudancas.length} setores?`}
        mensagem="As mudanças abaixo passam a valer para quem está em cada setor."
        detalhes={
          <ul className="psetores__resumo">
            {mudancas.map((m) => (
              <li key={m.setor.id} style={{ '--cargo-cor': m.setor.cor }}>
                <strong>
                  <span className="psetores__setorcor" aria-hidden="true" />
                  {m.setor.nome}
                </strong>
                <span>{fraseDaMudanca(m)}</span>
              </li>
            ))}
          </ul>
        }
        rotuloConfirmar={mudancas.length > 1 ? `Salvar ${mudancas.length} setores` : 'Salvar'}
        aoConfirmar={gravar}
        aoFechar={() => setConferindo(false)}
      />

      <Confirma
        aberto={saindo}
        tom="perigo"
        titulo="Sair sem salvar?"
        mensagem={`${totalMudancas} ${totalMudancas === 1 ? 'mudança' : 'mudanças'} em ${juntarNomes(mudancas.map((m) => m.setor.nome))} ainda não ${totalMudancas === 1 ? 'foi salva' : 'foram salvas'} e se perdem.`}
        rotuloConfirmar="Sair sem salvar"
        aoConfirmar={() => {
          setRascunho({})
          navegar('/app/usuarios', { state: { abrir: 'setores' } })
        }}
        aoFechar={() => setSaindo(false)}
      />
    </AppShell>
  )
}

/** "entra Aba Obras, Obras › Criar obra; por E-mail: + Obra nova criada" */
function fraseDaMudanca({ entram, saem, guardadas, canais }) {
  const partes = []
  const sai = (c) => `${rotuloComAba(c)}${guardadas.includes(c) ? ' (fica guardada)' : ''}`
  if (entram.length) partes.push(`${entram.length === 1 ? 'entra' : 'entram'} ${entram.map(rotuloComAba).join(', ')}`)
  if (saem.length) partes.push(`${saem.length === 1 ? 'sai' : 'saem'} ${saem.map(sai).join(', ')}`)
  canais.forEach((c) => {
    const no = [
      c.entram.length ? `+ ${c.entram.map(rotuloCurto).join(', ')}` : '',
      c.saem.length ? `− ${c.saem.map(rotuloCurto).join(', ')}` : '',
    ].filter(Boolean)
    partes.push(`por ${c.rotulo}: ${no.join(' ')}`)
  })
  return partes.length ? partes.join('; ') : 'muda só o que fica guardado'
}

/** "A", "A e B", "A, B e C" */
function juntarNomes(nomes) {
  if (nomes.length <= 1) return nomes.join('')
  return `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`
}
