/**
 * Cargos e usuarios (server/routes/equipe.js).
 *
 * Colaborador novo entra com uma senha provisória sorteada para ele e
 * com senha_temporaria ligado: o sistema cobra a troca no primeiro acesso.
 *
 * A senha volta na resposta do cadastro para ser mostrada ao
 * administrador.
 */

import { del, get, patch, post, put } from './api'

/* ---------------- Cargos ---------------- */

export async function carregarCargos() {
  const { cargos } = await get('/equipe/cargos')
  return cargos ?? []
}

export async function criarCargo(campos) {
  const { cargo } = await post('/equipe/cargos', campos)
  return cargo
}

export async function editarCargo(id, campos) {
  const { cargo } = await patch(`/equipe/cargos/${id}`, campos)
  return cargo
}

/** O lugar do time no organograma: { diretorId, liderId } (atualizacao 59). */
export async function editarOrganograma(id, campos) {
  const { cargo } = await put(`/equipe/cargos/${id}/organograma`, campos)
  return cargo
}

/**
 * O lugar das pessoas dentro do time no organograma:
 * [{ id, linha?, ordem? }] (as colunas da atualizacao 62).
 */
export const ordenarOrganograma = (pessoas) => put('/equipe/organograma', { pessoas })

/** O cargo da pessoa trocado na folha: { cargoTituloId } ou { cargoTitulo } (nome). */
export const cargoNoOrganograma = (id, campos) => put(`/equipe/usuarios/${id}/organograma`, campos)

export const apagarCargo = (id) => del(`/equipe/cargos/${id}`)

/* ---------------- Cargos ----------------

   Aqui e o CARGO da pessoa ("Analista de Qualidade") — o cadastro
   proprio dele, sem cor e sem permissao. Nao confundir com as funcoes
   acima, que sao o SETOR (tabela `cargo` no banco). */

export async function carregarTitulos() {
  const { titulos } = await get('/equipe/titulos')
  return titulos ?? []
}

export async function criarTitulo(campos) {
  const { titulo } = await post('/equipe/titulos', campos)
  return titulo
}

export async function editarTitulo(id, campos) {
  const { titulo } = await patch(`/equipe/titulos/${id}`, campos)
  return titulo
}

export const apagarTitulo = (id) => del(`/equipe/titulos/${id}`)

/* ---------------- Empresas do colaborador (atualizacao 75) ----------------
   LWN, Análise, F&C...: a lista vem na carga da equipe (`empresas`). */

export async function criarEmpresa(campos) {
  const { empresa } = await post('/equipe/empresas', campos)
  return empresa
}

export async function editarEmpresa(id, campos) {
  const { empresa } = await patch(`/equipe/empresas/${id}`, campos)
  return empresa
}

export const apagarEmpresa = (id) => del(`/equipe/empresas/${id}`)

/* ---------------- Usuarios ---------------- */

export async function carregarUsuarios() {
  const { usuarios } = await get('/equipe/usuarios')
  return usuarios ?? []
}

/** Um lote de quem ainda esta com a senha padrao: { ids, proximo }. */
export const carregarSenhaPadrao = (desde = 0) => get(`/equipe/usuarios/senha-padrao?desde=${desde}`)

/** Setores + cargos + usuarios de uma vez, para a carga inicial. */
export async function carregarEquipe() {
  const [cargos, titulos, usuarios] = await Promise.all([
    carregarCargos(),
    /* cadastro novo: num banco sem a atualizacao-4 ele volta vazio e o
       resto da carga segue normalmente */
    carregarTitulos().catch(() => []),
    carregarUsuarios(),
  ])
  return { cargos, titulos, usuarios }
}

export async function criarUsuario(campos) {
  const resposta = await post('/equipe/usuarios', campos)
  return resposta
}

/**
 * Edita o cadastro. O CPF de OUTRA pessoa so passa se quem esta logado
 * for da diretoria — a API recusa para todo o resto. O proprio, cada um
 * preenche e corrige.
 */
export async function editarUsuario(id, campos) {
  const { usuario } = await patch(`/equipe/usuarios/${id}`, campos)
  return usuario
}

export const apagarUsuario = (id) => del(`/equipe/usuarios/${id}`)

/**
 * A foto de cada pessoa passa a ser a da conta Microsoft (Outlook) dela;
 * quem não tem foto lá fica com a de agora. Devolve o resumo
 * ({ atualizadas, iguais, semFoto, falharam, faltaram, nomes }).
 */
export const trazerFotosDoOutlook = () => post('/equipe/usuarios/fotos-outlook')
/** A busca sozinha de quando o site abre: so quem esta sem foto (o servidor segura a 1 vez a cada 2 h). */
export const buscarFotosAutomaticas = () => post('/equipe/usuarios/fotos-outlook/automatica')

/** Leva a pessoa agora para a planilha de colaboradores do Excel (a resposta espera o Excel). */
export const levarParaPlanilha = (id) => post(`/equipe/usuarios/${id}/planilha`)

/** Sorteia outra senha provisória (quem não recebe o código por e-mail). */
export const gerarSenhaProvisoria = (id) => post(`/equipe/usuarios/${id}/senha-provisoria`)

/**
 * A foto INTEIRA da pessoa — a que o editor de enquadramento usa para
 * reenquadrar sem recortar o recorte anterior.
 *
 * Ela nao vem na carga da equipe de proposito: e pesada e serve a um
 * clique so.
 */
export async function carregarFotoOriginal(id) {
  const { fotoOriginal } = await get(`/equipe/usuarios/${id}/foto`)
  return fotoOriginal ?? null
}

/* ---------------- Senha ---------------- */

export const trocarSenha = (atual, nova) => post('/auth/senha', { atual, nova })

/* ---------------- Permissoes especificas (atualizacao 63) ----------------
   Uma permissao a mais para UMA pessoa ou para UM cargo, sem mexer no
   setor. Lista vazia tira tudo. */
export const carregarPermissoesEspecificas = () => get('/equipe/permissoes-especificas')
/* `negadas` (atualizacao 74) so vai quando o banco ja tem a coluna */
export const gravarPermissoesEspecificas = (tipo, id, permissoes, negadas) =>
  put(
    `/equipe/permissoes-especificas/${tipo === 'usuario' ? 'usuarios' : 'cargos'}/${id}`,
    Array.isArray(negadas) ? { permissoes, negadas } : { permissoes },
  )

/** A ordem dos setores (o primeiro e o de cima), depois de arrastar no pop-up. */
export const ordenarSetores = (ids) => put('/equipe/cargos-ordem', { ids })
