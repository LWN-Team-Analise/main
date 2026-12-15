/**
 * A PLANILHA DE COLABORADORES do Excel (Colaboradores_LWN.xlsx, no OneDrive
 * do Departamento da Excelencia) — atualizacao 75.
 *
 * Cada colaborador NOVO cadastrado no site entra sozinho na aba
 * "Conferência", na linha certa da ordem alfabetica. Quem ja estava na
 * planilha nao e repetido (confere o CPF e o nome): so o que esta em branco
 * na linha dele e preenchido. Depois, o que mudar no cadastro de quem o site
 * pos la muda na planilha tambem.
 *
 * O site escreve SO nas colunas que conhece, achadas pelo titulo (a ordem
 * delas pode mudar): nome, RG, CPF, cargo, nascimento, regime, empresa,
 * celular e idade. CBO e Data de Início nao existem no site e ficam em branco
 * para quem cuida da planilha. Quem e da empresa que tem lista propria no fim
 * da aba (a "AVANBIO") entra nela; os outros, na lista geral. Excluir alguem
 * do site nao tira a linha: a planilha tambem e o registro de quem passou
 * pela empresa.
 *
 * NADA aqui derruba o cadastro: com o Excel fora do ar, o que falta fica em
 * usuario.planilha_campos e entra no proximo cadastro ou na tarefa do dia
 * (GET /api/equipe/planilha/cron).
 *
 * Quem grava e o aplicativo do site (o mesmo do SharePoint, com a permissao
 * Sites.ReadWrite.All). O endereco abaixo sao os identificadores do arquivo
 * no Microsoft 365: sem a credencial do servidor nao abrem nada. Se a
 * planilha mudar de lugar, ponha o link novo em PLANILHA_COLABORADORES_URL.
 */
import { query } from './db.js'
import { logger } from './logger.js'
import { graph, sharepointConfigurado } from './sharepoint.js'
import { formatarRG, limparRG } from '../src/domain/colaborador.js'

const ARQUIVO = {
  driveId: 'b!pMLwR2dpxkGppFDWmhBHFOQZfaNqQl1NrYJEkUdvVQ7oKfcILWsbTpxY63y7IG_O',
  itemId: '01NONTUTWN3OB2ZILUWFAYIDDUWX2PVIGJ',
}
const LINK = process.env.PLANILHA_COLABORADORES_URL || ''
const ABA = process.env.PLANILHA_COLABORADORES_ABA || 'Conferência'

/* os titulos que cada coluna pode ter, sem acento e em minuscula */
const TITULOS = {
  nome: ['colaborador', 'nome', 'nome completo'],
  rg: ['rg'],
  cpf: ['cpf'],
  cargo: ['cargo/funcao', 'cargo', 'funcao'],
  nascimento: ['data de nascimento', 'nascimento', 'data de aniversario'],
  regime: ['regime de contratacao', 'regime de contrato', 'regime'],
  empresa: ['empresa'],
  celular: ['celular', 'telefone'],
  idade: ['idade'],
}

/* ---------------- textos ---------------- */

const soDigitos = (v) => String(v ?? '').replace(/\D/g, '')
const simples = (v) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
const vazia = (v) => v === null || v === undefined || String(v).trim() === ''
const compara = (a, b) => String(a).trim().localeCompare(String(b).trim(), 'pt-BR', { sensitivity: 'base' })

/** 0 -> 'A', 25 -> 'Z', 26 -> 'AA'. */
export function letraDaColuna(indice) {
  let n = indice + 1
  let letras = ''
  while (n > 0) {
    letras = String.fromCharCode(65 + ((n - 1) % 26)) + letras
    n = Math.floor((n - 1) / 26)
  }
  return letras
}

/** 'AAAA-MM-DD' -> o numero que o Excel usa para a data. */
export function dataDoExcel(iso) {
  const [ano, mes, dia] = String(iso ?? '').slice(0, 10).split('-').map(Number)
  if (!ano || !mes || !dia) return ''
  return Math.round((Date.UTC(ano, mes - 1, dia) - Date.UTC(1899, 11, 30)) / 86400000)
}

/* o texto que comeca com = + - @ viraria formula na planilha: quem digita o
   proprio nome nao pode escrever uma la */
const textoSeguro = (v) => {
  const t = String(v ?? '').trim()
  return /^[=+\-@]/.test(t) ? `'${t}` : t
}

const cpfBonito = (v) => {
  const d = soDigitos(v)
  return d.length === 11 ? d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : ''
}

const celularBonito = (v) => {
  const d = soDigitos(v)
  if (d.length === 11) return d.replace(/^(\d{2})(\d{5})(\d{4})$/, '($1) $2-$3')
  if (d.length === 10) return d.replace(/^(\d{2})(\d{4})(\d{4})$/, '($1) $2-$3')
  return ''
}

/** O que o site escreve de cada pessoa, por coluna ('' = nao sabe). */
export function valoresDaPessoa(p) {
  return {
    nome: textoSeguro(p.nome),
    rg: textoSeguro(formatarRG(p.rg)),
    cpf: cpfBonito(p.cpf),
    cargo: textoSeguro(p.cargo),
    nascimento: p.nascimento ? dataDoExcel(p.nascimento) : '',
    regime: textoSeguro(p.regime),
    empresa: textoSeguro(p.empresa),
    celular: celularBonito(p.telefone),
  }
}

/* ---------------- onde a pessoa esta, ou entra ---------------- */

/**
 * A planilha lida: { colunas: { nome: 0, rg: 1... }, primeira, ultima
 * (colunas), linhas: [{ linha (numero no Excel), celulas }] }. null = a aba
 * nao tem a coluna do nome.
 */
export function entenderPlanilha({ values, rowIndex = 0, columnIndex = 0 }) {
  const cabeca = values.findIndex((l) => l.some((c) => TITULOS.nome.includes(simples(c))))
  if (cabeca < 0) return null
  const titulos = values[cabeca].map(simples)
  const colunas = {}
  for (const [campo, nomes] of Object.entries(TITULOS)) {
    const i = titulos.findIndex((t) => nomes.includes(t))
    if (i >= 0) colunas[campo] = i
  }
  /* a tabela vai da primeira a ultima coluna com titulo, sem buraco: o que
     estiver solto ao lado (um resumo, uma anotacao) nao e empurrado */
  let ultima = colunas.nome
  while (ultima + 1 < titulos.length && titulos[ultima + 1] !== '') ultima += 1
  let primeira = colunas.nome
  while (primeira - 1 >= 0 && titulos[primeira - 1] !== '') primeira -= 1
  for (const [campo, i] of Object.entries(colunas)) if (i < primeira || i > ultima) delete colunas[campo]
  return {
    colunas,
    primeira,
    ultima,
    coluna0: columnIndex,
    cabeca: rowIndex + cabeca + 1,
    linhas: values.slice(cabeca + 1).map((celulas, i) => ({ linha: rowIndex + cabeca + 2 + i, celulas })),
  }
}

/** A linha da pessoa, pelo CPF ou pelo nome (o de agora ou o que foi escrito antes). */
export function acharLinha(planilha, pessoa) {
  const { colunas, linhas } = planilha
  const cpf = soDigitos(pessoa.cpf)
  const cpfDa = (l) => (colunas.cpf === undefined ? '' : soDigitos(l.celulas[colunas.cpf]).padStart(11, '0').slice(-11))
  const temCpf = (l) => colunas.cpf !== undefined && soDigitos(l.celulas[colunas.cpf]) !== ''
  if (cpf.length === 11) {
    const pelo = linhas.find((l) => temCpf(l) && cpfDa(l) === cpf)
    if (pelo) return pelo
  }
  for (const nome of [pessoa.planilhaNome, pessoa.nome].filter(Boolean).map(simples)) {
    /* o mesmo nome com OUTRO CPF e outra pessoa */
    const pelo = linhas.find(
      (l) => simples(l.celulas[colunas.nome]) === nome && (cpf.length !== 11 || !temCpf(l) || cpfDa(l) === cpf),
    )
    if (pelo) return pelo
  }
  return null
}

/**
 * As LISTAS da aba. Embaixo da lista geral pode haver outra, com o proprio
 * titulo (a da "AVANBIO"): uma linha que so tem a coluna do nome, depois de
 * uma linha em branco. Cada lista tem a ordem alfabetica dela.
 * [{ titulo (null = a geral), cabeca (a linha do titulo), linhas }]
 */
export function listasDaPlanilha({ linhas, colunas, cabeca, primeira, ultima }) {
  const daTabela = (l) => l.celulas.slice(primeira, ultima + 1)
  const listas = [{ titulo: null, cabeca, linhas: [] }]
  linhas.forEach((l, i) => {
    const soONome = !vazia(l.celulas[colunas.nome]) && daTabela(l).filter((c) => !vazia(c)).length === 1
    if (soONome && i > 0 && daTabela(linhas[i - 1]).every(vazia)) {
      listas.push({ titulo: simples(l.celulas[colunas.nome]), cabeca: l.linha, linhas: [] })
    } else {
      listas.at(-1).linhas.push(l)
    }
  })
  return listas
}

/** A lista da pessoa: a que tem o nome da empresa dela, ou a geral. */
const listaDaPessoa = (planilha, pessoa) => {
  const listas = listasDaPlanilha(planilha)
  const empresa = simples(pessoa.empresa)
  return (empresa && listas.find((l) => l.titulo === empresa)) || listas[0]
}

/**
 * Em que linha do Excel a pessoa entra, na lista dela. A lista esta em ordem
 * alfabetica, mas alguem pode estar fora do lugar e pode haver linha em
 * branco no meio: vale a posicao que deixa menos gente do lado errado, logo
 * abaixo de um nome (ou do titulo).
 */
export function posicaoDaPessoa(planilha, pessoa) {
  const { nome } = pessoa
  const { colunas } = planilha
  const { linhas, cabeca } = listaDaPessoa(planilha, pessoa)
  const comNome = linhas.filter((l) => !vazia(l.celulas[colunas.nome]))
  if (comNome.length === 0) return cabeca + 1
  const depois = comNome.map((l) => compara(l.celulas[colunas.nome], nome) > 0)
  /* entrar em i = deixar 0..i-1 acima: errados acima sao os que vem depois
     do nome; errados abaixo, os que vem antes */
  let errados = depois.filter((d) => !d).length
  let melhor = { custo: errados, i: 0 }
  for (let i = 1; i <= comNome.length; i += 1) {
    errados += depois[i - 1] ? 1 : -1
    if (errados < melhor.custo) melhor = { custo: errados, i }
  }
  return melhor.i === 0 ? cabeca + 1 : comNome[melhor.i - 1].linha + 1
}

/* ---------------- o Excel (Graph) ---------------- */

let arquivo = null
async function baseDoArquivo() {
  if (arquivo) return arquivo
  let { driveId, itemId } = ARQUIVO
  if (LINK) {
    const codigo = `u!${Buffer.from(LINK.split('?')[0]).toString('base64').replace(/=+$/, '').replace(/\//g, '_').replace(/\+/g, '-')}`
    const item = await graph(`/shares/${codigo}/driveItem?$select=id,parentReference`)
    driveId = item.parentReference.driveId
    itemId = item.id
  }
  arquivo = `/drives/${driveId}/items/${itemId}/workbook`
  return arquivo
}

/**
 * Abre a planilha, faz `trabalho` e fecha. `persistir: false` e o ensaio: o
 * Excel faz tudo numa copia da sessao e nada fica no arquivo.
 */
export async function comPlanilha(trabalho, { persistir = true } = {}) {
  const base = await baseDoArquivo()
  const json = (metodo, corpo, sessao) => ({
    metodo,
    tipo: 'application/json',
    corpo: JSON.stringify(corpo ?? {}),
    cabecalhos: sessao ? { 'workbook-session-id': sessao } : {},
  })
  const sessao = (await graph(`${base}/createSession`, json('POST', { persistChanges: persistir })))?.id
  /* sem a sessao, o ensaio escreveria no arquivo de verdade */
  if (!sessao) throw new Error('O Excel nao abriu a sessao da planilha.')
  const aba = `${base}/worksheets('${encodeURIComponent(ABA.replace(/'/g, "''"))}')`
  const faixa = (endereco) => `${aba}/range(address='${endereco}')`
  const excel = {
    ler: async () => {
      const r = await graph(`${aba}/usedRange(valuesOnly=true)?$select=address,values,rowIndex,columnIndex`, {
        cabecalhos: { 'workbook-session-id': sessao },
      })
      return entenderPlanilha(r)
    },
    lerFaixa: (endereco) =>
      graph(`${faixa(endereco)}?$select=formulas,numberFormat`, { cabecalhos: { 'workbook-session-id': sessao } }),
    escrever: (endereco, corpo) => graph(faixa(endereco), json('PATCH', corpo, sessao)),
    abrirLinha: (endereco) => graph(`${faixa(endereco)}/insert`, json('POST', { shift: 'Down' }, sessao)),
    tirarLinha: (endereco) => graph(`${faixa(endereco)}/delete`, json('POST', { shift: 'Up' }, sessao)),
  }
  try {
    return await trabalho(excel)
  } finally {
    await graph(`${base}/closeSession`, json('POST', {}, sessao)).catch(() => null)
  }
}

const enderecoDaLinha = (p, linha) =>
  `${letraDaColuna(p.coluna0 + p.primeira)}${linha}:${letraDaColuna(p.coluna0 + p.ultima)}${linha}`
const celula = (p, campo, linha) => `${letraDaColuna(p.coluna0 + p.colunas[campo])}${linha}`

/* a idade se atualiza sozinha: e a conta da data de nascimento */
const formulaDaIdade = (p, linha) => {
  const data = celula(p, 'nascimento', linha)
  return `=IF(${data}="","",DATEDIF(${data},TODAY(),"Y"))`
}

/** Abre uma linha em branco na posicao, com a aparencia das vizinhas. */
async function abrirLinhaEm(excel, p, linha) {
  const lista = listasDaPlanilha(p).find((l) => l.cabeca + 1 === linha)
  const temDados = lista?.linhas.some((l) => !vazia(l.celulas[p.colunas.nome]))
  if (!temDados) {
    await excel.abrirLinha(enderecoDaLinha(p, linha))
    return
  }
  /* logo abaixo do titulo a linha nova sairia com a cara do TITULO: abre-se
     a de baixo, e quem era a primeira desce para ela */
  const antiga = await excel.lerFaixa(enderecoDaLinha(p, linha))
  await excel.abrirLinha(enderecoDaLinha(p, linha + 1))
  await excel.escrever(enderecoDaLinha(p, linha + 1), { formulas: antiga.formulas, numberFormat: antiga.numberFormat })
  await excel.escrever(enderecoDaLinha(p, linha), { formulas: [antiga.formulas[0].map(() => '')] })
}

/** A pessoa nova: a linha aberta no lugar dela e preenchida. */
async function porLinhaNova(excel, p, pessoa, herdadas = null, trocar = () => true) {
  const linha = posicaoDaPessoa(p, pessoa)
  await abrirLinhaEm(excel, p, linha)
  const valores = valoresDaPessoa(pessoa)
  const largura = p.ultima - p.primeira + 1
  const formulas = herdadas ? [...herdadas.formulas] : Array(largura).fill('')
  for (const [campo, i] of Object.entries(p.colunas)) {
    if (campo === 'idade') {
      if (p.colunas.nascimento !== undefined) formulas[i - p.primeira] = formulaDaIdade(p, linha)
    } else if (!herdadas || (valores[campo] !== '' && (vazia(formulas[i - p.primeira]) || trocar(campo)))) {
      formulas[i - p.primeira] = valores[campo]
    }
  }
  await excel.escrever(enderecoDaLinha(p, linha), { formulas: [formulas] })
  if (p.colunas.nascimento !== undefined) {
    await excel.escrever(celula(p, 'nascimento', linha), { numberFormat: [['m/d/yyyy']] })
  }
  if (p.colunas.idade !== undefined) await excel.escrever(celula(p, 'idade', linha), { numberFormat: [['0']] })
  return linha
}

/**
 * Poe (ou acerta) a pessoa na planilha ja aberta. `mudados`: os campos que
 * acabaram de mudar no cadastro — so esses passam por cima do que esta na
 * planilha; sem a lista, todos (a pessoa que o site pos la). Quem ja estava
 * na planilha antes do site so tem o vazio preenchido.
 * Devolve { linha, nova, escritos, nome (o que ficou escrito na planilha) }.
 * A linha que alguem apagou da planilha nao volta por causa de uma edicao no
 * cadastro: linha null.
 */
export async function porPessoa(excel, pessoa, mudados = null) {
  const p = await excel.ler()
  if (!p) throw new Error(`A aba "${ABA}" nao tem a coluna do nome do colaborador.`)
  const achada = acharLinha(p, pessoa)
  if (!achada) {
    if (mudados && pessoa.planilhaNome) return { linha: null, nova: false, escritos: [], nome: pessoa.planilhaNome }
    return { linha: await porLinhaNova(excel, p, pessoa), nova: true, escritos: [], nome: pessoa.nome }
  }

  const doSite = Boolean(pessoa.planilhaEm)
  const trocar = (campo) => doSite && (!mudados || mudados.includes(campo))
  const valores = valoresDaPessoa(pessoa)
  const nomeNoExcel = String(achada.celulas[p.colunas.nome] ?? '').trim()

  /* o nome mudou (a pessoa completou o cadastro): a linha vai inteira para o
     lugar novo. Primeiro a nova, depois a velha sai — se algo falhar no
     meio, sobra uma linha a mais, e nunca uma a menos */
  if (trocar('nome') && simples(nomeNoExcel) !== simples(pessoa.nome)) {
    const antiga = await excel.lerFaixa(enderecoDaLinha(p, achada.linha))
    const linha = await porLinhaNova(excel, p, pessoa, { formulas: antiga.formulas[0] }, trocar)
    const velha = achada.linha >= linha ? achada.linha + 1 : achada.linha
    await excel.tirarLinha(enderecoDaLinha(p, velha))
    return { linha: velha < linha ? linha - 1 : linha, nova: false, escritos: ['nome'], nome: pessoa.nome }
  }

  const escritos = []
  for (const [campo, i] of Object.entries(p.colunas)) {
    if (campo === 'idade') continue
    const valor = valores[campo]
    if (valor === '') continue
    const atual = achada.celulas[i]
    if (!vazia(atual) && (!trocar(campo) || String(atual).trim() === String(valor))) continue
    const corpo = { values: [[valor]] }
    if (campo === 'nascimento') corpo.numberFormat = [['m/d/yyyy']]
    await excel.escrever(celula(p, campo, achada.linha), corpo)
    escritos.push(campo)
  }
  if (p.colunas.idade !== undefined && p.colunas.nascimento !== undefined && escritos.includes('nascimento')) {
    await excel.escrever(celula(p, 'idade', achada.linha), {
      formulas: [[formulaDaIdade(p, achada.linha)]],
      numberFormat: [['0']],
    })
  }
  return { linha: achada.linha, nova: false, escritos, nome: escritos.includes('nome') ? pessoa.nome : nomeNoExcel }
}

/* ---------------- o banco ---------------- */

const PESSOA = `
  SELECT u.id, u.name, u.rg, u.cpf, u.data_nascimento, u.telefone, u.regime,
         u.planilha_em, u.planilha_nome, u.planilha_campos,
         e.nome AS empresa, coalesce(t.nome, u.cargo_titulo) AS cargo
    FROM usuario u
    LEFT JOIN empresa_colaborador e ON e.id = u.empresa_id
    LEFT JOIN cargo_titulo t ON t.id = u.cargo_titulo_id
   WHERE coalesce(u.ativo, true)`

const paraPessoa = (l) => ({
  id: String(l.id),
  nome: l.name,
  rg: limparRG(l.rg),
  cpf: l.cpf,
  nascimento: l.data_nascimento,
  telefone: l.telefone,
  regime: l.regime,
  empresa: l.empresa,
  cargo: l.cargo,
  planilhaEm: l.planilha_em,
  planilhaNome: l.planilha_nome,
  /* null = tudo (a pessoa nova, ou o "Colocar na planilha") */
  mudados: l.planilha_campos.includes('tudo') ? null : l.planilha_campos,
})

const semColunas = (erro) => erro.code === '42703' || erro.code === '42P01'

/* um de cada vez: duas linhas abertas ao mesmo tempo se empurrariam */
let fila = Promise.resolve()
const naFila = (trabalho) => {
  const vez = fila.then(trabalho, trabalho)
  fila = vez.catch(() => null)
  return vez
}

/* os campos do cadastro -> os da planilha */
const CAMPO_DA_COLUNA = {
  name: 'nome',
  rg: 'rg',
  cpf: 'cpf',
  cargo_titulo_id: 'cargo',
  cargo_titulo: 'cargo',
  data_nascimento: 'nascimento',
  regime: 'regime',
  empresa_id: 'empresa',
  telefone: 'celular',
}

/** As colunas do banco que mudaram, no nome da planilha. [] = nada que va para la. */
export const camposDaPlanilha = (colunas) => [...new Set(colunas.map((c) => CAMPO_DA_COLUNA[c]).filter(Boolean))]

/**
 * Leva para a planilha quem esta pendente (`id`: so essa pessoa). Nunca
 * estoura: devolve { gravadas, faltam, motivo? }.
 */
export async function gravarPendentes({ id = null } = {}) {
  if (!sharepointConfigurado()) return { gravadas: 0, faltam: 0, motivo: 'O acesso ao Microsoft 365 não está configurado no servidor.' }
  return naFila(async () => {
    let pessoas
    try {
      const { rows } = await query(`${PESSOA} AND u.planilha_campos <> '{}' ${id ? 'AND u.id = $1' : ''} ORDER BY u.id`, id ? [id] : [])
      pessoas = rows.map(paraPessoa)
    } catch (erro) {
      if (semColunas(erro)) return { gravadas: 0, faltam: 0, motivo: 'Falta a atualização 75 no banco.' }
      logger.error('planilha/ler', erro.message)
      return { gravadas: 0, faltam: 0, motivo: 'Não foi possível ler o cadastro.' }
    }
    if (pessoas.length === 0) return { gravadas: 0, faltam: 0 }

    let gravadas = 0
    let motivo
    try {
      await comPlanilha(async (excel) => {
        for (const pessoa of pessoas) {
          const r = await porPessoa(excel, pessoa, pessoa.mudados)
          /* o nome e o que esta ESCRITO la: e por ele que a linha e achada
             depois, se o nome mudar */
          await query(
            `UPDATE usuario SET planilha_campos = '{}', planilha_nome = $2,
                    planilha_em = CASE WHEN $3 THEN coalesce(planilha_em, now()) ELSE planilha_em END
              WHERE id = $1`,
            [pessoa.id, r.nome, r.nova],
          )
          gravadas += 1
        }
      })
    } catch (erro) {
      logger.error('planilha/gravar', erro.message)
      /* 423 = alguem trancou o arquivo; 404 = mudou de lugar */
      motivo =
        erro.status === 404
          ? 'A planilha de colaboradores não foi encontrada: ela mudou de lugar ou foi apagada.'
          : 'O Excel não respondeu agora. A pessoa continua na fila e entra na próxima tentativa.'
    }
    return { gravadas, faltam: pessoas.length - gravadas, ...(motivo ? { motivo } : {}) }
  })
}

/**
 * Marca o que falta levar: `nova` = a pessoa inteira; `mudados` = so esses
 * campos, e so de quem ja foi levado antes.
 */
export async function marcarParaPlanilha(id, { nova = false, mudados = [] } = {}) {
  try {
    const { rowCount } = await query(
      `UPDATE usuario SET planilha_campos = ARRAY(SELECT DISTINCT c FROM unnest(planilha_campos || $2::text[]) AS c)
        WHERE id = $1 AND ($3 OR planilha_nome IS NOT NULL OR planilha_campos <> '{}')`,
      [id, nova ? ['tudo'] : mudados, nova],
    )
    return rowCount > 0
  } catch (erro) {
    if (!semColunas(erro)) logger.error('planilha/marcar', erro.message)
    return false
  }
}

/**
 * Marca e grava sem segurar a resposta de quem cadastrou: o Excel leva
 * alguns segundos. Na Vercel a funcao morre com a resposta, entao la espera.
 */
export async function levarParaPlanilha(id, opcoes = {}) {
  if (!(await marcarParaPlanilha(id, opcoes))) return
  const trabalho = gravarPendentes({ id }).then((r) =>
    /* esta pessoa entrou: aproveita e leva quem tinha ficado para tras */
    r.gravadas > 0 ? gravarPendentes() : r,
  )
  if (process.env.VERCEL) await trabalho
}

/** A empresa ou o cargo mudou de nome: acerta quem o site pos na planilha. */
export async function levarGrupoParaPlanilha(coluna, valor) {
  if (!['empresa_id', 'cargo_titulo_id'].includes(coluna)) return
  try {
    const { rowCount } = await query(
      `UPDATE usuario SET planilha_campos = ARRAY(SELECT DISTINCT c FROM unnest(planilha_campos || $2::text[]) AS c)
        WHERE ${coluna} = $1 AND planilha_em IS NOT NULL AND coalesce(ativo, true)`,
      [valor, [CAMPO_DA_COLUNA[coluna]]],
    )
    if (rowCount === 0) return
    const trabalho = gravarPendentes()
    if (process.env.VERCEL) await trabalho
  } catch (erro) {
    if (!semColunas(erro)) logger.error('planilha/grupo', erro.message)
  }
}
