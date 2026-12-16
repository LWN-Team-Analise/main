/**
 * Clientes, obras, checks, observacoes, avisos e avaliacoes — tudo
 * direto no banco (server/routes/dados.js).
 *
 * Nao ha mais copia no localStorage: o que a tela mostra e o que esta
 * gravado. Quando o servidor nao responde, a chamada estoura e quem
 * chamou desfaz a alteracao na tela (o contexto cuida disso).
 */

import { del, get, patch, post, put } from './api'

/** Estado inicial enquanto a primeira leitura nao volta. */
export const VAZIO = { clientes: [], obras: [], observacoesQuadro: [] }

export function carregarTudo() {
  return get('/dados')
}

/**
 * Tudo o que a tela guarda numa chamada so: { quadro, equipe, roteiro }
 * (server/carga.js). `imagens: false` e a carga leve — sem logos,
 * capas e fotos, so a versao de cada uma.
 */
export function carregarCarga({ imagens = true } = {}) {
  return get(`/carga${imagens ? '' : '?imagens=0'}`)
}

/** As logos/capas e as fotos que a tela ainda nao tem. */
export function carregarImagens({ clientes = [], usuarios = [] }) {
  const partes = []
  if (clientes.length) partes.push(`clientes=${clientes.join(',')}`)
  if (usuarios.length) partes.push(`usuarios=${usuarios.join(',')}`)
  return get(`/carga/imagens?${partes.join('&')}`)
}

/**
 * So as logos dos clientes que TEM logo — e a unica leitura que roda
 * sem sessao, porque quem consome e a esfera da tela de login.
 */
export async function carregarVitrine() {
  const { fotos } = await get('/dados/vitrine')
  return Array.isArray(fotos) ? fotos.filter(Boolean) : []
}

/* ---------------- Setores do cliente ---------------- */

export async function criarSetor(campos) {
  const { setor } = await post('/dados/setores', campos)
  return setor
}

export async function editarSetor(id, campos) {
  const { setor } = await patch(`/dados/setores/${id}`, campos)
  return setor
}

export const apagarSetor = (id) => del(`/dados/setores/${id}`)

/* ---------------- Chat do site ---------------- */

export async function carregarChatDoSite() {
  const { mensagens } = await get('/dados/chat')
  return mensagens ?? []
}

export async function enviarNoChatDoSite(campos) {
  const { mensagem } = await post('/dados/chat', campos)
  return mensagem
}

/**
 * `escopo`: 'mim' (padrao) esconde so na minha tela; 'todos' apaga o
 * conteudo para a equipe inteira e deixa o rastro. O padrao e o menos
 * destrutivo dos dois — ver a rota, em server/routes/dados.js.
 */
export const apagarDoChatDoSite = (id, escopo = 'mim') =>
  del(`/dados/chat/${id}?escopo=${escopo}`)

/** Quantas mensagens de outras pessoas eu ainda nao li no chat da equipe. */
export const naoLidasDoChat = async () => (await get('/dados/chat/nao-lidas')).naoLidas ?? 0

/** Li o chat da equipe ate esta mensagem. */
export const marcarChatLido = (ateId) => post('/dados/chat/lido', { ateId })

/* ---------------- Clientes ---------------- */

export async function criarCliente(campos) {
  const { cliente } = await post('/dados/clientes', campos)
  return cliente
}

export async function editarCliente(id, campos) {
  const { cliente } = await patch(`/dados/clientes/${id}`, campos)
  return cliente
}

export const apagarCliente = (id) => del(`/dados/clientes/${id}`)

/**
 * A imagem INTEIRA do cliente — a que o editor de enquadramento usa
 * para reenquadrar sem recortar o recorte anterior.
 *
 * Ela nao vem na carga do quadro de proposito: e pesada e serve a um
 * clique so.
 */
export async function carregarImagemDoCliente(id) {
  const { logoOriginal } = await get(`/dados/clientes/${id}/imagem`)
  return logoOriginal ?? null
}

/* ---------------- Obras ---------------- */

/** Devolve { id, tipo }: o tipo e o pedido (padrao ou emergencia). */
export async function criarObra(campos) {
  const { id, tipo } = await post('/dados/obras', campos)
  return { id, tipo }
}

export const editarObra = (id, campos) => patch(`/dados/obras/${id}`, campos)

/** O n° da proposta da obra nova: o da ultima cadastrada, mais um. */
export async function proximaProposta() {
  const { proposta } = await get('/dados/obras/proxima-proposta')
  return proposta ?? ''
}
export const apagarObra = (id) => del(`/dados/obras/${id}`)

/* ---------------- Membro parcial (atualizacao 30) ----------------
   Quem foi a obra sem marcar check, incluido a mao. A pessoa aceita ou
   recusa (com motivo); tirar da obra e com `excluir_membro_parcial`. */

export const incluirParcial = (obraId, usuarioId) => post(`/dados/obras/${obraId}/parciais`, { usuarioId })

/** resposta: { aceitar: true } ou { aceitar: false, motivo } */
export const responderParcial = (obraId, usuarioId, resposta) =>
  post(`/dados/obras/${obraId}/parciais/${usuarioId}/resposta`, resposta)

/** Quem abre a proposta tecnica entra na obra, ja aceito. */
export const entrarNaObra = (obraId) => post(`/dados/obras/${obraId}/entrar`)

export const tirarParcial = (obraId, usuarioId) => del(`/dados/obras/${obraId}/parciais/${usuarioId}`)

/* ---------------- Check com horario (atualizacao 31) ---------------- */

/** { dias: [{ dia, hora, membros }], marcar?: boolean } — a lista inteira das datas do check. */
export const salvarHorarios = (obraId, checkId, campos) =>
  put(`/dados/obras/${obraId}/horarios/${checkId}`, campos)

/* ---------------- Hospedagem (atualizacao 71) ---------------- */

/** O Sim do check Hospedagem com os dias (soltos): cada trecho de dias seguidos vira um periodo. */
export const salvarHospedagem = (obraId, checkId, dias) =>
  put(`/dados/obras/${obraId}/hospedagem/${checkId}`, { dias })

/** Marca (feito = true) ou desmarca um periodo da hospedagem. */
export const marcarHospedagem = (obraId, periodoId, feito) =>
  put(`/dados/obras/${obraId}/hospedagens/${periodoId}`, { feito })

/**
 * Encerra a obra.
 *
 * So passa com TODOS os checks do roteiro dela marcados — a API
 * confere de novo antes de carimbar. A observacao e opcional.
 */
export const concluirObra = (id, observacao) =>
  post(`/dados/obras/${id}/concluir`, { observacao })

/** Cancela a obra aberta: { motivo, observacao } (atualizacao 59). */
export const cancelarObra = (id, { motivo, observacao }) =>
  post(`/dados/obras/${id}/cancelar`, { motivo, observacao })

/* ---------------- Checks ---------------- */

/* `resposta` so vai no check de pergunta: true = sim, false = nao */
export const marcarCheck = (obraId, checkId, resposta) =>
  put(
    `/dados/obras/${obraId}/checks/${checkId}`,
    typeof resposta === 'boolean' ? { resposta } : undefined,
  )
export const desmarcarCheck = (obraId, checkId) => del(`/dados/obras/${obraId}/checks/${checkId}`)

/* conclui o check SEM a informacao que ele pede (a resposta, o horario,
   os ensaios...) — so com a permissao `check_sem_informacao` (atualizacao 36) */
export const marcarCheckSemInformacao = (obraId, checkId) =>
  put(`/dados/obras/${obraId}/checks/${checkId}`, { semInformacao: true })

/* ---------------- Prazos ----------------
   { etapaId } ou { checkId }, e o prazo 'AAAA-MM-DD' — vazio tira. */

export const definirPrazo = (obraId, campos) => put(`/dados/obras/${obraId}/prazos`, campos)

/* ---------------- Execucao ----------------
   O periodo SO da 3a etapa: { inicio (entrada em campo, opcional),
   prazo (o da execucao) }. O prazo final da obra nao muda aqui. */

export const definirExecucao = (obraId, campos) => put(`/dados/obras/${obraId}/execucao`, campos)

/* ---------------- Ensaios ---------------- */

/** Os ensaios planejados da obra, na ordem; `concluir` ja marca o check. */
export const planejarEnsaios = (obraId, ensaioIds, concluir = false) =>
  put(`/dados/obras/${obraId}/ensaios`, { ensaioIds, concluir })

/** Um dia da execucao: valores = [{ ensaioId, percentual (0-100 ou null) }]. */
export const registrarExecucaoDia = (obraId, dia, valores) =>
  put(`/dados/obras/${obraId}/execucao/dia`, { dia, valores })

/**
 * O planejamento POR ITEM (atualizacao 25): { servico, itens: [{ id?, tipo,
 * nome, tag, classe, gas, observacao, ensaios: [{ ensaioId, condicoes }] }] }.
 * `concluir` ja marca o check.
 */
export const planejarItens = (obraId, campos, concluir = false) =>
  put(`/dados/obras/${obraId}/planejamento-itens`, { ...campos, concluir })

/** O Focal Point do setor (atualizacao 55): a pessoa escolhida no check; gravar marca o check. */
export const definirFocalPoint = (obraId, checkId, usuarioId) =>
  put(`/dados/obras/${obraId}/focal-point/${checkId}`, { usuarioId })

/** O "Tipo de ensaio" do Comercial (atualizacao 54): os tipos de item da obra; gravar marca o check. */
export const definirTipoEnsaio = (obraId, tipos) => put(`/dados/obras/${obraId}/tipo-ensaio`, { tipos })

/** O resultado de linhas: [{ id, data, resultado, conforme, observacao }] ou [{ id, apagar: true }]. */
export const registrarLinhas = (obraId, linhas) => put(`/dados/obras/${obraId}/execucao-itens`, { linhas })

export const criarEnsaio = (campos) => post('/dados/ensaios', campos)
export const editarEnsaio = (id, campos) => patch(`/dados/ensaios/${id}`, campos)
export const apagarEnsaio = (id) => del(`/dados/ensaios/${id}`)

/* ---------------- Observacoes ---------------- */

export function criarObservacao(obraId, campos) {
  return post(`/dados/obras/${obraId}/observacoes`, campos)
}

export const apagarObservacao = (obraId, obsId) =>
  del(`/dados/obras/${obraId}/observacoes/${obsId}`)

export const editarObservacao = (obraId, obsId, texto) =>
  patch(`/dados/obras/${obraId}/observacoes/${obsId}`, { texto })

/** As do quadro (tela de Obras), que nao pertencem a uma obra so. */
/* campos: { texto, autorNome, inicioEm?, fimEm? }
   inicioEm/fimEm sao 'AAAA-MM-DD' e andam juntos: e a duracao depois
   da qual a observacao sai do painel e vai para o historico. */
export const criarObservacaoQuadro = (campos) => post('/dados/observacoes', campos)
export const apagarObservacaoQuadro = (id) => del(`/dados/observacoes/${id}`)
export const editarObservacaoQuadro = (id, campos) =>
  patch(`/dados/observacoes/${id}`, campos)

/* ---------------- Avisos ---------------- */

export const criarAviso = (obraId, campos) => post(`/dados/obras/${obraId}/avisos`, campos)

/** Zera o selo do sininho para estes avisos. */
export const marcarAvisosLidos = (ids) => post('/dados/avisos/lidos', { ids })

/* ---------------- Avaliacoes ----------------
   Uma obra pode ter varias notas (diretor, cliente, ...). A media
   delas e o que vale para a obra e para quem participou dela. */

export const criarAvaliacao = (obraId, campos) =>
  post(`/dados/obras/${obraId}/avaliacoes`, campos)

export const editarAvaliacao = (id, campos) => patch(`/dados/avaliacoes/${id}`, campos)
export const apagarAvaliacao = (id) => del(`/dados/avaliacoes/${id}`)

/** Tira todas as notas da obra de uma vez. */
export const limparAvaliacao = (obraId) => del(`/dados/obras/${obraId}/avaliacao`)

/* ---------------- Etiquetas ---------------- */

export async function marcarEtiqueta(obraId, campos) {
  const { etiqueta } = await post(`/dados/obras/${obraId}/etiquetas`, campos)
  return etiqueta
}

export async function editarEtiqueta(id, campos) {
  const { etiqueta } = await patch(`/dados/etiquetas/${id}`, campos)
  return etiqueta
}

export const tirarEtiqueta = (obraId, etiquetaId) =>
  del(`/dados/obras/${obraId}/etiquetas/${etiquetaId}`)

/* ---------------- Anexos ----------------
   A lista vem junto com o quadro (so nome e tamanho); o arquivo em
   si so e buscado quando alguem clica para abrir. */

export const criarAnexo = (obraId, campos) => post(`/dados/obras/${obraId}/anexos`, campos)
/** Libera para quem esta logado os arquivos da obra no SharePoint: { liberado, enderecos: { [anexoId]: url } }. */
export const liberarArquivos = (obraId) => post(`/dados/obras/${obraId}/arquivos/liberar`)
export const baixarAnexo = (id) => get(`/dados/anexos/${id}`)

/** As ferramentas das O.S. do LWN Control ligadas a obra (retirada, devolucao, avaria, prazo). */
export const ferramentasDaObra = (id) => get(`/dados/obras/${id}/ferramentas`)
export const apagarAnexo = (id) => del(`/dados/anexos/${id}`)

/* ---------------- Chat da obra ---------------- */

export async function carregarChat(obraId) {
  const { mensagens } = await get(`/dados/obras/${obraId}/chat`)
  return mensagens ?? []
}

export async function enviarMensagem(obraId, campos) {
  const { mensagem } = await post(`/dados/obras/${obraId}/chat`, campos)
  return mensagem
}

/**
 * Apaga uma mensagem do chat.
 *
 * `escopo` diz para quem: 'todos' tira da conversa de todo mundo e
 * deixa a marca "mensagem apagada" no lugar; 'mim' (o padrão) some só
 * da tela de quem pediu. O padrão é o menos destrutivo de propósito.
 */
export const apagarMensagem = (obraId, mensagemId, escopo = 'mim') =>
  del(`/dados/obras/${obraId}/chat/${mensagemId}?escopo=${escopo}`)

/* ---------------- Termos da empresa ----------------
   As palavras que a empresa troca pela tela — hoje, como se
   chama "Etapa". Vem junto na carga do quadro; isto aqui só
   grava a mudança. */

export async function salvarTermos(campos) {
  const { termos } = await patch('/dados/termos', campos)
  return termos
}
