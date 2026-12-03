/* ============================================================
   ORGANOGRAMA (atualizacao 59) — a montagem do desenho, sem React

   O desenho e o da folha da diretoria: o titulo e a logo em cima, os
   DIRETORES ligados por uma linha e, abaixo deles, todos os TIMES (cada
   setor uma coluna com a cor dele), na ordem da folha. Dentro do time, as pessoas descem por NIVEL, uma
   linha por nivel:

     diretor  >  gestor / gerente / coordenador  >  supervisor / lider
       >  tecnico, analista, assistente... (o 4 acima do 3, do 2, do 1)
       >  trainee  >  auxiliar (o 2 acima do 1)  >  estagiario

   O nivel sai do CARGO de cada pessoa (Usuarios), entao quem entra, sai
   ou e promovido muda o desenho sozinho. Todos os times respondem ao setor
   da diretoria, na ORDEM_DOS_TIMES. O que e so do organograma fica no
   setor: quem fica no topo do time (`liderId`), pelo "Editar" de cada um.

   Quem tem `editar_organograma` ARRASTA as pessoas para cima e para baixo
   dentro do proprio time (para outro time nao vale). A linha arrastada
   fica guardada na pessoa (`orgLinha`, na mesma escala do nivel: gestor
   10, supervisor 20, tecnico 4 = 36...) e a ordem dentro da linha tambem
   (`orgOrdem`). Quem nao foi arrastado continua no nivel do cargo — e por
   ser a mesma escala, cai no lugar certo entre as linhas arrastadas.
   ============================================================ */

/** Quantas pessoas cabem numa linha antes de quebrar em outra. */
export const POR_LINHA = 5

const semAcento = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

/**
 * O nivel do cargo: menor e mais alto. O numero no fim do cargo
 * ("Tecnico de Qualificacao 4") sobe a pessoa dentro do nivel. Sem cargo,
 * a pessoa fica no meio (o nivel de quem executa).
 */
export function nivelDoCargo(titulo) {
  const t = semAcento(titulo)
  const grau = Math.min(Number(t.match(/(\d+)\s*$/)?.[1] ?? 0), 9)
  if (/\bdiretor/.test(t)) return 0
  if (/\b(gestor|gerente|coordenador|head)/.test(t)) return 10
  if (/\b(supervisor|lider|encarregado)/.test(t)) return 20
  if (/\b(estagiari|aprendiz)/.test(t)) return 60
  if (/\b(auxiliar|ajudante)/.test(t)) return 50 - grau
  if (/\btrainee/.test(t)) return 45
  return 40 - grau
}

/** A faixa do nivel, que pinta o anel da foto. */
export function faixaDoNivel(nivel) {
  if (nivel < 10) return 'diretoria'
  if (nivel < 20) return 'gestao'
  if (nivel < 30) return 'supervisao'
  if (nivel < 45) return 'execucao'
  return 'apoio'
}

/** O setor dos diretores: nao vira time, as pessoas dele vao para cima. */
export const ehDiretoria = (setor) => setor.chave === 'diretor' || semAcento(setor.nome).startsWith('diretor')

/**
 * "Tecnico" -> "Time Tecnico": o setor de uma palavra so ganha o "Time" na
 * frente; o de nome composto ("Parque Global Albert Einstein") fica como e.
 */
export const nomeDoTime = (setor) => (/\s/.test(setor.nome.trim()) ? setor.nome : `Time ${setor.nome}`)

/** "Rinaldo de Almeida Souza" -> "Rinaldo Souza": o primeiro e o ultimo nome. */
export function nomeCurto(nome) {
  const partes = String(nome ?? '').trim().split(/\s+/).filter(Boolean)
  return partes.length <= 2 ? partes.join(' ') : `${partes[0]} ${partes[partes.length - 1]}`
}

const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR')

/** A linha que a pessoa ganhou arrastada no organograma, ou null. */
const linhaGuardada = (pessoa) => (Number.isFinite(pessoa.orgLinha) ? pessoa.orgLinha : null)
const ordemGuardada = (pessoa) => (Number.isInteger(pessoa.orgOrdem) ? pessoa.orgOrdem : null)

/* quem tem ordem guardada vem antes, na ordem dela; o resto pelo nome */
const naOrdem = (a, b) => {
  const oa = ordemGuardada(a.pessoa)
  const ob = ordemGuardada(b.pessoa)
  if (oa !== null && ob !== null && oa !== ob) return oa - ob
  if (oa !== null && ob === null) return -1
  if (oa === null && ob !== null) return 1
  return porNome(a.pessoa, b.pessoa)
}

/**
 * Os GRUPOS de um time, de cima para baixo: [{ chave, pessoas: [{ pessoa,
 * nivel }] }]. A chave e a linha: a guardada (arrastada) ganha; sem ela, o
 * lider vai para o topo (-1) e o resto pelo `padrao` (o nivel do cargo).
 * O `nivel` de cada um continua sendo o do cargo: e ele que pinta o anel.
 */
export function gruposDoTime(pessoas, liderId, padrao = (pessoa) => nivelDoCargo(pessoa.cargoTitulo)) {
  const porChave = new Map()
  pessoas.forEach((pessoa) => {
    const nivel = nivelDoCargo(pessoa.cargoTitulo)
    const chave = linhaGuardada(pessoa) ?? (String(pessoa.id) === String(liderId) ? -1 : padrao(pessoa))
    porChave.set(chave, [...(porChave.get(chave) ?? []), { pessoa, nivel }])
  })
  return [...porChave.keys()]
    .sort((a, b) => a - b)
    .map((chave) => ({ chave, pessoas: porChave.get(chave).sort(naOrdem) }))
}

/**
 * As linhas do DESENHO: cada grupo quebrado a cada POR_LINHA pessoas.
 * [{ chave, inicio, pessoas }] — `inicio` e a posicao do primeiro da
 * linha dentro do grupo (o grupo de 7 vira as linhas de inicio 0 e 5).
 */
export function linhasDosGrupos(grupos, porLinha = POR_LINHA) {
  const linhas = []
  grupos.forEach(({ chave, pessoas }) => {
    for (let i = 0; i < pessoas.length; i += porLinha) {
      linhas.push({ chave, inicio: i, pessoas: pessoas.slice(i, i + porLinha) })
    }
  })
  return linhas
}

/** As linhas de um time, de cima para baixo (ver gruposDoTime). */
export const linhasDoTime = (pessoas, liderId) => linhasDosGrupos(gruposDoTime(pessoas, liderId))

/* a escala vai de -140 a 140 (o servidor recusa fora disso) */
const LIMITE_DA_LINHA = 140

/**
 * A chave de uma linha NOVA entre a linha `acima` e a `abaixo` (null =
 * a ponta do time). No meio de duas, o meio; nas pontas, 5 para fora —
 * perto do limite, a metade do caminho ate ele.
 */
export function chaveEntre(acima, abaixo) {
  if (acima === null && abaixo === null) return 0
  if (acima === null) return abaixo - 5 >= -LIMITE_DA_LINHA ? abaixo - 5 : (abaixo - LIMITE_DA_LINHA) / 2
  if (abaixo === null) return acima + 5 <= LIMITE_DA_LINHA ? acima + 5 : (acima + LIMITE_DA_LINHA) / 2
  return (acima + abaixo) / 2
}

/**
 * O que gravar quando a pessoa `id` e solta em `alvo`, dentro dos `grupos`
 * do time dela:
 *
 *   { tipo: 'juntar', chave, indice }  entra na linha `chave`, na posicao
 *                                      `indice` (contada sem ela)
 *   { tipo: 'nova', acima, abaixo }    vira uma linha so dela entre as
 *                                      linhas `acima` e `abaixo`
 *
 * Devolve [{ id, linha?, ordem? }]: a linha so de quem foi arrastado; a
 * ordem de todo mundo da linha de destino (fica como esta na tela). Lista
 * vazia = soltou onde ja estava.
 */
export function moverNoTime(grupos, id, alvo) {
  const mesmo = (item) => String(item.pessoa.id) === String(id)
  const origem = grupos.find((g) => g.pessoas.some(mesmo))
  if (!origem || !alvo) return []
  const sozinho = origem.pessoas.length === 1

  if (alvo.tipo === 'nova') {
    /* sozinho na linha e solto logo acima ou abaixo dela: nao mudou nada */
    if (sozinho && (alvo.acima === origem.chave || alvo.abaixo === origem.chave)) return []
    return [{ id: String(id), linha: chaveEntre(alvo.acima ?? null, alvo.abaixo ?? null), ordem: 0 }]
  }

  const destino = grupos.find((g) => g.chave === alvo.chave)
  if (!destino) return []
  const resto = destino.pessoas.filter((item) => !mesmo(item))
  const indice = Math.max(0, Math.min(alvo.indice ?? resto.length, resto.length))
  if (destino === origem && origem.pessoas.findIndex(mesmo) === indice) return []
  const pessoa = origem.pessoas.find(mesmo)
  const nova = [...resto.slice(0, indice), pessoa, ...resto.slice(indice)]
  /* so trocou de lugar na propria linha: a linha continua a do cargo */
  return nova.map((item, ordem) =>
    mesmo(item) && destino !== origem
      ? { id: String(id), linha: destino.chave, ordem }
      : { id: String(item.pessoa.id), ordem },
  )
}

/*
 * A ordem dos times no desenho, da esquerda para a direita, como na folha
 * da diretoria. Cada setor cai no primeiro trecho que o nome dele tiver
 * (sem acento e sem caixa); o que nao casar com nenhum vem depois, na
 * ordem dos setores.
 */
export const ORDEM_DOS_TIMES = [
  ['einstein', 'parque'],
  ['tecnic'],
  ['anapolis'],
  ['qualidade'],
  ['comercial'],
  ['excelencia'],
  ['administrativ', 'adm'],
  ['almox'],
]

/** A posicao do setor na ORDEM_DOS_TIMES (os de fora vem depois). */
export function posicaoDoTime(setor) {
  const nome = semAcento(`${setor.nome} ${setor.chave ?? ''}`)
  const i = ORDEM_DOS_TIMES.findIndex((trechos) => trechos.some((t) => nome.includes(t)))
  return i < 0 ? ORDEM_DOS_TIMES.length : i
}

/**
 * O desenho inteiro: { diretores, diretoria: { grupos, linhas }, times:
 * [{ setor, grupos, linhas }] }.
 *
 * Todos os times respondem ao setor da DIRETORIA: as pessoas dele vao para
 * cima, ligadas por uma linha, e os times ficam todos embaixo, na
 * ORDEM_DOS_TIMES. Diretor aparece so em cima, nunca repetido num time. A
 * diretoria e uma linha so, ate alguem arrastar um diretor para baixo.
 */
export function montarOrganograma(setores, equipe) {
  const ativos = equipe.filter((p) => p.ativo !== false)
  const pessoaPorId = new Map(ativos.map((p) => [String(p.id), p]))
  const visiveis = setores.filter((s) => !s.painelTv)
  const diretoria = new Set(visiveis.filter(ehDiretoria).map((s) => s.chave))
  const diretores = ativos.filter((p) => diretoria.has(p.cargo)).sort(porNome)
  const ehDiretor = new Set(diretores.map((p) => String(p.id)))
  const gruposDaDiretoria = gruposDoTime(diretores, null, () => 0)

  const times = visiveis
    .filter((s) => !diretoria.has(s.chave))
    .sort(
      (a, b) =>
        posicaoDoTime(a) - posicaoDoTime(b) ||
        (a.ordem ?? 0) - (b.ordem ?? 0) ||
        a.nome.localeCompare(b.nome, 'pt-BR'),
    )
    .map((setor) => {
      const lider = setor.liderId ? pessoaPorId.get(String(setor.liderId)) : null
      const pessoas = ativos.filter((p) => p.cargo === setor.chave && !ehDiretor.has(String(p.id)))
      if (lider && !ehDiretor.has(String(lider.id)) && !pessoas.includes(lider)) pessoas.push(lider)
      const grupos = gruposDoTime(pessoas, lider?.id)
      return { setor, grupos, linhas: linhasDosGrupos(grupos) }
    })

  return {
    diretores,
    /* a diretoria nao quebra: os diretores ficam lado a lado */
    diretoria: { grupos: gruposDaDiretoria, linhas: linhasDosGrupos(gruposDaDiretoria, Infinity) },
    times,
  }
}
