import { Router } from 'express'
import { pool, query } from '../db.js'
import { cargoPode, exige, exigeSessao, meuCargo, tratar } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { acertarSituacoes } from '../situacaoDosItens.js'
import { SALAS_INICIAIS, SALA_MAXIMA, SALA_MINIMA, ehPosto, limparElementos } from '../../src/domain/planta.js'
import { nomeDoEquipamento } from '../../src/domain/equipamentos.js'

/* ============================================================
   /api/planta — A PLANTA DO ESCRITORIO (atualizacao 65), dentro do
   Inventario (src/domain/planta.js)

     GET    /                 { salas } — na primeira vez, grava as tres
                              salas do PDF (Principal, Comercial, Sala de
                              reuniao)
     POST   /salas            { nome, largura, altura } -> { sala }
     PUT    /salas/:id        { nome, largura, altura, elementos,
                              atualizadoEm } -> { sala }. atualizadoEm e o
                              da sala como a tela a leu: mudou no meio
                              (outra pessoa salvou), 409 com campo 'versao'
     DELETE /salas/:id        a sala sai; os itens dela ficam sem posto
     PUT    /itens/:id        { salaId, postoId, trocaCom? } poe o item no
                              posto: o item sem posto, ou o DISPONIVEL que
                              esta em outro lugar (o armario), que sai de
                              la; o que esta em uso em outro posto da 409
                              (retira-se de la primeiro). Colocado num
                              posto, o item fica em uso (no armario,
                              disponivel); salaId null tira do posto e ele
                              volta a disponivel. trocaCom: o item que sai
                              desse posto no mesmo gesto (o "Trocar")

   Ver e `ver_planta` (ou `editar_planta`); o resto e `editar_planta`.
   ============================================================ */

const router = Router()

const EDITAR = 'editar_planta'
const idValido = (valor) => /^\d{1,18}$/.test(String(valor ?? ''))
const texto = (valor) => String(valor ?? '').trim()

/* o nome do posto no historico: o do posto avulso, o do armario ou quem senta na cadeira */
const nomeDoPosto = (el) =>
  el.tipo === 'posto'
    ? el.nome || (el.equipamento ? 'Equipamento' : 'Posto')
    : el.tipo === 'bloco'
      ? el.rotulo || 'Armário'
      : el.apelido || el.posto?.apelido || 'Assento'

/* ver: quem ve a planta ou quem edita */
async function podeVer(req, res, next) {
  try {
    const cargo = await meuCargo(req.dono.sub)
    if (cargoPode(cargo, 'ver_planta') || cargoPode(cargo, EDITAR)) return next()
    return res.status(403).json({ erro: 'Seu setor não tem permissão para ver a planta do escritório.' })
  } catch (erro) {
    return tratar(erro, res, 'planta/permissao')
  }
}

function falhou(erro, res, onde) {
  if (erro.code === '42P01' || erro.code === '42703') {
    return res.status(503).json({ erro: 'O banco ainda não tem a planta do escritório (falta rodar a atualização 65).' })
  }
  return tratar(erro, res, onde)
}

const paraSala = (l) => ({
  id: String(l.id),
  nome: l.nome,
  ordem: l.ordem,
  largura: l.largura,
  altura: l.altura,
  elementos: Array.isArray(l.elementos) ? l.elementos : [],
  atualizadoEm: l.atualizado_em instanceof Date ? l.atualizado_em.toISOString() : l.atualizado_em,
  atualizadoPorNome: l.atualizado_por_nome ?? null,
})

const CONSULTA = `
  SELECT s.*, u.name AS atualizado_por_nome
    FROM planta_sala s LEFT JOIN usuario u ON u.id = s.atualizado_por`

const tamanho = (valor, padrao) => {
  const n = Math.round(Number(valor))
  if (!Number.isFinite(n)) return padrao
  return Math.min(SALA_MAXIMA, Math.max(SALA_MINIMA, n))
}

/**
 * As tres salas do PDF, na primeira vez que alguem abre a planta. A
 * marca na configuracao garante uma vez so: apagar todas as salas depois
 * nao faz elas voltarem.
 */
async function semearSeFaltar() {
  const cliente = await pool.connect()
  try {
    await cliente.query('BEGIN')
    const { rows } = await cliente.query(
      `INSERT INTO configuracao (chave, valor) VALUES ('marco_planta_inicial', 'as tres salas do PDF gravadas')
       ON CONFLICT (chave) DO NOTHING RETURNING chave`,
    )
    if (rows[0]) {
      for (const sala of SALAS_INICIAIS()) {
        await cliente.query(
          'INSERT INTO planta_sala (nome, ordem, largura, altura, elementos) VALUES ($1, $2, $3, $4, $5)',
          [sala.nome, sala.ordem, sala.largura, sala.altura, JSON.stringify(limparElementos(sala.elementos))],
        )
      }
    }
    await cliente.query('COMMIT')
  } catch (erro) {
    await cliente.query('ROLLBACK').catch(() => {})
    throw erro
  } finally {
    cliente.release()
  }
}

router.get('/', exigeSessao, podeVer, async (_req, res) => {
  try {
    await semearSeFaltar()
    const { rows } = await query(`${CONSULTA} ORDER BY s.ordem, s.id`)
    return res.json({ salas: rows.map(paraSala) })
  } catch (erro) {
    return falhou(erro, res, 'planta/ler')
  }
})

router.post('/salas', exigeSessao, exige(EDITAR), async (req, res) => {
  const nome = texto(req.body?.nome).slice(0, 60)
  if (!nome) return res.status(400).json({ erro: 'Dê um nome à sala.', campo: 'nome' })
  try {
    const { rows } = await query(
      `INSERT INTO planta_sala (nome, ordem, largura, altura, atualizado_por)
       VALUES ($1, (SELECT coalesce(max(ordem), 0) + 1 FROM planta_sala), $2, $3, $4)
       RETURNING id`,
      [nome, tamanho(req.body?.largura, 800), tamanho(req.body?.altura, 500), req.dono.sub],
    )
    const { rows: sala } = await query(`${CONSULTA} WHERE s.id = $1`, [rows[0].id])
    await registrarAtividade(req, {
      acao: 'planta.sala_criada',
      categoria: 'equipamento',
      entidade: ['planta_sala', rows[0].id],
      descricao: 'Sala criada na planta do escritório',
      detalhes: { sala: nome },
    })
    return res.status(201).json({ sala: paraSala(sala[0]) })
  } catch (erro) {
    return falhou(erro, res, 'planta/criar')
  }
})

router.put('/salas/:id', exigeSessao, exige(EDITAR), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).json({ erro: 'Sala não encontrada.' })
  const nome = texto(req.body?.nome).slice(0, 60)
  if (!nome) return res.status(400).json({ erro: 'Dê um nome à sala.', campo: 'nome' })
  const elementos = limparElementos(req.body?.elementos)
  try {
    const { rows: antes } = await query('SELECT atualizado_em FROM planta_sala WHERE id = $1', [req.params.id])
    if (!antes[0]) return res.status(404).json({ erro: 'Sala não encontrada.' })
    const lida = req.body?.atualizadoEm ? new Date(req.body.atualizadoEm).getTime() : null
    if (lida !== null && lida !== new Date(antes[0].atualizado_em).getTime()) {
      return res.status(409).json({
        erro: 'Alguém salvou esta sala agora há pouco. A planta foi recarregada: confira e faça de novo.',
        campo: 'versao',
      })
    }
    await query(
      `UPDATE planta_sala
          SET nome = $1, largura = $2, altura = $3, elementos = $4, atualizado_em = now(), atualizado_por = $5
        WHERE id = $6`,
      [nome, tamanho(req.body?.largura, 800), tamanho(req.body?.altura, 500), JSON.stringify(elementos), req.dono.sub, req.params.id],
    )
    /* o posto que saiu do desenho leva os itens para "sem posto" */
    const postos = elementos.filter(ehPosto).map((e) => e.id)
    const { rows: soltos } = await query(
      `UPDATE equipamento_ti SET planta_sala_id = NULL, planta_posto = NULL, atualizado_em = now(), atualizado_por = $3
        WHERE planta_sala_id = $1 AND NOT (planta_posto = ANY ($2))
        RETURNING id`,
      [req.params.id, postos, req.dono.sub],
    )
    /* a pessoa do posto mudou (ou o posto saiu): em uso / disponivel dos itens */
    await acertarSituacoes({ sala: req.params.id, itens: soltos.map((l) => l.id) })
    const { rows } = await query(`${CONSULTA} WHERE s.id = $1`, [req.params.id])
    await registrarAtividade(req, {
      acao: 'planta.sala_salva',
      categoria: 'equipamento',
      entidade: ['planta_sala', req.params.id],
      descricao: 'Planta do escritório alterada',
      detalhes: { sala: nome, elementos: `${elementos.length} elemento(s)`, postos: `${postos.length} assento(s)` },
    })
    return res.json({ sala: paraSala(rows[0]) })
  } catch (erro) {
    return falhou(erro, res, 'planta/salvar')
  }
})

router.delete('/salas/:id', exigeSessao, exige(EDITAR), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).json({ erro: 'Sala não encontrada.' })
  try {
    const { rows: soltos } = await query(
      'UPDATE equipamento_ti SET planta_sala_id = NULL, planta_posto = NULL WHERE planta_sala_id = $1 RETURNING id',
      [req.params.id],
    )
    const { rows } = await query('DELETE FROM planta_sala WHERE id = $1 RETURNING nome', [req.params.id])
    if (!rows[0]) return res.status(404).json({ erro: 'Sala não encontrada.' })
    /* sem posto, o item sem dono fica disponivel */
    await acertarSituacoes({ itens: soltos.map((l) => l.id) })
    await registrarAtividade(req, {
      acao: 'planta.sala_excluida',
      categoria: 'equipamento',
      entidade: ['planta_sala', req.params.id],
      descricao: 'Sala excluída da planta do escritório',
      detalhes: { sala: rows[0].nome },
    })
    return res.status(204).end()
  } catch (erro) {
    return falhou(erro, res, 'planta/excluir')
  }
})

/* o item como a lista do inventario o mostra, so com o que muda aqui
   (a situacao: em uso no posto com pessoa, disponivel sem ninguem) */
const paraPosto = (l) => ({
  id: String(l.id),
  plantaSalaId: l.planta_sala_id ? String(l.planta_sala_id) : null,
  plantaPosto: l.planta_posto ?? null,
  situacao: l.situacao,
})

router.put('/itens/:id', exigeSessao, exige(EDITAR), async (req, res) => {
  if (!idValido(req.params.id)) return res.status(404).json({ erro: 'Equipamento não encontrado.' })
  const salaId = req.body?.salaId == null ? null : String(req.body.salaId)
  const postoId = salaId ? texto(req.body?.postoId) : null
  const trocaCom = req.body?.trocaCom == null ? null : String(req.body.trocaCom)
  if (salaId && (!idValido(salaId) || !/^[\w-]{1,40}$/.test(postoId))) {
    return res.status(400).json({ erro: 'Escolha o assento.' })
  }
  if (trocaCom && (!idValido(trocaCom) || trocaCom === String(req.params.id))) {
    return res.status(400).json({ erro: 'Escolha outro item para a troca.' })
  }

  const cliente = await pool.connect()
  try {
    let posto = null
    let nomeDaSala = null
    if (salaId) {
      const { rows } = await cliente.query('SELECT nome, elementos FROM planta_sala WHERE id = $1', [salaId])
      if (!rows[0]) return res.status(404).json({ erro: 'Sala não encontrada.' })
      /* limpos: o armario antigo (bloco sem variante) ja vale como posto */
      posto = limparElementos(rows[0].elementos).find((e) => e.id === postoId && ehPosto(e))
      if (!posto) return res.status(404).json({ erro: 'Esse assento não existe mais na planta. Recarregue a tela.' })
      nomeDaSala = rows[0].nome
    }
    await cliente.query('BEGIN')
    const mudados = []
    if (trocaCom) {
      const { rows } = await cliente.query(
        `UPDATE equipamento_ti SET planta_sala_id = NULL, planta_posto = NULL, atualizado_em = now(), atualizado_por = $4
          WHERE id = $1 AND planta_sala_id = $2 AND planta_posto = $3
          RETURNING id, planta_sala_id, planta_posto, situacao, tipo, marca, modelo`,
        [trocaCom, salaId, postoId, req.dono.sub],
      )
      if (!rows[0]) {
        await cliente.query('ROLLBACK')
        return res.status(409).json({ erro: 'O item que ia sair não está mais neste assento. Recarregue a tela.' })
      }
      mudados.push(rows[0])
    }
    /* um item fica num lugar so: por num posto vale para o item sem posto
       (ou ja neste mesmo) e para o disponivel que esta em outro lugar (o
       guardado no armario), que sai de la. O que esta em uso em outra
       mesa ou posto e retirado de la primeiro. Retirar (salaId null) vale
       sempre. `sala_antes`/`posto_antes`: de onde ele saiu */
    const { rows } = await cliente.query(
      `UPDATE equipamento_ti e SET planta_sala_id = $2, planta_posto = $3, atualizado_em = now(), atualizado_por = $4
         FROM (SELECT id, planta_sala_id AS sala_antes, planta_posto AS posto_antes FROM equipamento_ti WHERE id = $1) a
        WHERE e.id = a.id
          AND ($2::bigint IS NULL OR e.planta_sala_id IS NULL OR (e.planta_sala_id = $2::bigint AND e.planta_posto = $3) OR e.situacao = 'disponivel')
        RETURNING e.id, e.planta_sala_id, e.planta_posto, e.situacao, e.tipo, e.marca, e.modelo, a.sala_antes, a.posto_antes`,
      [req.params.id, salaId, postoId, req.dono.sub],
    )
    if (!rows[0]) {
      await cliente.query('ROLLBACK')
      const { rows: existe } = await cliente.query(
        `SELECT s.nome AS sala FROM equipamento_ti e LEFT JOIN planta_sala s ON s.id = e.planta_sala_id WHERE e.id = $1`,
        [req.params.id],
      )
      if (!existe[0]) return res.status(404).json({ erro: 'Equipamento não encontrado.' })
      return res.status(409).json({
        erro: `Este item está em uso em outro lugar da planta${existe[0].sala ? ` (${existe[0].sala})` : ''}. Retire ele de lá antes de colocar aqui.`,
      })
    }
    mudados.push(rows[0])
    await cliente.query('COMMIT')
    for (const { id, situacao } of await acertarSituacoes({ itens: mudados.map((m) => m.id) })) {
      const item = mudados.find((m) => String(m.id) === id)
      if (item) item.situacao = situacao
    }

    const ondeFica = posto ? `${nomeDaSala} · ${nomeDoPosto(posto)}` : null
    /* veio de outro lugar da planta (o armario): de onde, para o historico */
    const antes = rows[0]
    let deOnde = null
    if (salaId && antes.sala_antes && !(String(antes.sala_antes) === salaId && antes.posto_antes === postoId)) {
      const { rows: velha } = await query('SELECT nome, elementos FROM planta_sala WHERE id = $1', [antes.sala_antes])
      const el = velha[0] ? limparElementos(velha[0].elementos).find((e) => e.id === antes.posto_antes) : null
      deOnde = velha[0] ? `${velha[0].nome}${el ? ` · ${nomeDoPosto(el)}` : ''}` : null
    }
    await registrarAtividade(req, {
      acao: salaId ? 'planta.item_no_posto' : 'planta.item_retirado',
      categoria: 'equipamento',
      entidade: ['equipamento', req.params.id],
      descricao: salaId ? (trocaCom ? 'Item trocado no assento da planta' : 'Item colocado na planta') : 'Item retirado da planta',
      detalhes: {
        item: nomeDoEquipamento(rows[0]),
        ...(ondeFica ? { posto: ondeFica } : {}),
        ...(deOnde ? { veio_de: deOnde } : {}),
        ...(trocaCom ? { saiu: nomeDoEquipamento(mudados[0]) } : {}),
      },
    })
    return res.json({ itens: mudados.map(paraPosto) })
  } catch (erro) {
    await cliente.query('ROLLBACK').catch(() => {})
    return falhou(erro, res, 'planta/item')
  } finally {
    cliente.release()
  }
})

export default router
