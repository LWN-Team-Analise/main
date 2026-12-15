import { Router } from 'express'
import { emTransacao, query } from '../db.js'
import { exige, exigeSessao, tratar } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { acertarSituacoes } from '../situacaoDosItens.js'
import { itemMudouDeDono } from '../itensDaPessoa.js'
import {
  CAMPOS_EQUIPAMENTO,
  SITUACAO_AUTOMATICA,
  SITUACOES_EQUIPAMENTO,
  TIPOS_EQUIPAMENTO,
  ehKit,
  situacaoDoEquipamento,
  tipoDoEquipamento,
} from '../../src/domain/equipamentos.js'

/* ============================================================
   /api/equipamentos — NOTEBOOKS E PCS (atualizacao 59)

     GET    /       { equipamentos } — todos, com o responsavel
     POST   /       cadastra
     PUT    /:id    edita
     DELETE /:id    apaga

   Ver e `ver_equipamentos`; cadastrar, editar e apagar e
   `editar_equipamentos` (a Area da excelencia).

   A situacao em uso / disponivel e automatica (server/situacaoDosItens.js):
   o corpo so escolhe manutencao ou baixado; qualquer outra coisa
   ('automatica', 'em_uso'...) vira a conta de quem esta com o item.

   O item com responsavel acompanha a pessoa (server/itensDaPessoa.js):
   mudou o "Com quem esta", ele vai para o assento dela na planta.
   ============================================================ */

const router = Router()

const VER = 'ver_equipamentos'
const EDITAR = 'editar_equipamentos'

const texto = (valor) => String(valor ?? '').trim()
const idValido = (valor) => /^\d{1,18}$/.test(String(valor ?? ''))
const dataOuNula = (valor) => {
  const t = texto(valor)
  return /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(t)) ? t : null
}

/* o nome da coluna de cada campo de texto (so daqui, nunca do corpo) */
const COLUNA = {
  marca: 'marca',
  modelo: 'modelo',
  patrimonio: 'patrimonio',
  numeroSerie: 'numero_serie',
  processador: 'processador',
  memoria: 'memoria',
  armazenamento: 'armazenamento',
  sistema: 'sistema',
  local: 'local',
  observacao: 'observacao',
  /* quem usa sem ter cadastro no sistema: o nome e o setor escritos a mao
     (o botao + do cadastro, atualizacao 66). E isso OU o responsavel_id */
  quemUsa: 'quem_usa',
  quemUsaSetor: 'quem_usa_setor',
  /* o que vem no kit (atualizacao 76) */
  kitItens: 'kit_itens',
}
/* a coluna do kit so entra na gravacao de um kit: os outros tipos seguem
   gravando num banco sem a atualizacao 76 */
const colunasPara = (...tipos) => Object.keys(COLUNA).filter((c) => c !== 'kitItens' || tipos.some(ehKit))

function falhou(erro, res, onde) {
  if (erro.code === '42703' && String(erro.message ?? '').includes('quem_usa')) {
    return res.status(503).json({ erro: 'O banco ainda não tem quem usa sem cadastro (falta rodar a atualização 66 em core/db).' })
  }
  if (erro.code === '42703' && String(erro.message ?? '').includes('kit_itens')) {
    return res.status(503).json({ erro: 'O banco ainda não tem o tipo Kit (falta rodar a atualização 76).', campo: 'tipo' })
  }
  if (erro.code === '42P01' || erro.code === '42703') {
    return res.status(503).json({ erro: 'O banco ainda não tem o inventário (atualização 59 em core/db).' })
  }
  if (erro.code === '23505') {
    return res.status(409).json({ erro: 'Já existe um equipamento com esta TAG.', campo: 'patrimonio' })
  }
  if (erro.code === '23503') return res.status(400).json({ erro: 'O responsável escolhido não existe mais.', campo: 'responsavelId' })
  /* tipo novo (mouse, kit...) num banco sem a atualizacao 65 ou a 76 */
  if (erro.code === '23514' && String(erro.constraint ?? '').includes('tipo')) {
    return res.status(503).json({ erro: 'Este tipo ainda não existe no banco (falta rodar a atualização 76).', campo: 'tipo' })
  }
  return tratar(erro, res, onde)
}

const paraEquipamento = (l) => ({
  id: String(l.id),
  tipo: l.tipo,
  situacao: l.situacao,
  ...Object.fromEntries(Object.entries(COLUNA).map(([campo, coluna]) => [campo, l[coluna] ?? ''])),
  responsavelId: l.responsavel_id ? String(l.responsavel_id) : null,
  responsavelNome: l.responsavel_nome ?? null,
  /* o posto da planta do escritorio onde o item esta (atualizacao 65) */
  plantaSalaId: l.planta_sala_id ? String(l.planta_sala_id) : null,
  plantaPosto: l.planta_sala_id ? l.planta_posto ?? null : null,
  aquisicao: l.aquisicao_iso ?? null,
  garantiaAte: l.garantia_iso ?? null,
  atualizadoEm: l.atualizado_em,
  atualizadoPorNome: l.atualizado_por_nome ?? null,
})

const CONSULTA = `
  SELECT e.*, to_char(e.aquisicao, 'YYYY-MM-DD') AS aquisicao_iso, to_char(e.garantia_ate, 'YYYY-MM-DD') AS garantia_iso,
         r.name AS responsavel_nome, a.name AS atualizado_por_nome
    FROM equipamento_ti e
    LEFT JOIN usuario r ON r.id = e.responsavel_id
    LEFT JOIN usuario a ON a.id = e.atualizado_por`

/** O corpo do cadastro, conferido — ou { erro, campo }. */
function lerEquipamento(corpo) {
  const tipo = texto(corpo?.tipo)
  const escolhida = texto(corpo?.situacao) || SITUACAO_AUTOMATICA
  if (!TIPOS_EQUIPAMENTO.some((t) => t.id === tipo)) return { erro: 'Escolha o tipo.', campo: 'tipo' }
  if (escolhida !== SITUACAO_AUTOMATICA && !SITUACOES_EQUIPAMENTO.some((s) => s.id === escolhida)) {
    return { erro: 'Escolha a situação.', campo: 'situacao' }
  }
  const campos = {}
  for (const [campo, maximo] of Object.entries(CAMPOS_EQUIPAMENTO)) {
    const valor = texto(corpo?.[campo])
    if (valor.length > maximo) return { erro: `Vai até ${maximo} caracteres.`, campo }
    campos[campo] = valor || null
  }
  if (!ehKit(tipo)) campos.kitItens = null
  /* o kit pode juntar marcas diferentes: nele ela e opcional */
  if (!ehKit(tipo) && !campos.marca && !campos.modelo) return { erro: 'Informe a marca.', campo: 'marca' }
  const responsavelId = idValido(corpo?.responsavelId) ? String(corpo.responsavelId) : null
  /* alguem da equipe OU o nome e o setor escritos de quem nao tem cadastro */
  if (responsavelId) {
    campos.quemUsa = null
    campos.quemUsaSetor = null
  } else if (campos.quemUsaSetor && !campos.quemUsa) {
    return { erro: 'Escreva o nome de quem usa.', campo: 'quemUsa' }
  }
  /* sem o posto da planta: a rota acerta depois de gravar (acertarSituacoes) */
  const situacao = situacaoDoEquipamento({ situacao: escolhida, responsavelId, quemUsa: campos.quemUsa })
  return { tipo, situacao, campos, responsavelId, aquisicao: dataOuNula(corpo?.aquisicao), garantiaAte: dataOuNula(corpo?.garantiaAte) }
}

async function lerUm(id) {
  const { rows } = await query(`${CONSULTA} WHERE e.id = $1`, [id])
  return rows[0] ? paraEquipamento(rows[0]) : null
}

/* a primeira lista de cada servidor acerta a situacao dos itens da planta
   pela regra (em uso so com alguem): desfaz o "em uso" que a versao de
   2278bbd deu ao item no assento vazio. Uma consulta so; nada a mudar,
   nada e gravado */
let planta = null

router.get('/', exigeSessao, exige(VER), async (_req, res) => {
  try {
    planta ??= acertarSituacoes({ naPlanta: true })
    await planta
    const { rows } = await query(`${CONSULTA} ORDER BY e.situacao = 'baixado', e.tipo, lower(coalesce(e.patrimonio, e.modelo, ''))`)
    return res.json({ equipamentos: rows.map(paraEquipamento) })
  } catch (erro) {
    return falhou(erro, res, 'equipamentos/listar')
  }
})

router.post('/', exigeSessao, exige(EDITAR), async (req, res) => {
  const lido = lerEquipamento(req.body)
  if (lido.erro) return res.status(400).json(lido)
  const colunas = colunasPara(lido.tipo)
  try {
    const id = await emTransacao(async (db) => {
      const { rows } = await db.query(
        `INSERT INTO equipamento_ti
           (tipo, situacao, ${colunas.map((c) => COLUNA[c]).join(', ')}, responsavel_id, aquisicao, garantia_ate, atualizado_por)
         VALUES ($1, $2, ${colunas.map((_, i) => `$${i + 3}`).join(', ')}, $${colunas.length + 3}, $${colunas.length + 4},
                 $${colunas.length + 5}, $${colunas.length + 6})
         RETURNING id`,
        [lido.tipo, lido.situacao, ...colunas.map((c) => lido.campos[c]), lido.responsavelId, lido.aquisicao, lido.garantiaAte, req.dono.sub],
      )
      await itemMudouDeDono(db, rows[0].id, null, req.dono.sub)
      return rows[0].id
    })
    await acertarSituacoes({ itens: [id] })
    const equipamento = await lerUm(id)
    await registrarAtividade(req, {
      acao: 'equipamento.cadastrado',
      categoria: 'equipamento',
      entidade: ['equipamento', id],
      descricao: 'Equipamento cadastrado',
      detalhes: { tipo: tipoDoEquipamento({ tipo: lido.tipo, ...lido.campos }), modelo: [lido.campos.marca, lido.campos.modelo].filter(Boolean).join(' '), patrimonio: lido.campos.patrimonio },
    })
    return res.status(201).json({ equipamento })
  } catch (erro) {
    return falhou(erro, res, 'equipamentos/cadastrar')
  }
})

router.put('/:id', exigeSessao, exige(EDITAR), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).json({ erro: 'Equipamento não encontrado.' })
  const lido = lerEquipamento(req.body)
  if (lido.erro) return res.status(400).json(lido)
  try {
    const achou = await emTransacao(async (db) => {
      const { rows: antes } = await db.query('SELECT tipo, responsavel_id FROM equipamento_ti WHERE id = $1 FOR UPDATE', [req.params.id])
      if (!antes[0]) return false
      const colunas = colunasPara(lido.tipo, antes[0].tipo)
      await db.query(
        `UPDATE equipamento_ti
            SET tipo = $1, situacao = $2,
                ${colunas.map((c, i) => `${COLUNA[c]} = $${i + 3}`).join(', ')},
                responsavel_id = $${colunas.length + 3}, aquisicao = $${colunas.length + 4},
                garantia_ate = $${colunas.length + 5}, atualizado_por = $${colunas.length + 6}, atualizado_em = now()
          WHERE id = $${colunas.length + 7}`,
        [
          lido.tipo,
          lido.situacao,
          ...colunas.map((c) => lido.campos[c]),
          lido.responsavelId,
          lido.aquisicao,
          lido.garantiaAte,
          req.dono.sub,
          req.params.id,
        ],
      )
      await itemMudouDeDono(db, req.params.id, antes[0], req.dono.sub)
      return true
    })
    if (!achou) return res.status(404).json({ erro: 'Equipamento não encontrado.' })
    /* no posto de alguem da planta, o item sem dono continua em uso */
    await acertarSituacoes({ itens: [req.params.id] })
    const equipamento = await lerUm(req.params.id)
    await registrarAtividade(req, {
      acao: 'equipamento.editado',
      categoria: 'equipamento',
      entidade: ['equipamento', req.params.id],
      descricao: 'Equipamento editado',
      detalhes: {
        tipo: tipoDoEquipamento({ tipo: lido.tipo, ...lido.campos }),
        patrimonio: lido.campos.patrimonio,
        /* alguem da equipe, ou o nome e o setor de quem nao tem cadastro */
        quem_usa: equipamento?.responsavelNome ?? ([lido.campos.quemUsa, lido.campos.quemUsaSetor].filter(Boolean).join(' · ') || null),
      },
    })
    return res.json({ equipamento })
  } catch (erro) {
    return falhou(erro, res, 'equipamentos/editar')
  }
})

router.delete('/:id', exigeSessao, exige(EDITAR), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).json({ erro: 'Equipamento não encontrado.' })
  try {
    const { rows } = await query('DELETE FROM equipamento_ti WHERE id = $1 RETURNING tipo, marca, modelo, patrimonio', [
      req.params.id,
    ])
    if (!rows[0]) return res.status(404).json({ erro: 'Equipamento não encontrado.' })
    await registrarAtividade(req, {
      acao: 'equipamento.apagado',
      categoria: 'equipamento',
      entidade: ['equipamento', req.params.id],
      descricao: 'Equipamento apagado',
      detalhes: { tipo: tipoDoEquipamento(rows[0]), modelo: [rows[0].marca, rows[0].modelo].filter(Boolean).join(' '), patrimonio: rows[0].patrimonio },
    })
    return res.status(204).end()
  } catch (erro) {
    return falhou(erro, res, 'equipamentos/apagar')
  }
})

export default router
