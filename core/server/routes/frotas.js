import { Router } from 'express'
import { emTransacao, query } from '../db.js'
import { exige, exigeSessao, idsComPermissaoEspecifica, meuCargo, tratar } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { depoisDeMarcar } from '../membrosObra.js'
import { informacaoChegou } from '../semInformacao.js'
import { logger } from '../logger.js'
import { linkDoSite, mandarNoTeams } from '../teams.js'
import { avisarSetores, dataBr, nomeDe } from '../avisosSetor.js'
import { nomeDaPastaDaObra, sharepointConfigurado, baixarDoLink } from '../sharepoint.js'
import { apagarRegistroDoSharePoint, guardarRegistroNoSharePoint } from '../frotaSharePoint.js'
/* as perguntas, as posicoes das fotos e os limites sao os MESMOS da
   tela: um arquivo so, sem React dentro, importado pelos dois lados */
import {
  CHAVES_CHECKLIST,
  CHAVES_POSICAO,
  COMBUSTIVEL_MINIMO,
  FOTO_BYTES_MAXIMOS,
  KM_MAXIMO,
  NOME_VEICULO_MAXIMO,
  OBSERVACAO_MAXIMA,
  POSTO_MAXIMO,
  TIPOS,
  alertasDe,
  kmLegivel,
  lerCombustivel,
  lerHora,
  lerKm,
  lerSimNao,
  rotuloDoCombustivel,
  situacaoDaTroca,
  trocaCruzada,
} from '../../src/domain/frotas.js'
import { AREA, HORARIOS, finaisDoDia, finalDaPlaca } from '../../src/domain/rodizio.js'
import { CORREDORES, MUNICIPIOS_RMSP, REGIOES, nivelPelaVelocidade } from '../../src/domain/transito.js'

/* ============================================================
   FROTAS — /api/frotas

     GET   /veiculos               os veiculos, cada um com o ultimo
                                   registro (em uso ou na garagem)
     POST  /veiculos               cadastra um veiculo
     PUT   /veiculos/:id           edita (e corrige o KM atual)
     PATCH /veiculos/:id/ativo     desativa / reativa
     POST  /saidas                 registra uma saida (ou a troca de
                                   condutor, se o carro ja estava fora)
     POST  /devolucoes             registra uma devolucao
     GET   /registros              as saidas e devolucoes, da mais nova
                                   para a mais antiga, em paginas
     GET   /registros/:id/fotos    as cinco fotos de um registro (os de
                                   antes do SharePoint, ainda no banco)
     GET   /registros/:id/pdf      o PDF do registro (fotos e formulario),
                                   baixado do SharePoint pelo aplicativo
     GET   /fotos/sharepoint       quantos registros ainda tem foto no banco
     POST  /fotos/sharepoint       leva essas fotos para o SharePoint, em
                                   PDF (so acesso total; ~40 s por vez)
     DELETE /registros/:id         apaga uma saida, troca ou devolucao

   Quem pode o que — conferido AQUI, a cada chamada:

     ver_frotas       qualquer rota daqui. Com ela a pessoa ve todos os
                      veiculos e todos os registros: a aba existe para
                      dar rastreabilidade, e rastro escondido nao serve.
     registrar_frota  dar saida e devolucao.
     editar_veiculos  cadastrar, editar e desativar veiculo.
     excluir_registro_frota
                      apagar um registro (Saidas e devolucoes).

   As duas de baixo dependem de ver_frotas (src/domain/permissoes.js).

   As regras do registro, que a tela tambem confere mas que valem
   mesmo e aqui (dentro de uma transacao com o veiculo travado, para
   duas saidas ao mesmo tempo nao passarem as duas):

     - o KM nunca e menor que o ultimo do veiculo (veiculo.km_atual);
     - a data e a hora nunca sao anteriores ao ultimo registro dele, e
       a data nunca e futura;
     - so devolve o carro que esta em uso;
     - todos os campos sao obrigatorios, inclusive as cinco fotos.
   ============================================================ */

const router = Router()

const VER = 'ver_frotas'
const REGISTRAR = 'registrar_frota'
const EDITAR = 'editar_veiculos'
const EXCLUIR = 'excluir_registro_frota'
/* conceder o carro reservado: liberar a retirada na vespera (atualizacao 54) */
const CONCEDER = 'conceder_carro'

const texto = (valor) => String(valor ?? '').trim()

/** Tabela que ainda nao existe vira recado com o arquivo certo, nao 500. */
function falhou(erro, res, onde) {
  if (erro.code === '42P01' || erro.code === '42703') {
    return res.status(503).json({
      erro:
        'O banco ainda não tem as tabelas de Frotas. Rode db/atualizacao-22.sql.txt ' +
        '(ou: npm run db:atualizar) e suba a API de novo.',
    })
  }
  if (erro.code === '23505' && /placa/.test(erro.constraint ?? '')) {
    return res.status(409).json({ erro: 'Já existe um veículo com esta placa.', campo: 'placa' })
  }
  if (erro.code === '23505' && /nome/.test(erro.constraint ?? '')) {
    return res.status(409).json({ erro: 'Já existe um veículo com este nome.', campo: 'nome' })
  }
  return tratar(erro, res, onde)
}

/** Recusa com o campo que causou, para a tela acender o campo certo. */
class Recusa extends Error {
  constructor(campo, mensagem, status = 400) {
    super(mensagem)
    this.campo = campo
    this.status = status
  }
}

/* ------------------------------------------------------------
   Datas — "hoje" e o do Brasil, nao o do servidor (na Vercel o
   relogio e UTC, e as 21h de Sao Paulo ja seriam amanha).
   ------------------------------------------------------------ */

const FUSO = 'America/Sao_Paulo'

function hojeNoBrasil() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(),
  )
}

function dataValida(valor) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false
  const [ano, mes, dia] = valor.split('-').map(Number)
  const d = new Date(Date.UTC(ano, mes - 1, dia))
  return ano >= 2000 && d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia
}

const dataBR = (iso) => (iso ? iso.split('-').reverse().join('/') : '')

/* ------------------------------------------------------------
   A ordem dos registros de um veiculo

   Data, hora e, de desempate, o id. Os registros da planilha antiga
   as vezes vieram sem hora (a pessoa digitou "Na"): para eles vale a
   hora em que a resposta foi enviada.
   ------------------------------------------------------------ */

const MOMENTO = `(r.data + coalesce(r.hora, (r.criado_em AT TIME ZONE '${FUSO}')::time))`
const ORDEM_DESC = `${MOMENTO} DESC, r.id DESC`
const ORDEM_ASC = `${MOMENTO} ASC, r.id ASC`

/* ------------------------------------------------------------
   Formato de saida
   ------------------------------------------------------------ */

function paraVeiculo(l) {
  const temUltimo = Boolean(l.ult_tipo)
  return {
    id: String(l.id),
    nome: l.nome,
    marca: l.marca ?? '',
    modelo: l.modelo ?? '',
    placa: l.placa ?? '',
    ano: l.ano ?? null,
    cor: l.cor ?? '',
    kmAtual: l.km_atual ?? null,
    observacao: l.observacao ?? '',
    ativo: l.ativo,
    registros: Number(l.registros ?? 0),
    emUso: temUltimo && l.ult_tipo !== 'devolucao',
    ultimo: temUltimo
      ? {
          tipo: l.ult_tipo,
          condutorId: l.ult_condutor_id ? String(l.ult_condutor_id) : null,
          condutorNome: l.ult_condutor_nome,
          data: l.ult_data,
          hora: l.ult_hora,
          destino: l.ult_destino ?? '',
          km: l.ult_km ?? null,
        }
      : null,
    ultimaDevolucao: paraUltimaDevolucao(l.ult_devolucao),
    /* a proxima troca marcada na manutencao (atualizacao 68): o KM, o que
       foi feito e quando; a tela compara com o kmAtual */
    proximaTroca: l.proxima_troca?.km
      ? { km: Number(l.proxima_troca.km), descricao: l.proxima_troca.descricao ?? '', data: l.proxima_troca.data ?? null }
      : null,
  }
}

/**
 * Como o carro voltou da ultima vez: quem devolveu, quando, o tanque e as
 * respostas. A saida mostra isso antes de registrar. Null = o carro
 * nunca foi devolvido. Vem como JSON (`to_jsonb`): data e 'AAAA-MM-DD'.
 */
function paraUltimaDevolucao(d) {
  if (!d) return null
  return {
    condutorNome: d.condutor_nome,
    data: d.data,
    hora: d.hora ? String(d.hora).slice(0, 5) : null,
    km: d.km ?? null,
    combustivel: d.combustivel ?? null,
    posto: d.posto ?? '',
    observacao: d.observacao ?? '',
    checklist: {
      pneus: d.pneus,
      oleo: d.oleo,
      agua: d.agua,
      abastecido: d.abastecido,
      semParar: d.sem_parar,
      limpoInterno: d.limpo_interno,
      limpoExterno: d.limpo_externo,
      farois: d.farois,
    },
  }
}

function paraRegistro(l) {
  const devolucao = l.tipo === 'devolucao'
  const daPlanilha = l.planilha_id !== null && l.planilha_id !== undefined
  /* a saida (e a troca) responde as mesmas perguntas desde a atualizacao
     39; a de antes nao tem resposta nenhuma, e fica sem checklist */
  const respondeu = [l.pneus, l.oleo, l.agua, l.abastecido, l.sem_parar, l.limpo_interno, l.limpo_externo, l.farois]
    .some((v) => v !== null && v !== undefined)
  const checklist = devolucao || respondeu
    ? {
        pneus: l.pneus,
        oleo: l.oleo,
        agua: l.agua,
        abastecido: l.abastecido,
        semParar: l.sem_parar,
        limpoInterno: l.limpo_interno,
        limpoExterno: l.limpo_externo,
        farois: l.farois,
      }
    : null
  /* o quanto o carro andou: do registro anterior dele ate esta devolucao */
  const kmRodados =
    devolucao && l.km !== null && l.km_anterior !== null && l.km >= l.km_anterior ? l.km - l.km_anterior : null
  const registro = {
    id: String(l.id),
    veiculoId: String(l.veiculo_id),
    veiculoNome: l.veiculo_nome,
    tipo: l.tipo,
    usuarioNome: l.usuario_nome ?? '',
    condutorId: l.condutor_id ? String(l.condutor_id) : null,
    condutorNome: l.condutor_nome,
    km: l.km ?? null,
    kmRodados,
    data: l.data,
    hora: l.hora_texto ?? null,
    obraId: l.obra_id ? String(l.obra_id) : null,
    destino: l.destino ?? '',
    observacao: l.observacao ?? '',
    checklist,
    posto: l.posto ?? '',
    /* o nivel do tanque na devolucao, em % (atualizacao 39) */
    combustivel: l.combustivel ?? null,
    fotos: Number(l.fotos ?? 0),
    /* da planilha antiga: as fotos do Forms. Dos novos, os links sao os do
       PDF no SharePoint (frotaSharePoint.js) — a tela abre por /pdf */
    fotosExternas: daPlanilha ? l.fotos_externas ?? [] : [],
    pdf: !daPlanilha && (l.fotos_externas ?? []).length > 0,
    daPlanilha,
    criadoEm: l.criado_em,
  }
  registro.alertas = alertasDe(registro)
  return registro
}

/* ------------------------------------------------------------
   Os veiculos
   ------------------------------------------------------------ */

/* a proxima troca do carro: a da manutencao mais recente que tem o
   "Proximo km de troca" (atualizacao 68). Pelo to_jsonb para o banco sem
   a coluna ainda (ai nenhum carro tem troca marcada) */
const PROXIMA_TROCA_SQL = (veiculo) => `
  SELECT jsonb_build_object('km', (to_jsonb(m) ->> 'proximo_km')::int, 'descricao', m.descricao,
                            'data', to_char(m.data, 'YYYY-MM-DD'))
    FROM veiculo_manutencao m
   WHERE m.veiculo_id = ${veiculo} AND to_jsonb(m) ->> 'proximo_km' IS NOT NULL
   ORDER BY m.data DESC, m.id DESC
   LIMIT 1`

const CONSULTA_VEICULOS = `
  SELECT v.*,
         u.tipo AS ult_tipo, u.condutor_id AS ult_condutor_id, u.condutor_nome AS ult_condutor_nome,
         u.data AS ult_data, to_char(u.hora, 'HH24:MI') AS ult_hora, u.destino AS ult_destino, u.km AS ult_km,
         to_jsonb(d) AS ult_devolucao,
         (SELECT count(*) FROM veiculo_registro x WHERE x.veiculo_id = v.id) AS registros,
         (${PROXIMA_TROCA_SQL('v.id')}) AS proxima_troca
    FROM veiculo v
    LEFT JOIN LATERAL (
      SELECT r.* FROM veiculo_registro r
       WHERE r.veiculo_id = v.id
       ORDER BY ${ORDEM_DESC}
       LIMIT 1
    ) u ON true
    LEFT JOIN LATERAL (
      SELECT r.* FROM veiculo_registro r
       WHERE r.veiculo_id = v.id AND r.tipo = 'devolucao'
       ORDER BY ${ORDEM_DESC}
       LIMIT 1
    ) d ON true
`

router.get('/veiculos', exigeSessao, exige(VER), async (_req, res) => {
  try {
    const [{ rows }, reservas] = await Promise.all([
      query(`${CONSULTA_VEICULOS} ORDER BY v.ativo DESC, lower(v.nome)`),
      /* as reservas de obra que ainda nao retiraram o carro, com o periodo
         de cada uma (o mesmo carro pode ter mais de uma, em semanas
         diferentes). Sem a tabela, nenhum carro esta reservado */
      reservasAbertas(),
    ])
    const hoje = hojeNoBrasil()
    const reservasDo = new Map()
    for (const r of reservas) {
      /* periodo que ja acabou sem a saida nao prende mais ninguem */
      const ate = r.dias?.at(-1) ?? null
      if (ate && ate < hoje) continue
      const lista = reservasDo.get(String(r.veiculo_id)) ?? []
      lista.push({ obraId: String(r.obra_id), nome: nomeDaReserva(r), de: r.dias?.[0] ?? null, ate })
      reservasDo.set(String(r.veiculo_id), lista)
    }
    for (const lista of reservasDo.values()) lista.sort((a, b) => String(a.de ?? '').localeCompare(String(b.de ?? '')))
    return res.json({
      veiculos: rows.map((l) => {
        const lista = reservasDo.get(String(l.id)) ?? []
        /* reservadoPara = a reserva mais proxima; reservas = todas */
        return { ...paraVeiculo(l), reservadoPara: lista[0] ?? null, reservas: lista }
      }),
    })
  } catch (erro) {
    return falhou(erro, res, 'frotas/veiculos')
  }
})

/** 'abc-1d23' -> 'ABC1D23'. Aceita a placa antiga (ABC1234) e a Mercosul (ABC1D23). */
function lerPlaca(valor) {
  const placa = texto(valor).toUpperCase().replace(/[\s-]/g, '')
  return /^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(placa) ? placa : null
}

/** O corpo do cadastro/edicao de veiculo, conferido. Lanca Recusa. */
function lerVeiculo(corpo) {
  const nome = texto(corpo.nome)
  const marca = texto(corpo.marca)
  const modelo = texto(corpo.modelo)
  const cor = texto(corpo.cor)
  const observacao = texto(corpo.observacao)
  if (!nome) throw new Recusa('nome', 'Dê um nome ao veículo (ex.: Spin 01).')
  if (nome.length > NOME_VEICULO_MAXIMO) throw new Recusa('nome', `O nome tem no máximo ${NOME_VEICULO_MAXIMO} caracteres.`)
  if (!marca) throw new Recusa('marca', 'Informe a marca.')
  if (marca.length > 60) throw new Recusa('marca', 'A marca tem no máximo 60 caracteres.')
  if (!modelo) throw new Recusa('modelo', 'Informe o modelo.')
  if (modelo.length > 60) throw new Recusa('modelo', 'O modelo tem no máximo 60 caracteres.')

  const placa = lerPlaca(corpo.placa)
  if (!placa) throw new Recusa('placa', 'Informe a placa no formato ABC1D23 ou ABC-1234.')

  const ano = Number(texto(corpo.ano))
  const anoMaximo = Number(hojeNoBrasil().slice(0, 4)) + 1
  if (!Number.isInteger(ano) || ano < 1950 || ano > anoMaximo) {
    throw new Recusa('ano', `Informe o ano do veículo (1950 a ${anoMaximo}).`)
  }
  if (!cor) throw new Recusa('cor', 'Informe a cor.')
  if (cor.length > 40) throw new Recusa('cor', 'A cor tem no máximo 40 caracteres.')

  const kmAtual = lerKm(corpo.kmAtual)
  if (kmAtual === null) throw new Recusa('kmAtual', 'Informe o KM atual do veículo, só números.')
  if (observacao.length > OBSERVACAO_MAXIMA) {
    throw new Recusa('observacao', `A observação tem no máximo ${OBSERVACAO_MAXIMA} caracteres.`)
  }
  return { nome, marca, modelo, placa, ano, cor, kmAtual, observacao: observacao || null }
}

async function lerUmVeiculo(id) {
  const { rows } = await query(`${CONSULTA_VEICULOS} WHERE v.id = $1`, [id])
  return rows[0] ? paraVeiculo(rows[0]) : null
}

const idValido = (valor) => /^\d{1,18}$/.test(String(valor ?? ''))

router.post('/veiculos', exigeSessao, exige(EDITAR), async (req, res) => {
  try {
    const v = lerVeiculo(req.body ?? {})
    const { rows } = await query(
      `INSERT INTO veiculo (nome, marca, modelo, placa, ano, cor, km_atual, observacao)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [v.nome, v.marca, v.modelo, v.placa, v.ano, v.cor, v.kmAtual, v.observacao],
    )
    const veiculo = await lerUmVeiculo(rows[0].id)
    await registrarAtividade(req, {
      acao: 'frota.veiculo_criado',
      categoria: 'frota',
      entidade: ['veiculo', rows[0].id],
      descricao: 'Veículo cadastrado',
      detalhes: { veiculo: v.nome, placa: v.placa, km: kmLegivel(v.kmAtual) },
    })
    return res.status(201).json({ veiculo })
  } catch (erro) {
    if (erro instanceof Recusa) return res.status(erro.status).json({ erro: erro.message, campo: erro.campo })
    return falhou(erro, res, 'frotas/veiculos/criar')
  }
})

router.put('/veiculos/:id', exigeSessao, exige(EDITAR), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).json({ erro: 'Veículo não encontrado.' })
  try {
    const v = lerVeiculo(req.body ?? {})
    const { rows: antes } = await query('SELECT nome, km_atual FROM veiculo WHERE id = $1', [req.params.id])
    if (!antes[0]) return res.status(404).json({ erro: 'Veículo não encontrado.' })

    await query(
      `UPDATE veiculo
          SET nome = $2, marca = $3, modelo = $4, placa = $5, ano = $6, cor = $7, km_atual = $8, observacao = $9
        WHERE id = $1`,
      [req.params.id, v.nome, v.marca, v.modelo, v.placa, v.ano, v.cor, v.kmAtual, v.observacao],
    )
    const veiculo = await lerUmVeiculo(req.params.id)
    /* mexer no KM e o que muda o piso da proxima saida: fica no historico
       com o de antes e o de agora */
    const kmMudou = antes[0].km_atual !== v.kmAtual
    await registrarAtividade(req, {
      acao: 'frota.veiculo_editado',
      categoria: 'frota',
      entidade: ['veiculo', req.params.id],
      descricao: kmMudou ? 'KM do veículo corrigido' : 'Veículo editado',
      detalhes: {
        veiculo: v.nome,
        km: kmMudou ? `${kmLegivel(antes[0].km_atual)} → ${kmLegivel(v.kmAtual)}` : undefined,
      },
    })
    if (kmMudou) {
      await avisarTroca({ veiculoId: req.params.id, nome: v.nome, antes: antes[0].km_atual, depois: v.kmAtual })
    }
    return res.json({ veiculo })
  } catch (erro) {
    if (erro instanceof Recusa) return res.status(erro.status).json({ erro: erro.message, campo: erro.campo })
    return falhou(erro, res, 'frotas/veiculos/editar')
  }
})

router.patch('/veiculos/:id/ativo', exigeSessao, exige(EDITAR), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).json({ erro: 'Veículo não encontrado.' })
  const ativo = req.body?.ativo === true
  try {
    const { rows } = await query('UPDATE veiculo SET ativo = $2 WHERE id = $1 RETURNING nome', [req.params.id, ativo])
    if (!rows[0]) return res.status(404).json({ erro: 'Veículo não encontrado.' })
    await registrarAtividade(req, {
      acao: ativo ? 'frota.veiculo_reativado' : 'frota.veiculo_desativado',
      categoria: 'frota',
      entidade: ['veiculo', req.params.id],
      descricao: ativo ? 'Veículo reativado' : 'Veículo desativado',
      detalhes: { veiculo: rows[0].nome },
    })
    return res.json({ veiculo: await lerUmVeiculo(req.params.id) })
  } catch (erro) {
    return falhou(erro, res, 'frotas/veiculos/ativo')
  }
})

/* ------------------------------------------------------------
   As fotos

   Chegam como data URL de imagem, uma por posicao. A tela ja reduz
   cada uma antes de enviar; aqui confere que e imagem de verdade em
   base64 e que cabe no teto.
   ------------------------------------------------------------ */

function lerFotos(bruto) {
  const fotos = []
  for (const posicao of CHAVES_POSICAO) {
    const conteudo = String(bruto?.[posicao] ?? '')
    if (!conteudo) throw new Recusa('fotos', 'Tire as cinco fotos: frente, traseira, os dois lados e o painel.')

    const cabecalho = /^data:(image\/(?:jpeg|png|webp));base64,/i.exec(conteudo)
    const base64 = cabecalho ? conteudo.slice(cabecalho[0].length) : ''
    if (!cabecalho || !base64 || base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) {
      throw new Recusa('fotos', 'Uma das fotos chegou corrompida. Tire de novo e reenvie.')
    }
    const sobra = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0
    const tamanho = (base64.length / 4) * 3 - sobra
    if (tamanho > FOTO_BYTES_MAXIMOS) {
      throw new Recusa('fotos', 'Uma das fotos ficou grande demais. Tire de novo e reenvie.')
    }
    fotos.push({ posicao, tipo: cabecalho[1].toLowerCase(), tamanho, conteudo })
  }
  return fotos
}

/* ------------------------------------------------------------
   Saida e devolucao — o que as duas tem em comum
   ------------------------------------------------------------ */

/** O que vale para os dois formularios. Lanca Recusa. */
function lerComum(corpo) {
  if (!idValido(corpo.veiculoId)) throw new Recusa('veiculoId', 'Escolha o veículo.')
  if (!idValido(corpo.condutorId)) throw new Recusa('condutorId', 'Escolha o condutor do veículo.')

  const km = lerKm(corpo.km)
  if (km === null) throw new Recusa('km', `Informe o KM, só números (até ${KM_MAXIMO.toLocaleString('pt-BR')}).`)

  const data = texto(corpo.data)
  if (!dataValida(data)) throw new Recusa('data', 'Informe a data.')
  if (data > hojeNoBrasil()) throw new Recusa('data', 'A data não pode ser no futuro.')

  const hora = lerHora(corpo.hora)
  if (!hora) throw new Recusa('hora', 'Informe a hora no formato HH:MM.')

  const observacao = texto(corpo.observacao)
  if (!observacao) throw new Recusa('observacao', 'Escreva a observação (se não houver nada, escreva "Nenhuma").')
  if (observacao.length > OBSERVACAO_MAXIMA) {
    throw new Recusa('observacao', `A observação tem no máximo ${OBSERVACAO_MAXIMA} caracteres.`)
  }

  return { veiculoId: corpo.veiculoId, condutorId: corpo.condutorId, km, data, hora, observacao, fotos: lerFotos(corpo.fotos) }
}

/**
 * Trava o veiculo e le o que as regras precisam: o cadastro, o
 * ultimo registro e o condutor escolhido. Lanca Recusa.
 */
async function prepararRegistro(cliente, dados, donoId) {
  const { rows: v } = await cliente.query('SELECT id, nome, marca, modelo, placa, km_atual, ativo FROM veiculo WHERE id = $1 FOR UPDATE', [
    dados.veiculoId,
  ])
  const veiculo = v[0]
  if (!veiculo || !veiculo.ativo) throw new Recusa('veiculoId', 'Este veículo não está mais disponível. Escolha outro.', 409)

  const { rows: u } = await cliente.query(
    `SELECT r.tipo, r.condutor_nome, r.data, r.obra_id, to_char(${MOMENTO}, 'YYYY-MM-DD HH24:MI') AS momento
       FROM veiculo_registro r
      WHERE r.veiculo_id = $1
      ORDER BY ${ORDEM_DESC}
      LIMIT 1`,
    [veiculo.id],
  )
  const ultimo = u[0] ?? null

  if (veiculo.km_atual !== null && dados.km < veiculo.km_atual) {
    throw new Recusa(
      'km',
      `O KM não pode ser menor que o último registrado para o ${veiculo.nome}: ${kmLegivel(veiculo.km_atual)}.`,
      409,
    )
  }

  if (ultimo && `${dados.data} ${dados.hora}` < ultimo.momento) {
    const [dia, hora] = ultimo.momento.split(' ')
    throw new Recusa(
      'data',
      `A data e a hora não podem ser anteriores ao último registro do ${veiculo.nome} (${dataBR(dia)} às ${hora}).`,
      409,
    )
  }

  const { rows: c } = await cliente.query('SELECT id, name FROM usuario WHERE id = $1 AND ativo', [dados.condutorId])
  if (!c[0]) throw new Recusa('condutorId', 'Este colaborador não está mais ativo. Escolha outro.', 409)

  const { rows: q } = await cliente.query('SELECT name FROM usuario WHERE id = $1', [donoId])

  return { veiculo, ultimo, condutor: c[0], quem: q[0]?.name ?? null }
}

/** A obra do registro para o SharePoint: o nome da pasta, a criacao e o texto. */
async function obraParaOPdf(obraId) {
  if (!obraId) return null
  const { rows } = await query(
    `SELECT o.id, o.proposta, o.descricao, o.criado_em, cl.nome AS cliente
       FROM obra o LEFT JOIN cliente cl ON cl.id = o.cliente_id WHERE o.id = $1`,
    [obraId],
  )
  const o = rows[0]
  if (!o) return null
  return {
    id: o.id,
    nome: nomeDaPastaDaObra(o.cliente, o.proposta, o.id),
    criadaEm: o.criado_em,
    texto: [o.cliente, texto(o.proposta) || texto(o.descricao)].filter(Boolean).join(' — '),
  }
}

/**
 * As fotos do registro: o PDF no SharePoint (frotaSharePoint.js), com o
 * formulario inteiro; so quando o SharePoint nao deu, as fotos no banco,
 * como antes. Roda DEPOIS da transacao: o registro ja esta gravado.
 */
async function guardarAsFotos(registro, fotos) {
  let foi = false
  try {
    foi = await guardarRegistroNoSharePoint({ ...registro, fotos, obra: await obraParaOPdf(registro.obraId) })
  } catch (erro) {
    logger.error('frotas/sharepoint', `registro ${registro.id}: ${erro.message}`)
  }
  if (!foi) await gravarFotos({ query }, registro.id, fotos)
}

async function gravarFotos(cliente, registroId, fotos) {
  for (const f of fotos) {
    await cliente.query(
      'INSERT INTO veiculo_foto (registro_id, posicao, tipo, tamanho, conteudo) VALUES ($1, $2, $3, $4, $5)',
      [registroId, f.posicao, f.tipo, f.tamanho, f.conteudo],
    )
  }
}

/** As respostas Sim/Nao (saida e devolucao) e o posto do Sem Parar. */
function lerChecklist(corpo) {
  const respostas = {}
  for (const chave of CHAVES_CHECKLIST) {
    const resposta = lerSimNao(corpo.checklist?.[chave])
    if (resposta === null) throw new Recusa(`checklist.${chave}`, 'Responda sim ou não.')
    respostas[chave] = resposta
  }
  const posto = respostas.semParar ? texto(corpo.posto) : ''
  if (respostas.semParar && !posto) throw new Recusa('posto', 'Informe o posto e o valor aproximado do abastecimento.')
  if (posto.length > POSTO_MAXIMO) throw new Recusa('posto', `No máximo ${POSTO_MAXIMO} caracteres.`)
  return { respostas, posto }
}

/* banco sem a atualizacao 39: a devolucao grava sem o combustivel */
let temCombustivel = null
async function bancoTemCombustivel(db) {
  if (temCombustivel) return true
  const { rows } = await db.query(
    `SELECT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_name = 'veiculo_registro' AND column_name = 'combustivel') AS ok`,
  )
  temCombustivel = rows[0]?.ok === true
  return temCombustivel
}

/**
 * O carro voltou com MENOS da metade do tanque: o aviso no Teams para quem
 * esta num setor com `alerta_combustivel_frota` (so a chave marcada conta —
 * o acesso total nao entra sozinho). Nunca derruba a devolucao.
 */
async function avisarCombustivel({ condutor, veiculo, nivel, quemRegistrou }) {
  try {
    const { rows } = await query(
      `SELECT u.id FROM usuario u JOIN cargo c ON c.id = u.cargo_id
        WHERE coalesce(u.ativo, true) AND 'alerta_combustivel_frota' = ANY (c.permissoes)`,
    )
    /* o setor com a chave e quem a tem como permissao especifica (atualizacao 63) */
    const ids = [...new Set([...rows.map((r) => String(r.id)), ...(await idsComPermissaoEspecifica('alerta_combustivel_frota'))])]
    if (!ids.length) return
    const tanque = nivel === 0 ? 'na reserva' : `${rotuloDoCombustivel(nivel)} do tanque`
    await mandarNoTeams(
      ids,
      {
        titulo: 'Devolução com menos de 50% de combustível',
        linhas: [
          `**${condutor}** devolveu o carro **${veiculo}** com o combustível abaixo dos 50% obrigatórios (${tanque}).`,
          quemRegistrou && quemRegistrou !== condutor ? `Registrado por ${quemRegistrou}.` : null,
        ],
        link: linkDoSite('/core/app/frotas/registros'),
        rotuloLink: 'Abrir as saídas e devoluções',
      },
    )
  } catch (erro) {
    logger.error('frotas/aviso-combustivel', erro.message)
  }
}


/**
 * O carro chegou perto do KM da proxima troca (a TROCA_AVISO_KM dele) ou
 * passou dele: o aviso no Teams de quem tem `aviso_troca_frota`, para
 * programar a parada (atualizacao 68). So na passagem — o KM de `antes`
 * para o de `depois` —, entao sai uma vez em cada faixa. Nunca derruba o
 * registro.
 */
async function avisarTroca({ veiculoId, nome, antes, depois, quemId = null }) {
  try {
    if (depois === null || depois === undefined || depois === antes) return
    const { rows } = await query(PROXIMA_TROCA_SQL('$1'), [veiculoId])
    const troca = rows[0]?.jsonb_build_object
    if (!troca?.km) return
    const passagem = trocaCruzada(antes, depois, troca.km)
    if (!passagem) return
    const s = situacaoDaTroca(depois, troca.km)
    await avisarSetores(
      'aviso_troca_frota',
      {
        titulo: passagem === 'vencida' ? `Troca vencida: ${nome}` : `Troca chegando: ${nome}`,
        linhas: [
          passagem === 'vencida'
            ? `O carro **${nome}** está com **${kmLegivel(depois)}** e passou do KM da próxima troca (**${kmLegivel(troca.km)}**)${s.faltam < 0 ? ` em ${kmLegivel(-s.faltam)}` : ''}.`
            : `O carro **${nome}** está com **${kmLegivel(depois)}**: faltam **${kmLegivel(s.faltam)}** para a próxima troca (**${kmLegivel(troca.km)}**).`,
          troca.descricao ? `Marcada na manutenção "${troca.descricao}"${troca.data ? ` de ${dataBr(troca.data)}` : ''}.` : null,
          'Programe a parada do carro.',
        ],
        link: linkDoSite('/core/app/frotas'),
        rotuloLink: 'Abrir a Frota',
      },
      { exceto: quemId },
    )
  } catch (erro) {
    logger.error('frotas/aviso-troca', erro.message)
  }
}

/**
 * A saida, a troca de condutor ou a devolucao no Teams de quem esta num
 * setor com `aviso_saida_frota`. Nunca derruba o registro.
 */
async function avisarSaidaOuDevolucao({ titulo, frase, dados, quemId }) {
  const quem = await nomeDe(quemId)
  await avisarSetores(
    'aviso_saida_frota',
    {
      titulo,
      linhas: [
        frase,
        `${dataBr(dados.data)}${dados.hora ? ` às ${String(dados.hora).slice(0, 5)}` : ''} · KM ${kmLegivel(dados.km)}${quem ? ` · registrado por ${quem}` : ''}`,
      ],
      link: linkDoSite('/core/app/frotas/registros'),
      rotuloLink: 'Abrir as saídas e devoluções',
    },
    { exceto: quemId },
  )
}

/** Um registro inteiro, no formato da lista. */
async function lerUmRegistro(id) {
  const { rows } = await query(`${CONSULTA_REGISTROS} SELECT * FROM base WHERE id = $1`, [id])
  return rows[0] ? paraRegistro(rows[0]) : null
}

/* ------------------------------------------------------------
   Saida (ou troca de condutor)
   ------------------------------------------------------------ */

router.post('/saidas', exigeSessao, exige(REGISTRAR), async (req, res) => {
  try {
    const corpo = req.body ?? {}
    const dados = lerComum(corpo)
    if (!idValido(corpo.obraId)) throw new Recusa('obraId', 'Escolha a obra de destino.')
    /* as mesmas perguntas Sim/Nao da devolucao (atualizacao 39) */
    const { respostas, posto } = lerChecklist(corpo)

    const { registroId, tipo, veiculo, condutor, destino, retirada, quem: quemDeuSaida } = await emTransacao(async (cliente) => {
      const { veiculo: v, ultimo, condutor: c, quem } = await prepararRegistro(cliente, dados, req.dono.sub)

      /* a obra tem de estar no quadro: obra concluida ja saiu de la */
      const { rows: o } = await cliente.query(
        `SELECT o.id, o.proposta, o.descricao, o.concluida_em, cl.nome AS cliente
           FROM obra o JOIN cliente cl ON cl.id = o.cliente_id
          WHERE o.id = $1`,
        [corpo.obraId],
      )
      if (!o[0] || o[0].concluida_em) {
        throw new Recusa('obraId', 'Esta obra não está mais ativa. Escolha outra.', 409)
      }
      const obra = o[0]
      const destinoObra = [obra.cliente, texto(obra.proposta) || texto(obra.descricao)].filter(Boolean).join(' — ')

      /* carro que ja estava fora e "sai" de novo e uma troca de condutor */
      const tipoRegistro = ultimo && ultimo.tipo !== 'devolucao' ? 'troca' : 'saida'

      const { rows } = await cliente.query(
        `INSERT INTO veiculo_registro (
           veiculo_id, tipo, usuario_id, usuario_nome, condutor_id, condutor_nome,
           km, data, hora, obra_id, destino, observacao,
           pneus, oleo, agua, abastecido, sem_parar, posto, limpo_interno, limpo_externo, farois
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)
         RETURNING id`,
        [
          v.id, tipoRegistro, req.dono.sub, quem, c.id, c.name, dados.km, dados.data, dados.hora, obra.id,
          destinoObra.slice(0, 500), dados.observacao,
          respostas.pneus, respostas.oleo, respostas.agua, respostas.abastecido, respostas.semParar,
          posto || null, respostas.limpoInterno, respostas.limpoExterno, respostas.farois,
        ],
      )
      await cliente.query('UPDATE veiculo SET km_atual = $2 WHERE id = $1', [v.id, dados.km])
      /* a saida do carro RESERVADO para esta obra e a retirada dele:
         liga a saida a reserva e marca o "Retirada do carro" da obra */
      const retirada = await ligarRetirada(cliente, obra.id, v.id, rows[0].id, req.dono.sub, dados.data)
      return { registroId: rows[0].id, tipo: tipoRegistro, veiculo: v, condutor: c, destino: destinoObra, retirada, quem }
    })

    /* as fotos e o formulario em PDF no SharePoint (ou, sem ele, as fotos no banco) */
    await guardarAsFotos(
      {
        id: registroId,
        tipo,
        data: dados.data,
        hora: dados.hora,
        km: dados.km,
        veiculo,
        condutor: condutor.name,
        quem: quemDeuSaida,
        usuarioId: req.dono.sub,
        respostas,
        posto,
        observacao: dados.observacao,
        obraId: corpo.obraId,
      },
      dados.fotos,
    )

    await registrarAtividade(req, {
      acao: tipo === 'troca' ? 'frota.troca' : 'frota.saida',
      categoria: 'frota',
      entidade: ['veiculo', veiculo.id],
      descricao: tipo === 'troca' ? 'Troca de condutor do veículo' : 'Saída de veículo',
      detalhes: { veiculo: veiculo.nome, condutor: condutor.name, km: kmLegivel(dados.km), destino },
    })
    /* a retirada marcou o check da obra: a etapa pode ter fechado (aviso no Teams) */
    if (retirada) await depoisDeMarcar(req.dono.sub, corpo.obraId)
    /* o KM novo chegou perto da proxima troca (ou passou dela) */
    await avisarTroca({ veiculoId: veiculo.id, nome: veiculo.nome, antes: veiculo.km_atual, depois: dados.km })
    /* a notificacao no Teams de quem tem aviso_saida_frota */
    await avisarSaidaOuDevolucao({
      titulo: tipo === 'troca' ? 'Troca de condutor' : 'Saída de veículo',
      frase: tipo === 'troca'
        ? `**${condutor.name}** assumiu o carro **${veiculo.nome}**, a caminho de ${destino}.`
        : `**${condutor.name}** saiu com o carro **${veiculo.nome}** para ${destino}.`,
      dados,
      quemId: req.dono.sub,
    })
    return res.status(201).json({ registro: await lerUmRegistro(registroId), retirada })
  } catch (erro) {
    if (erro instanceof Recusa) return res.status(erro.status).json({ erro: erro.message, campo: erro.campo })
    return falhou(erro, res, 'frotas/saidas')
  }
})

/* ------------------------------------------------------------
   Devolucao
   ------------------------------------------------------------ */

router.post('/devolucoes', exigeSessao, exige(REGISTRAR), async (req, res) => {
  try {
    const corpo = req.body ?? {}
    const dados = lerComum(corpo)

    const { respostas, posto } = lerChecklist(corpo)
    /* o tanque: o carro volta com metade ou mais (atualizacao 39) */
    const combustivel = lerCombustivel(corpo.combustivel)
    if (combustivel === null) throw new Recusa('combustivel', 'Informe o nível do combustível.')

    const { registroId, veiculo, condutor, alertas, quemRegistrou, obraDaSaida } = await emTransacao(async (cliente) => {
      const { veiculo: v, ultimo, condutor: c, quem } = await prepararRegistro(cliente, dados, req.dono.sub)
      if (!ultimo || ultimo.tipo === 'devolucao') {
        throw new Recusa('veiculoId', `O ${v.nome} não está em uso: ele já foi devolvido.`, 409)
      }

      const { rows } = await cliente.query(
        `INSERT INTO veiculo_registro (
           veiculo_id, tipo, usuario_id, usuario_nome, condutor_id, condutor_nome,
           km, data, hora, observacao,
           pneus, oleo, agua, abastecido, sem_parar, posto, limpo_interno, limpo_externo, farois
         ) VALUES ($1, 'devolucao', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
         RETURNING id`,
        [
          v.id,
          req.dono.sub,
          quem,
          c.id,
          c.name,
          dados.km,
          dados.data,
          dados.hora,
          dados.observacao,
          respostas.pneus,
          respostas.oleo,
          respostas.agua,
          respostas.abastecido,
          respostas.semParar,
          posto || null,
          respostas.limpoInterno,
          respostas.limpoExterno,
          respostas.farois,
        ],
      )
      if (await bancoTemCombustivel(cliente)) {
        await cliente.query('UPDATE veiculo_registro SET combustivel = $2 WHERE id = $1', [rows[0].id, combustivel])
      }
      await cliente.query('UPDATE veiculo SET km_atual = $2 WHERE id = $1', [v.id, dados.km])
      return {
        obraDaSaida: ultimo.obra_id ?? null,
        registroId: rows[0].id,
        veiculo: v,
        condutor: c,
        alertas: alertasDe({ tipo: 'devolucao', checklist: respostas }).length,
        quemRegistrou: quem,
      }
    })

    /* o PDF da devolucao vai tambem para a obra da saida que ela fecha */
    await guardarAsFotos(
      {
        id: registroId,
        tipo: 'devolucao',
        data: dados.data,
        hora: dados.hora,
        km: dados.km,
        veiculo,
        condutor: condutor.name,
        quem: quemRegistrou,
        usuarioId: req.dono.sub,
        respostas,
        posto,
        combustivel,
        observacao: dados.observacao,
        obraId: obraDaSaida,
      },
      dados.fotos,
    )

    await registrarAtividade(req, {
      acao: 'frota.devolucao',
      categoria: 'frota',
      entidade: ['veiculo', veiculo.id],
      descricao: 'Devolução de veículo',
      detalhes: {
        veiculo: veiculo.nome,
        condutor: condutor.name,
        km: kmLegivel(dados.km),
        pendencias: alertas ? `${alertas} item(ns) com "não"` : undefined,
        combustivel: `${combustivel}%`,
      },
    })
    /* abaixo da metade: a devolucao fica, e o setor responsavel e avisado */
    if (combustivel < COMBUSTIVEL_MINIMO) {
      await avisarCombustivel({ condutor: condutor.name, veiculo: veiculo.nome, nivel: combustivel, quemRegistrou })
    }
    /* o KM novo chegou perto da proxima troca (ou passou dela) */
    await avisarTroca({ veiculoId: veiculo.id, nome: veiculo.nome, antes: veiculo.km_atual, depois: dados.km })
    /* a notificacao no Teams de quem tem aviso_saida_frota */
    await avisarSaidaOuDevolucao({
      titulo: 'Devolução de veículo',
      frase: `**${condutor.name}** devolveu o carro **${veiculo.nome}** (combustível: ${rotuloDoCombustivel(combustivel)}${alertas ? `; ${alertas} item(ns) do checklist com "não"` : ''}).`,
      dados,
      quemId: req.dono.sub,
    })
    return res.status(201).json({ registro: await lerUmRegistro(registroId), combustivelBaixo: combustivel < COMBUSTIVEL_MINIMO })
  } catch (erro) {
    if (erro instanceof Recusa) return res.status(erro.status).json({ erro: erro.message, campo: erro.campo })
    return falhou(erro, res, 'frotas/devolucoes')
  }
})

/* ------------------------------------------------------------
   Excluir um registro (excluir_registro_frota)

   Para o registro feito por engano. Sai o registro e as fotos dele
   (ON DELETE CASCADE). E o que dependia dele volta junto:

     - se era o ULTIMO do veiculo, o KM atual volta a ser o do
       registro que agora e o ultimo (o carro "em uso" ou "na
       garagem" segue o ultimo registro sozinho);
     - se era a saida que RETIROU o carro reservado de uma obra, a
       reserva volta a esperar a retirada e o check "Retirada do
       carro" da obra e desmarcado.
   ------------------------------------------------------------ */

router.delete('/registros/:id', exigeSessao, exige(EXCLUIR), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ erro: 'Registro inválido.' })
  try {
    const reg = await emTransacao(async (cliente) => {
      const { rows: r } = await cliente.query(
        `SELECT r.id, r.veiculo_id, r.tipo, r.condutor_nome, r.km, to_char(r.data, 'DD/MM/YYYY') AS data_br, v.nome AS veiculo,
                r.fotos_externas, r.planilha_id
           FROM veiculo_registro r JOIN veiculo v ON v.id = r.veiculo_id
          WHERE r.id = $1`,
        [req.params.id],
      )
      if (!r[0]) throw new Recusa(null, 'Este registro não existe mais.', 404)
      const registro = r[0]
      /* o veiculo travado: ninguem registra nele enquanto o KM e refeito */
      await cliente.query('SELECT id FROM veiculo WHERE id = $1 FOR UPDATE', [registro.veiculo_id])

      const { rows: u } = await cliente.query(
        `SELECT r.id FROM veiculo_registro r WHERE r.veiculo_id = $1 ORDER BY ${ORDEM_DESC} LIMIT 1`,
        [registro.veiculo_id],
      )
      const eraOUltimo = String(u[0]?.id) === String(registro.id)

      /* a retirada do carro reservado (atualizacao 23) */
      const { rows: tabela } = await cliente.query("SELECT to_regclass('public.obra_reserva_veiculo') IS NOT NULL AS ok")
      if (tabela[0]?.ok) {
        const { rows: reservas } = await cliente.query(
          'UPDATE obra_reserva_veiculo SET registro_id = NULL WHERE registro_id = $1 RETURNING obra_id',
          [registro.id],
        )
        for (const { obra_id: obraId } of reservas) {
          const checkId = await checkDaObra(cliente, obraId, 'retirada_carro')
          if (checkId) await cliente.query('DELETE FROM obra_check WHERE obra_id = $1 AND check_id = $2', [obraId, checkId])
        }
      }

      await cliente.query('DELETE FROM veiculo_registro WHERE id = $1', [registro.id])

      if (eraOUltimo) {
        const { rows: novo } = await cliente.query(
          `SELECT r.km FROM veiculo_registro r
            WHERE r.veiculo_id = $1 AND r.km IS NOT NULL
            ORDER BY ${ORDEM_DESC} LIMIT 1`,
          [registro.veiculo_id],
        )
        if (novo[0]) await cliente.query('UPDATE veiculo SET km_atual = $2 WHERE id = $1', [registro.veiculo_id, novo[0].km])
      }
      return registro
    })

    /* o PDF do registro (e a copia na obra) vai para a lixeira do SharePoint */
    if (reg.planilha_id === null || reg.planilha_id === undefined) await apagarRegistroDoSharePoint(reg.fotos_externas)

    await registrarAtividade(req, {
      acao: 'frota.registro_excluido',
      categoria: 'frota',
      entidade: ['veiculo', reg.veiculo_id],
      descricao: `${TIPOS[reg.tipo]?.rotulo ?? 'Registro'} de veículo excluída`,
      detalhes: {
        veiculo: reg.veiculo,
        condutor: reg.condutor_nome,
        km: reg.km === null ? undefined : kmLegivel(reg.km),
        data: reg.data_br,
      },
    })
    return res.status(204).end()
  } catch (erro) {
    if (erro instanceof Recusa) return res.status(erro.status).json({ erro: erro.message })
    return falhou(erro, res, 'frotas/excluir-registro')
  }
})

/* ============================================================
   A RESERVA DE CARRO DA OBRA (atualizacao 23)

     GET    /reservas/disponiveis?obra=  os carros que se pode reservar
     PUT    /reservas/:obraId            reserva { veiculoId } ou
                                         { semCarro: true }
     DELETE /reservas/:obraId            cancela a reserva

   O check "Reserva de carro" (1a etapa) so o SUPERVISOR marca — o
   cargo da pessoa (cargo_titulo), e nao o setor — ou quem esta num
   setor com acesso total. Reservar e que marca o check; cancelar
   desmarca. Depois que o carro sai (a saida liga a reserva, ver
   ligarRetirada), a reserva nao muda mais.

   Carro que se pode reservar: ativo, na garagem (o ultimo registro
   dele e uma devolucao) e sem reserva de OUTRA obra aberta que ainda
   nao o retirou.
   ============================================================ */

/** O check do sistema daquele tipo que ESTA obra enxerga (ou null). A mesma conta de dados.js. */
async function checkDaObra(db, obraId, tipo) {
  const { rows } = await db.query(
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
    [obraId, tipo],
  )
  return rows[0]?.id ?? null
}

/* A coluna da liberacao (atualizacao 54) existe? Conferido ANTES de usar:
   dentro da transacao da saida, um erro de coluna anularia tudo. */
let temLiberacao = null
async function bancoTemLiberacao(db) {
  if (temLiberacao) return true
  const { rows } = await db.query(
    `SELECT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_name = 'obra_reserva_veiculo' AND column_name = 'liberada_em') AS ok`,
  )
  temLiberacao = rows[0]?.ok === true
  return temLiberacao
}

/* ------------------------------------------------------------
   QUANDO o carro reservado pode sair (atualizacao 54)

   O carro reservado para a obra so sai a partir do PRIMEIRO DIA da
   execucao dela. Quem tem `conceder_carro` concede o carro antes: libera
   a retirada na vespera — e so na vespera, nunca antes. A data que conta e
   a da saida registrada. Reserva sem periodo (antiga) nao tem trava.
   ------------------------------------------------------------ */

/** { primeiro, aPartirDe, liberada } da reserva, ou null quando nao ha trava. */
async function janelaDaRetirada(db, obraId) {
  const dias = await diasDaExecucao(obraId, db)
  if (!dias?.length) return null
  let liberada = false
  if (await bancoTemLiberacao(db)) {
    const { rows } = await db.query('SELECT liberada_em FROM obra_reserva_veiculo WHERE obra_id = $1', [obraId])
    liberada = Boolean(rows[0]?.liberada_em)
  }
  return { primeiro: dias[0], aPartirDe: liberada ? somarDiasIso(dias[0], -1) : dias[0], liberada }
}

/** 'AAAA-MM-DD' -> 'dd/mm', como o recado mostra. */
const diaCurtoBr = (iso) => String(iso).slice(0, 10).split('-').reverse().slice(0, 2).join('/')

/**
 * A saida de um carro reservado para a obra de destino E a retirada
 * dele: grava a saida na reserva e marca o check "Retirada do carro".
 * Roda dentro da transacao da saida. Devolve true quando era a retirada.
 * Antes do dia em que a retirada abre, recusa a saida inteira.
 */
async function ligarRetirada(cliente, obraId, veiculoId, registroId, usuarioId, data) {
  /* banco sem a atualizacao 23: confere ANTES, porque um erro aqui
     dentro anularia a transacao da saida inteira */
  const { rows: tabela } = await cliente.query("SELECT to_regclass('public.obra_reserva_veiculo') IS NOT NULL AS ok")
  if (!tabela[0]?.ok) return false
  const { rows: reservado } = await cliente.query(
    'SELECT 1 FROM obra_reserva_veiculo WHERE obra_id = $1 AND veiculo_id = $2 AND registro_id IS NULL',
    [obraId, veiculoId],
  )
  if (reservado[0] && data && (await bancoTemLiberacao(cliente))) {
    const janela = await janelaDaRetirada(cliente, obraId)
    if (janela && data < janela.aPartirDe) {
      throw new Recusa(
        'data',
        janela.liberada
          ? `A retirada deste carro foi liberada a partir de ${diaCurtoBr(janela.aPartirDe)}, a véspera da obra.`
          : `Este carro está reservado para a obra e só sai a partir de ${diaCurtoBr(janela.primeiro)}, o primeiro dia da execução. Para retirar na véspera, peça a quem concede o carro para liberar.`,
        409,
      )
    }
  }
  const { rows } = await cliente.query(
    `UPDATE obra_reserva_veiculo SET registro_id = $3
      WHERE obra_id = $1 AND veiculo_id = $2 AND registro_id IS NULL
      RETURNING obra_id`,
    [obraId, veiculoId, registroId],
  )
  if (!rows[0]) return false
  const checkId = await checkDaObra(cliente, obraId, 'retirada_carro')
  if (checkId) {
    await cliente.query(
      `INSERT INTO obra_check (obra_id, check_id, feito_por) VALUES ($1, $2, $3)
       ON CONFLICT (obra_id, check_id) DO NOTHING`,
      [obraId, checkId, usuarioId],
    )
    /* concluido antes sem a retirada (atualizacao 36): agora ela existe */
    await informacaoChegou(obraId, checkId, cliente)
  }
  return true
}

/** Supervisor (o cargo da pessoa) ou setor com acesso total. */
async function podeReservar(usuarioId) {
  const { rows } = await query(
    `SELECT coalesce(c.acesso_total, false) AS total, lower(coalesce(t.nome, u.cargo_titulo, '')) AS titulo
       FROM usuario u
       LEFT JOIN cargo c        ON c.id = u.cargo_id
       LEFT JOIN cargo_titulo t ON t.id = u.cargo_titulo_id
      WHERE u.id = $1 AND u.ativo`,
    [usuarioId],
  )
  return Boolean(rows[0]) && (rows[0].total || rows[0].titulo.startsWith('supervisor'))
}

async function exigeReservador(req, res, next) {
  try {
    if (!(await podeReservar(req.dono.sub))) {
      return res.status(403).json({ erro: 'Só o supervisor reserva o carro da obra.' })
    }
    return next()
  } catch (erro) {
    return falhou(erro, res, 'frotas/reserva-permissao')
  }
}

/* ------------------------------------------------------------
   A reserva e POR PERIODO

   O carro fica preso a obra so nos dias da execucao dela (o "Prazo da
   execucao", 1a etapa): duas obras em semanas diferentes podem reservar
   o mesmo carro. Por isso a reserva so abre depois que a obra tem o
   prazo da execucao, e a lista mostra so o que esta livre NAQUELES dias.

   Situacao de cada carro para a obra:
     livre      ninguem o reservou em dia nenhum do periodo
     reservado  outra obra o reservou em algum dia do periodo (e ainda
                nao deu a saida); reserva antiga, sem periodo, prende
                o carro sempre
     em_uso     esta na rua agora e o periodo ja comecou (se o periodo
                ainda vai comecar, ele aparece livre, com o aviso de que
                esta em uso agora)
     esta       e o carro ja reservado para esta obra
   ------------------------------------------------------------ */

const diaIso = (v) => (v ? String(v).slice(0, 10) : null)

/** Os dias da execucao de uma linha de obra, ou null sem o prazo da execucao. */
function diasDaLinha(o) {
  if (!o?.execucao_prazo) return null
  const marcados = Array.isArray(o.execucao_dias) ? o.execucao_dias.map(diaIso).filter(Boolean) : []
  if (marcados.length > 0) return [...new Set(marcados)].sort()
  const fim = diaIso(o.execucao_prazo)
  const lista = []
  for (let d = diaIso(o.execucao_inicio) ?? diaIso(o.data_inicio) ?? fim; d <= fim && lista.length < 120; d = somarDiasIso(d, 1)) {
    lista.push(d)
  }
  return lista
}

/** Os dias da execucao da obra ('AAAA-MM-DD'), ou null quando ainda nao tem o prazo da execucao. */
async function diasDaExecucao(obraId, db = { query }) {
  const { rows } = await db
    .query('SELECT data_inicio, execucao_inicio, execucao_prazo, execucao_dias FROM obra WHERE id = $1', [obraId])
    .catch((e) => (e.code === '42703' ? { rows: [] } : Promise.reject(e)))
  return diasDaLinha(rows[0])
}

/** As reservas de carro ainda nao retiradas das obras abertas (menos a `exceto`), cada uma com os dias. */
async function reservasAbertas(db = { query }, exceto = null) {
  const { rows } = await db
    .query(
      `SELECT rv.obra_id, rv.veiculo_id, rv.reservado_em, u.name AS reservado_por_nome,
              v.nome AS veiculo_nome, v.placa, cl.nome AS cliente, o.proposta,
              o.data_inicio, o.execucao_inicio, o.execucao_prazo, o.execucao_dias
         FROM obra_reserva_veiculo rv
         JOIN obra o         ON o.id = rv.obra_id
         JOIN cliente cl     ON cl.id = o.cliente_id
         JOIN veiculo v      ON v.id = rv.veiculo_id
         LEFT JOIN usuario u ON u.id = rv.reservado_por
        WHERE rv.veiculo_id IS NOT NULL AND rv.registro_id IS NULL AND o.concluida_em IS NULL
          AND ($1::bigint IS NULL OR rv.obra_id <> $1)`,
      [exceto],
    )
    .catch((e) => (e.code === '42P01' ? { rows: [] } : Promise.reject(e)))
  return rows.map((r) => ({ ...r, dias: diasDaLinha(r) }))
}

/** 'Cliente — proposta', como a obra aparece nas listas da frota. */
const nomeDaReserva = (r) => [r.cliente, texto(r.proposta)].filter(Boolean).join(' — ')

/** O rodizio de cada dia da lista: { data, diaSemana, finais, livre } (fim de semana e feriado = livre). */
async function rodizioDosDias(dias) {
  if (!dias?.length) return []
  const anos = [...new Set(dias.map((d) => Number(d.slice(0, 4))))]
  const feriados = new Map((await Promise.all(anos.map(feriadosDoAno))).flatMap((a) => a.lista.map((f) => [f.data, f.nome])))
  return dias.map((data) => {
    const dia = diaDaSemanaIso(data)
    const feriado = feriados.get(data) ?? null
    const fimDeSemana = dia === 0 || dia === 6
    return {
      data,
      diaSemana: dia,
      finais: fimDeSemana || feriado ? [] : finaisDoDia(dia),
      livre: fimDeSemana ? 'Fim de semana' : feriado ? `Feriado: ${feriado}` : null,
    }
  })
}

/**
 * Todos os carros ativos com a situacao deles para a obra (ver acima),
 * os dias de rodizio de cada um no periodo e o rodizio de cada dia.
 * Sem o prazo da execucao, recusa: e ele que diz quais dias olhar.
 */
async function carrosParaObra(obraId, db = { query }) {
  const dias = await diasDaExecucao(obraId, db)
  if (!dias?.length) {
    throw new Recusa(
      null,
      'Defina o prazo da execução da obra antes de reservar o carro: é pelo período que o sistema sabe quais carros estão livres.',
      409,
    )
  }
  const [{ rows }, outras, propria, rodizio] = await Promise.all([
    db.query(`${CONSULTA_VEICULOS} WHERE v.ativo ORDER BY lower(v.nome)`),
    reservasAbertas(db, obraId),
    db
      .query('SELECT veiculo_id FROM obra_reserva_veiculo WHERE obra_id = $1', [obraId])
      .catch((e) => (e.code === '42P01' ? { rows: [] } : Promise.reject(e))),
    rodizioDosDias(dias).catch(() => []),
  ])
  const doPeriodo = new Set(dias)
  const comecou = dias[0] <= hojeNoBrasil()
  const finaisNoDia = new Map(rodizio.map((r) => [r.data, r.finais]))
  const minhaReserva = propria.rows[0]?.veiculo_id ? String(propria.rows[0].veiculo_id) : null

  const veiculos = rows.map((l) => {
    const v = paraVeiculo(l)
    const conflito = outras.find((r) => String(r.veiculo_id) === v.id && (!r.dias || r.dias.some((d) => doPeriodo.has(d))))
    const final = finalDaPlaca(v.placa)
    const situacao = v.id === minhaReserva ? 'esta' : conflito ? 'reservado' : v.emUso && comecou ? 'em_uso' : 'livre'
    return {
      id: v.id,
      nome: v.nome,
      marca: v.marca,
      modelo: v.modelo,
      ano: v.ano,
      cor: v.cor,
      placa: v.placa,
      kmAtual: v.kmAtual,
      situacao,
      /* na rua agora (quem esta com ele), mesmo quando o periodo ainda nao comecou */
      emUsoCom: v.emUso ? (v.ultimo?.condutorNome ?? 'alguém') : null,
      conflito: conflito
        ? { obra: nomeDaReserva(conflito), de: conflito.dias?.[0] ?? null, ate: conflito.dias?.at(-1) ?? null }
        : null,
      rodizio:
        final === null ? [] : dias.filter((d) => (finaisNoDia.get(d) ?? finaisDoDia(diaDaSemanaIso(d))).includes(final)),
    }
  })
  return { dias, rodizio, veiculos }
}

router.get('/reservas/disponiveis', exigeSessao, exigeReservador, async (req, res) => {
  if (!idValido(req.query.obra)) return res.status(400).json({ erro: 'Obra inválida.' })
  try {
    const { dias, rodizio, veiculos } = await carrosParaObra(req.query.obra)
    return res.json({ execucao: { dias: dias.length, de: dias[0], ate: dias.at(-1) }, rodizio, veiculos })
  } catch (erro) {
    if (erro instanceof Recusa) return res.status(erro.status).json({ erro: erro.message })
    return falhou(erro, res, 'frotas/reservas-disponiveis')
  }
})

/* ------------------------------------------------------------
   As reservas para a aba Frotas: o que ja foi reservado e ainda nao
   saiu, do periodo mais proximo ao mais distante. A tela avisa quando
   o periodo chega e a saida do carro ainda nao foi registrada.
   ------------------------------------------------------------ */

router.get('/reservas', exigeSessao, exige(VER), async (_req, res) => {
  try {
    const lista = (await reservasAbertas())
      .map((r) => ({
        obraId: String(r.obra_id),
        obra: nomeDaReserva(r),
        veiculoId: String(r.veiculo_id),
        veiculoNome: r.veiculo_nome,
        placa: r.placa ?? '',
        de: r.dias?.[0] ?? null,
        ate: r.dias?.at(-1) ?? null,
        dias: r.dias?.length ?? 0,
        reservadoPorNome: r.reservado_por_nome ?? null,
        reservadoEm: r.reservado_em,
      }))
      .sort((a, b) => String(a.de ?? '9999').localeCompare(String(b.de ?? '9999')))
    return res.json({ reservas: lista, hoje: hojeNoBrasil() })
  } catch (erro) {
    return falhou(erro, res, 'frotas/reservas')
  }
})

/* ------------------------------------------------------------
   A LOCALIZACAO dos carros (Frotas > Localização)

     GET /localizacao?mes=AAAA-MM
     (o endereco antigo, /reservas/calendario, responde igual)

   Onde cada carro esteve, esta e vai estar, dia a dia no mes:

     veiculos  os carros (os ativos, e os desativados que andaram no mes);
     reservas  as reservas com carro cujo periodo da execucao toca o mes
               — as que vem, as de agora e as que ja passaram (retiradas,
               e de obra ja concluida tambem), com os dias e a retirada;
     usos      cada trecho em que um carro esteve na rua: da saida (ou da
               troca de condutor) ate a devolucao (ou a troca seguinte),
               com o condutor, o destino e a obra. `ate` null: ainda na
               rua. E o que diz quem usou o carro num dia que ja passou.

   O dia sem uso e sem reserva e o carro na empresa.
   ------------------------------------------------------------ */

async function localizacao(req, res) {
  const mes = String(req.query.mes ?? '')
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return res.status(400).json({ erro: 'Mês inválido. Use AAAA-MM.' })
  const de = `${mes}-01`
  const ate = somarDiasIso(`${somarMesIso(mes, 1)}-01`, -1)
  try {
    const { rows } = await query(
      `SELECT rv.obra_id, rv.veiculo_id, rv.reservado_em, rv.registro_id,
              u.name AS reservado_por_nome, v.nome AS veiculo_nome, v.placa,
              cl.nome AS cliente, o.proposta, o.concluida_em,
              o.data_inicio, o.execucao_inicio, o.execucao_prazo, o.execucao_dias,
              vr.data AS retirada_data, vr.condutor_nome AS retirada_condutor
         FROM obra_reserva_veiculo rv
         JOIN obra o         ON o.id = rv.obra_id
         JOIN cliente cl     ON cl.id = o.cliente_id
         JOIN veiculo v      ON v.id = rv.veiculo_id
         LEFT JOIN usuario u ON u.id = rv.reservado_por
         LEFT JOIN veiculo_registro vr ON vr.id = rv.registro_id
        WHERE rv.veiculo_id IS NOT NULL`,
    ).catch((e) => (e.code === '42P01' ? { rows: [] } : Promise.reject(e)))
    const reservas = rows
      .map((r) => ({ ...r, dias: diasDaLinha(r) ?? [] }))
      .filter((r) => r.dias.some((d) => d >= de && d <= ate))
      .map((r) => ({
        obraId: String(r.obra_id),
        obra: nomeDaReserva(r),
        concluida: Boolean(r.concluida_em),
        veiculoId: String(r.veiculo_id),
        veiculoNome: r.veiculo_nome,
        placa: r.placa ?? '',
        dias: r.dias,
        de: r.dias[0] ?? null,
        ate: r.dias.at(-1) ?? null,
        reservadoPorNome: r.reservado_por_nome ?? null,
        retirada: r.registro_id
          ? { data: diaIso(r.retirada_data), condutorNome: r.retirada_condutor ?? null }
          : null,
      }))
      .sort((a, b) => String(a.de).localeCompare(String(b.de)) || a.veiculoNome.localeCompare(b.veiculoNome))

    const hoje = hojeNoBrasil()
    const usos = await usosDoPeriodo(de, ate, hoje)
    const andaram = new Set(usos.map((u) => u.veiculoId))
    const { rows: carros } = await query('SELECT id, nome, placa, ativo FROM veiculo ORDER BY lower(nome), id')
    const veiculos = carros
      .filter((v) => v.ativo || andaram.has(String(v.id)))
      .map((v) => ({ id: String(v.id), nome: v.nome, placa: v.placa ?? '', ativo: v.ativo }))
    return res.json({ mes, de, ate, hoje, veiculos, reservas, usos })
  } catch (erro) {
    return falhou(erro, res, 'frotas/localizacao')
  }
}

router.get('/localizacao', exigeSessao, exige(VER), localizacao)
router.get('/reservas/calendario', exigeSessao, exige(VER), localizacao)

/**
 * Os trechos em que cada carro esteve na rua e que tocam [de, ate]. Le o
 * ultimo registro de cada carro ANTES do periodo (o carro que ja estava
 * na rua no dia 1) e os registros do periodo, na ordem de cada carro.
 */
async function usosDoPeriodo(de, ate, hoje) {
  const colunas = `r.id, r.veiculo_id, r.tipo, to_char(r.data, 'YYYY-MM-DD') AS data, r.condutor_nome, r.destino,
                   r.obra_id, concat_ws(' — ', cl.nome, nullif(btrim(o.proposta), '')) AS obra`
  const juntas = `FROM veiculo_registro r
                  LEFT JOIN obra o     ON o.id = r.obra_id
                  LEFT JOIN cliente cl ON cl.id = o.cliente_id`
  const [antes, durante] = await Promise.all([
    query(
      `SELECT DISTINCT ON (r.veiculo_id) ${colunas} ${juntas}
        WHERE r.data < $1::date
        ORDER BY r.veiculo_id, ${ORDEM_DESC}`,
      [de],
    ),
    query(
      `SELECT ${colunas} ${juntas}
        WHERE r.data BETWEEN $1::date AND $2::date
        ORDER BY r.veiculo_id, ${ORDEM_ASC}`,
      [de, ate],
    ),
  ]).catch((e) => (e.code === '42P01' ? [{ rows: [] }, { rows: [] }] : Promise.reject(e)))

  /* carro -> os registros dele, do mais antigo ao mais novo */
  const porCarro = new Map()
  for (const r of [...antes.rows, ...durante.rows]) {
    const id = String(r.veiculo_id)
    if (!porCarro.has(id)) porCarro.set(id, [])
    porCarro.get(id).push(r)
  }

  const usos = []
  for (const [veiculoId, registros] of porCarro) {
    let aberto = null
    for (const r of registros) {
      /* a troca e a devolucao fecham o trecho de quem estava com o carro */
      if (aberto) {
        aberto.ate = r.data
        usos.push(aberto)
        aberto = null
      }
      if (r.tipo === 'saida' || r.tipo === 'troca') {
        aberto = {
          veiculoId,
          de: r.data,
          ate: null,
          condutorNome: r.condutor_nome ?? '',
          destino: r.destino ?? '',
          obraId: r.obra_id ? String(r.obra_id) : null,
          obra: r.obra_id ? r.obra : '',
        }
      }
    }
    if (aberto) usos.push(aberto)
  }
  /* so os trechos que tocam o periodo; o aberto vai ate hoje */
  return usos.filter((u) => u.de <= ate && (u.ate ?? hoje) >= de)
}

/** 'AAAA-MM' + n meses. */
function somarMesIso(mes, n) {
  const [a, m] = mes.split('-').map(Number)
  const d = new Date(Date.UTC(a, m - 1 + n, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

router.put('/reservas/:obraId', exigeSessao, exigeReservador, async (req, res) => {
  const { obraId } = req.params
  if (!idValido(obraId)) return res.status(404).json({ erro: 'Obra não encontrada.' })
  const semCarro = req.body?.semCarro === true
  const veiculoId = semCarro ? null : req.body?.veiculoId
  if (!semCarro && !idValido(veiculoId)) {
    return res.status(400).json({ erro: 'Escolha o carro.', campo: 'veiculoId' })
  }
  try {
    const { veiculoNome, obraNome } = await emTransacao(async (cliente) => {
      const { rows: o } = await cliente.query(
        `SELECT o.id, o.concluida_em, concat_ws(' - ', cl.nome, nullif(btrim(o.proposta), '')) AS nome
           FROM obra o JOIN cliente cl ON cl.id = o.cliente_id
          WHERE o.id = $1 FOR UPDATE OF o`,
        [obraId],
      )
      if (!o[0]) throw new Recusa(null, 'Obra não encontrada.', 404)
      if (o[0].concluida_em) throw new Recusa(null, 'A obra já foi concluída.', 409)

      const checkId = await checkDaObra(cliente, obraId, 'reserva_carro')
      if (!checkId) throw new Recusa(null, 'Esta obra foi criada antes do check "Reserva de carro".', 409)

      const { rows: antes } = await cliente.query('SELECT registro_id FROM obra_reserva_veiculo WHERE obra_id = $1', [
        obraId,
      ])
      if (antes[0]?.registro_id) {
        throw new Recusa(null, 'O carro desta obra já foi retirado: a reserva não muda mais.', 409)
      }

      let nome = null
      if (veiculoId) {
        /* trava o carro: duas reservas ao mesmo tempo nao levam o mesmo */
        await cliente.query('SELECT id FROM veiculo WHERE id = $1 FOR UPDATE', [veiculoId])
        /* livre NOS DIAS da execucao desta obra (ver carrosParaObra) */
        const { veiculos } = await carrosParaObra(obraId, cliente)
        const carro = veiculos.find((v) => v.id === String(veiculoId))
        if (!carro || !['livre', 'esta'].includes(carro.situacao)) {
          throw new Recusa(
            'veiculoId',
            carro?.situacao === 'reservado'
              ? `Este carro já está reservado para ${carro.conflito.obra} em dias deste período. Escolha outro.`
              : 'Este carro não está disponível no período da execução. Escolha outro.',
            409,
          )
        }
        nome = carro.nome
      }

      await cliente.query(
        `INSERT INTO obra_reserva_veiculo (obra_id, veiculo_id, reservado_por, reservado_em, registro_id)
         VALUES ($1, $2, $3, now(), NULL)
         ON CONFLICT (obra_id) DO UPDATE
            SET veiculo_id = EXCLUDED.veiculo_id, reservado_por = EXCLUDED.reservado_por,
                reservado_em = now(), registro_id = NULL`,
        [obraId, veiculoId, req.dono.sub],
      )
      /* reservar de novo (outro carro, ou sem carro) desfaz a liberacao da vespera */
      if (await bancoTemLiberacao(cliente)) {
        await cliente.query(
          'UPDATE obra_reserva_veiculo SET liberada_por = NULL, liberada_em = NULL WHERE obra_id = $1',
          [obraId],
        )
      }
      await cliente.query(
        `INSERT INTO obra_check (obra_id, check_id, feito_por) VALUES ($1, $2, $3)
         ON CONFLICT (obra_id, check_id) DO UPDATE SET feito_por = EXCLUDED.feito_por, feito_em = now()`,
        [obraId, checkId, req.dono.sub],
      )
      /* concluido antes sem a reserva (atualizacao 36): agora ela existe */
      await informacaoChegou(obraId, checkId, cliente)
      return { veiculoNome: nome, obraNome: o[0].nome }
    })

    await registrarAtividade(req, {
      acao: 'frota.reserva',
      categoria: 'frota',
      entidade: ['obra', obraId],
      descricao: veiculoNome ? 'Carro reservado para a obra' : 'Obra marcada sem carro da frota',
      detalhes: { obra: obraNome, veiculo: veiculoNome ?? 'sem carro' },
    })
    /* a notificacao no Teams de quem tem aviso_reserva_carro (so a reserva
       de um carro: "sem carro da frota" nao pede nada a ninguem) */
    if (veiculoNome) {
      const quem = await nomeDe(req.dono.sub)
      await avisarSetores(
        'aviso_reserva_carro',
        {
          titulo: 'Carro reservado para uma obra',
          linhas: [`O carro **${veiculoNome}** foi reservado para a obra **${obraNome}**${quem ? ` por ${quem}` : ''}.`],
          link: linkDoSite(`/core/app/obras/${obraId}`),
          rotuloLink: 'Abrir a obra',
        },
        { exceto: req.dono.sub },
      )
    }
    /* a reserva marca o check da 1a etapa: a etapa pode ter fechado (aviso no Teams) */
    await depoisDeMarcar(req.dono.sub, obraId)
    return res.json({ ok: true })
  } catch (erro) {
    if (erro instanceof Recusa) return res.status(erro.status).json({ erro: erro.message, campo: erro.campo })
    return falhou(erro, res, 'frotas/reservar')
  }
})

router.delete('/reservas/:obraId', exigeSessao, exigeReservador, async (req, res) => {
  const { obraId } = req.params
  if (!idValido(obraId)) return res.status(404).json({ erro: 'Obra não encontrada.' })
  try {
    await emTransacao(async (cliente) => {
      const { rows } = await cliente.query('SELECT registro_id FROM obra_reserva_veiculo WHERE obra_id = $1 FOR UPDATE', [
        obraId,
      ])
      if (!rows[0]) return
      if (rows[0].registro_id) {
        throw new Recusa(null, 'O carro desta obra já foi retirado: a reserva não se cancela mais.', 409)
      }
      await cliente.query('DELETE FROM obra_reserva_veiculo WHERE obra_id = $1', [obraId])
      await cliente.query(
        `DELETE FROM obra_check
          WHERE obra_id = $1
            AND check_id IN (SELECT id FROM etapa_check WHERE tipo IN ('reserva_carro', 'retirada_carro'))`,
        [obraId],
      )
    })
    await registrarAtividade(req, {
      acao: 'frota.reserva_cancelada',
      categoria: 'frota',
      entidade: ['obra', obraId],
      descricao: 'Reserva de carro cancelada',
    })
    return res.status(204).end()
  } catch (erro) {
    if (erro instanceof Recusa) return res.status(erro.status).json({ erro: erro.message, campo: erro.campo })
    return falhou(erro, res, 'frotas/reserva-cancelar')
  }
})

/* ------------------------------------------------------------
   Conceder o carro: a retirada na VESPERA (atualizacao 54)

     PUT    /reservas/:obraId/liberar   libera a retirada um dia antes
     DELETE /reservas/:obraId/liberar   volta a valer so o primeiro dia

   So com `conceder_carro`, so com um carro reservado e ainda nao
   retirado.
   ------------------------------------------------------------ */

async function mudarLiberacao(req, res, liberar) {
  const { obraId } = req.params
  if (!idValido(obraId)) return res.status(404).json({ erro: 'Obra não encontrada.' })
  try {
    if (!(await bancoTemLiberacao({ query }))) {
      return res.status(503).json({ erro: 'O banco ainda não tem a liberação do carro. Rode npm run db:atualizar (atualização 54).' })
    }
    const { rows } = await query(
      `SELECT rv.veiculo_id, rv.registro_id, v.nome AS veiculo,
              concat_ws(' - ', cl.nome, nullif(btrim(o.proposta), '')) AS obra
         FROM obra_reserva_veiculo rv
         JOIN obra o     ON o.id = rv.obra_id
         JOIN cliente cl ON cl.id = o.cliente_id
         LEFT JOIN veiculo v ON v.id = rv.veiculo_id
        WHERE rv.obra_id = $1`,
      [obraId],
    )
    const reserva = rows[0]
    if (!reserva?.veiculo_id) return res.status(409).json({ erro: 'Esta obra não tem carro reservado.' })
    if (reserva.registro_id) return res.status(409).json({ erro: 'O carro desta obra já foi retirado.' })
    await query(
      liberar
        ? 'UPDATE obra_reserva_veiculo SET liberada_por = $2, liberada_em = now() WHERE obra_id = $1'
        : 'UPDATE obra_reserva_veiculo SET liberada_por = NULL, liberada_em = NULL WHERE obra_id = $1',
      liberar ? [obraId, req.dono.sub] : [obraId],
    )
    await registrarAtividade(req, {
      acao: liberar ? 'frota.retirada_liberada' : 'frota.retirada_travada',
      categoria: 'frota',
      entidade: ['obra', obraId],
      descricao: liberar ? 'Retirada do carro liberada na véspera' : 'Liberação da véspera retirada',
      detalhes: { obra: reserva.obra, veiculo: reserva.veiculo },
    })
    return res.json({ ok: true })
  } catch (erro) {
    return falhou(erro, res, 'frotas/reserva-liberar')
  }
}

router.put('/reservas/:obraId/liberar', exigeSessao, exige(CONCEDER), (req, res) => mudarLiberacao(req, res, true))
router.delete('/reservas/:obraId/liberar', exigeSessao, exige(CONCEDER), (req, res) => mudarLiberacao(req, res, false))

/* ------------------------------------------------------------
   Os registros

   Da mais nova para a mais antiga, 30 por pagina. Os filtros se
   somam:
     ?veiculo=  o id do veiculo
     ?tipo=     saida | devolucao | troca
     ?alertas=1 so as devolucoes com algum NAO importante
     ?mes=      AAAA-MM
     ?busca=    condutor, quem registrou ou destino
     ?pagina=   1, 2, 3...

   O KM do registro anterior do MESMO veiculo sai de uma janela
   (LAG) calculada antes do filtro — senao, filtrando por condutor,
   o "anterior" seria o registro anterior DELE, e nao o do carro.
   ------------------------------------------------------------ */

const POR_PAGINA = 30

const CONSULTA_REGISTROS = `
  WITH base AS (
    SELECT r.*, v.nome AS veiculo_nome,
           to_char(r.hora, 'HH24:MI') AS hora_texto,
           LAG(r.km) OVER (PARTITION BY r.veiculo_id ORDER BY ${ORDEM_ASC}) AS km_anterior,
           ${MOMENTO} AS momento,
           coalesce(f.fotos, 0) AS fotos
      FROM veiculo_registro r
      JOIN veiculo v ON v.id = r.veiculo_id
      LEFT JOIN (SELECT registro_id, count(*) AS fotos FROM veiculo_foto GROUP BY registro_id) f
             ON f.registro_id = r.id
  )
`

/* a mesma regra de alertasDe (src/domain/frotas.js), em SQL: registro
   com algum NAO importante — o Sem Parar nao conta. A saida antiga nao
   respondeu nada (tudo NULL) e nao entra */
const COM_ALERTA = `(false IN (pneus, oleo, agua, abastecido, limpo_interno, limpo_externo, farois))`

router.get('/registros', exigeSessao, exige(VER), async (req, res) => {
  const filtros = []
  const valores = []
  const pedir = (valor) => {
    valores.push(valor)
    return `$${valores.length}`
  }

  const veiculo = texto(req.query.veiculo)
  if (veiculo) {
    if (!idValido(veiculo)) return res.json({ registros: [], total: 0, temMais: false })
    filtros.push(`veiculo_id = ${pedir(veiculo)}`)
  }

  const tipo = texto(req.query.tipo)
  if (tipo) {
    if (!TIPOS[tipo]) return res.status(400).json({ erro: 'Tipo de registro desconhecido.' })
    filtros.push(`tipo = ${pedir(tipo)}`)
  }

  if (req.query.alertas === '1') filtros.push(COM_ALERTA)

  const mes = texto(req.query.mes)
  if (mes) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return res.status(400).json({ erro: 'Mês inválido.' })
    const [ano, m] = mes.split('-').map(Number)
    const proximo = m === 12 ? `${ano + 1}-01` : `${ano}-${String(m + 1).padStart(2, '0')}`
    filtros.push(`data >= ${pedir(`${mes}-01`)} AND data < ${pedir(`${proximo}-01`)}`)
  }

  const busca = texto(req.query.busca).slice(0, 80)
  if (busca) {
    const termo = pedir(`%${busca.replace(/[\\%_]/g, (c) => `\\${c}`)}%`)
    filtros.push(`(condutor_nome ILIKE ${termo} OR usuario_nome ILIKE ${termo} OR destino ILIKE ${termo})`)
  }

  const pagina = Math.max(1, Math.min(10_000, Number.parseInt(req.query.pagina, 10) || 1))
  const onde = filtros.length ? `WHERE ${filtros.join(' AND ')}` : ''

  try {
    const { rows } = await query(
      `${CONSULTA_REGISTROS}
       SELECT *, count(*) OVER () AS total
         FROM base
         ${onde}
        ORDER BY momento DESC, id DESC
        LIMIT ${POR_PAGINA + 1} OFFSET ${(pagina - 1) * POR_PAGINA}`,
      valores,
    )
    const total = rows[0] ? Number(rows[0].total) : 0
    return res.json({
      registros: rows.slice(0, POR_PAGINA).map(paraRegistro),
      total,
      temMais: rows.length > POR_PAGINA,
    })
  } catch (erro) {
    return falhou(erro, res, 'frotas/registros')
  }
})

router.get('/registros/:id/fotos', exigeSessao, exige(VER), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).json({ erro: 'Registro não encontrado.' })
  try {
    const { rows } = await query('SELECT posicao, conteudo FROM veiculo_foto WHERE registro_id = $1', [req.params.id])
    const ordem = (p) => CHAVES_POSICAO.indexOf(p)
    return res.json({
      fotos: rows.sort((a, b) => ordem(a.posicao) - ordem(b.posicao)).map((f) => ({ posicao: f.posicao, conteudo: f.conteudo })),
    })
  } catch (erro) {
    return falhou(erro, res, 'frotas/fotos')
  }
})

/* O recado de erro do PDF: ele abre numa aba nova, entao vai em texto. */
const recadoDoPdf = (res, status, recado) => res.status(status).type('text/plain; charset=utf-8').send(recado)

/**
 * O PDF do registro (fotos e formulario), baixado do SharePoint pelo
 * aplicativo: quem tem ver_frotas abre, mesmo sem acesso a pasta la.
 */
router.get('/registros/:id/pdf', exigeSessao, exige(VER), async (req, res) => {
  if (!idValido(req.params.id)) return recadoDoPdf(res, 404, 'Registro não encontrado.')
  try {
    const { rows } = await query('SELECT fotos_externas, planilha_id FROM veiculo_registro WHERE id = $1', [req.params.id])
    const link = rows[0] && rows[0].planilha_id === null ? rows[0].fotos_externas?.[0] : null
    if (!link) return recadoDoPdf(res, 404, 'Este registro não tem PDF.')
    let arquivo
    try {
      arquivo = await baixarDoLink(link)
    } catch (erro) {
      logger.error('frotas/pdf', `registro ${req.params.id}: ${erro.message}`)
      return recadoDoPdf(res, 502, 'Não foi possível abrir o PDF no SharePoint agora. Tente de novo em instantes.')
    }
    if (!arquivo) {
      return recadoDoPdf(res, 404, 'O PDF deste registro não está mais no SharePoint (foi movido ou apagado de lá).')
    }
    res.set('Content-Type', 'application/pdf')
    res.set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(arquivo.nome)}`)
    res.set('Cache-Control', 'private, no-store')
    return res.send(arquivo.bytes)
  } catch (erro) {
    logger.error('frotas/pdf', erro.message)
    return recadoDoPdf(res, 500, 'Não foi possível abrir o PDF.')
  }
})

/* ------------------------------------------------------------
   As fotos que ainda estao no banco -> PDF no SharePoint

   Os registros de antes do SharePoint (e o que caiu no banco porque
   o SharePoint estava fora) viram o mesmo PDF dos novos, nas mesmas
   pastas, e as fotos saem do banco. Poucos por vez: a Vercel corta a
   chamada em 60 s. A tela (Saidas e devolucoes, so acesso total) chama
   de novo ate acabar.
   ------------------------------------------------------------ */

const PRAZO_DA_MUDANCA = 40 * 1000
/* o MOMENTO do registro anterior (p) do mesmo carro */
const MOMENTO_ANTERIOR = MOMENTO.replace(/\br\./g, 'p.')

/** Um registro antigo inteiro, no formato de guardarRegistroNoSharePoint. */
async function registroComAsFotos(id) {
  const { rows } = await query(
    `SELECT to_jsonb(r) AS r, to_char(r.hora, 'HH24:MI') AS hora_texto, r.data::text AS data_texto,
            v.nome AS veiculo_nome, v.marca, v.modelo, v.placa,
            (SELECT p.obra_id FROM veiculo_registro p
              WHERE p.veiculo_id = r.veiculo_id AND p.id <> r.id
                AND (${MOMENTO_ANTERIOR}, p.id) < (${MOMENTO}, r.id)
              ORDER BY ${MOMENTO_ANTERIOR} DESC, p.id DESC LIMIT 1) AS obra_anterior
       FROM veiculo_registro r JOIN veiculo v ON v.id = r.veiculo_id
      WHERE r.id = $1`,
    [id],
  )
  if (!rows[0]) return null
  const l = rows[0]
  const r = l.r
  const { rows: fotos } = await query('SELECT posicao, conteudo FROM veiculo_foto WHERE registro_id = $1', [id])
  return {
    id: r.id,
    tipo: r.tipo,
    data: l.data_texto,
    hora: l.hora_texto,
    km: r.km,
    veiculo: { nome: l.veiculo_nome, marca: l.marca, modelo: l.modelo, placa: l.placa },
    condutor: r.condutor_nome,
    quem: r.usuario_nome,
    usuarioId: r.usuario_id,
    respostas: {
      pneus: r.pneus,
      oleo: r.oleo,
      agua: r.agua,
      abastecido: r.abastecido,
      semParar: r.sem_parar,
      limpoInterno: r.limpo_interno,
      limpoExterno: r.limpo_externo,
      farois: r.farois,
    },
    posto: r.posto,
    combustivel: r.combustivel ?? null,
    observacao: r.observacao,
    destino: r.destino,
    /* a devolucao e da obra da saida que ela fechou */
    obraId: r.tipo === 'devolucao' ? l.obra_anterior : r.obra_id,
    enviadoEm: r.criado_em,
    jaTemPdf: r.planilha_id === null && (r.fotos_externas ?? []).length > 0,
    fotos,
  }
}

const contarNoBanco = async () =>
  Number((await query('SELECT count(DISTINCT registro_id)::int AS n FROM veiculo_foto')).rows[0].n)

/**
 * Leva para o SharePoint, ate o prazo, as fotos dos registros que ainda
 * estao no banco. Devolve { movidos, falhas, restam }.
 */
export async function moverFotosDoBanco({ prazo = PRAZO_DA_MUDANCA } = {}) {
  const inicio = Date.now()
  const resumo = { movidos: 0, falhas: 0, restam: 0 }
  const tentados = []
  while (Date.now() - inicio < prazo) {
    const { rows } = await query(
      `SELECT DISTINCT f.registro_id FROM veiculo_foto f
         JOIN veiculo_registro r ON r.id = f.registro_id
        WHERE r.planilha_id IS NULL AND NOT (f.registro_id = ANY($1::bigint[]))
        ORDER BY f.registro_id LIMIT 5`,
      [tentados],
    )
    if (!rows.length) break
    for (const { registro_id: id } of rows) {
      if (Date.now() - inicio >= prazo) break
      tentados.push(id)
      try {
        const registro = await registroComAsFotos(id)
        if (!registro) continue
        /* o PDF ja subiu numa vez que parou no meio: so falta tirar do banco */
        const foi =
          registro.jaTemPdf ||
          (await guardarRegistroNoSharePoint({ ...registro, obra: await obraParaOPdf(registro.obraId) }))
        if (!foi) {
          resumo.falhas += 1
          continue
        }
        await query('DELETE FROM veiculo_foto WHERE registro_id = $1', [id])
        resumo.movidos += 1
      } catch (erro) {
        resumo.falhas += 1
        logger.error('frotas/mover-fotos', `registro ${id}: ${erro.message}`)
      }
    }
  }
  resumo.restam = await contarNoBanco()
  if (resumo.movidos || resumo.falhas) {
    console.log(`[frotas] fotos para o SharePoint: ${resumo.movidos} movidos, ${resumo.falhas} falharam, ${resumo.restam} restam`)
  }
  return resumo
}

/* mover as fotos e decisao da diretoria, como os anexos (routes/sharepoint.js) */
async function soAcessoTotal(req, res, next) {
  const meu = await meuCargo(req.dono.sub).catch(() => null)
  if (!meu?.acessoTotal) return res.status(403).json({ erro: 'Só quem tem acesso total leva as fotos para o SharePoint.' })
  return next()
}

router.get('/fotos/sharepoint', exigeSessao, exige(VER), async (_req, res) => {
  try {
    return res.json({ configurado: sharepointConfigurado(), noBanco: await contarNoBanco() })
  } catch (erro) {
    return falhou(erro, res, 'frotas/fotos-sharepoint')
  }
})

router.post('/fotos/sharepoint', exigeSessao, soAcessoTotal, async (req, res) => {
  if (!sharepointConfigurado()) return res.status(503).json({ erro: 'O SharePoint ainda não foi configurado no servidor.' })
  try {
    const resumo = await moverFotosDoBanco()
    if (resumo.movidos > 0) {
      await registrarAtividade(req, {
        acao: 'frota.fotos_sharepoint',
        categoria: 'frota',
        entidade: ['sharepoint', 'frotas'],
        descricao: 'Fotos da frota levadas para o SharePoint',
        detalhes: { registros: `${resumo.movidos} registro(s)` },
      })
    }
    return res.json(resumo)
  } catch (erro) {
    return falhou(erro, res, 'frotas/fotos-sharepoint-mover')
  }
})

/* ============================================================
   O RODIZIO DE SAO PAULO — GET /rodizio

   A regra (dia da semana -> finais de placa, horarios) mora em
   src/domain/rodizio.js. O que muda de ano para ano sao os FERIADOS,
   e eles vem da BrasilAPI (brasilapi.com.br/api/feriados/v1/AAAA): a
   lista nacional, com Carnaval, Sexta-feira Santa e Corpus Christi.
   Por cima dela entram os de Sao Paulo: o aniversario da cidade
   (25/01) e a quarta-feira de cinzas, quando a CET suspende o rodizio.

   A lista de cada ano fica 12 horas na memoria. Sem resposta da
   BrasilAPI, os feriados sao calculados aqui mesmo — os fixos e os
   que dependem da Pascoa —, e a resposta diz qual das duas fontes
   valeu.

   Devolve hoje e os proximos 6 dias, cada um com os finais que nao
   circulam ou o motivo de estar livre.
   ============================================================ */

const feriadosEmCache = new Map()

/** Domingo de Pascoa (algoritmo de Meeus/Jones/Butcher), 'AAAA-MM-DD'. */
function pascoa(ano) {
  const a = ano % 19
  const b = Math.floor(ano / 100)
  const c = ano % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mes = Math.floor((h + l - 7 * m + 114) / 31)
  const dia = ((h + l - 7 * m + 114) % 31) + 1
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}

function somarDiasIso(iso, n) {
  const [a, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10)
}

/** Os feriados nacionais calculados, para quando a BrasilAPI nao responde. */
function feriadosCalculados(ano) {
  const p = pascoa(ano)
  return [
    [`${ano}-01-01`, 'Confraternização mundial'],
    [somarDiasIso(p, -48), 'Carnaval'],
    [somarDiasIso(p, -47), 'Carnaval'],
    [somarDiasIso(p, -2), 'Sexta-feira Santa'],
    [`${ano}-04-21`, 'Tiradentes'],
    [`${ano}-05-01`, 'Dia do trabalho'],
    [somarDiasIso(p, 60), 'Corpus Christi'],
    [`${ano}-09-07`, 'Independência do Brasil'],
    [`${ano}-10-12`, 'Nossa Senhora Aparecida'],
    [`${ano}-11-02`, 'Finados'],
    [`${ano}-11-15`, 'Proclamação da República'],
    [`${ano}-11-20`, 'Dia da consciência negra'],
    [`${ano}-12-25`, 'Natal'],
  ].map(([data, nome]) => ({ data, nome }))
}

/** { lista: [{ data, nome }], fonte } dos feriados do ano, nacionais + os de Sao Paulo. */
async function feriadosDoAno(ano) {
  const guardado = feriadosEmCache.get(ano)
  if (guardado && guardado.ate > Date.now()) return guardado

  let lista
  let fonte = 'BrasilAPI'
  try {
    const resposta = await fetch(`https://brasilapi.com.br/api/feriados/v1/${ano}`, {
      signal: AbortSignal.timeout(4000),
    })
    if (!resposta.ok) throw new Error(`BrasilAPI ${resposta.status}`)
    const corpo = await resposta.json()
    lista = corpo.map((f) => ({ data: String(f.date).slice(0, 10), nome: f.name }))
    if (!lista.length) throw new Error('BrasilAPI sem feriados')
  } catch {
    lista = feriadosCalculados(ano)
    fonte = 'cálculo local (BrasilAPI indisponível)'
  }

  /* os de Sao Paulo, por cima dos nacionais */
  const terca = feriadosCalculados(ano).find((f) => f.nome === 'Carnaval' && diaDaSemanaIso(f.data) === 2)
  lista.push({ data: `${ano}-01-25`, nome: 'Aniversário de São Paulo' })
  if (terca) lista.push({ data: somarDiasIso(terca.data, 1), nome: 'Quarta-feira de Cinzas (rodízio suspenso)' })

  const valor = { lista, fonte, ate: Date.now() + 12 * 60 * 60 * 1000 }
  /* so guarda a resposta de verdade: o calculo local tenta de novo na proxima */
  if (fonte === 'BrasilAPI') feriadosEmCache.set(ano, valor)
  return valor
}

const diaDaSemanaIso = (iso) => {
  const [a, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay()
}

/* ============================================================
   O USO DA FROTA — GET /uso?de=AAAA-MM&ate=AAAA-MM (o Painel da
   pagina inicial)

   Cada VIAGEM e uma saida (ou troca de condutor) e o registro seguinte
   do mesmo carro: o km rodado e a diferenca entre os dois KMs, e conta
   para quem estava com o carro, no mes em que a viagem terminou. Carro
   que ainda esta na rua nao entra (a viagem nao acabou).

   Viagem com mais de 3.000 km ou com KM voltando fica de fora: e erro
   de digitacao da planilha antiga, e um so desses estragaria o grafico.
   ============================================================ */

const MAIOR_VIAGEM = 3000

router.get('/uso', exigeSessao, exige(VER), async (req, res) => {
  const mes = /^\d{4}-\d{2}$/
  const de = String(req.query.de ?? '')
  const ate = String(req.query.ate ?? '')
  if (!mes.test(de) || !mes.test(ate) || de > ate) {
    return res.status(400).json({ erro: 'Período inválido.' })
  }
  try {
    const { rows } = await query(
      `WITH r AS (
         SELECT vr.veiculo_id, vr.tipo, vr.km, vr.condutor_id, vr.condutor_nome,
                LEAD(vr.km)   OVER w AS km_fim,
                LEAD(vr.data) OVER w AS data_fim
           FROM veiculo_registro vr
         WINDOW w AS (PARTITION BY vr.veiculo_id ORDER BY vr.data, vr.hora, vr.id)
       )
       SELECT r.veiculo_id, v.nome AS veiculo, to_char(r.data_fim, 'YYYY-MM') AS mes,
              r.condutor_id, coalesce(u.name, r.condutor_nome) AS condutor,
              (r.km_fim - r.km) AS km
         FROM r
         JOIN veiculo v      ON v.id = r.veiculo_id
         LEFT JOIN usuario u ON u.id = r.condutor_id
        WHERE r.tipo IN ('saida', 'troca')
          AND r.km_fim IS NOT NULL
          AND r.km_fim > r.km AND r.km_fim - r.km <= $3
          AND to_char(r.data_fim, 'YYYY-MM') BETWEEN $1 AND $2`,
      [de, ate, MAIOR_VIAGEM],
    )

    const meses = []
    for (let [a, m] = de.split('-').map(Number); `${a}-${String(m).padStart(2, '0')}` <= ate; m === 12 ? ((a += 1), (m = 1)) : (m += 1)) {
      meses.push(`${a}-${String(m).padStart(2, '0')}`)
    }

    const carros = new Map()
    const pessoas = new Map()
    for (const l of rows) {
      const km = Number(l.km)
      const c = carros.get(l.veiculo_id) ?? { id: String(l.veiculo_id), nome: l.veiculo, km: {}, total: 0, viagens: 0 }
      c.km[l.mes] = (c.km[l.mes] ?? 0) + km
      c.total += km
      c.viagens += 1
      carros.set(l.veiculo_id, c)
      /* quem dirigiu: pelo cadastro quando ha; senao pelo nome da planilha */
      const chave = l.condutor_id ? `u${l.condutor_id}` : `n${String(l.condutor ?? '').trim().toLowerCase()}`
      const p = pessoas.get(chave) ?? { id: l.condutor_id ? String(l.condutor_id) : null, nome: l.condutor || 'Sem nome', km: 0, viagens: 0 }
      p.km += km
      p.viagens += 1
      pessoas.set(chave, p)
    }

    const ordenar = (lista) => lista.sort((x, y) => (y.total ?? y.km) - (x.total ?? x.km))
    return res.json({
      meses,
      carros: ordenar([...carros.values()]),
      pessoas: ordenar([...pessoas.values()]),
      total: rows.reduce((s, l) => s + Number(l.km), 0),
      viagens: rows.length,
    })
  } catch (erro) {
    return falhou(erro, res, 'frotas/uso')
  }
})

router.get('/rodizio', exigeSessao, exige(VER), async (_req, res) => {
  try {
    const hoje = hojeNoBrasil()
    const datas = Array.from({ length: 7 }, (_, i) => somarDiasIso(hoje, i))
    const anos = [...new Set(datas.map((d) => Number(d.slice(0, 4))))]
    const porAno = await Promise.all(anos.map(feriadosDoAno))
    const feriados = new Map(porAno.flatMap((a) => a.lista).map((f) => [f.data, f.nome]))

    const dias = datas.map((data) => {
      const dia = diaDaSemanaIso(data)
      const feriado = feriados.get(data) ?? null
      const fimDeSemana = dia === 0 || dia === 6
      return {
        data,
        diaSemana: dia,
        finais: fimDeSemana || feriado ? [] : finaisDoDia(dia),
        livre: fimDeSemana ? 'Fim de semana' : feriado ? `Feriado: ${feriado}` : null,
      }
    })

    const agora = new Intl.DateTimeFormat('pt-BR', {
      timeZone: FUSO,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date())

    return res.json({
      hoje: dias[0],
      dias,
      horarios: HORARIOS,
      area: AREA,
      agora,
      fonte: porAno.every((a) => a.fonte === 'BrasilAPI') ? 'BrasilAPI' : porAno.find((a) => a.fonte !== 'BrasilAPI').fonte,
    })
  } catch (erro) {
    return falhou(erro, res, 'frotas/rodizio')
  }
})

/* ============================================================
   AS CONDICOES DA GRANDE SAO PAULO — GET /condicoes

     transito  TomTom (Traffic Flow): o nivel do transito — Livre,
               Moderado, Intenso, Muito intenso — de cada corredor da
               regiao metropolitana, por sentido, e de cada regiao
               (Capital, Norte, Leste, ABC, Oeste, Sudoeste). Precisa
               da chave TOMTOM_KEY; sem ela vem `erro` e o painel
               mostra so a CET.
     cet       CET (cetsp.com.br): o quadro "Transito Agora" da pagina
               inicial — km de LENTIDAO (vias paradas ou lentas) por
               zona da capital, a parte de cada uma no total e se esta
               subindo, estavel ou caindo. So a capital.
     alertas   INMET (apiprevmet3.inmet.gov.br/avisos/ativos): os
               avisos meteorologicos oficiais em vigor (tempestade,
               chuvas intensas, ventos...), os mesmos que a Defesa Civil
               divulga. Filtrados para os 39 municipios da regiao
               metropolitana (MUNICIPIOS_RMSP), com as cidades que cada
               um pega; o mesmo aviso em graus diferentes no mesmo dia
               (uma parte em "Perigo", outra em "Perigo potencial")
               vira um so, com o grau mais alto.
     cge       CGE da Prefeitura (cgesp.org): os pontos de alagamento
               ativos, o estado de atencao/alerta (quando ha) e o
               potencial de tempestade de cada periodo do dia. So a
               capital: os outros municipios nao publicam isso.

   Cada uma fica alguns minutos na memoria, e cada uma pode falhar
   sozinha: a resposta traz `erro` na que nao respondeu e as outras
   seguem. Como CET e CGE sao paginas, e nao API, uma mudanca no site
   deles pode exigir ajuste aqui — o painel mostra o recado em vez de
   dado errado.
   ============================================================ */

const condicoesEmCache = new Map()

async function lembrar(chave, minutos, buscar) {
  const guardado = condicoesEmCache.get(chave)
  if (guardado && guardado.ate > Date.now()) return guardado.valor
  try {
    const valor = { ...(await buscar()), consultadoEm: new Date().toISOString() }
    condicoesEmCache.set(chave, { valor, ate: Date.now() + minutos * 60 * 1000 })
    return valor
  } catch (erro) {
    logger.warn('frotas/condicoes', `${chave}: ${erro.message}`)
    /* a ultima resposta boa, se houver, vale mais que nada */
    if (guardado) return { ...guardado.valor, antigo: true }
    return { erro: erro.publico ?? 'Fonte indisponível agora. Tente de novo em alguns minutos.' }
  }
}

async function baixar(url, comoTexto = true) {
  const resposta = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Atmosfera LWN)', Accept: comoTexto ? 'text/html' : 'application/json' },
    signal: AbortSignal.timeout(10000),
  })
  if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`)
  return comoTexto ? resposta.text() : resposta.json()
}

const TENDENCIA = { ALTA: 'subindo', ESTAVEL: 'estável', BAIXA: 'caindo' }

async function transitoDaCet() {
  const html = await baixar('https://www.cetsp.com.br/')
  const regioes = []
  const padrao =
    /class="info (\w+)">\s*<h3>([^<]+)<\/h3>\s*<h4>([\d.,]+)\s*km<\/h4>[\s\S]*?class="desc">\s*\(([\d.,]+)%\)\s*<img[^>]*ico\/(\w+)\.gif/g
  for (const m of html.matchAll(padrao)) {
    regioes.push({
      chave: m[1].toLowerCase(),
      nome: m[2].trim(),
      km: Number(m[3].replace(/\./g, '').replace(',', '.')),
      parte: Number(m[4].replace(',', '.')),
      tendencia: TENDENCIA[m[5].toUpperCase()] ?? null,
    })
  }
  if (regioes.length === 0) throw new Error('o quadro "Trânsito Agora" da CET mudou de formato')
  return { regioes, total: regioes.reduce((s, r) => s + r.km, 0), fonte: 'CET' }
}

/* ------------------------------------------------------------
   Transito da GRANDE SAO PAULO (TomTom)

   Para cada corredor (domain/transito.js), um ponto em cada pista:
   o Traffic Flow do TomTom devolve a velocidade de agora e a sem
   transito daquele trecho, e a regua de domain/transito.js diz o
   nivel. A regiao leva o nivel da media dos trechos dela.

   O plano gratis do TomTom da 2.500 consultas por dia, e cada
   atualizacao gasta uma por ponto (~40). Por isso fica 20 minutos na
   memoria e so e buscado quando alguem abre a aba. A chave fica em
   TOMTOM_KEY (no .env e na Vercel).
   ------------------------------------------------------------ */

const recusado = (mensagem, publico) => Object.assign(new Error(mensagem), { publico })

async function velocidadeNoPonto(chave, ponto) {
  const url =
    'https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/18/json' +
    `?unit=KMPH&point=${ponto.lat},${ponto.lon}&key=${encodeURIComponent(chave)}`
  const resposta = await fetch(url, { signal: AbortSignal.timeout(8000) })
  if (resposta.status === 429) {
    throw recusado('TomTom 429', 'O limite diário de consultas do TomTom acabou. Volta a funcionar amanhã.')
  }
  if (resposta.status === 401 || resposta.status === 403) {
    throw recusado(`TomTom ${resposta.status}`, 'A chave do TomTom foi recusada. Confira TOMTOM_KEY.')
  }
  if (!resposta.ok) throw new Error(`TomTom HTTP ${resposta.status}`)
  const f = (await resposta.json())?.flowSegmentData
  if (!f || !(f.freeFlowSpeed > 0)) throw new Error('TomTom sem dados no ponto')
  return {
    atual: Math.round(f.currentSpeed),
    semTransito: Math.round(f.freeFlowSpeed),
    interditado: f.roadClosure === true,
    nivel: nivelPelaVelocidade(f.currentSpeed, f.freeFlowSpeed, f.roadClosure === true),
  }
}

/** Roda `fazer` em cada item, `juntos` de cada vez (o TomTom limita por segundo). */
async function emLotes(itens, juntos, fazer) {
  const saida = new Array(itens.length)
  let proximo = 0
  const trabalhador = async () => {
    while (proximo < itens.length) {
      const i = proximo++
      saida[i] = await fazer(itens[i]).then(
        (valor) => ({ valor }),
        (erro) => ({ erro }),
      )
    }
  }
  await Promise.all(Array.from({ length: Math.min(juntos, itens.length) }, trabalhador))
  return saida
}

async function transitoDaRegiao() {
  const chave = process.env.TOMTOM_KEY
  if (!chave) throw recusado('sem TOMTOM_KEY', 'O trânsito da região metropolitana ainda não foi configurado (TOMTOM_KEY).')

  const pontos = CORREDORES.flatMap((c) => c.pontos.map((p) => ({ corredor: c, ...p })))
  /* limite estourado ou chave recusada: para de gastar consulta nos outros pontos */
  let parou = null
  const lidos = await emLotes(pontos, 4, async (p) => {
    if (parou) throw parou
    try {
      return await velocidadeNoPonto(chave, p)
    } catch (erro) {
      if (erro.publico) parou = erro
      throw erro
    }
  })

  /* limite ou chave recusada: o motivo vale mais que "indisponivel" */
  const recusa = lidos.find((l) => l.erro?.publico)?.erro
  if (recusa && lidos.every((l) => l.erro)) throw recusa
  if (lidos.every((l) => l.erro)) throw lidos[0].erro

  const corredores = CORREDORES.map((c) => ({
    id: c.id,
    nome: c.nome,
    regiao: c.regiao,
    sentidos: [],
  }))
  const porId = Object.fromEntries(corredores.map((c) => [c.id, c]))
  const razoes = {}
  pontos.forEach((p, i) => {
    const lido = lidos[i].valor
    if (!lido) return
    porId[p.corredor.id].sentidos.push({ sentido: p.sentido, ...lido })
    ;(razoes[p.corredor.regiao] ??= []).push(lido.interditado ? 0 : Math.min(1, lido.atual / lido.semTransito))
  })

  const regioes = REGIOES.map((r) => {
    const lista = razoes[r.id] ?? []
    const media = lista.length ? lista.reduce((s, x) => s + x, 0) / lista.length : null
    return {
      id: r.id,
      nome: r.nome,
      cidades: r.cidades,
      nivel: media === null ? null : nivelPelaVelocidade(media, 1),
      trechos: lista.length,
    }
  })

  return {
    regioes,
    corredores: corredores.filter((c) => c.sentidos.length > 0),
    faltaram: lidos.filter((l) => l.erro).length,
    fonte: 'TomTom',
  }
}

const GRAU = { 'Perigo Potencial': 1, Perigo: 2, 'Grande Perigo': 3 }

/* os avisos do INMET que pegam algum municipio da regiao metropolitana */
async function alertasDoInmet() {
  const dados = await baixar('https://apiprevmet3.inmet.gov.br/avisos/ativos', false)
  const naRegiao = [...(dados.hoje ?? []), ...(dados.futuro ?? [])]
    .map((a) => ({
      ...a,
      cidades: String(a.geocodes ?? '')
        .split(',')
        .map((g) => MUNICIPIOS_RMSP[g.trim()])
        .filter(Boolean),
    }))
    .filter((a) => a.cidades.length > 0)
  /* um por aviso e dia, com o grau mais alto e as cidades de todos os graus */
  const porChave = new Map()
  for (const a of naRegiao) {
    const chave = `${a.descricao}|${String(a.inicio ?? '').slice(0, 10)}`
    const atual = porChave.get(chave)
    const cidades = new Set([...(atual?.cidades ?? []), ...a.cidades])
    const vence = !atual || (GRAU[a.severidade] ?? 0) > (GRAU[atual.severidade] ?? 0)
    porChave.set(chave, { ...(vence ? a : atual), cidades: [...cidades] })
  }
  const ordemDasCidades = Object.values(MUNICIPIOS_RMSP)
  const avisos = [...porChave.values()]
    .sort((x, y) => String(x.inicio).localeCompare(String(y.inicio)) || (GRAU[y.severidade] ?? 0) - (GRAU[x.severidade] ?? 0))
    .map((a) => ({
      descricao: a.descricao,
      severidade: a.severidade,
      cor: /^#[0-9a-f]{6}$/i.test(a.aviso_cor ?? '') ? a.aviso_cor : null,
      inicio: a.inicio,
      fim: a.fim,
      /* Sao Paulo primeiro, depois na ordem da lista */
      cidades: [...a.cidades].sort((x, y) => ordemDasCidades.indexOf(x) - ordemDasCidades.indexOf(y)),
      riscos: (a.riscos ?? []).map((r) => String(r).trim()).filter(Boolean),
      instrucoes: (a.instrucoes ?? []).map((r) => String(r).trim()).filter(Boolean),
    }))
  return { avisos, fonte: 'INMET' }
}

async function situacaoDoCge() {
  const html = await baixar('https://www.cgesp.org/v3/')
  const texto = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
  const alagamentos = texto.match(/Pontos de Alagamento:\s*(\d+)\s*ativos?/i)
  if (!alagamentos) throw new Error('a página do CGE mudou de formato')
  const potencial = [...texto.matchAll(/(Madrug\.|Manh[ãa]|Tarde|Noite)\s+.{0,60}?PT:\s*(Muito alto|Baixo|Moderado|Alto)/gi)].map(
    (m) => ({ periodo: m[1].startsWith('Madrug') ? 'Madrugada' : m[1], nivel: m[2] }),
  )
  const estado = texto.match(/Estado de (Alerta M[áa]ximo|Alerta|Aten[çc][ãa]o)/i)
  return {
    alagamentos: Number(alagamentos[1]),
    estado: estado ? `Estado de ${estado[1]}` : null,
    potencial: potencial.slice(0, 4),
    fonte: 'CGE',
  }
}

router.get('/condicoes', exigeSessao, exige(VER), async (_req, res) => {
  const [transito, cet, alertas, cge] = await Promise.all([
    lembrar('transito', 20, transitoDaRegiao),
    lembrar('cet', 5, transitoDaCet),
    lembrar('alertas', 10, alertasDoInmet),
    lembrar('cge', 10, situacaoDoCge),
  ])
  return res.json({ transito, cet, alertas, cge })
})

export default router
