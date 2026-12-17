import { ArrowLeft, Check, Copy, Lock, Minus, Redo2, Search, Undo2 } from 'lucide-react'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import AppShell from '@/components/AppShell/AppShell'
import Avatar from '@/components/Avatar/Avatar'
import Button from '@/components/Button/Button'
import Confirma from '@/components/Confirma/Confirma'
import { useAuth } from '@/context/AuthContext'
import { useDados } from '@/context/DadosContext'
import {
  AREAS,
  CANAIS_AVISO,
  CHAVES,
  CHAVES_AVISO,
  CHAVES_PRINCIPAIS,
  TODAS,
  aplicarCamada,
  areasDoQuadro,
  canalValendo,
  dependentes,
  exigidas,
  faltando,
  limparGuardadas,
  normalizar,
  normalizarCanal,
  rotuloCurto,
  separar,
} from '@/domain/permissoes'
import * as equipeApi from '@/services/equipeService'
import './ModalCargos.css'
import './SetorPagina.css'
import './GerenciarPermissoes.css'

/**
 * GERENCIAR PERMISSOES (/app/usuarios/permissoes, 14/12).
 *
 * A tela unica das permissoes: cada linha e uma permissao (do jeito do
 * quadro do setor: por area e por tela), cada coluna um SETOR, um CARGO
 * ou uma PESSOA — a escolha no alto (?por=setor,
 * cargo ou pessoa). Dar "Criar obra" a quatro setores e marcar quatro
 * caixas na mesma linha, ou a caixa "Todos" do comeco dela, e salvar uma
 * vez.
 *
 * A AREA (Excelência, Técnica...) e a ABA (Usuários, Frota...) tem caixa
 * propria (15/12). Com uma delas desmarcada, as de dentro ficam CINZA e
 * travadas naquela coluna, nao valem, e a area ou a aba some do menu. O que
 * estava marcado dentro fica guardado (atualizacao 45) e volta do jeito que
 * estava quando a de cima e marcada de novo. A caixa da area e a da aba
 * aparecem tambem em Notificações: e a mesma permissao, seja qual for o canal.
 *
 * Por SETOR, a aba Notificações escolhe o canal (Site e celular, Teams,
 * E-mail, WhatsApp) e copia as configuracoes de um canal para o outro.
 *
 * Por cargo e por pessoa a notificacao tem uma caixa so: dada, vale no site
 * e no Teams; tirada, cala todos os canais. O acesso total nao conta aqui:
 * ele abre as telas, mas so recebe o que o setor tem marcado. A tela da TV
 * nao recebe nada, e por isso nao aparece nesta aba.
 *
 * Por CARGO e por PESSOA (o que era "Permissões específicas"), cada caixa
 * tem quatro jeitos:
 *   - vazia: nao tem;
 *   - cinza: ja tem pelo setor (e, na pessoa, pelo cargo dela);
 *   - marcada: dada aqui, a mais (permissoes_extras, atualizacao 63);
 *   - "−" vermelho: tirada aqui, mesmo vindo do setor (permissoes_negadas,
 *     atualizacao 74). Assim se tira UMA permissao de UMA pessoa sem mexer
 *     no setor inteiro.
 * O clique anda: vazia → marcada → vazia; cinza → "−" → cinza. No cargo,
 * cinza e o que TODO mundo daquele cargo ja tem pelo setor.
 *
 * O rascunho guarda os tres juntos: da para mexer em setores, trocar para
 * pessoas, mexer nelas e salvar tudo de uma vez. O seu proprio setor, o
 * seu cargo e voce mesmo so mudam para quem tem acesso total (a API
 * confere igual). Ctrl+Z desfaz, Ctrl+Y (ou Ctrl+Shift+Z) refaz e Ctrl+S
 * salva.
 */

const PERMISSAO = Object.fromEntries(TODAS.map((p) => [p.chave, p]))
const EH_AVISO = new Set(CHAVES_AVISO)
const CHAVES_AREA = new Set([...AREAS.map((a) => a.chave), 'ver_almoxarife'])
const CANAIS_EXTRAS = CANAIS_AVISO.filter((c) => c.campo)

const MODOS = [
  { id: 'setor', rotulo: 'Setor', tipo: 'setor' },
  { id: 'cargo', rotulo: 'Cargo', tipo: 'cargo' },
  { id: 'pessoa', rotulo: 'Pessoa', tipo: 'usuario' },
]

/* o cargo nao tem cor (quem pinta a equipe e o setor) */
const COR_DO_CARGO = '#7c8698'

const SEM_NEGADAS =
  'Para tirar uma permissão de um cargo ou de uma pessoa, o banco precisa da atualização 74 (npm run db:atualizar).'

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

/** As notificacoes marcadas num canal: as do Teams moram nas permissoes do setor. */
const avisosDoCanal = (estado, canal) =>
  canal.campo ? estado[canal.campo] ?? [] : estado.marcadas.filter((c) => CHAVES_AVISO.includes(c))

const iguais = (a, b) => a.join('|') === b.join('|')
const emOrdem = (conjunto) => CHAVES.filter((c) => conjunto.has(c))

/** "Área da excelência" ou "a aba Usuários": o nome de quem esta em cima. */
function nomeDeCima(chave) {
  const rotulo = PERMISSAO[chave]?.rotulo ?? chave
  if (!CHAVES_AREA.has(chave)) return `a aba "${rotulo}"`
  return `a ${/^Área/.test(rotulo) ? rotulo : `Área ${rotulo}`}`
}

/** "Obras › Criar obra"; a tela sozinha vira "Aba Obras" e a area, "Área da excelência". */
function rotuloComAba(chave) {
  const p = PERMISSAO[chave]
  if (!p) return chave
  if (CHAVES_AREA.has(chave)) return nomeDeCima(chave).slice(2)
  if (!p.dependeDe) return p.aviso ? p.rotulo : `Aba ${p.rotulo}`
  return `${PERMISSAO[p.dependeDe]?.rotulo ?? 'Aba'} › ${p.rotulo}`
}

/**
 * Os nomes de uma lista que entrou ou saiu. A area (ou a aba) que muda leva
 * as de dentro: em vez de uma lista de trinta, "Área da excelência, com 12
 * de dentro".
 */
const soAsDeCima = (lista) => lista.filter((c) => !exigidas(c).some((e) => lista.includes(e)))
function nomesComDentro(lista, extra = () => '') {
  return soAsDeCima(lista)
    .map((c) => {
      const dentro = lista.filter((d) => exigidas(d).includes(c)).length
      return `${rotuloComAba(c)}${dentro ? `, com ${dentro} de dentro` : ''}${extra(c, dentro)}`
    })
    .join('; ')
}

/** O nome da pessoa na coluna: o primeiro e o ultimo. */
function nomeCurto(nome) {
  const partes = String(nome ?? '').trim().split(/\s+/).filter(Boolean)
  return partes.length <= 2 ? partes.join(' ') : `${partes[0]} ${partes[partes.length - 1]}`
}

/* ---------------- cargo e pessoa: as quatro caras da caixa ---------------- */

/** 'negada' (− vermelho), 'extra' (dada aqui), 'herdada' (cinza) ou 'nada'. */
function caraDaCaixa(extras, negadas, herdadas, chave) {
  if (negadas.has(chave)) return 'negada'
  if (extras.has(chave)) return 'extra'
  if (herdadas.has(chave)) return 'herdada'
  return 'nada'
}

/** O cargo ou a pessoa com a chave valendo (ou nao) de vez. */
function definirEspecifica(estado, herdadas, chave, ligar) {
  const extras = new Set(estado.extras)
  const negadas = new Set(estado.negadas)
  /* as de dentro ficam como estao: sem a de cima elas nao valem (cinza), e
     voltam junto com ela */
  if (ligar) {
    negadas.delete(chave)
    if (!herdadas.has(chave)) extras.add(chave)
  } else {
    extras.delete(chave)
    if (herdadas.has(chave)) negadas.add(chave)
  }
  return { extras: emOrdem(extras), negadas: emOrdem(negadas) }
}

/** O clique: vazia → marcada → vazia; cinza → tirada (−) → cinza. */
function cliqueNaEspecifica(estado, herdadas, chave) {
  const extras = new Set(estado.extras)
  const negadas = new Set(estado.negadas)
  const cara = caraDaCaixa(extras, negadas, herdadas, chave)
  if (cara === 'nada') return definirEspecifica(estado, herdadas, chave, true)
  if (cara === 'extra') extras.delete(chave)
  else if (cara === 'herdada') negadas.add(chave)
  else negadas.delete(chave)
  return { extras: emOrdem(extras), negadas: emOrdem(negadas) }
}

export default function GerenciarPermissoes() {
  const navegar = useNavigate()
  const [params, setParams] = useSearchParams()
  const { cargos, equipe, titulos, recarregar } = useDados()
  const { user } = useAuth()

  const modo = MODOS.find((m) => m.id === params.get('por')) ?? MODOS[0]
  const destaque = params.get('id')
  const trocarModo = (id) =>
    setParams(
      (antes) => {
        const novo = new URLSearchParams(antes)
        novo.set('por', id)
        novo.delete('id')
        return novo
      },
      { replace: true },
    )

  /* as especificas de cargo e de pessoa (extras e negadas) */
  const [esp, setEsp] = useState(null)
  const carregarEsp = useCallback(async () => {
    const porId = (lista) =>
      Object.fromEntries((lista ?? []).map((l) => [String(l.id), { extras: l.permissoes ?? [], negadas: l.negadas ?? [] }]))
    try {
      const d = await equipeApi.carregarPermissoesEspecificas()
      setEsp({
        disponivel: d.disponivel !== false,
        negadas: Boolean(d.negadas),
        usuarios: porId(d.usuarios),
        cargos: porId(d.cargos),
      })
    } catch (e) {
      setEsp((antes) => antes ?? { disponivel: false, negadas: false, usuarios: {}, cargos: {}, erro: e.message })
    }
  }, [])
  useEffect(() => {
    carregarEsp()
  }, [carregarEsp])

  /* o que foi mexido, por coluna ('setor:3', 'cargo:5', 'usuario:8'); e a historia do Ctrl+Z */
  const [rascunho, setRascunho] = useState({})
  const historia = useRef({ passado: [], futuro: [] })
  const [, setVersaoHistoria] = useState(0)

  const [abaId, setAbaId] = useState('principais')
  const [canalId, setCanalId] = useState(CANAIS_AVISO[0].id)
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState('')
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
  const setorPorChave = useMemo(() => Object.fromEntries(cargos.map((c) => [c.chave, c])), [cargos])

  /* ---------------- as colunas dos tres jeitos ---------------- */

  const colunasDe = useMemo(() => {
    const ordemDoSetor = Object.fromEntries(cargos.map((c, i) => [c.chave, i]))
    const tituloPorId = Object.fromEntries(titulos.map((t) => [String(t.id), t]))
    const setores = cargos.map((s) => ({
      chave: `setor:${s.id}`,
      tipo: 'setor',
      id: String(s.id),
      nome: s.nome,
      cor: s.cor,
      setor: s,
      total: Boolean(s.acessoTotal),
      travado: Boolean(user?.cargoId) && String(user.cargoId) === String(s.id) && !souTotal,
      pessoas: equipe.filter((p) => p.cargo === s.chave),
    }))
    const doCargo = titulos.map((t) => ({
      chave: `cargo:${t.id}`,
      tipo: 'cargo',
      id: String(t.id),
      nome: t.nome,
      cor: COR_DO_CARGO,
      titulo: t,
      total: false,
      travado: Boolean(user?.cargoTituloId) && String(user.cargoTituloId) === String(t.id) && !souTotal,
      pessoas: equipe.filter((p) => String(p.cargoTituloId ?? '') === String(t.id)),
    }))
    /* as pessoas na ordem dos setores, e pelo nome dentro de cada um */
    const pessoas = [...equipe]
      .sort(
        (a, b) =>
          (ordemDoSetor[a.cargo] ?? 999) - (ordemDoSetor[b.cargo] ?? 999) || a.nome.localeCompare(b.nome, 'pt-BR'),
      )
      .map((p) => {
        const setor = cargos.find((c) => c.chave === p.cargo) ?? null
        return {
          chave: `usuario:${p.id}`,
          tipo: 'usuario',
          id: String(p.id),
          nome: p.nome,
          curto: nomeCurto(p.nome),
          cor: setor?.cor ?? p.cargoCor ?? COR_DO_CARGO,
          pessoa: p,
          setor,
          titulo: tituloPorId[String(p.cargoTituloId ?? '')] ?? null,
          total: Boolean(setor?.acessoTotal),
          travado: String(p.id) === String(user?.id) && !souTotal,
        }
      })
    return { setor: setores, cargo: doCargo, pessoa: pessoas }
  }, [cargos, titulos, equipe, user, souTotal])

  const colunaPorChave = useMemo(
    () => Object.fromEntries([...colunasDe.setor, ...colunasDe.cargo, ...colunasDe.pessoa].map((c) => [c.chave, c])),
    [colunasDe],
  )

  const termoDaColuna = simples(filtro.trim())
  const nosAvisos = abaId === 'avisos'
  const colunas = colunasDe[modo.id].filter(
    (c) => !(nosAvisos && c.setor?.painelTv) && (!termoDaColuna || simples([c.nome, c.setor?.nome, c.titulo?.nome].filter(Boolean).join(' ')).includes(termoDaColuna)),
  )
  const especifico = modo.id !== 'setor'

  /* a coluna pedida no endereco (?id=) aparece no meio, marcada */
  useEffect(() => {
    if (!destaque) return
    const el = document.querySelector(`[data-coluna="${modo.tipo}:${destaque}"]`)
    el?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [destaque, modo.tipo, esp])

  /* ---------------- o estado de cada coluna ---------------- */

  /* cada setor como esta gravado (a conta sai uma vez, e nao por caixa) */
  const bases = useMemo(() => Object.fromEntries(cargos.map((s) => [s.id, baseDo(s)])), [cargos])

  const original = (col) => {
    if (col.tipo === 'setor') return bases[col.setor.id] ?? baseDo(col.setor)
    const gravado = (col.tipo === 'cargo' ? esp?.cargos : esp?.usuarios)?.[col.id]
    return { extras: gravado?.extras ?? [], negadas: gravado?.negadas ?? [] }
  }
  const atual = (col) => rascunho[col.chave] ?? original(col)

  /* as contas de cada desenho (sem isso a tabela de pessoas refaria tudo por caixa) */
  const cache = new Map()
  const lembrar = (chave, fazer) => {
    if (!cache.has(chave)) cache.set(chave, fazer())
    return cache.get(chave)
  }
  /** O que vale no setor agora (com o rascunho dele). */
  const valemNoSetor = (setor) =>
    setor
      ? lembrar(`setor:${setor.id}`, () => {
          const col = colunaPorChave[`setor:${setor.id}`]
          return separar((col ? atual(col) : baseDo(setor)).marcadas).permissoes
        })
      : []
  /** A pessoa de um setor com acesso total: passa por qualquer permissao, mas nao recebe qualquer aviso. */
  const passaPorTudo = (col, chave) => col.tipo !== 'setor' && col.total && !EH_AVISO.has(chave)
  /** O que vale no setor contando a notificacao de qualquer canal: e o cinza de cargo e de pessoa. */
  const temNoSetor = (setor) =>
    setor
      ? lembrar(`canais:${setor.id}`, () => {
          const estado = atual(colunaPorChave[`setor:${setor.id}`] ?? { tipo: 'setor', chave: '', setor })
          const permissoes = setor.acessoTotal ? [...CHAVES_PRINCIPAIS, ...avisosDoCanal(estado, {})] : valemNoSetor(setor)
          const dosCanais = CANAIS_EXTRAS.flatMap((c) => canalValendo(estado[c.campo], permissoes))
          return [...new Set([...permissoes, ...dosCanais])]
        })
      : []
  /** O que o cargo ou a pessoa ja tem sem a camada dela (o cinza). */
  const herdadasDe = (col) =>
    lembrar(`herdadas:${col.chave}`, () => {
      if (col.tipo === 'cargo') {
        /* no cargo, o cinza e o que TODO mundo dele ja tem pelo setor */
        const listas = col.pessoas
          .map((p) => setorPorChave[p.cargo])
          .filter((s) => !s?.acessoTotal)
          .map((s) => new Set(temNoSetor(s)))
        if (listas.length === 0) return new Set()
        return new Set([...listas[0]].filter((c) => listas.every((l) => l.has(c))))
      }
      if (col.tipo === 'usuario') {
        const doSetor = temNoSetor(col.setor)
        const idCargo = col.pessoa.cargoTituloId
        const colCargo = idCargo ? colunaPorChave[`cargo:${idCargo}`] : null
        if (!colCargo) return new Set(doSetor)
        const doCargo = atual(colCargo)
        return new Set(aplicarCamada(doSetor, doCargo.extras, doCargo.negadas))
      }
      return new Set()
    })
  /** O que vale de verdade para o cargo ou para a pessoa. */
  const valendoEm = (col) =>
    lembrar(`valendo:${col.chave}`, () => {
      const e = atual(col)
      return new Set(aplicarCamada([...herdadasDe(col)], e.extras, e.negadas))
    })
  /** O que vale na coluna agora, para saber quais areas e abas estao abertas nela. */
  const abertasEm = (col) =>
    col.tipo === 'setor'
      ? lembrar(`abertas:${col.chave}`, () => new Set(separar(atual(col).marcadas).permissoes))
      : valendoEm(col)
  /**
   * O que falta marcar na coluna para esta caixa abrir (a area, a aba), ou
   * [] quando ela esta aberta. `area`: a area da linha — o atalho que mora
   * em outra (o "Solicitar instrumento" da Técnica) tambem fecha com ela.
   */
  const faltaEm = (col, chave, area) => {
    if (col.total && (EH_AVISO.has(chave) || col.tipo !== 'setor')) return []
    const abertas = abertasEm(col)
    const falta = faltando(chave, abertas)
    return area?.chave && area.chave !== chave && !abertas.has(area.chave) && !falta.includes(area.chave)
      ? [area.chave, ...falta]
      : falta
  }

  /* os canais que o banco ja tem (atualizacao 73): so por setor */
  const canais = CANAIS_AVISO.filter((c) => !c.campo || cargos.some((s) => Array.isArray(s[c.campo])))
  const canal = canais.find((c) => c.id === canalId) ?? canais[0]
  const campoDoCanal = !especifico && nosAvisos && canal?.campo ? canal.campo : null
  /** Onde a caixa da `chave` grava: a notificacao, no canal aberto; a area e a aba, nas permissoes (null). */
  const campoDa = (chave) => (EH_AVISO.has(chave) ? campoDoCanal : null)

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
    const campo = campoDa(chave)
    if (campo) {
      const lista = new Set(estado[campo] ?? [])
      if (ligar) lista.add(chave)
      else lista.delete(chave)
      proximo[campo] = normalizarCanal([...lista])
    } else if (ligar) marcadas.add(chave)
    else {
      marcadas.delete(chave)
      /* sem as guardadas no banco, desmarcar a area ou a aba derruba as de dentro */
      const guarda = setor.permissoesGuardadas !== null && setor.permissoesGuardadas !== undefined
      if (!guarda) dependentes(chave).forEach((c) => marcadas.delete(c))
    }
    proximo.marcadas = CHAVES.filter((c) => marcadas.has(c))
    return proximo
  }

  /** Grava `estado` no rascunho; igual ao banco, a coluna sai do rascunho. */
  const guardarNo = (rasc, col, estado) => {
    const o = original(col)
    const igual =
      col.tipo === 'setor'
        ? iguais(estado.marcadas, o.marcadas) && CANAIS_EXTRAS.every((c) => iguais(estado[c.campo] ?? [], o[c.campo] ?? []))
        : iguais(estado.extras, o.extras) && iguais(estado.negadas, o.negadas)
    const novo = { ...rasc }
    if (igual) delete novo[col.chave]
    else novo[col.chave] = estado
    return novo
  }

  const listaDe = (estado, chave) => {
    const campo = campoDa(chave)
    return campo ? estado[campo] ?? [] : estado.marcadas
  }
  const livre = (col, chave) => !col.travado && !passaPorTudo(col, chave) && !(col.tipo !== 'setor' && !esp?.disponivel)

  const alternar = (col, chave, area) => {
    if (!livre(col, chave) || faltaEm(col, chave, area).length > 0) return
    if (col.tipo === 'setor') {
      aplicar((antes) => {
        const estado = antes[col.chave] ?? original(col)
        return guardarNo(antes, col, comChave(col.setor, estado, chave, !listaDe(estado, chave).includes(chave)))
      })
      return
    }
    const herdadas = herdadasDe(col)
    const agora = atual(col)
    if (caraDaCaixa(new Set(agora.extras), new Set(agora.negadas), herdadas, chave) === 'herdada' && !esp?.negadas) {
      setErro(SEM_NEGADAS)
      return
    }
    aplicar((antes) => guardarNo(antes, col, cliqueNaEspecifica(antes[col.chave] ?? original(col), herdadas, chave)))
  }

  /** Tem a chave? No setor, a caixa da lista aberta; no cargo e na pessoa, o que vale. */
  const temNa = (col, estado, chave) =>
    col.tipo === 'setor'
      ? listaDe(estado, chave).includes(chave)
      : aplicarCamada([...herdadasDe(col)], estado.extras, estado.negadas).includes(chave)

  /** As colunas da lista em que a caixa da linha pode mudar. */
  const livresNa = (chave, area) => colunas.filter((col) => livre(col, chave) && faltaEm(col, chave, area).length === 0)

  /**
   * "Copiar configurações de notificação de": o canal aberto fica igual ao
   * escolhido, em cada setor da lista. So no rascunho, com desfazer.
   */
  const copiarDoCanal = (origem) => {
    const mudam = colunas.filter(
      (col) => livre(col) && !iguais(avisosDoCanal(atual(col), origem), avisosDoCanal(atual(col), canal)),
    )
    if (mudam.length === 0) {
      setRecado(`${canal.rotulo} já está igual a ${origem.rotulo}${termoDaColuna ? ' nos setores da lista' : ''}.`)
      return
    }
    aplicar((antes) =>
      mudam.reduce((rasc, col) => {
        const estado = rasc[col.chave] ?? original(col)
        const lista = avisosDoCanal(estado, origem)
        const proximo = canal.campo
          ? { ...estado, [canal.campo]: normalizarCanal(lista) }
          : { ...estado, marcadas: CHAVES.filter((c) => (CHAVES_AVISO.includes(c) ? lista : estado.marcadas).includes(c)) }
        return guardarNo(rasc, col, proximo)
      }, antes),
    )
    setRecado(
      `Copiado de ${origem.rotulo} para ${canal.rotulo} em ${mudam.length === 1 ? mudam[0].nome : `${mudam.length} setores`}. Confira e salve.`,
    )
  }

  /** A caixa "Todos" da linha: dá a todas as colunas livres da lista (ou tira de todas). */
  const alternarLinha = (chave, area) => {
    const livres = livresNa(chave, area)
    const todos = livres.length > 0 && livres.every((col) => temNa(col, atual(col), chave))
    if (todos && !esp?.negadas && livres.some((col) => col.tipo !== 'setor' && herdadasDe(col).has(chave))) {
      setErro(SEM_NEGADAS)
    }
    aplicar((antes) =>
      livres.reduce((rasc, col) => {
        const estado = rasc[col.chave] ?? original(col)
        if (temNa(col, estado, chave) === !todos) return rasc
        if (col.tipo === 'setor') return guardarNo(rasc, col, comChave(col.setor, estado, chave, !todos))
        const proximo = definirEspecifica(estado, herdadasDe(col), chave, !todos)
        if (!esp?.negadas) proximo.negadas = estado.negadas
        return guardarNo(rasc, col, proximo)
      }, antes),
    )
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

  const dif = (a, b) => a.filter((c) => !b.includes(c))
  const mudancas = Object.keys(rascunho)
    .map((chave) => colunaPorChave[chave])
    .filter(Boolean)
    .map((col) => {
      const agora = rascunho[col.chave]
      const o = original(col)
      if (col.tipo !== 'setor') {
        const ganha = dif(agora.extras, o.extras)
        const perde = dif(o.extras, agora.extras)
        const tira = dif(agora.negadas, o.negadas)
        const devolve = dif(o.negadas, agora.negadas)
        return { col, estado: agora, ganha, perde, tira, devolve, mais: ganha.length + devolve.length, menos: perde.length + tira.length }
      }
      const antes = separar(o.marcadas)
      const depois = separar(agora.marcadas)
      const canaisMudados = CANAIS_EXTRAS.filter((c) => Array.isArray(col.setor[c.campo]))
        .map((c) => ({ ...c, entram: dif(agora[c.campo] ?? [], o[c.campo] ?? []), saem: dif(o[c.campo] ?? [], agora[c.campo] ?? []) }))
        .filter((c) => c.entram.length + c.saem.length > 0)
      const entram = dif(depois.permissoes, antes.permissoes)
      const saem = dif(antes.permissoes, depois.permissoes)
      return {
        col,
        estado: agora,
        entram,
        saem,
        guardadas: depois.guardadas,
        canais: canaisMudados,
        mais: entram.length + canaisMudados.reduce((n, c) => n + c.entram.length, 0),
        menos: saem.length + canaisMudados.reduce((n, c) => n + c.saem.length, 0),
      }
    })
  const porColuna = Object.fromEntries(mudancas.map((m) => [m.col.chave, m]))
  const totalMudancas = mudancas.reduce((n, m) => n + m.mais + m.menos, 0)
  const temRascunho = mudancas.length > 0
  const quantasPorModo = Object.fromEntries(MODOS.map((m) => [m.id, mudancas.filter((x) => x.col.tipo === m.tipo).length]))
  const quem = contar(mudancas.map((m) => m.col))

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
    let mexeuSetor = false
    let mexeuEsp = false
    for (const { col, estado } of mudancas) {
      try {
        if (col.tipo === 'setor') {
          const { permissoes, guardadas } = separar(estado.marcadas)
          const guarda = col.setor.permissoesGuardadas !== null && col.setor.permissoesGuardadas !== undefined
          await equipeApi.editarCargo(col.setor.id, {
            permissoes,
            ...(guarda ? { permissoesGuardadas: guardadas } : {}),
            ...Object.fromEntries(
              CANAIS_EXTRAS.filter((c) => Array.isArray(col.setor[c.campo])).map((c) => [c.campo, estado[c.campo] ?? []]),
            ),
          })
          mexeuSetor = true
        } else {
          await equipeApi.gravarPermissoesEspecificas(
            col.tipo,
            col.id,
            estado.extras,
            esp?.negadas ? estado.negadas : undefined,
          )
          mexeuEsp = true
        }
        feitos.push(col)
      } catch (e) {
        falhas.push(`${col.nome} (${e.message})`)
      }
    }
    await Promise.all([mexeuSetor ? recarregar() : null, mexeuEsp ? carregarEsp() : null])
    /* o que salvou sai do rascunho; o que falhou fica, para tentar de novo */
    setRascunho((antes) => {
      const resto = { ...antes }
      feitos.forEach((c) => delete resto[c.chave])
      return resto
    })
    historia.current = { passado: [], futuro: [] }
    setVersaoHistoria((v) => v + 1)
    setSalvando(false)
    const nomes = (cols) => (cols.length <= 4 ? juntarNomes(cols.map((c) => c.nome)) : contar(cols))
    if (falhas.length > 0) {
      setErro(`${feitos.length ? `${nomes(feitos)}: salvo, mas não` : 'Não'} deu em ${juntarNomes(falhas)}.`)
    } else {
      setRecado(`Salvo em ${nomes(feitos)}. Já vale.`)
    }
  }

  const sair = () =>
    navegar('/app/usuarios', modo.id === 'setor' ? { state: { abrir: 'setores' } } : modo.id === 'cargo' ? { state: { abrir: 'cargos' } } : undefined)
  const voltar = () => (temRascunho ? setSaindo(true) : sair())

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
            const daTela = daArea || simples(`${tela.grupo?.rotulo ?? ''} ${tela.rotulo}`).includes(termo)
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

  /* "Cinza em Comercial: marque antes a Área da excelência" */
  const tituloFechada = (col, falta, marcada) =>
    `Cinza em ${col.nome}: marque antes ${juntarNomes(falta.map(nomeDeCima))}.${
      marcada ? ' O que está marcado aqui fica guardado e volta junto.' : ''
    }`

  const celulaDoSetor = (col, chave, area) => {
    const estado = atual(col)
    const base = original(col)
    const marcada = listaDe(estado, chave).includes(chave)
    const mudou = marcada !== listaDe(base, chave).includes(chave)
    const falta = faltaEm(col, chave, area)
    const fechada = falta.length > 0
    const titulo = fechada
      ? tituloFechada(col, falta, marcada)
      : col.travado
        ? 'Seu setor: só quem tem acesso total muda'
        : `${marcada ? 'Tirar de' : 'Dar a'} ${col.nome}`
    return (
      <td
        key={col.chave}
        className={`psetores__celula ${mudou ? 'is-mudou' : ''} ${fechada ? 'is-fechada' : ''}`.replace(/\s+/g, ' ').trim()}
        style={{ '--cargo-cor': col.cor }}
        title={titulo}
      >
        <input
          type="checkbox"
          checked={marcada}
          disabled={col.travado || fechada}
          onChange={() => alternar(col, chave, area)}
          aria-label={titulo}
        />
      </td>
    )
  }

  const celulaEspecifica = (col, chave, area) => {
    const estado = atual(col)
    const o = original(col)
    const herdadas = herdadasDe(col)
    const total = passaPorTudo(col, chave)
    const cara = total ? 'herdada' : caraDaCaixa(new Set(estado.extras), new Set(estado.negadas), herdadas, chave)
    const caraAntes = total ? 'herdada' : caraDaCaixa(new Set(o.extras), new Set(o.negadas), herdadas, chave)
    const falta = faltaEm(col, chave, area)
    const fechada = falta.length > 0
    const de = col.tipo === 'usuario' ? col.nome : `quem é ${col.nome}`
    const origem =
      col.tipo === 'cargo'
        ? 'pelo setor de todos deste cargo'
        : temNoSetor(col.setor).includes(chave)
          ? `pelo setor ${col.setor?.nome ?? ''}`.trim()
          : `pelo cargo ${col.titulo?.nome ?? ''}`.trim()
    const titulo = total
      ? `${col.nome} tem acesso total pelo setor: passa por qualquer permissão`
      : col.travado
        ? col.tipo === 'usuario'
          ? 'Você: só quem tem acesso total muda as suas permissões'
          : 'Seu cargo: só quem tem acesso total muda'
        : fechada
          ? tituloFechada(col, falta, cara === 'extra' || cara === 'herdada')
          : {
              nada: `Dar a ${de}`,
              extra: `Dada a ${de}. Clique para tirar`,
              herdada: `${col.tipo === 'usuario' ? 'Já tem' : 'Já têm'} ${origem}. Clique para tirar só ${col.tipo === 'usuario' ? 'desta pessoa' : 'deste cargo'}`,
              negada: `Tirada de ${de}, mesmo vindo ${origem}. Clique para devolver`,
            }[cara]
    return (
      <td
        key={col.chave}
        className={`psetores__celula ${cara !== caraAntes ? 'is-mudou' : ''} ${fechada ? 'is-fechada' : ''}`.replace(/\s+/g, ' ').trim()}
        style={{ '--cargo-cor': col.cor }}
        title={titulo}
      >
        <button
          type="button"
          role="checkbox"
          aria-checked={cara === 'extra' || cara === 'herdada'}
          className={`psetores__caixa is-${cara}`}
          disabled={!livre(col, chave) || fechada}
          onClick={() => alternar(col, chave, area)}
          aria-label={titulo}
        >
          {(cara === 'extra' || cara === 'herdada') && <Check size={12} strokeWidth={3.2} aria-hidden="true" />}
          {cara === 'negada' && <Minus size={12} strokeWidth={3.4} aria-hidden="true" />}
        </button>
      </td>
    )
  }

  const linha = (chave, rotulo, tipo, area) => {
    const livres = livresNa(chave, area)
    /* fechada em todas as colunas: o nome da linha fica apagado tambem */
    const fechada = colunas.length > 0 && colunas.every((col) => faltaEm(col, chave, area).length > 0)
    const n = livres.filter((col) => temNa(col, atual(col), chave)).length
    const todos = livres.length > 0 && n === livres.length
    const plural = { setor: 'os setores', cargo: 'os cargos', pessoa: 'as pessoas' }[modo.id]
    const daLista = termoDaColuna ? ' da lista' : ''
    return (
      <tr key={`${area.id}-${chave}`} className={`psetores__linha psetores__linha--${tipo} ${fechada ? 'is-fechada' : ''}`.trim()}>
        <th scope="row" className="psetores__rotulo">
          <span>{rotulo}</span>
        </th>
        <td className="psetores__celula psetores__celula--todos">
          <input
            type="checkbox"
            checked={todos}
            disabled={livres.length === 0}
            ref={(el) => {
              if (el) el.indeterminate = n > 0 && !todos
            }}
            onChange={() => alternarLinha(chave, area)}
            title={
              livres.length === 0
                ? 'Nenhuma coluna aberta nesta linha'
                : todos
                  ? `Tirar "${rotulo}" de tod${plural}${daLista}`
                  : `Dar "${rotulo}" a tod${plural}${daLista}`
            }
            aria-label={todos ? `Tirar ${rotulo} de tod${plural}${daLista}` : `Dar ${rotulo} a tod${plural}${daLista}`}
          />
        </td>
        {colunas.map((col) => (col.tipo === 'setor' ? celulaDoSetor(col, chave, area) : celulaEspecifica(col, chave, area)))}
      </tr>
    )
  }

  const tituloDaLinha = (texto, tipo, chaveLinha) => (
    <tr key={chaveLinha} className={`psetores__linha psetores__linha--${tipo}`}>
      <th scope="rowgroup" colSpan={colunas.length + 2} className="psetores__titulo">
        <span>{texto}</span>
      </th>
    </tr>
  )

  const cabecalho = (col) => {
    const m = porColuna[col.chave]
    const pessoas = col.pessoas?.length ?? 0
    const titulo = col.travado
      ? col.tipo === 'setor'
        ? 'Seu setor: só quem tem acesso total muda'
        : col.tipo === 'cargo'
          ? 'Seu cargo: só quem tem acesso total muda'
          : 'Você: só quem tem acesso total muda as suas permissões'
      : col.tipo === 'usuario'
        ? [col.nome, col.setor?.nome, col.titulo?.nome, col.total ? 'acesso total' : ''].filter(Boolean).join(' · ')
        : `${col.nome} · ${pessoas} pessoa${pessoas === 1 ? '' : 's'}${col.total ? ' · acesso total' : ''}`
    return (
      <th
        key={col.chave}
        data-coluna={col.chave}
        scope="col"
        className={`psetores__setor ${col.travado ? 'is-travado' : ''} ${destaque && col.chave === `${modo.tipo}:${destaque}` ? 'is-destaque' : ''}`
          .replace(/\s+/g, ' ')
          .trim()}
        style={{ '--cargo-cor': col.cor }}
        title={titulo}
      >
        {col.tipo === 'usuario' ? (
          <Avatar nome={col.nome} foto={col.pessoa.foto} tamanho={24} className="psetores__foto" />
        ) : (
          <span className="psetores__setorcor" aria-hidden="true" />
        )}
        <span className="psetores__setornome">{col.tipo === 'usuario' ? col.curto : col.nome}</span>
        {col.tipo === 'usuario' && col.setor && <span className="psetores__setorsub">{col.setor.nome}</span>}
        {col.tipo === 'cargo' && (
          <span className="psetores__setorsub">
            {pessoas} pessoa{pessoas === 1 ? '' : 's'}
          </span>
        )}
        {col.travado && <Lock size={12} aria-label="travado" />}
        {col.total && <span className="psetores__total">total</span>}
        {m && (
          <span className="psetores__conta">
            {m.mais > 0 && <b className="is-mais">+{m.mais}</b>}
            {m.menos > 0 && <b className="is-menos">−{m.menos}</b>}
          </span>
        )}
      </th>
    )
  }

  const { passado, futuro } = historia.current
  /* A pagina cabe na tela e quem rola e a tabela (GerenciarPermissoes.css).
     A roda do mouse em cima do titulo ou dos filtros rola a tabela tambem:
     nao e preciso levar o mouse ate ela. Onde a pagina rola (telas baixas
     e celular), fica como e. */
  const pagina = useRef(null)
  const rolagem = useRef(null)
  useEffect(() => {
    const el = pagina.current
    if (!el) return undefined
    const girar = (e) => {
      const raiz = document.documentElement
      if (e.ctrlKey || !rolagem.current || rolagem.current.contains(e.target) || raiz.scrollHeight > raiz.clientHeight + 1) return
      const passo = e.deltaMode === 1 ? 32 : 1
      rolagem.current.scrollBy({ top: e.deltaY * passo, left: e.deltaX * passo })
    }
    el.addEventListener('wheel', girar, { passive: true })
    return () => el.removeEventListener('wheel', girar)
  }, [])

  const carregandoEsp = especifico && esp === null
  const semEsp = especifico && esp && !esp.disponivel

  return (
    <AppShell semChat>
      <section className="setorpag psetores" ref={pagina}>
        <header className="setorpag__topo">
          <button type="button" className="setorpag__voltar" onClick={voltar}>
            <ArrowLeft size={18} aria-hidden="true" />
            Voltar
          </button>
          <div className="setorpag__titulos">
            <h1 className="setorpag__titulo">Gerenciar permissões</h1>
            {especifico && (
              <p className="setorpag__sub">
                Cinza é o que já vem do setor. Clique para dar a mais ou para tirar só daqui (fica “−” vermelho). Nada grava até o Salvar.
              </p>
            )}
          </div>
        </header>

        <div className="setorpag__cartao vidro psetores__cartao">
          {/* o jeito: por setor, por cargo ou por pessoa */}
          <div className="psetores__barra">
            <div className="psetores__modos" role="radiogroup" aria-label="Permissões por setor, por cargo ou por pessoa">
              {MODOS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={m.id === modo.id}
                  className={`psetores__modo ${m.id === modo.id ? 'is-atual' : ''}`.trim()}
                  onClick={() => trocarModo(m.id)}
                >
                  {m.rotulo}
                  {quantasPorModo[m.id] > 0 && (
                    <span className="psetores__modoconta" title="Com mudança ainda sem salvar">
                      {quantasPorModo[m.id]}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <label className="psetores__busca psetores__busca--colunas">
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                value={filtro}
                onChange={(e) => setFiltro(e.target.value)}
                placeholder={{ setor: 'Filtrar setores', cargo: 'Filtrar cargos', pessoa: 'Filtrar pessoa, setor ou cargo' }[modo.id]}
                aria-label="Filtrar as colunas"
              />
            </label>
          </div>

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

            {nosAvisos && !especifico && canais.length > 1 && (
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
            {nosAvisos && !especifico && canais.length > 1 && (
              <div className="setorpag__canais" role="group" aria-label="Copiar configurações de notificação de">
                <span className="setorpag__canaisrotulo">Copiar configurações de notificação de</span>
                {canais
                  .filter((c) => c.id !== canal.id)
                  .map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="setorpag__canal"
                      onClick={() => copiarDoCanal(c)}
                      disabled={!colunas.some(livre)}
                      title={`${canal.rotulo} fica igual a ${c.rotulo} em ${
                        termoDaColuna ? 'cada setor da lista' : 'todos os setores (filtre os setores para copiar só em alguns)'
                      }. Só grava no Salvar.`}
                    >
                      <Copy size={14} aria-hidden="true" />
                      {c.rotulo}
                    </button>
                  ))}
              </div>
            )}
            {nosAvisos && especifico && (
              <span className="psetores__nota">Dada aqui, a notificação vale no site, no celular e no Teams. Tirada, não chega por nenhum canal.</span>
            )}

            {especifico && (
              <span className="psetores__legenda" aria-hidden="true">
                <span>
                  <i className="psetores__caixa is-extra">
                    <Check size={10} strokeWidth={3.2} />
                  </i>
                  dada aqui
                </span>
                <span>
                  <i className="psetores__caixa is-herdada">
                    <Check size={10} strokeWidth={3.2} />
                  </i>
                  {modo.id === 'pessoa' ? 'vem do setor ou do cargo' : 'vem do setor'}
                </span>
                <span>
                  <i className="psetores__caixa is-negada">
                    <Minus size={10} strokeWidth={3.4} />
                  </i>
                  tirada
                </span>
              </span>
            )}

            <label className="psetores__busca">
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder={abaId === 'avisos' ? 'Buscar notificação' : 'Buscar permissão (ex.: criar obra)'}
                aria-label="Buscar permissão"
              />
            </label>
          </div>

          {semEsp && (
            <p className="perm__nota">
              O banco ainda não tem as permissões por cargo e por pessoa (atualização 63). Por enquanto, só por setor.
            </p>
          )}

          <div className="psetores__rolagem" ref={rolagem}>
            {carregandoEsp ? (
              <p className="psetores__nada">Carregando as permissões de cada {modo.id}...</p>
            ) : (
              <table className={`psetores__tabela psetores__tabela--${modo.id}`}>
                <thead>
                  <tr>
                    <th scope="col" className="psetores__canto">
                      {abaId === 'avisos' ? 'Notificação' : 'Permissão'}
                    </th>
                    <th scope="col" className="psetores__setor psetores__setor--todos">
                      Todos
                    </th>
                    {colunas.map(cabecalho)}
                  </tr>
                </thead>
                <tbody>
                  {colunas.length === 0 && (
                    <tr>
                      <td colSpan={2} className="psetores__nada">
                        {termoDaColuna
                          ? `Nenhum${modo.id === 'pessoa' ? 'a pessoa' : ` ${modo.id}`} com “${filtro}”.`
                          : modo.id === 'cargo'
                            ? 'Nenhum cargo cadastrado ainda (botão Cargos, em Usuários).'
                            : 'Ninguém por aqui ainda.'}
                      </td>
                    </tr>
                  )}
                  {colunas.length > 0 && areas.length === 0 && (
                    <tr>
                      <td colSpan={colunas.length + 2} className="psetores__nada">
                        Nenhuma {abaId === 'avisos' ? 'notificação' : 'permissão'} com “{busca}”.
                      </td>
                    </tr>
                  )}
                  {colunas.length > 0 &&
                    areas.map((area) => (
                      <Fragment key={area.id}>
                        {area.chave
                          ? linha(area.chave, area.rotulo, 'area', area)
                          : tituloDaLinha(area.rotulo, 'area', `area-${area.id}`)}
                        {area.telas.map((tela, i) => (
                          <Fragment key={tela.id}>
                            {/* a aba principal: sem a caixa dela, o que esta embaixo nao vale */}
                            {tela.grupo &&
                              tela.grupo.chave !== area.telas[i - 1]?.grupo?.chave &&
                              linha(tela.grupo.chave, tela.grupo.rotulo, 'grupo', area)}
                            {tela.chave
                              ? linha(tela.chave, tela.rotulo, tela.grupo ? 'tela no-grupo' : 'tela', area)
                              : tela.rotulo !== area.rotulo && tituloDaLinha(tela.rotulo, 'tela', `tela-${area.id}-${tela.id}`)}
                            {tela.alteracoes.map((chave) => linha(chave, area.rotuloDe(chave), tela.grupo ? 'alteracao no-grupo' : 'alteracao', area))}
                          </Fragment>
                        ))}
                      </Fragment>
                    ))}
                </tbody>
              </table>
            )}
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
                  {totalMudancas} {totalMudancas === 1 ? 'mudança' : 'mudanças'} em {quem}, ainda sem salvar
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
              {mudancas.length > 1 ? `Salvar ${quem}` : 'Salvar'}
            </Button>
          </div>
        </div>
      </section>

      <Confirma
        aberto={conferindo}
        tom="acao"
        largura={720}
        titulo={mudancas.length === 1 ? `Salvar ${mudancas[0]?.col.nome}?` : `Salvar ${quem}?`}
        mensagem="As mudanças abaixo passam a valer na hora, para quem está em cada setor, cargo ou na própria pessoa."
        detalhes={
          <ul className="psetores__resumo">
            {mudancas.map((m) => (
              <li key={m.col.chave} style={{ '--cargo-cor': m.col.cor }}>
                <strong>
                  <span className="psetores__setorcor" aria-hidden="true" />
                  {m.col.nome}
                  <small>{{ setor: 'setor', cargo: 'cargo', usuario: 'pessoa' }[m.col.tipo]}</small>
                </strong>
                <span>{m.col.tipo === 'setor' ? fraseDoSetor(m) : fraseDaEspecifica(m)}</span>
              </li>
            ))}
          </ul>
        }
        rotuloConfirmar={mudancas.length > 1 ? `Salvar ${quem}` : 'Salvar'}
        aoConfirmar={gravar}
        aoFechar={() => setConferindo(false)}
      />

      <Confirma
        aberto={saindo}
        tom="perigo"
        titulo="Sair sem salvar?"
        mensagem={`${totalMudancas} ${totalMudancas === 1 ? 'mudança' : 'mudanças'} em ${quem} ainda não ${totalMudancas === 1 ? 'foi salva' : 'foram salvas'} e se perdem.`}
        rotuloConfirmar="Sair sem salvar"
        aoConfirmar={() => {
          setRascunho({})
          sair()
        }}
        aoFechar={() => setSaindo(false)}
      />
    </AppShell>
  )
}

/** "entra Aba Obras, Obras › Criar obra; por E-mail: + Obra nova criada" */
function fraseDoSetor({ entram, saem, guardadas, canais }) {
  const partes = []
  const guarda = (c, dentro) =>
    dentro ? ' (que ficam guardadas)' : guardadas.includes(c) ? ' (fica guardada)' : ''
  if (entram.length) partes.push(`${soAsDeCima(entram).length === 1 ? 'entra' : 'entram'} ${nomesComDentro(entram)}`)
  if (saem.length) partes.push(`${soAsDeCima(saem).length === 1 ? 'sai' : 'saem'} ${nomesComDentro(saem, guarda)}`)
  canais.forEach((c) => {
    const no = [
      c.entram.length ? `+ ${c.entram.map(rotuloCurto).join(', ')}` : '',
      c.saem.length ? `− ${c.saem.map(rotuloCurto).join(', ')}` : '',
    ].filter(Boolean)
    partes.push(`por ${c.rotulo}: ${no.join(' ')}`)
  })
  return partes.length ? partes.join('; ') : 'muda só o que fica guardado'
}

/** "ganha Obras › Criar obra; fica sem Aba Frotas" */
function fraseDaEspecifica({ ganha, perde, tira, devolve }) {
  const partes = []
  const lista = (l) => l.map(rotuloComAba).join(', ')
  if (ganha.length) partes.push(`ganha ${lista(ganha)}`)
  if (devolve.length) partes.push(`volta a ter ${lista(devolve)}`)
  if (tira.length) partes.push(`fica sem ${lista(tira)}`)
  if (perde.length) partes.push(`deixa de ganhar ${lista(perde)}`)
  return partes.join('; ')
}

/** "2 setores e 1 pessoa" */
function contar(cols) {
  const n = { setor: 0, cargo: 0, usuario: 0 }
  cols.forEach((c) => {
    n[c.tipo] += 1
  })
  const partes = []
  if (n.setor) partes.push(`${n.setor} ${n.setor === 1 ? 'setor' : 'setores'}`)
  if (n.cargo) partes.push(`${n.cargo} ${n.cargo === 1 ? 'cargo' : 'cargos'}`)
  if (n.usuario) partes.push(`${n.usuario} ${n.usuario === 1 ? 'pessoa' : 'pessoas'}`)
  return juntarNomes(partes)
}

/** "A", "A e B", "A, B e C" */
function juntarNomes(nomes) {
  if (nomes.length <= 1) return nomes.join('')
  return `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`
}
