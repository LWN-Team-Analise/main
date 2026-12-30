import { query } from './db.js'
import { Recusa, hojeNoBrasil, lerData, lerId, lerOpcao, lerTexto } from './rota.js'
import { NOME_DA_OBRA } from './estoque.js'
import { enderecoValido } from '../src/domain/licencas.js'
import { MODULO_POR_ID, RESULTADOS_ITEM } from '../src/domain/registrosExcelencia.js'

/* ============================================================
   Os registros da Excelencia (atualizacao 95): ler do banco e conferir o que
   a tela mandou. As rotas ficam em routes/excelencia.js, e o que cada tela
   tem, em src/domain/registrosExcelencia.js.
   ============================================================ */

/* ---------------- ler ---------------- */

const SELECT = `SELECT r.*, u.name AS responsavel, cl.nome AS cliente, coalesce(c.name, r.criado_por_nome) AS criador,
         (SELECT ${NOME_DA_OBRA} FROM obra o LEFT JOIN cliente cl ON cl.id = o.cliente_id WHERE o.id = r.obra_id) AS obra,
         (SELECT count(*)::int FROM exc_nota n WHERE n.registro_id = r.id AND n.tipo = 'comentario') AS comentarios
    FROM exc_registro r
    LEFT JOIN usuario u  ON u.id = r.responsavel_id
    LEFT JOIN usuario c  ON c.id = r.criado_por
    LEFT JOIN cliente cl ON cl.id = r.cliente_id`

const texto = (id) => (id === null || id === undefined ? '' : String(id))

/** As linhas do banco com as medicoes, as respostas e os arquivos de cada uma. */
async function montar(linhas) {
  const ids = linhas.map((l) => String(l.id))
  if (ids.length === 0) return []
  const dos = (sql) => query(sql, [ids]).then(({ rows }) => Map.groupBy(rows, (x) => String(x.registro_id)))
  const [valores, respostas, arquivos] = await Promise.all([
    dos(`SELECT v.id, v.registro_id, v.dia, v.valor, v.descricao, coalesce(u.name, v.feito_por_nome) AS por
           FROM exc_valor v LEFT JOIN usuario u ON u.id = v.feito_por
          WHERE v.registro_id = ANY($1::bigint[]) ORDER BY v.dia, v.id`),
    dos(`SELECT x.registro_id, x.usuario_id, u.name AS pessoa, x.resposta, x.comentario, x.versao, x.em
           FROM exc_resposta x JOIN usuario u ON u.id = x.usuario_id
          WHERE x.registro_id = ANY($1::bigint[]) ORDER BY x.em`),
    dos('SELECT id, registro_id, nome, tamanho FROM exc_arquivo WHERE registro_id = ANY($1::bigint[]) ORDER BY id'),
  ])
  return linhas.map((l) => {
    const id = String(l.id)
    return {
      id,
      modulo: l.modulo,
      titulo: l.titulo,
      situacao: l.situacao,
      responsavelId: texto(l.responsavel_id),
      responsavel: l.responsavel ?? null,
      clienteId: texto(l.cliente_id),
      cliente: l.cliente ?? null,
      obraId: texto(l.obra_id),
      obra: l.obra || null,
      prazo: l.prazo ?? '',
      dados: l.dados ?? {},
      origemId: texto(l.origem_id),
      criadoPorId: texto(l.criado_por),
      criadoPor: l.criador ?? null,
      criadoEm: l.criado_em,
      atualizadoEm: l.atualizado_em,
      encerradoEm: l.encerrado_em,
      comentarios: l.comentarios,
      valores: (valores.get(id) ?? []).map((v) => ({ id: String(v.id), dia: v.dia, valor: Number(v.valor), descricao: v.descricao ?? '', por: v.por })),
      respostas: (respostas.get(id) ?? []).map((x) => ({
        usuarioId: String(x.usuario_id),
        pessoa: x.pessoa,
        resposta: x.resposta,
        comentario: x.comentario ?? '',
        versao: x.versao,
        em: x.em,
      })),
      arquivos: (arquivos.get(id) ?? []).map((a) => ({ id: String(a.id), nome: a.nome, tamanho: Number(a.tamanho) })),
    }
  })
}

/** Os registros das telas pedidas, do mais novo ao mais antigo. */
export async function lerRegistros(modulos) {
  const { rows } = await query(`${SELECT} WHERE r.modulo = ANY($1::text[]) ORDER BY r.id DESC LIMIT 5000`, [modulos])
  return montar(rows)
}

export async function lerRegistro(modulo, id) {
  const { rows } = await query(`${SELECT} WHERE r.id = $1 AND r.modulo = $2`, [id, modulo])
  if (!rows[0]) throw new Recusa(404, 'Este registro não existe mais.')
  return (await montar(rows))[0]
}

/** O que nasceu deste registro ou aponta para ele (o POP de um processo, a publicacao de uma campanha). */
export async function lerLigados(registro, podeVer) {
  const { rows } = await query(
    `${SELECT} WHERE r.origem_id = $1::bigint OR r.id = $2::bigint
        OR $1::text IN (r.dados ->> 'processoId', r.dados ->> 'campanhaId', r.dados ->> 'indicadorId')
      ORDER BY r.id DESC LIMIT 200`,
    [registro.id, registro.origemId || null],
  )
  return rows
    .filter((l) => podeVer(l.modulo))
    .map((l) => ({
      id: String(l.id),
      modulo: l.modulo,
      titulo: l.titulo,
      situacao: l.situacao,
      prazo: l.prazo ?? '',
      responsavel: l.responsavel ?? null,
      origem: String(l.id) === registro.origemId,
    }))
}

/** As opcoes dos campos que apontam para outra tela: { processos: [{ id, titulo }] }. */
export async function lerOpcoesDe(modulo) {
  const telas = [...new Set(modulo.campos.filter((c) => c.tipo === 'registro').map((c) => c.modulo))]
  if (telas.length === 0) return {}
  const { rows } = await query('SELECT id, modulo, titulo FROM exc_registro WHERE modulo = ANY($1::text[]) ORDER BY lower(titulo)', [telas])
  return Object.fromEntries(telas.map((t) => [t, rows.filter((l) => l.modulo === t).map((l) => ({ id: String(l.id), titulo: l.titulo }))]))
}

/* ---------------- conferir ---------------- */

const vazio = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)

function lerNumero(valor, rotulo, { inteiro = false, minimo = -1e12, maximo = 1e12 } = {}) {
  if (vazio(valor)) return null
  const limpo = typeof valor === 'number' ? valor : String(valor).trim()
  const n = typeof limpo === 'number' ? limpo : Number(limpo.includes(',') ? limpo.replaceAll('.', '').replace(',', '.') : limpo)
  if (!Number.isFinite(n) || n < minimo || n > maximo || (inteiro && !Number.isInteger(n))) throw new Recusa(400, `Confira o campo ${rotulo}.`)
  return n
}
export { lerNumero }

function lerLista(valor, rotulo, maximo) {
  if (vazio(valor)) return []
  if (!Array.isArray(valor)) throw new Recusa(400, `Confira o campo ${rotulo}.`)
  if (valor.length > maximo) throw new Recusa(400, `${rotulo}: até ${maximo} itens.`)
  return valor
}

/* cada tipo de campo: (valor, campo) -> o valor limpo, ou null */
const LER = {
  texto: (v, c) => lerTexto(v, c.rotulo, c.max ?? 200),
  area: (v, c) => lerTexto(v, c.rotulo, c.max ?? 2000),
  link: (v, c) => {
    const url = lerTexto(v, c.rotulo, 1000)
    if (url && !enderecoValido(url)) throw new Recusa(400, `${c.rotulo}: precisa começar com https:// ou http://.`)
    return url
  },
  opcao: (v, c) => (vazio(v) ? null : lerOpcao(v, c.opcoes, c.rotulo)),
  data: (v, c) => lerData(v, c.rotulo),
  hora: (v, c) => {
    if (vazio(v)) return null
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw new Recusa(400, `Confira o campo ${c.rotulo}.`)
    return v
  },
  ano: (v, c) => {
    if (vazio(v)) return null
    if (!/^20\d\d$/.test(String(v))) throw new Recusa(400, `Confira o campo ${c.rotulo}.`)
    return String(v)
  },
  dinheiro: (v, c) => lerNumero(v, c.rotulo, { inteiro: true, minimo: 0, maximo: 100_000_000_000 }),
  inteiro: (v, c) => lerNumero(v, c.rotulo, { inteiro: true, minimo: 0, maximo: c.maximo ?? 1_000_000_000 }),
  numero: (v, c) => lerNumero(v, c.rotulo),
  setor: async (v) => {
    if (vazio(v)) return null
    const { rows } = await query('SELECT 1 FROM cargo WHERE chave = $1', [String(v)])
    if (!rows[0]) throw new Recusa(400, 'Esse setor não existe mais.')
    return String(v)
  },
  registro: async (v, c) => {
    const id = vazio(v) ? null : lerId(v)
    if (!id) return null
    const { rows } = await query('SELECT 1 FROM exc_registro WHERE id = $1 AND modulo = $2', [id, c.modulo])
    if (!rows[0]) throw new Recusa(400, `${c.rotulo}: o item escolhido não existe mais.`)
    return id
  },
  pessoas: (v, c) => [...new Set(lerLista(v, c.rotulo, 30).map(lerId).filter(Boolean))],
  etapas: (v, c) =>
    lerLista(v, c.rotulo, 40)
      .map((x) => ({ texto: lerTexto(x?.texto, c.rotulo, 500), quem: lerTexto(x?.quem, 'Quem faz', 120) ?? '' }))
      .filter((x) => x.texto),
  marcas: (v, c) =>
    lerLista(v, c.rotulo, 60)
      .map((x) => ({ texto: lerTexto(x?.texto, c.rotulo, 300), feita: x?.feita === true }))
      .filter((x) => x.texto),
  verificacao: (v, c) =>
    lerLista(v, c.rotulo, 100)
      .map((x) => ({
        texto: lerTexto(x?.texto, c.rotulo, 500),
        resultado: x?.resultado ? lerOpcao(x.resultado, RESULTADOS_ITEM, 'Resultado') : '',
        observacao: lerTexto(x?.observacao, 'Observação', 1000) ?? '',
      }))
      .filter((x) => x.texto),
}
LER.pastilhas = LER.opcao

/**
 * O corpo conferido: { colunas, dados }, so com o que veio. Ao criar
 * (`novo`), o obrigatorio que nao veio tambem e recusado.
 */
export async function lerCorpo(modulo, corpo = {}, { novo = false } = {}) {
  const colunas = {}
  const veio = (nome) => novo || corpo[nome] !== undefined
  const obrigar = (valor, rotulo) => {
    if (vazio(valor)) throw new Recusa(400, `Preencha: ${rotulo}.`)
    return valor
  }

  if (veio('titulo')) colunas.titulo = lerTexto(corpo.titulo, modulo.titulo.rotulo, modulo.titulo.max ?? 200, { obrigatorio: true })
  if (veio('situacao')) colunas.situacao = lerOpcao(corpo.situacao ?? modulo.situacoes[0].id, modulo.situacoes, 'Situação')
  if (modulo.cliente && veio('clienteId')) {
    colunas.cliente_id = lerId(corpo.clienteId)
    if (modulo.cliente.obrigatorio) obrigar(colunas.cliente_id, 'Cliente')
  }
  if (modulo.obra && veio('obraId')) colunas.obra_id = lerId(corpo.obraId)
  if (modulo.responsavel && veio('responsavelId')) {
    colunas.responsavel_id = lerId(corpo.responsavelId)
    if (modulo.responsavel.obrigatorio) obrigar(colunas.responsavel_id, modulo.responsavel.rotulo)
  }
  if (modulo.prazo && veio('prazo')) {
    colunas.prazo = lerData(corpo.prazo, modulo.prazo.rotulo)
    if (modulo.prazo.obrigatorio) obrigar(colunas.prazo, modulo.prazo.rotulo)
  }

  const dados = {}
  for (const campo of modulo.campos) {
    const valor = corpo.dados?.[campo.id]
    if (valor === undefined && !(novo && campo.obrigatorio)) continue
    dados[campo.id] = await LER[campo.tipo](valor, campo)
    if (campo.obrigatorio) obrigar(dados[campo.id], campo.rotulo)
  }
  return { colunas, dados }
}

/** O que so da para conferir com o registro inteiro na mao. */
export function conferirInteiro(modulo, { situacao, prazo, dados }) {
  const falta = modulo.exige?.[situacao]
  if (falta && vazio(dados[falta])) {
    const { rotulo } = modulo.campos.find((c) => c.id === falta)
    const { rotulo: destino } = modulo.situacoes.find((s) => s.id === situacao)
    throw new Recusa(400, `Para marcar como "${destino}", preencha: ${rotulo}.`)
  }
  if (dados.inicio && prazo && prazo < dados.inicio) throw new Recusa(400, `${modulo.prazo.rotulo}: não pode ser antes do início.`)
  if (modulo.id === 'metas' && Number(dados.alvo) === Number(dados.inicial)) {
    throw new Recusa(400, 'O valor que queremos precisa ser diferente do valor de hoje.')
  }
  if (modulo.id === 'decisoes-e-aprovacoes' && situacao === 'pendente' && vazio(dados.aprovadores)) {
    throw new Recusa(400, 'Escolha quem aprova. Se já foi decidido, use a situação "Já decidida".')
  }
}

const canonico = (v) =>
  Array.isArray(v)
    ? v.map(canonico)
    : v && typeof v === 'object'
      ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonico(v[k])]))
      : v
/** Iguais mesmo com as chaves em outra ordem (o jsonb reordena), e vazio e vazio. */
export const iguais = (a, b) => (vazio(a) && vazio(b)) || JSON.stringify(canonico(a)) === JSON.stringify(canonico(b))

/** O dia da medicao: o mes ('2026-12') vira o dia 1. Nunca no futuro. */
export function lerDiaDoValor(modulo, valor) {
  const hoje = hojeNoBrasil()
  const mensal = modulo.valores === 'mes'
  const dia = mensal
    ? /^\d{4}-(0[1-9]|1[0-2])$/.test(String(valor ?? ''))
      ? `${valor}-01`
      : null
    : lerData(valor, 'data')
  if (!dia) throw new Recusa(400, mensal ? 'Escolha o mês.' : 'Escolha a data.')
  if (dia > hoje || dia < '2000-01-01') throw new Recusa(400, 'A data não pode ser no futuro.')
  return dia
}

export const moduloDaRota = (req) => {
  const modulo = MODULO_POR_ID[req.params.modulo]
  if (!modulo) throw new Recusa(404, 'Não encontrado.')
  return modulo
}
