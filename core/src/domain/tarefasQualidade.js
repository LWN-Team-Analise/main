/* ============================================================
   AS TAREFAS DA QUALIDADE (atualizacao 78) — a distribuicao

   O focal point cadastra as tarefas numa planilha (cliente, tarefa, prazo e
   responsavel) e o sistema entrega cada uma a quem cuida daquele cliente.

   Sem React: a API (server/routes/qualidade.js) le o mesmo arquivo. Aqui
   ficam a regra do responsavel e as contas da planilha: ler a data digitada,
   achar o cliente e a pessoa pelo nome e dizer o que falta em cada linha.
   ============================================================ */

export const TAREFAS_POR_VEZ = 100
export const TAREFA_MAXIMA = 200

/* as primeiras sugestoes da coluna Tarefa; as ja cadastradas vem antes */
export const SUGESTOES_DE_TAREFA = ['Revisão por e-mail', 'Revisão documental', 'Atualização documental']

const limpo = (texto) => String(texto ?? '').trim().replace(/\s+/g, ' ')

export const semAcento = (texto) =>
  limpo(texto)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/**
 * Quem cuida do cliente: a regra dele ou, na unidade sem regra propria, a do
 * cliente de cima. `regras` e { clienteId: responsavelId }.
 */
export function responsavelDoCliente(cliente, regras) {
  if (!cliente || !regras) return null
  return regras[String(cliente.id)] ?? (cliente.matrizId ? (regras[String(cliente.matrizId)] ?? null) : null)
}

/* ---------------- a data digitada ---------------- */

const iso = (ano, mes, dia) => {
  const d = new Date(Date.UTC(ano, mes - 1, dia))
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null
  return d.toISOString().slice(0, 10)
}

const somarDias = (data, dias) => {
  const d = new Date(`${data}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

/* sem o ano, a data que passou ha mais tempo que isto e do ano que vem */
const PASSADO_ACEITO = 60

/**
 * O prazo como se escreve ("18/12", "18/12/26", "18-12-2026", "2026-12-18",
 * "hoje", "amanhã", ou so os numeros: "1812", "18122026") em 'AAAA-MM-DD'. null quando nao e uma data.
 */
export function lerPrazo(texto, hoje) {
  const t = semAcento(texto)
  if (!t) return null
  if (t === 'hoje') return hoje
  if (t === 'amanha') return somarDias(hoje, 1)
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]))
  m = t.match(/^(\d{1,2})[/.\- ](\d{1,2})(?:[/.\- ](\d{2}|\d{4}))?$/) ?? t.match(/^(\d{2})(\d{2})(\d{2}|\d{4})?$/)
  if (!m) return null
  const [dia, mes] = [Number(m[1]), Number(m[2])]
  if (m[3]) return iso(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), mes, dia)
  const ano = Number(hoje.slice(0, 4))
  const neste = iso(ano, mes, dia)
  if (neste && neste >= somarDias(hoje, -PASSADO_ACEITO)) return neste
  return iso(ano + 1, mes, dia)
}

/** '2026-12-18' vira '18/12'; em outro ano, '18/12/2027'. */
export function prazoCurto(data, hoje) {
  if (!data) return ''
  const [ano, mes, dia] = data.split('-')
  return ano === hoje.slice(0, 4) ? `${dia}/${mes}` : `${dia}/${mes}/${ano}`
}

/* ---------------- o nome digitado ou colado ---------------- */

/**
 * O item de `opcoes` ([{ id, nome }]) que o texto quer dizer: o nome igual;
 * senao o unico que comeca com ele; senao o unico que o contem. Na duvida
 * entre dois, null: a pessoa escolhe na lista.
 */
export function acharPeloNome(texto, opcoes) {
  const t = semAcento(texto)
  if (!t) return null
  const igual = opcoes.filter((o) => semAcento(o.nome) === t)
  if (igual.length) return igual.length === 1 ? igual[0] : null
  const comeca = opcoes.filter((o) => semAcento(o.nome).startsWith(t))
  if (comeca.length) return comeca.length === 1 ? comeca[0] : null
  const contem = opcoes.filter((o) => semAcento(o.nome).includes(t))
  return contem.length === 1 ? contem[0] : null
}

/** A lista que aparece enquanto se digita: quem comeca com o texto primeiro. */
export function filtrarPeloNome(texto, opcoes) {
  const t = semAcento(texto)
  if (!t) return opcoes
  const comeca = []
  const contem = []
  opcoes.forEach((o) => {
    const nome = semAcento(o.nome)
    if (nome.startsWith(t)) comeca.push(o)
    else if (nome.includes(t)) contem.push(o)
  })
  return [...comeca, ...contem]
}

/* ---------------- a planilha ---------------- */

export const COLUNAS_DA_PLANILHA = [
  { id: 'cliente', rotulo: 'Cliente' },
  { id: 'tarefa', rotulo: 'Tarefa' },
  { id: 'prazo', rotulo: 'Prazo' },
  { id: 'responsavel', rotulo: 'Responsável' },
]

/**
 * Uma linha. `clienteId` e `responsavelId` sao os achados; o `...Texto` ao
 * lado guarda o que foi digitado e nao se achou. Sem responsavel escolhido a
 * mao, vale o da regra do cliente (nada fica gravado na linha).
 */
export const LINHA_VAZIA = {
  clienteId: '',
  clienteTexto: '',
  tarefa: '',
  prazo: '',
  prazoTexto: '',
  responsavelId: '',
  responsavelTexto: '',
}

export const linhaEmBranco = (l) =>
  !l.clienteId && !l.clienteTexto && !l.tarefa && !l.prazo && !l.prazoTexto && !l.responsavelId && !l.responsavelTexto

/** A linha com `texto` escrito na coluna. `listas`: { clientes, pessoas, hoje }. */
export function escreverNaLinha(linha, coluna, texto, { clientes, pessoas, hoje }) {
  const t = limpo(texto)
  switch (coluna) {
    case 'cliente': {
      const achado = acharPeloNome(t, clientes)
      return { ...linha, clienteId: achado ? String(achado.id) : '', clienteTexto: achado ? '' : t }
    }
    case 'tarefa':
      return { ...linha, tarefa: t.slice(0, TAREFA_MAXIMA) }
    case 'prazo': {
      const data = lerPrazo(t, hoje)
      return { ...linha, prazo: data ?? '', prazoTexto: data ? '' : t }
    }
    default: {
      const achado = acharPeloNome(t, pessoas)
      return { ...linha, responsavelId: achado ? String(achado.id) : '', responsavelTexto: achado ? '' : t }
    }
  }
}

/**
 * O que falta ou esta errado, por coluna ({} = pronta). `responsavel` e o que
 * vale para a linha (o escolhido ou o da regra).
 */
export function errosDaLinha(linha, responsavel) {
  const erros = {}
  if (!linha.clienteId) erros.cliente = linha.clienteTexto ? 'Esse cliente não está cadastrado: escolha na lista.' : 'Escolha o cliente.'
  if (!linha.tarefa) erros.tarefa = 'Escreva a tarefa.'
  if (!linha.prazo) erros.prazo = linha.prazoTexto ? 'Data que não existe. Use dia/mês, como 18/12.' : 'Coloque o prazo.'
  if (!responsavel) {
    erros.responsavel = linha.responsavelTexto
      ? 'Não achei essa pessoa: escolha na lista.'
      : 'Esse cliente ainda não tem responsável: escolha na lista.'
  }
  return erros
}

/**
 * O que o Excel poe na area de transferencia (colunas com tab, linhas com
 * quebra, e aspas na celula que tem quebra dentro), em linhas de celulas. O
 * cabecalho copiado junto ("Cliente", "Tarefa"...) sai.
 */
export function lerColado(texto) {
  const t = String(texto ?? '').replace(/\r\n?/g, '\n')
  const linhas = [['']]
  let entreAspas = false
  for (let i = 0; i < t.length; i += 1) {
    const ch = t[i]
    const linha = linhas.at(-1)
    if (entreAspas) {
      if (ch !== '"') linha[linha.length - 1] += ch
      else if (t[i + 1] === '"') {
        linha[linha.length - 1] += '"'
        i += 1
      } else entreAspas = false
    } else if (ch === '"' && linha.at(-1) === '') entreAspas = true
    else if (ch === '\t') linha.push('')
    else if (ch === '\n') linhas.push([''])
    else linha[linha.length - 1] += ch
  }
  while (linhas.length > 1 && linhas.at(-1).every((c) => !c.trim())) linhas.pop()
  const cabecalho = linhas[0].length > 1 && semAcento(linhas[0][0]) === 'cliente' && semAcento(linhas[0][1]).startsWith('tarefa')
  return cabecalho ? linhas.slice(1) : linhas
}
