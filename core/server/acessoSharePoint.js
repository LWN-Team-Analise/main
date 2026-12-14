/**
 * QUEM VE AS PASTAS DAS OBRAS NO SHAREPOINT (atualizacao 64)
 *
 * O anexo da obra (a proposta tecnica tambem) sobe pelo APLICATIVO
 * (sharepoint.js), e a pasta nascia sem dar acesso a ninguem: quem
 * clicava no link caia no "pedir acesso". A regra agora:
 *
 *   - a PASTA da obra (01 - Anexos de obra / ano / Mês / obra) e de quem
 *     esta na obra: quem marcou check nela e quem foi incluido e aceitou
 *     (os mesmos "membros" dos avisos). Quem entra depois ganha; quem
 *     sai perde;
 *   - cada arquivo de PROPOSTA TECNICA (o anexo com o nome comecando por
 *     "Proposta técnica - ") tambem e de quem tem `incluir_membro_obra`,
 *     esteja ou nao na obra — e quem decide quem entra na obra.
 *
 * Quem nao entra numa nem noutra nao ganha nada do sistema. (Quem ja e
 * membro do site no SharePoint continua vendo pelo site: isso e la.)
 *
 * O que o sistema deu fica gravado (sharepoint_acesso): TIRAR e so disso.
 * O que alguem deu a mao no SharePoint, e os grupos do site, nao mudam.
 * O arquivo da proposta ganha acesso proprio, e o SharePoint para de
 * herdar a pasta nele: por isso o da proposta leva os da obra tambem.
 *
 * Quando roda:
 *   - no anexo que sobe (a pasta e a proposta ficam registradas ali);
 *   - quando alguem entra ou sai da obra (incluir, aceitar, tirar, marcar
 *     check);
 *   - todo dia, no cron (vercel.json), para o resto: quem ganhou ou perdeu
 *     `incluir_membro_obra`, quem saiu da equipe, as pastas de antes desta
 *     atualizacao. O npm run sharepoint:acessos faz o mesmo de uma vez.
 *
 * Nada aqui derruba o pedido de quem esta na tela: erro do SharePoint vai
 * para o log e o cron tenta de novo no dia seguinte.
 */
import { query } from './db.js'
import { logger } from './logger.js'
import { cargoPode } from './sessao.js'
import { somarPermissoes } from '../src/domain/permissoes.js'
import { PREFIXO_PROPOSTA, TIPO_LINK } from '../src/domain/anexos.js'
import {
  arquivosDaPasta,
  caminhoDaPastaDaObra,
  darLeitura,
  itemNoCaminho,
  nomeDaPastaDaObra,
  sharepointConfigurado,
  tirarLeitura,
} from './sharepoint.js'

const CHAVE_PROPOSTAS = 'incluir_membro_obra'

const ehProposta = (nome) => String(nome ?? '').startsWith(PREFIXO_PROPOSTA)

/* banco sem a atualizacao 64: nao ha onde guardar o que foi dado, e sem
   isso nao da para tirar com seguranca — fica tudo como esta */
const semTabela = (erro) => erro?.code === '42P01'
let avisouSemTabela = false
function avisarSemTabela() {
  if (avisouSemTabela) return
  avisouSemTabela = true
  logger.warn('sharepoint/acesso', 'falta a atualizacao 64 (sharepoint_item): o acesso as pastas nao foi dado')
}

/* ---------------- quem deve ver ---------------- */

/** Os e-mails (minusculas) de quem esta na obra e continua na equipe. */
async function emailsDaObra(obraId) {
  const sql = (comParciais) => `
    SELECT DISTINCT lower(u.email) AS email
      FROM usuario u
     WHERE coalesce(u.ativo, true)
       AND u.id IN (SELECT usuario_id FROM obra_membro WHERE obra_id = $1
                    ${comParciais ? "UNION SELECT usuario_id FROM obra_membro_parcial WHERE obra_id = $1 AND status = 'aceito'" : ''})`
  const { rows } = await query(sql(true), [obraId]).catch((erro) => {
    /* sem a atualizacao 30, so os do check */
    if (erro.code !== '42P01') throw erro
    return query(sql(false), [obraId])
  })
  return new Set(rows.map((l) => l.email).filter(Boolean))
}

/** Os e-mails de quem tem `incluir_membro_obra` (setor + cargo + pessoa, ou acesso total). */
export async function emailsDasPropostas() {
  const CONSULTAS = [
    `SELECT lower(u.email) AS email, c.acesso_total, c.permissoes,
            u.permissoes_extras AS extras_pessoa, t.permissoes_extras AS extras_cargo,
            u.permissoes_negadas AS negadas_pessoa, t.permissoes_negadas AS negadas_cargo
       FROM usuario u LEFT JOIN cargo c ON c.id = u.cargo_id
       LEFT JOIN cargo_titulo t ON t.id = u.cargo_titulo_id
      WHERE coalesce(u.ativo, true)`,
    `SELECT lower(u.email) AS email, c.acesso_total, c.permissoes,
            u.permissoes_extras AS extras_pessoa, t.permissoes_extras AS extras_cargo
       FROM usuario u LEFT JOIN cargo c ON c.id = u.cargo_id
       LEFT JOIN cargo_titulo t ON t.id = u.cargo_titulo_id
      WHERE coalesce(u.ativo, true)`,
    `SELECT lower(u.email) AS email, c.acesso_total, c.permissoes
       FROM usuario u LEFT JOIN cargo c ON c.id = u.cargo_id
      WHERE coalesce(u.ativo, true)`,
  ]
  let rows = []
  for (let i = 0; i < CONSULTAS.length; i += 1) {
    try {
      ;({ rows } = await query(CONSULTAS[i]))
      break
    } catch (erro) {
      if (erro.code !== '42703' || i === CONSULTAS.length - 1) throw erro
    }
  }
  return new Set(
    rows
      .filter((l) =>
        cargoPode(
          {
            acessoTotal: Boolean(l.acesso_total),
            permissoes: somarPermissoes(l.permissoes ?? [], {
              cargoExtras: l.extras_cargo,
              cargoNegadas: l.negadas_cargo,
              pessoaExtras: l.extras_pessoa,
              pessoaNegadas: l.negadas_pessoa,
            }),
          },
          CHAVE_PROPOSTAS,
        ),
      )
      .map((l) => l.email)
      .filter(Boolean),
  )
}

/* ---------------- os itens da obra ---------------- */

/**
 * Guarda a pasta da obra e, se o anexo e a proposta tecnica, o arquivo
 * dela. O envio do anexo chama, com o que o SharePoint devolveu.
 */
export async function registrarAnexoNoSharePoint(obraId, { pastaId, id, nome, nomeNoBanco }) {
  try {
    if (pastaId) await guardarItem(pastaId, obraId, 'pasta', null)
    if (id && ehProposta(nomeNoBanco ?? nome)) await guardarItem(id, obraId, 'proposta', nome ?? nomeNoBanco)
  } catch (erro) {
    if (semTabela(erro)) return avisarSemTabela()
    logger.error('sharepoint/acesso', `registrar o anexo da obra ${obraId}: ${erro.message}`)
  }
}

const guardarItem = (itemId, obraId, tipo, nome) =>
  query(
    `INSERT INTO sharepoint_item (item_id, obra_id, tipo, nome) VALUES ($1, $2, $3, $4)
     ON CONFLICT (item_id) DO UPDATE SET obra_id = EXCLUDED.obra_id, tipo = EXCLUDED.tipo,
            nome = coalesce(EXCLUDED.nome, sharepoint_item.nome)`,
    [itemId, obraId, tipo, nome],
  )

/**
 * A pasta de uma obra de antes desta atualizacao: pelo caminho de hoje
 * (cliente, proposta e data de criacao), e as propostas tecnicas de dentro
 * dela pelo nome. Pasta que mudou de nome (a obra foi renomeada) nao e
 * achada: o log diz qual.
 */
async function procurarItens(obraId) {
  const { rows } = await query(
    `SELECT o.criado_em, o.proposta, c.nome AS cliente
       FROM obra o LEFT JOIN cliente c ON c.id = o.cliente_id WHERE o.id = $1`,
    [obraId],
  )
  if (!rows[0]) return false
  const nome = nomeDaPastaDaObra(rows[0].cliente, rows[0].proposta, obraId)
  const pasta = await itemNoCaminho(caminhoDaPastaDaObra(nome, rows[0].criado_em))
  if (!pasta?.folder) {
    logger.warn('sharepoint/acesso', `obra ${obraId}: a pasta "${nome}" nao foi achada no SharePoint`)
    return false
  }
  await guardarItem(pasta.id, obraId, 'pasta', pasta.name)
  for (const arquivo of await arquivosDaPasta(pasta.id)) {
    if (ehProposta(arquivo.name)) await guardarItem(arquivo.id, obraId, 'proposta', arquivo.name)
  }
  return true
}

/* ---------------- dar e tirar ---------------- */

/**
 * Deixa o item com exatamente `quem` (do que o sistema da): da a quem
 * falta, tira de quem saiu. Item que sumiu do SharePoint sai do registro.
 * Devolve { dados, tirados, falhas }.
 */
async function acertarItem(itemId, quem) {
  const { rows } = await query('SELECT email FROM sharepoint_acesso WHERE item_id = $1', [itemId])
  const tem = new Set(rows.map((l) => l.email))
  const dar = [...quem].filter((e) => !tem.has(e))
  const tirar = [...tem].filter((e) => !quem.has(e))
  if (!dar.length && !tirar.length) return { dados: 0, tirados: 0, falhas: 0 }
  try {
    const feito = await darLeitura(itemId, dar)
    for (const email of feito.dados) {
      await query('INSERT INTO sharepoint_acesso (item_id, email) VALUES ($1, $2) ON CONFLICT DO NOTHING', [itemId, email])
    }
    feito.falhas.forEach((f) => logger.warn('sharepoint/acesso', `item ${itemId}, ${f.email}: ${f.erro}`))
    if (tirar.length) {
      await tirarLeitura(itemId, tirar)
      await query('DELETE FROM sharepoint_acesso WHERE item_id = $1 AND email = ANY ($2)', [itemId, tirar])
    }
    return { dados: feito.dados.length, tirados: tirar.length, falhas: feito.falhas.length }
  } catch (erro) {
    if (erro.status === 404) {
      await query('DELETE FROM sharepoint_item WHERE item_id = $1', [itemId])
      logger.warn('sharepoint/acesso', `item ${itemId} nao existe mais no SharePoint: saiu do registro`)
      return { dados: 0, tirados: 0, falhas: 0 }
    }
    throw erro
  }
}

/**
 * Acerta quem ve a pasta da obra e as propostas tecnicas dela.
 * `propostas` (o Set de quem tem incluir_membro_obra) pode vir pronto,
 * para o cron nao recalcular a cada obra. Devolve o resumo, ou null
 * quando nao ha o que fazer (sem SharePoint, sem a atualizacao 64).
 */
export async function acertarAcessoDaObra(obraId, { propostas = null, procurar = true } = {}) {
  if (!sharepointConfigurado() || !obraId) return null
  try {
    let { rows: itens } = await query('SELECT item_id, tipo FROM sharepoint_item WHERE obra_id = $1', [obraId])
    if (procurar && !itens.some((i) => i.tipo === 'pasta')) {
      /* so procura quem tem arquivo no SharePoint (o anexo que e link dele) */
      const { rows: temArquivo } = await query(
        `SELECT 1 FROM obra_anexo WHERE obra_id = $1 AND tipo = $2 AND conteudo ILIKE '%sharepoint.com%' LIMIT 1`,
        [obraId, TIPO_LINK],
      )
      if (temArquivo[0] && (await procurarItens(obraId))) {
        ;({ rows: itens } = await query('SELECT item_id, tipo FROM sharepoint_item WHERE obra_id = $1', [obraId]))
      }
    }
    if (!itens.length) return { dados: 0, tirados: 0, falhas: 0 }

    const daObra = await emailsDaObra(obraId)
    const total = { dados: 0, tirados: 0, falhas: 0 }
    const somar = (r) => {
      total.dados += r.dados
      total.tirados += r.tirados
      total.falhas += r.falhas
    }
    /* a pasta primeiro: o arquivo que ganha acesso proprio copia o dela */
    for (const item of itens.filter((i) => i.tipo === 'pasta')) somar(await acertarItem(item.item_id, daObra))
    const daProposta = itens.some((i) => i.tipo === 'proposta')
      ? new Set([...daObra, ...(propostas ?? (await emailsDasPropostas()))])
      : null
    for (const item of itens.filter((i) => i.tipo === 'proposta')) somar(await acertarItem(item.item_id, daProposta))
    return total
  } catch (erro) {
    if (semTabela(erro)) {
      avisarSemTabela()
      return null
    }
    logger.error('sharepoint/acesso', `obra ${obraId}: ${erro.message}`)
    return null
  }
}

/**
 * Todas as obras com arquivo no SharePoint, uma por uma, ate o `prazo`
 * (ms; sem prazo, ate o fim). As que ja tem a pasta registrada vem
 * primeiro (sao baratas: so a diferenca vai ao SharePoint); as de antes
 * desta atualizacao, que pedem a procura da pasta, depois — o que nao
 * coube no prazo fica para a proxima vez. Devolve { obras, feitas,
 * restam, dados, tirados, falhas }.
 */
export async function acertarTodas({ prazo = null } = {}) {
  if (!sharepointConfigurado()) return { configurado: false }
  const inicio = Date.now()
  let obras
  try {
    ;({ rows: obras } = await query(
      `SELECT o.id,
              EXISTS (SELECT 1 FROM sharepoint_item i WHERE i.obra_id = o.id AND i.tipo = 'pasta') AS registrada
         FROM obra o
        WHERE EXISTS (SELECT 1 FROM sharepoint_item i WHERE i.obra_id = o.id)
           OR EXISTS (SELECT 1 FROM obra_anexo a
                       WHERE a.obra_id = o.id AND a.tipo = $1 AND a.conteudo ILIKE '%sharepoint.com%')
        ORDER BY 2 DESC, o.id DESC`,
      [TIPO_LINK],
    ))
  } catch (erro) {
    if (semTabela(erro)) return { configurado: true, semAtualizacao: true }
    throw erro
  }
  const propostas = await emailsDasPropostas()
  const resumo = { obras: obras.length, feitas: 0, restam: 0, dados: 0, tirados: 0, falhas: 0 }
  for (const obra of obras) {
    if (prazo && Date.now() - inicio > prazo) break
    const r = await acertarAcessoDaObra(obra.id, { propostas })
    resumo.feitas += 1
    if (r) {
      resumo.dados += r.dados
      resumo.tirados += r.tirados
      resumo.falhas += r.falhas
    }
  }
  resumo.restam = resumo.obras - resumo.feitas
  logger.info(
    'sharepoint/acesso',
    `${resumo.feitas}/${resumo.obras} obras: ${resumo.dados} acesso(s) dado(s), ${resumo.tirados} tirado(s), ${resumo.falhas} falha(s)`,
  )
  return resumo
}
