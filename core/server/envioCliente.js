/**
 * O QUE O SITE MANDA AO CLIENTE (atualizacao 67, tabela envio_cliente)
 *
 *   apresentacao  a mensagem do Departamento da Excelencia quando a obra
 *                 ENTRA na 2a etapa — o check "Contato com o cliente"
 *                 (contato_cliente) marca sozinho quando ela sai;
 *   experiencia   o formulario "Compartilhe sua experiencia" (o botao
 *                 "Enviar formulario para o cliente" de Avaliacoes). Pode
 *                 ser de uma obra que esta na 5a etapa: a nota aparece no
 *                 mesmo check da pesquisa. Um link por resposta, quantos
 *                 links a equipe gerar;
 *   satisfacao    o formulario "Avalie sua experiencia" da obra: sai
 *                 sozinho quando a obra entra na 5a etapa, e o check
 *                 "Pesquisa de satisfacao" (pesquisa_satisfacao) fica
 *                 amarelo (enviado, sem resposta) ou verde (respondido);
 *   formulario    um formulario que a equipe montou no site para o cliente
 *                 (atualizacao 80, formulario.publico = 'cliente'). Como o
 *                 "Compartilhe sua experiencia": um link por resposta, e
 *                 pode ser de uma obra que esta na 5a etapa.
 *
 * QUEM RECEBE: o contato do cadastro do cliente (cliente_contato; a
 * unidade sem contato proprio usa o do cliente dela). O principal e o
 * primeiro da lista:
 *
 *   sem contato nenhum        pendente (sem_contato): a Excelencia e
 *                             avisada para cadastrar;
 *   principal por ligacao     pendente (ligacao): o setor do check e
 *                             avisado de que o contato e por telefone;
 *   principal nao automatico  pendente (contato_manual): idem;
 *   sem nome                  pendente (sem_nome): a Excelencia e avisada
 *                             para pôr o nome; posto o nome, o cadastro
 *                             do cliente pergunta se manda os pendentes;
 *   canal desligado           pendente (canal_desligado): o WhatsApp
 *                             ainda nao conectado e nenhum e-mail
 *                             automatico no cadastro.
 *
 * O WhatsApp desligado nao trava quem tem e-mail: vai pelo primeiro
 * contato automatico cujo canal funciona.
 *
 * Nada aqui derruba quem chamou (marcar check, salvar cliente): o que
 * falhar fica no log e no proprio envio (situacao 'falhou').
 */
import crypto from 'node:crypto'
import { query } from './db.js'
import { logger } from './logger.js'
import { concluir } from './notificacoes.js'
import { avisarPessoas, linkDoSite } from './avisosSetor.js'
import { CAIXA_EXCELENCIA, enviarAoCliente, temEmail } from './email.js'
import { mandarWhatsApp, whatsappLigado } from './whatsapp.js'
import { avisarEtapasConcluidas, roteiroDaObra } from './avisosObra.js'
import { descreverObra, registrarAtividade } from './atividade.js'
import { ETAPA_DA_AVALIACAO } from '../src/domain/formularios.js'

/* quem assina a apresentacao e os contatos que ela da */
const ASSINA = process.env.EXCELENCIA_NOME || 'Parizi'
const TELEFONE = process.env.EXCELENCIA_TELEFONE || '(11) 91265-3036'

/* o setor que cuida da excelencia (cargo.chave): recebe as pendencias */
export const SETOR_EXCELENCIA = 'excelencia'

/* desde quando o envio e automatico: a etapa que abriu ANTES disto nao
   dispara nada — a obra que ja estava na 2a (ou na 5a) etapa quando o
   envio passou a existir fica com a equipe (o "Preencher agora" do check).
   Antes era uma janela de 15 minutos depois de a etapa abrir, e o envio
   que nao saia nela (o caminho que nao avisou, o servidor ocupado) nao
   saia mais: agora vale o estado da obra, e o proximo check marcado nela
   (ou a propria criacao) dispara o que ficou para tras */
export const AUTOMATICO_DESDE = Date.parse('2026-12-09T00:00:00-03:00')

export const TIPOS = ['apresentacao', 'experiencia', 'satisfacao', 'formulario']
export const FORMULARIOS = ['experiencia', 'satisfacao', 'formulario']

/** O check que cada envio AUTOMATICO da obra marca (um envio por obra). */
export const CHECK_DO_TIPO = { apresentacao: 'contato_cliente', satisfacao: 'pesquisa_satisfacao' }
/* o formulario de Avaliacoes, quando e de uma obra, conta no da pesquisa */
const CHECK_NA_OBRA = { ...CHECK_DO_TIPO, experiencia: 'pesquisa_satisfacao', formulario: 'pesquisa_satisfacao' }

const NOME_DO_TIPO = {
  apresentacao: 'a mensagem de contato com o cliente',
  experiencia: 'o formulário "Compartilhe sua experiência"',
  satisfacao: 'a pesquisa de satisfação',
  formulario: 'o formulário',
}

const MEIO = { whatsapp: 'WhatsApp', email: 'e-mail', ligacao: 'ligação' }

/** O endereco publico do formulario. */
export const linkDoFormulario = (token) => linkDoSite(`/core/pesquisa/${token}`)

/* ------------------------------------------------------------
   O contato do cliente
   ------------------------------------------------------------ */

const paraContato = (l) => ({
  id: String(l.id),
  meio: l.meio,
  nome: l.nome ?? '',
  valor: l.valor,
  automatico: l.meio !== 'ligacao' && l.automatico !== false,
})

/** Os contatos do cliente, na ordem (o principal primeiro); a unidade sem os seus usa os do cliente dela. */
export async function contatosDoCliente(clienteId) {
  if (!clienteId) return []
  try {
    const { rows } = await query(
      `SELECT k.id, k.meio, k.nome, k.valor, k.automatico
         FROM cliente c
         JOIN cliente_contato k
           ON k.cliente_id = CASE WHEN EXISTS (SELECT 1 FROM cliente_contato x WHERE x.cliente_id = c.id)
                                  THEN c.id ELSE coalesce(c.matriz_id, c.id) END
        WHERE c.id = $1
        ORDER BY k.ordem, k.id`,
      [clienteId],
    )
    return rows.map(paraContato)
  } catch (erro) {
    if (erro.code === '42P01' || erro.code === '42703') return []
    throw erro
  }
}

/** O canal funciona neste servidor? */
export const canalLigado = (meio) => (meio === 'email' ? temEmail() : meio === 'whatsapp' ? whatsappLigado() : false)

/**
 * Quem recebe o automatico: { contato } — ou { pendencia, contato? }
 * quando nao da para mandar (ver o comeco do arquivo).
 */
export function escolherContato(contatos) {
  if (!contatos?.length) return { pendencia: 'sem_contato' }
  const principal = contatos[0]
  if (principal.meio === 'ligacao') return { pendencia: 'ligacao', contato: principal }
  if (!principal.automatico) return { pendencia: 'contato_manual', contato: principal }
  const comCanal = contatos.filter((k) => k.automatico && k.meio !== 'ligacao' && canalLigado(k.meio))
  if (comCanal.length === 0) return { pendencia: 'canal_desligado', contato: principal }
  if (!comCanal[0].nome.trim()) return { pendencia: 'sem_nome', contato: comCanal[0] }
  return { contato: comCanal[0] }
}

/** Por que o contato escolhido a mao nao serve (ou null). */
export function contatoNaoServe(contato) {
  if (!contato) return 'Escolha um contato do cadastro do cliente.'
  if (contato.meio === 'ligacao') return 'Contato por ligação não recebe mensagem automática.'
  if (!contato.automatico) return 'Este contato está marcado como manual no cadastro do cliente.'
  if (!contato.nome.trim()) return 'Este contato está sem nome: complete o cadastro do cliente para enviar.'
  if (!canalLigado(contato.meio)) {
    return contato.meio === 'whatsapp'
      ? 'O WhatsApp ainda não está conectado ao site. Escolha um e-mail ou envie manualmente.'
      : 'O envio de e-mail não está configurado no servidor.'
  }
  return null
}

/* ------------------------------------------------------------
   As mensagens
   ------------------------------------------------------------ */

const primeiroNome = (nome) => String(nome ?? '').trim()

/** A apresentacao da 2a etapa, com o texto do Departamento da Excelencia. */
export function textoApresentacao(nome, meio) {
  const ondeFalar =
    meio === 'email'
      ? 'pode entrar em contato diretamente comigo pelo WhatsApp ou por este e-mail:'
      : 'pode entrar em contato diretamente comigo por este WhatsApp ou pelo e-mail abaixo:'
  return [
    `Olá ${primeiroNome(nome)}, ótimo dia! Espero que esteja bem.`,
    `Meu nome é ${ASSINA} e sou responsável pelo Departamento da Excelência da LWN Team Análise.`,
    'Meu papel é acompanhar a experiência dos nossos clientes e contribuir para que todo o processo aconteça com a organização, a clareza e a qualidade que buscamos entregar em nossos serviços.',
    `Caso surja qualquer dúvida, necessidade de alinhamento, suporte ou algum ponto que você considere importante compartilhar conosco, ${ondeFalar}`,
    `${CAIXA_EXCELENCIA}\n${TELEFONE}`,
    'Também estarei acompanhando o andamento do serviço para garantir que sua experiência conosco esteja alinhada ao padrão de excelência que buscamos em cada entrega.',
    'Fico à disposição e agradeço pela confiança no trabalho da LWN Team Análise.',
  ].join('\n\n')
}

/** `titulo`: o do formulario montado no site (tipo 'formulario'). */
export function textoFormulario(tipo, nome, link, titulo = '') {
  const ola = `Olá ${primeiroNome(nome)}, tudo bem?`
  if (tipo === 'formulario') {
    return [
      ola,
      `Aqui é ${ASSINA}, do Departamento da Excelência da LWN Team Análise. Preparamos um formulário para você: ${titulo}.`,
      'Para responder, é só abrir o link:',
      link,
      'Agradecemos pela confiança no nosso trabalho.',
    ].join('\n\n')
  }
  if (tipo === 'experiencia') {
    return [
      ola,
      `Aqui é ${ASSINA}, do Departamento da Excelência da LWN Team Análise. Você é muito importante para nós, e queremos saber como foi a sua experiência conosco.`,
      'A pesquisa é rápida — leva menos de um minuto:',
      link,
      'Obrigado pela confiança!',
    ].join('\n\n')
  }
  return [
    ola,
    `Aqui é ${ASSINA}, do Departamento da Excelência da LWN Team Análise. Chegamos à etapa final do serviço e queremos ouvir você: ajude-nos a evoluir avaliando a sua experiência com a LWN Team Análise.`,
    'A pesquisa é rápida:',
    link,
    'Agradecemos pela confiança no nosso trabalho.',
  ].join('\n\n')
}

const ASSUNTO = {
  apresentacao: 'LWN Team Análise — Departamento da Excelência',
  experiencia: 'Compartilhe sua experiência com a LWN Team Análise',
  satisfacao: 'Avalie sua experiência com a LWN Team Análise',
}
const assuntoDe = (envio) =>
  envio.tipo === 'formulario' ? `${envio.formularioTitulo} — LWN Team Análise` : ASSUNTO[envio.tipo]

/* ------------------------------------------------------------
   O envio (a linha de envio_cliente)
   ------------------------------------------------------------ */

/* pelo to_jsonb, a conta tambem vale no banco que ainda nao tem a coluna
   (antes da atualizacao 80): ali nenhum envio e de formulario montado */
const FORMULARIO_DO_ENVIO = "(to_jsonb(e) ->> 'formulario_id')::bigint"

const CAMPOS = `e.id, e.tipo, f.id AS formulario_id, f.titulo AS formulario_titulo, e.token, e.cliente_id, coalesce(c.nome, e.cliente_nome) AS cliente_nome,
  e.obra_id, o.proposta AS obra_proposta, o.concluida_em AS obra_concluida_em, e.origem, e.situacao,
  e.pendencia, e.meio, e.destino, e.contato_nome, e.erro, e.criado_por, cp.name AS criado_por_nome,
  e.criado_em, e.enviado_por, ep.name AS enviado_por_nome, e.enviado_em, e.aberto_em, e.respondido_em,
  e.respostas, e.nota`

const DE = `FROM envio_cliente e
  LEFT JOIN cliente c  ON c.id = e.cliente_id
  LEFT JOIN obra o     ON o.id = e.obra_id
  LEFT JOIN formulario f ON f.id = ${FORMULARIO_DO_ENVIO}
  LEFT JOIN usuario cp ON cp.id = e.criado_por
  LEFT JOIN usuario ep ON ep.id = e.enviado_por`

const idDe = (valor) => (valor === null || valor === undefined ? null : String(valor))

export function paraEnvio(l) {
  return {
    id: String(l.id),
    tipo: l.tipo,
    formularioId: idDe(l.formulario_id),
    formularioTitulo: l.formulario_id ? l.formulario_titulo || 'Formulário sem título' : null,
    link: l.token ? linkDoFormulario(l.token) : null,
    clienteId: idDe(l.cliente_id),
    clienteNome: l.cliente_nome ?? 'Cliente removido',
    obraId: idDe(l.obra_id),
    obraProposta: l.obra_proposta ?? null,
    obraConcluida: Boolean(l.obra_concluida_em),
    origem: l.origem,
    situacao: l.situacao,
    pendencia: l.pendencia ?? null,
    meio: l.meio ?? null,
    destino: l.destino ?? null,
    contatoNome: l.contato_nome ?? null,
    erro: l.erro ?? null,
    criadoPor: idDe(l.criado_por),
    criadoPorNome: l.criado_por_nome ?? null,
    criadoEm: l.criado_em,
    enviadoPor: idDe(l.enviado_por),
    enviadoPorNome: l.enviado_por_nome ?? null,
    enviadoEm: l.enviado_em ?? null,
    abertoEm: l.aberto_em ?? null,
    respondidoEm: l.respondido_em ?? null,
    respostas: l.respostas ?? null,
    nota: l.nota ?? null,
  }
}

/** Os envios, os mais novos primeiro. `onde`: { obraId, clienteId, id, token, formularioId }. */
export async function lerEnvios({ obraId, clienteId, id, token, formularioId } = {}, limite = 500) {
  const filtros = []
  const valores = []
  const por = (sql, valor) => {
    valores.push(valor)
    filtros.push(sql.replace('?', `$${valores.length}`))
  }
  if (id) por('e.id = ?', id)
  if (token) por('e.token = ?', token)
  if (formularioId) por('e.formulario_id = ?', formularioId)
  if (obraId) por('e.obra_id = ?', obraId)
  if (clienteId) por('(e.cliente_id = ? OR c.matriz_id = e.cliente_id)', clienteId)
  const { rows } = await query(
    `SELECT ${CAMPOS} ${DE}
      ${filtros.length ? `WHERE ${filtros.join(' AND ')}` : ''}
      ORDER BY e.criado_em DESC, e.id DESC
      LIMIT ${Number(limite) || 500}`,
    valores,
  )
  return rows.map(paraEnvio)
}

export async function lerEnvio(id) {
  if (!/^\d{1,15}$/.test(String(id ?? ''))) return null
  return (await lerEnvios({ id }, 1))[0] ?? null
}

/**
 * Cria o envio (o formulario ja nasce com o token, e o link existe desde
 * aqui). O de obra (apresentacao, satisfacao) e um por obra: o que ja
 * existe volta com `novo: false`. `formularioId`: o formulario montado no
 * site (so no tipo 'formulario').
 */
export async function criarEnvio({ tipo, clienteId, obraId = null, formularioId = null, origem = 'tela', criadoPor = null }) {
  if (!TIPOS.includes(tipo)) throw Object.assign(new Error('Tipo de envio desconhecido.'), { status: 400 })
  if (obraId && CHECK_DO_TIPO[tipo]) {
    const { rows } = await query('SELECT id FROM envio_cliente WHERE obra_id = $1 AND tipo = $2', [obraId, tipo])
    if (rows[0]) return { envio: await lerEnvio(rows[0].id), novo: false }
  }
  const token = FORMULARIOS.includes(tipo) ? crypto.randomBytes(24).toString('base64url') : null
  const { rows } = await query(
    `INSERT INTO envio_cliente (tipo, token, cliente_id, cliente_nome, obra_id, origem, criado_por, pendencia${formularioId ? ', formulario_id' : ''})
     SELECT $1, $2, $3, (SELECT nome FROM cliente WHERE id = $3), $4, $5, $6, 'escolher'${formularioId ? ', $7' : ''}
     ON CONFLICT (obra_id, tipo) WHERE obra_id IS NOT NULL AND tipo IN ('apresentacao', 'satisfacao') DO NOTHING
     RETURNING id`,
    [tipo, token, clienteId, obraId, origem, criadoPor, ...(formularioId ? [formularioId] : [])],
  )
  if (!rows[0]) {
    /* dois pedidos ao mesmo tempo: o outro criou */
    const ja = await query('SELECT id FROM envio_cliente WHERE obra_id = $1 AND tipo = $2', [obraId, tipo])
    return { envio: await lerEnvio(ja.rows[0]?.id), novo: false }
  }
  return { envio: await lerEnvio(rows[0].id), novo: true }
}

/* ------------------------------------------------------------
   O check da obra
   ------------------------------------------------------------ */

/**
 * O cliente so avalia a obra aberta que chegou a 5a etapa (a mesma conta de
 * naEtapaDaAvaliacao, na tela). Devolve o motivo de nao servir, ou null.
 */
export async function obraNaoEstaNaAvaliacao(obraId) {
  const etapas = await roteiroDaObra(obraId)
  if (etapas.length === 0) return 'Esta obra já foi encerrada ou não tem etapas.'
  const aberta = etapas.findIndex((e) => !e.completa)
  const posicao = aberta < 0 ? etapas.length : aberta + 1
  return posicao >= Math.min(ETAPA_DA_AVALIACAO, etapas.length)
    ? null
    : `O cliente avalia a obra na ${ETAPA_DA_AVALIACAO}ª etapa, e esta ainda está na ${posicao}ª.`
}

/** O check do sistema daquele tipo que ESTA obra enxerga (a mesma conta de routes/dados.js). */
async function checkDaObra(obraId, tipoCheck) {
  const { rows } = await query(
    `SELECT ck.id
       FROM obra o
       JOIN etapa_check ck ON ck.tipo = $2
                          AND CASE WHEN o.checks_proprios
                                   THEN ck.obra_id = o.id AND ck.vigente_ate IS NULL
                                   ELSE ck.obra_id IS NULL
                                        AND ck.vigente_de <= o.criado_em
                                        AND (ck.vigente_ate IS NULL OR o.criado_em < ck.vigente_ate)
                              END
      WHERE o.id = $1
      ORDER BY ck.id DESC
      LIMIT 1`,
    [obraId, tipoCheck],
  )
  return rows[0] ? String(rows[0].id) : null
}

/** Os setores (chaves) que marcam o check: os dele, ou os do card. */
async function setoresDoCheck(checkId) {
  if (!checkId) return []
  const { rows } = await query(
    `SELECT coalesce(
              nullif((SELECT array_agg(c.chave) FROM etapa_check_cargo kc JOIN cargo c ON c.id = kc.cargo_id
                       WHERE kc.check_id = ck.id), '{}'),
              (SELECT array_agg(c.chave) FROM etapa_card_cargo cc JOIN cargo c ON c.id = cc.cargo_id
                WHERE cc.card_id = ck.card_id),
              '{}') AS setores
       FROM etapa_check ck WHERE ck.id = $1`,
    [checkId],
  )
  return rows[0]?.setores ?? []
}

/**
 * Marca o check do envio na obra, sem ninguem (feito_por NULL: "o
 * sistema"). Obra concluida fica como esta. Concluido antes "sem a
 * informacao" (atualizacao 36), a marca sai: a informacao chegou.
 */
async function marcarCheckDoEnvio(obraId, tipo) {
  const tipoCheck = CHECK_NA_OBRA[tipo]
  if (!obraId || !tipoCheck) return false
  try {
    const { rows: obra } = await query('SELECT concluida_em FROM obra WHERE id = $1', [obraId])
    if (!obra[0] || obra[0].concluida_em) return false
    const checkId = await checkDaObra(obraId, tipoCheck)
    if (!checkId) return false
    const r = await query(
      `INSERT INTO obra_check (obra_id, check_id, feito_por) VALUES ($1, $2, NULL)
       ON CONFLICT (obra_id, check_id) DO NOTHING`,
      [obraId, checkId],
    )
    await query('UPDATE obra_check SET sem_informacao = false WHERE obra_id = $1 AND check_id = $2 AND sem_informacao', [
      obraId,
      checkId,
    ]).catch((erro) => (erro.code === '42703' ? null : Promise.reject(erro)))
    if (r.rowCount > 0) {
      await avisarEtapasConcluidas(obraId)
      /* a marca do sistema pode ter fechado a etapa: a seguinte, se for a
         da pesquisa, ja dispara (o envio e um por obra, entao nao repete) */
      await verificarEnviosDaObra(obraId)
    }
    return r.rowCount > 0
  } catch (erro) {
    logger.error('envio/check', erro.message)
    return false
  }
}

/* ------------------------------------------------------------
   Quem fica sabendo
   ------------------------------------------------------------ */

async function pessoasDosSetores(chaves) {
  if (!chaves?.length) return []
  const { rows } = await query(
    `SELECT u.id FROM usuario u JOIN cargo c ON c.id = u.cargo_id
      WHERE coalesce(u.ativo, true) AND c.chave = ANY ($1::text[])`,
    [chaves],
  )
  return rows.map((l) => String(l.id))
}

/** "da obra Hospital ABC - LWN-123" ou "do cliente Hospital ABC". */
async function sobreOEnvio(envio) {
  if (envio.obraId) {
    const { obra, cliente } = await descreverObra(envio.obraId)
    return { de: `da obra ${[cliente, obra].filter(Boolean).join(' - ') || `#${envio.obraId}`}`, cliente: cliente ?? envio.clienteNome }
  }
  return { de: `do cliente ${envio.clienteNome}`, cliente: envio.clienteNome }
}

/**
 * O recado da pendencia, para quem resolve: a Excelencia (cadastro) ou o
 * setor do check (o contato por telefone), pelos canais que o setor deles
 * tem em `aviso_envio_cliente`. A chave e do envio: resolvido, ele sai do
 * sino.
 */
async function avisarPendencia(envio, pendencia, contato) {
  try {
    const sobre = await sobreOEnvio(envio)
    const oQue = NOME_DO_TIPO[envio.tipo]
    const telefone = contato ? `${contato.valor}${contato.nome ? ` (falar com ${contato.nome})` : ''}` : ''
    const linkObra = envio.obraId ? `/core/app/obras/${envio.obraId}` : '/core/app/avaliacoes?formularios=1'
    let ids = []
    let titulo = ''
    let corpo = ''
    let url = linkObra

    if (pendencia === 'ligacao' || pendencia === 'contato_manual') {
      ids = await pessoasDosSetores(await setoresDoCheck(envio.obraId ? await checkDaObra(envio.obraId, CHECK_NA_OBRA[envio.tipo]) : null))
      if (ids.length === 0) ids = await pessoasDosSetores([SETOR_EXCELENCIA])
      titulo = pendencia === 'ligacao' ? `Contato por ligação: ${sobre.cliente}` : `Contato manual: ${sobre.cliente}`
      corpo =
        (pendencia === 'ligacao'
          ? `O meio de contato de ${sobre.cliente} é por ligação: ${telefone}. `
          : `O contato de ${sobre.cliente} está marcado como manual no cadastro: ${MEIO[contato?.meio] ?? ''} ${telefone}. `) +
        (envio.tipo === 'apresentacao'
          ? `Entre em contato e marque o check "Contato com o cliente" ${sobre.de}.`
          : `Envie o link da pesquisa manualmente (check "Pesquisa de satisfação" ${sobre.de}).`)
    } else {
      ids = await pessoasDosSetores([SETOR_EXCELENCIA])
      url = envio.clienteId ? '/core/app/clientes' : linkObra
      if (pendencia === 'sem_nome') {
        titulo = `Falta o nome do contato de ${sobre.cliente}`
        corpo = `Não foi possível enviar ${oQue} ${sobre.de}: o contato do cliente está sem nome. Informe um nome no contato (Clientes) para o envio das mensagens automáticas.`
      } else if (pendencia === 'sem_contato') {
        titulo = `Cadastre o contato de ${sobre.cliente}`
        corpo = `Não foi possível enviar ${oQue} ${sobre.de}: o cliente não tem contato cadastrado (Clientes > editar > Contato).`
      } else if (pendencia === 'canal_desligado') {
        titulo = `Mensagem automática não enviada: ${sobre.cliente}`
        corpo = `${oQue[0].toUpperCase()}${oQue.slice(1)} ${sobre.de} ficou pendente: o WhatsApp ainda não está conectado ao site e o cliente não tem e-mail automático. O envio sai pelo "Enviar agora" em Avaliações > Formulários.`
        url = '/core/app/avaliacoes?formularios=1'
      } else if (pendencia === 'falhou') {
        titulo = `Não foi possível enviar: ${sobre.cliente}`
        corpo = `Não foi possível enviar ${oQue} ${sobre.de} (${envio.erro ?? 'erro no envio'}). Tente de novo em Avaliações > Formulários.`
        url = '/core/app/avaliacoes?formularios=1'
      }
    }
    if (!titulo || ids.length === 0) return
    await avisarPessoas('aviso_envio_cliente', ids, {
      sino: { tipo: 'envio_cliente', chave: `envio:${envio.id}`, titulo, corpo, url, detalhes: { envioId: envio.id } },
      mensagem: { titulo, linhas: [corpo], link: linkDoSite(url), rotuloLink: 'Abrir' },
    })
  } catch (erro) {
    logger.error('envio/aviso', erro.message)
  }
}

/* ------------------------------------------------------------
   Mandar
   ------------------------------------------------------------ */

async function gravar(id, campos) {
  const chaves = Object.keys(campos)
  const sets = chaves.map((c, i) => `${c} = $${i + 2}`).join(', ')
  await query(`UPDATE envio_cliente SET ${sets} WHERE id = $1`, [id, ...chaves.map((c) => campos[c])])
}

/**
 * Manda o envio. Com `contatoId`, por aquele contato (a escolha no
 * pop-up); sem, pelo contato que `escolherContato` achar. `automatico`:
 * o disparo da obra — a pendencia vira aviso para quem resolve.
 *
 * Devolve { ok, envio, pendencia?, motivo? }.
 */
export async function despachar(envioId, { contatoId = null, quem = null, automatico = false } = {}) {
  let envio = await lerEnvio(envioId)
  if (!envio) return { ok: false, motivo: 'Envio não encontrado.' }
  if (envio.respondidoEm) return { ok: false, envio, motivo: 'O cliente já respondeu este formulário.' }

  const contatos = await contatosDoCliente(envio.clienteId)
  let contato
  if (contatoId) {
    contato = contatos.find((k) => k.id === String(contatoId))
    const porque = contatoNaoServe(contato)
    if (porque) return { ok: false, envio, motivo: porque }
  } else {
    const escolha = escolherContato(contatos)
    if (escolha.pendencia) {
      await gravar(envio.id, {
        situacao: 'pendente',
        pendencia: escolha.pendencia,
        meio: escolha.contato?.meio ?? null,
        destino: escolha.contato?.valor ?? null,
        contato_nome: escolha.contato?.nome || null,
      })
      envio = await lerEnvio(envio.id)
      if (automatico) await avisarPendencia(envio, escolha.pendencia, escolha.contato)
      return { ok: false, envio, pendencia: escolha.pendencia }
    }
    contato = escolha.contato
  }

  const texto =
    envio.tipo === 'apresentacao'
      ? textoApresentacao(contato.nome, contato.meio)
      : textoFormulario(envio.tipo, contato.nome, envio.link, envio.formularioTitulo)
  const saida =
    contato.meio === 'whatsapp'
      ? await mandarWhatsApp({ numero: contato.valor, texto })
      : await enviarAoCliente({ para: contato.valor, assunto: assuntoDe(envio), texto, link: envio.link })

  if (!saida.ok) {
    await gravar(envio.id, {
      situacao: 'falhou',
      pendencia: null,
      meio: contato.meio,
      destino: contato.valor,
      contato_nome: contato.nome || null,
      erro: String(saida.motivo ?? 'erro no envio').slice(0, 500),
    })
    envio = await lerEnvio(envio.id)
    if (automatico) await avisarPendencia(envio, 'falhou', contato)
    return { ok: false, envio, motivo: saida.motivo }
  }

  await gravar(envio.id, {
    situacao: 'enviado',
    pendencia: null,
    erro: null,
    meio: contato.meio,
    destino: contato.valor,
    contato_nome: contato.nome || null,
    enviado_em: new Date(),
    enviado_por: quem,
  })
  await concluir(`envio:${envio.id}`)
  await marcarCheckDoEnvio(envio.obraId, envio.tipo)
  if (quem) {
    await registrarAtividade(quem, {
      acao: 'cliente.mensagem_enviada',
      categoria: 'cliente',
      entidade: envio.obraId ? ['obra', envio.obraId] : ['cliente', envio.clienteId],
      descricao: `${envio.tipo === 'apresentacao' ? 'Contato com o cliente' : 'Formulário'} enviado por ${MEIO[contato.meio]}`,
      detalhes: { cliente: envio.clienteNome, para: contato.nome || contato.valor },
    })
  }
  return { ok: true, envio: await lerEnvio(envio.id) }
}

/**
 * "Nós mesmos entraremos em contato": o link fica com a equipe. No
 * formulario da obra o check marca (amarelo, ate o cliente responder);
 * na apresentacao, o check tambem (o contato foi feito por fora).
 */
export async function marcarManual(envioId, quem) {
  const envio = await lerEnvio(envioId)
  if (!envio) return null
  await gravar(envio.id, { situacao: 'manual', pendencia: null, erro: null, enviado_em: new Date(), enviado_por: quem })
  await concluir(`envio:${envio.id}`)
  await marcarCheckDoEnvio(envio.obraId, envio.tipo)
  return lerEnvio(envio.id)
}

/* ------------------------------------------------------------
   A obra que entra na 2a e na 5a etapa
   ------------------------------------------------------------ */

/**
 * Depois de qualquer check marcado (membrosObra.depoisDeMarcar, e o que o
 * proprio sistema marca) e na obra nova (`criada`): a etapa do "Contato
 * com o cliente" (ou da "Pesquisa de satisfacao") que ESTA ABERTA — todas
 * as anteriores fechadas, o check dela ainda nao feito — dispara o envio
 * sozinho, uma vez por obra, sem depender de quem marcou nem da permissao
 * dele. So fica com a equipe o cliente sem contato que sirva (sem contato,
 * so ligacao, sem nome...): ai a Excelencia e avisada. Na obra de
 * EMERGENCIA as etapas nascem abertas: o contato sai ja na criacao. A
 * etapa aberta antes de AUTOMATICO_DESDE nao dispara.
 */
export async function verificarEnviosDaObra(obraId, { criada = false } = {}) {
  try {
    const etapas = await roteiroDaObra(obraId)
    if (etapas.length === 0) return
    const { rows } = await query('SELECT tipo, cliente_id FROM obra WHERE id = $1 AND concluida_em IS NULL', [obraId])
    const obra = rows[0]
    if (!obra) return

    for (const [tipo, tipoCheck] of Object.entries(CHECK_DO_TIPO)) {
      const indice = etapas.findIndex((e) => e.cards.some((c) => c.checks.some((k) => k.tipo === tipoCheck)))
      if (indice < 0) continue
      const check = etapas[indice].cards.flatMap((c) => c.checks).find((k) => k.tipo === tipoCheck)
      if (check.feitoEm) continue

      const antes = etapas.slice(0, indice).filter((e) => e.contados.length > 0)
      const abertaNaCriacao = criada && tipo === 'apresentacao' && obra.tipo === 'emergencia'
      if (!abertaNaCriacao) {
        if (!antes.every((e) => e.completa)) continue
        /* a etapa e a primeira: abre com a obra — so na criacao */
        if (antes.length === 0 && !criada) continue
        /* quando ela abriu: o ultimo check das anteriores. Antes de o envio
           ser automatico, fica com a equipe */
        if (antes.length > 0) {
          const abriu = Math.max(...antes.flatMap((e) => e.contados.map((k) => k.feitoEm ?? 0)))
          if (abriu < AUTOMATICO_DESDE) continue
        }
      }

      const { envio, novo } = await criarEnvio({ tipo, clienteId: obra.cliente_id, obraId, origem: 'automatico' })
      if (!novo || !envio) continue
      await despachar(envio.id, { automatico: true })
    }
  } catch (erro) {
    if (erro.code === '42P01' || erro.code === '42703') return
    logger.error('envio/obra', erro.message)
  }
}

/* ------------------------------------------------------------
   As respostas de um formulario montado no site
   ------------------------------------------------------------ */

/**
 * { envios, respostas, enviados, respondidos } de um formulario do cliente,
 * na forma das respostas da equipe (respostasDoFormulario), para a mesma
 * tela ler as duas: quem responde e a empresa. Sem `comRespostas` (quem nao
 * tem ver_respostas_cliente) as respostas nao saem.
 */
export async function respostasDoCliente(formularioId, { comRespostas }) {
  const envios = await lerEnvios({ formularioId }, 5000)
  const obraDe = (e) => (e.obraId ? [e.clienteNome, e.obraProposta].filter(Boolean).join(' - ') : null)
  return {
    enviados: envios.length,
    respondidos: envios.filter((e) => e.respondidoEm).length,
    semAcesso: !comRespostas,
    envios: envios.map((e) => ({
      id: e.id,
      nome: e.clienteNome,
      para: e.situacao === 'manual' ? 'com a equipe' : e.contatoNome ? `para ${e.contatoNome}` : null,
      obra: obraDe(e),
      meios: e.enviadoEm && e.situacao !== 'manual' && e.meio ? [e.meio] : [],
      falhou: e.situacao === 'falhou',
      criadoEm: e.criadoEm,
      enviadoEm: e.enviadoEm,
      abertoEm: e.abertoEm,
      respondidoEm: e.respondidoEm,
      link: e.respondidoEm ? null : e.link,
    })),
    respostas: !comRespostas
      ? []
      : envios
          .filter((e) => e.respondidoEm)
          .sort((a, b) => new Date(a.respondidoEm) - new Date(b.respondidoEm))
          .map((e) => ({
            id: e.id,
            nome: e.clienteNome,
            email: e.meio === 'email' ? e.destino : null,
            setor: e.contatoNome,
            obra: obraDe(e),
            iniciadoEm: e.abertoEm,
            respondidoEm: e.respondidoEm,
            respostas: e.respostas ?? [],
          })),
  }
}

/* ------------------------------------------------------------
   Os pendentes do cliente (o pop-up depois de pôr o nome)
   ------------------------------------------------------------ */

/**
 * Os envios do cliente (e das unidades dele) que esperam o cadastro —
 * sem contato, sem nome ou com o canal desligado — e se o cadastro de
 * agora ja resolve cada um (`podeEnviar`).
 */
export async function pendentesDoCliente(clienteId) {
  const { rows } = await query(
    `SELECT ${CAMPOS} ${DE}
      WHERE e.situacao = 'pendente'
        AND e.pendencia IN ('sem_nome', 'sem_contato', 'canal_desligado')
        AND (e.cliente_id = $1 OR c.matriz_id = $1)
      ORDER BY e.criado_em`,
    [clienteId],
  )
  const lista = []
  for (const l of rows) {
    const envio = paraEnvio(l)
    const escolha = escolherContato(await contatosDoCliente(envio.clienteId))
    lista.push({ ...envio, podeEnviar: !escolha.pendencia, para: escolha.contato ?? null })
  }
  return lista
}
