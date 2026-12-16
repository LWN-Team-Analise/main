/* ============================================================
   OS FORMULARIOS AO CLIENTE E O CONTATO DO CLIENTE (atualizacao 67)

   So importa o formularioEquipe.js, que nao importa nada, de proposito: a
   pagina publica do formulario (src/pesquisa), a tela de Avaliacoes e o
   servidor (server/routes/pesquisa.js confere a resposta com
   `lerResposta`) usam o MESMO arquivo — a pergunta que a tela mostra e a
   que a API aceita nao tem como sair diferentes.
   ============================================================ */

import { respostaEmTexto } from './formularioEquipe.js'

/** O meio do contato do cliente (cliente_contato.meio). Ligacao nunca e automatica. */
export const MEIOS_DE_CONTATO = [
  { id: 'whatsapp', rotulo: 'WhatsApp', campo: 'WhatsApp', exemplo: '(11) 91234-5678' },
  { id: 'email', rotulo: 'E-mail', campo: 'E-mail', exemplo: 'nome@empresa.com.br' },
  { id: 'ligacao', rotulo: 'Ligação', campo: 'Telefone', exemplo: '(11) 3456-7890' },
]
export const MEIO_DE_CONTATO = Object.fromEntries(MEIOS_DE_CONTATO.map((m) => [m.id, m]))

const soDigitos = (valor) => String(valor ?? '').replace(/\D/g, '')
const emailCerto = (valor) => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(String(valor ?? '').trim())

/**
 * O contato como o banco guarda, ja conferido: { contato } ou { erro }.
 * O telefone fica com a mascara que a pessoa escreveu (so os digitos
 * sao conferidos); o e-mail, em minusculas.
 */
export function lerContato(bruto) {
  const meio = MEIO_DE_CONTATO[bruto?.meio] ? bruto.meio : null
  if (!meio) return { erro: 'Escolha o meio do contato: WhatsApp, e-mail ou ligação.' }
  const nome = String(bruto?.nome ?? '').trim().slice(0, 120)
  let valor = String(bruto?.valor ?? '').trim()
  if (meio === 'email') {
    valor = valor.toLowerCase()
    if (!emailCerto(valor)) return { erro: 'O e-mail do contato não parece certo.' }
  } else {
    const digitos = soDigitos(valor)
    if (digitos.length < 10 || digitos.length > 15) {
      return { erro: `${meio === 'whatsapp' ? 'O WhatsApp' : 'O telefone'} do contato precisa do DDD e do número.` }
    }
  }
  return {
    contato: {
      id: /^\d{1,15}$/.test(String(bruto?.id ?? '')) ? String(bruto.id) : null,
      meio,
      nome,
      valor: valor.slice(0, 200),
      automatico: meio !== 'ligacao' && bruto?.automatico !== false,
    },
  }
}

/* ------------------------------------------------------------
   Os formularios
   ------------------------------------------------------------ */

export const COMO_CONHECEU = ['Indicação', 'WebSite', 'Instagram', 'Youtube', 'Linkedin', 'Spotify', 'Google']

export const SETORES_DA_LWN = [
  'Diretoria',
  'Departamento da Excelência e do Cliente',
  'Administrativo',
  'Setor Comercial',
  'Time de Marketing',
  'Equipe Técnica - HVAC',
  'Equipe Técnica - Gases Industriais',
  'Time da Qualidade',
]

export const CONTATOS_PREFERIDOS = [
  { id: 'email', rotulo: 'E-mail' },
  { id: 'telefone', rotulo: 'Telefone' },
  { id: 'whatsapp', rotulo: 'WhatsApp' },
]

/** O cabecalho de cada formulario e a escala das notas. */
export const FORMULARIOS = {
  experiencia: {
    nome: 'Compartilhe sua experiência',
    titulo: 'Compartilhe sua experiência conosco',
    subtitulo: 'Você é muito importante para nós',
  },
  satisfacao: {
    nome: 'Avalie sua experiência',
    titulo: 'Avalie sua experiência com a LWN Team Análise',
    subtitulo: 'Ajude-nos a evoluir, essa pesquisa é rápida para melhoria dos nossos serviços.',
  },
}

/**
 * A etapa em que a obra se avalia: a 5a (a ultima, num roteiro mais curto).
 * E nela que o cliente recebe o formulario da obra.
 */
export const ETAPA_DA_AVALIACAO = 5

/** O nome de cada envio na tela (envio_cliente.tipo). */
export const NOME_DO_ENVIO = {
  apresentacao: 'Contato com o cliente',
  experiencia: 'Compartilhe sua experiência',
  satisfacao: 'Avalie sua experiência (obra)',
}

/** O nome de um envio: o do montado no site (tipo 'formulario') e o titulo dele. */
export const nomeDoEnvio = (envio) => envio.formularioTitulo ?? NOME_DO_ENVIO[envio.tipo]

/** De 0 a 10 (a recomendacao) e de 1 a 10 (as notas da obra). */
export const escala = (de, ate) => Array.from({ length: ate - de + 1 }, (_, i) => de + i)

const TEXTO_CURTO = 120
const TEXTO_LONGO = 2000

const curto = (valor) => String(valor ?? '').trim().slice(0, TEXTO_CURTO)
const longo = (valor) => String(valor ?? '').trim().slice(0, TEXTO_LONGO)
const notaEntre = (valor, de, ate) => {
  const n = Number(valor)
  return Number.isInteger(n) && n >= de && n <= ate ? n : null
}
const simNao = (valor) => (typeof valor === 'boolean' ? valor : null)

/**
 * A resposta do cliente, conferida: { respostas, nota } ou { erro, campo }.
 * `nota` e a nota principal (a recomendacao de 0 a 10, ou o nivel de
 * satisfacao de 1 a 10) — a que a lista de Avaliacoes mostra.
 */
export function lerResposta(tipo, corpo) {
  const c = corpo ?? {}
  if (tipo === 'experiencia') {
    const conheceu = COMO_CONHECEU.includes(c.conheceu) ? c.conheceu : null
    if (!conheceu) return { erro: 'Conte como você conheceu a nossa empresa.', campo: 'conheceu' }
    const recomendacao = notaEntre(c.recomendacao, 0, 10)
    if (recomendacao === null) return { erro: 'Escolha uma nota de 0 a 10.', campo: 'recomendacao' }
    return {
      respostas: { nome: curto(c.nome), conheceu, recomendacao, motivo: longo(c.motivo) },
      nota: recomendacao,
    }
  }
  if (tipo === 'satisfacao') {
    const setores = (Array.isArray(c.setores) ? c.setores : []).filter((s) => SETORES_DA_LWN.includes(s))
    if (setores.length === 0) return { erro: 'Marque ao menos um setor com que você falou.', campo: 'setores' }
    const preferido = CONTATOS_PREFERIDOS.some((p) => p.id === c.contatoPreferido) ? c.contatoPreferido : null
    if (!preferido) return { erro: 'Escolha o seu contato preferido.', campo: 'contatoPreferido' }
    const contatoNome = curto(c.contatoNome)
    if (!contatoNome) return { erro: 'Informe um nome para o contato.', campo: 'contatoNome' }
    const contatoValor = curto(c.contatoValor)
    if (preferido === 'email' ? !emailCerto(contatoValor) : soDigitos(contatoValor).length < 10) {
      return {
        erro: preferido === 'email' ? 'O e-mail não parece certo.' : 'Informe o número com o DDD.',
        campo: 'contatoValor',
      }
    }
    const conhecimento = notaEntre(c.conhecimento, 1, 10)
    if (conhecimento === null) return { erro: 'Avalie o conhecimento técnico da equipe.', campo: 'conhecimento' }
    const expectativa = simNao(c.expectativa)
    if (expectativa === null) return { erro: 'Responda se a sua expectativa foi atendida.', campo: 'expectativa' }
    const satisfacao = notaEntre(c.satisfacao, 1, 10)
    if (satisfacao === null) return { erro: 'Escolha o seu nível de satisfação.', campo: 'satisfacao' }
    const prazos = simNao(c.prazos)
    if (prazos === null) return { erro: 'Responda se os prazos foram atendidos.', campo: 'prazos' }
    return {
      respostas: {
        nome: curto(c.nome),
        setores,
        contatoPreferido: preferido,
        contatoNome,
        contatoValor: preferido === 'email' ? contatoValor.toLowerCase() : contatoValor,
        conhecimento,
        expectativa,
        satisfacao,
        prazos,
        melhorar: longo(c.melhorar),
        destaque: longo(c.destaque),
      },
      nota: satisfacao,
    }
  }
  return { erro: 'Formulário desconhecido.' }
}

const simOuNao = (v) => (v === true ? 'Sim' : v === false ? 'Não' : '—')

/** A resposta gravada como pergunta/resposta, na ordem do formulario (a leitura em Avaliacoes). */
export function perguntasERespostas(tipo, r) {
  if (!r) return []
  /* a de um formulario montado no site ja traz o texto de cada pergunta */
  if (tipo === 'formulario') return r.map((x) => [x.titulo, respostaEmTexto(x)])
  if (tipo === 'experiencia') {
    return [
      ['1. Nome', r.nome || 'Preferiu não dizer'],
      ['2. Através de qual forma você conheceu nossa empresa?', r.conheceu],
      ['3. De 0 a 10, qual a probabilidade de recomendar a LWN Team Análise?', String(r.recomendacao ?? '—')],
      ['4. O motivo da nota', r.motivo || '—'],
    ]
  }
  const preferido = CONTATOS_PREFERIDOS.find((p) => p.id === r.contatoPreferido)?.rotulo ?? '—'
  return [
    ['1. Nome', r.nome || 'Preferiu não dizer'],
    ['2. Setores com que entrou em contato', (r.setores ?? []).join(', ') || '—'],
    ['3. Contato preferido', `${preferido}: ${r.contatoNome ?? ''} — ${r.contatoValor ?? ''}`],
    ['4. Conhecimento técnico da equipe (1 a 10)', String(r.conhecimento ?? '—')],
    ['5. Sua expectativa foi atendida?', simOuNao(r.expectativa)],
    ['6. Nível de satisfação (1 a 10)', String(r.satisfacao ?? '—')],
    ['7. Os prazos foram atendidos?', simOuNao(r.prazos)],
    ['8. O que podemos fazer para melhorar?', r.melhorar || '—'],
    ['9. Aspecto do atendimento a destacar', r.destaque || '—'],
  ]
}

/* ------------------------------------------------------------
   A situacao do envio, para a tela
   ------------------------------------------------------------ */

/** Por que o envio esta pendente (envio_cliente.pendencia). */
export const PENDENCIA = {
  escolher: 'Link gerado: escolha como enviar',
  sem_contato: 'O cliente não tem contato cadastrado',
  sem_nome: 'O contato do cliente está sem nome',
  ligacao: 'Contato por ligação: a equipe liga',
  contato_manual: 'Contato marcado como manual no cadastro',
  canal_desligado: 'WhatsApp ainda não conectado',
}

/**
 * A cor e o rotulo do envio: verde (respondido), amarelo (enviado,
 * esperando a resposta), cinza (pendente) ou vermelho (falhou).
 */
export function estadoDoEnvio(envio) {
  if (!envio) return { cor: 'nenhum', rotulo: 'Não enviado' }
  if (envio.respondidoEm) return { cor: 'verde', rotulo: 'Respondido' }
  if (envio.situacao === 'falhou') return { cor: 'vermelho', rotulo: 'Falhou' }
  if (envio.situacao === 'enviado' || envio.situacao === 'manual') {
    if (envio.tipo === 'apresentacao') return { cor: 'verde', rotulo: envio.situacao === 'manual' ? 'Feito pela equipe' : 'Enviado' }
    return { cor: 'amarelo', rotulo: envio.situacao === 'manual' ? 'Com a equipe: aguardando resposta' : 'Enviado: aguardando resposta' }
  }
  return { cor: 'cinza', rotulo: PENDENCIA[envio.pendencia] ?? 'Pendente' }
}
