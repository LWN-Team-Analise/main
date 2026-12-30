/**
 * O NOME DE CADA ALTERACAO NO HISTORICO
 *
 * O servidor guarda, para cada pessoa, tudo o que ela muda no site
 * (server/atividade.js). As rotas que ja sabem contar o que fizeram
 * ("Check marcado", "Despesa enviada") contam do jeito delas; as outras
 * ganham um nome feito daqui, pelo caminho do pedido: a area (a primeira
 * parte do caminho) e o que foi feito nela.
 *
 * O app usa o mesmo nome para a lista do que foi feito sem internet,
 * entao a pessoa ve na tela de envio o mesmo texto que vai para o
 * historico.
 */

/** A primeira parte do caminho (/api/<area>/...) e o nome dela na tela. */
export const AREAS = {
  agenda: 'Agenda',
  almox: 'Almoxarife',
  avisos: 'Quadro de avisos',
  chamados: 'Chamados',
  comercial: 'Comercial',
  cultura: 'Desenvolvimento e Cultura',
  dados: 'Obras',
  demandas: 'Demandas',
  desempenho: 'Avaliação de Desempenho',
  desenvolvimento: 'Desenvolvimento',
  despesas: 'Despesas',
  envios: 'Envios',
  equipamentos: 'Inventário',
  equipe: 'Usuários e setores',
  eventos: 'Eventos',
  excelencia: 'Área da Excelência',
  formularios: 'Formulários',
  frotas: 'Frotas',
  insumos: 'Insumos',
  integracao: 'Integração',
  lembretes: 'Lembretes',
  licencas: 'Licenças',
  planta: 'Planta',
  ponto: 'Ponto',
  projetos: 'Projetos',
  qualidade: 'Qualidade',
  roteiro: 'Roteiro',
  saude: 'Saúde do Site',
  sharepoint: 'Arquivos',
  treinamentos: 'Treinamentos',
  turnos: 'Turnos',
}

/* O que nao e alteracao do site e nao entra no historico: entrar e sair
   (auth), o aviso no celular (push), o "estou aqui" da tela (presenca),
   notificacao lida, conversa com o assistente (bot), a propria carga e o
   historico (que registra o envio do que foi feito sem internet do jeito
   dele) */
export const FORA_DO_HISTORICO = new Set(['auth', 'push', 'presenca', 'notificacoes', 'bot', 'carga', 'atividades'])

const MUDAM = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

const VERBO = { POST: 'adicionou', PUT: 'alterou', PATCH: 'alterou', DELETE: 'excluiu' }

/** Parte do caminho que e um identificador (numero, uuid, ":id"), e nao uma palavra. */
const ehId = (parte) =>
  parte.startsWith(':') || /^\d+$/.test(parte) || /^[0-9a-f-]{20,}$/i.test(parte) || (/\d/.test(parte) && parte.length > 12)

const palavra = (parte) => decodeURIComponent(parte).replace(/[-_]+/g, ' ').trim()

const capital = (texto) => (texto ? texto[0].toUpperCase() + texto.slice(1) : texto)

/**
 * { area, categoria, descricao, entidade } de um pedido, ou null quando
 * ele nao entra no historico (leitura, ou uma das areas de fora).
 *
 * `caminho`: o do pedido, com ou sem o /api da frente e com ou sem a
 * pergunta (?...). Os identificadores podem vir como numero (o pedido
 * de verdade) ou como ":id" (o padrao da rota, no servidor).
 */
/* marcar como lido ou visto, e o que a pagina pede sozinha ao abrir (as
   fotos do Outlook, a conferencia com o Teams, o rascunho da avaliacao que
   a pessoa esta respondendo, o erro que a tela conta a Saúde do Site): nao e alteracao de
   ninguem, e nao vai para o historico (nem para a fila sem internet) */
const SO_LEITURA = /^(lid[oa]s?|vist[oa]s?|conferir|automatica|sincronizar)$/

export function descreverPedido(metodo, caminho) {
  const verbo = String(metodo ?? 'GET').toUpperCase()
  if (!MUDAM.has(verbo)) return null
  const partes = String(caminho ?? '')
    .split('?')[0]
    .split('/')
    .filter(Boolean)
  if (partes[0] === 'api') partes.shift()
  const chave = partes.shift()
  if (!chave || FORA_DO_HISTORICO.has(chave)) return null

  const area = AREAS[chave] ?? capital(palavra(chave))
  const palavras = partes.filter((p) => !ehId(p)).map(palavra).filter(Boolean)
  const ultima = partes[partes.length - 1]
  /* "Turnos: compartilhar" quando o caminho termina numa acao; "Turnos:
     alterou" quando termina num identificador (ou na propria area) */
  const oQue = ultima && !ehId(ultima)
    ? palavras.join(' › ')
    : `${VERBO[verbo]}${palavras.length ? ` (${palavras.join(' › ')})` : ''}`

  /* o que foi mexido: o ultimo identificador e a palavra antes dele */
  let entidade = null
  for (let i = partes.length - 1; i >= 0; i -= 1) {
    if (ehId(partes[i]) && !partes[i].startsWith(':')) {
      entidade = [palavra(partes[i - 1] ?? chave), partes[i]]
      break
    }
  }
  return {
    area,
    categoria: chave,
    descricao: `${area}: ${oQue}`.slice(0, 300),
    entidade,
    soLeitura: SO_LEITURA.test(ultima ?? '') || (partes[0] === 'minhas' && ultima === 'rascunho') || (chave === 'saude' && ultima === 'erro'),
  }
}

/* O nome das categorias que as rotas gravam do jeito delas (server/atividade.js:
   registrarAtividade). As genericas sao as areas, acima. */
const CATEGORIAS = {
  avaliacao: 'Avaliações',
  aviso: 'Quadro de avisos',
  baia: 'Planta',
  cadastro: 'Usuários e setores',
  calibracao: 'Inventário',
  check: 'Checks',
  cliente: 'Clientes',
  comercial: 'Comercial',
  configuracao: 'Configurações',
  conta: 'Conta',
  correio: 'E-mails',
  demanda: 'Demandas',
  despesa: 'Despesas',
  documento: 'Documentos',
  equipamento: 'Inventário',
  equipe: 'Usuários e setores',
  frota: 'Frotas',
  insumos: 'Insumos',
  manutencao: 'Inventário',
  movimentacao: 'Inventário',
  obra: 'Obras',
  offline: 'Feito sem internet',
  os: 'Almoxarife',
  os_parcial: 'Almoxarife',
  ponto: 'Ponto',
  qualidade: 'Qualidade',
  roteiro: 'Roteiro',
  treinamento: 'Treinamentos',
  turno: 'Turnos',
}

/** O nome de uma categoria do historico na tela. */
export const nomeDaCategoria = (categoria) =>
  CATEGORIAS[categoria] ?? AREAS[categoria] ?? capital(palavra(String(categoria ?? 'Outros')))

/**
 * As categorias juntadas pelo nome (a "turno" da rota e a "turnos" do
 * registro generico viram um filtro so): [{ nome, categorias, total }],
 * da que tem mais para a que tem menos.
 */
export function filtrosDoHistorico(lista) {
  const porNome = new Map()
  for (const { categoria, total } of lista ?? []) {
    const nome = nomeDaCategoria(categoria)
    const atual = porNome.get(nome) ?? { nome, categorias: [], total: 0 }
    atual.categorias.push(categoria)
    atual.total += Number(total) || 0
    porNome.set(nome, atual)
  }
  return [...porNome.values()].sort((a, b) => b.total - a.total)
}
