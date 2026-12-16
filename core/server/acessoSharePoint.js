/**
 * QUEM VE AS PASTAS DAS OBRAS NO SHAREPOINT (atualizacao 64)
 *
 * O anexo da obra (a proposta tecnica tambem) sobe pelo APLICATIVO
 * (sharepoint.js), e a pasta nascia sem dar acesso a ninguem: quem
 * clicava no link caia no "pedir acesso". A regra (16/12): a PASTA da obra
 * (01 - Anexos de obra / ano / Mês / obra) e de TODA A EQUIPE ativa, so
 * para ler, como a obra no site. Antes era so de quem estava na obra.
 *
 * O que o sistema deu fica gravado (sharepoint_acesso): TIRAR e so disso.
 * O que alguem deu a mao no SharePoint, e os grupos do site, nao mudam.
 * O arquivo de PROPOSTA TECNICA (o anexo com o nome comecando por
 * "Proposta técnica - ") que ja ganhou acesso proprio deixou de herdar o da
 * pasta: por isso ele e acertado tambem, com a mesma lista.
 *
 * Quando roda:
 *   - no anexo que sobe (a pasta e a proposta ficam registradas ali);
 *   - todo dia, no cron (vercel.json), para o resto: quem entrou e quem
 *     saiu da equipe e as pastas de antes desta atualizacao. O npm run
 *     sharepoint:acessos faz o mesmo de uma vez.
 *
 * Nada aqui derruba o pedido de quem esta na tela: erro do SharePoint vai
 * para o log e o cron tenta de novo no dia seguinte.
 */
import { query } from './db.js'
import { logger } from './logger.js'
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

/**
 * Os enderecos (minusculas) da equipe ativa: o da conta Microsoft da pessoa
 * (o Outlook vinculado) ou, sem ele, o do cadastro. A conta da TV nao entra.
 */
export async function emailsDaEquipe() {
  const { rows } = await query(
    `SELECT DISTINCT lower(coalesce(nullif(btrim(u.outlook_email), ''), btrim(u.email))) AS email
       FROM usuario u LEFT JOIN cargo c ON c.id = u.cargo_id
      WHERE coalesce(u.ativo, true)
        AND NOT coalesce((to_jsonb(c) ->> 'painel_tv')::boolean, false)`,
  )
  return new Set(rows.map((l) => l.email).filter(Boolean))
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
    if (feito.dados.length) {
      await query(
        'INSERT INTO sharepoint_acesso (item_id, email) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING',
        [itemId, feito.dados],
      )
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
 * Acerta quem ve a pasta da obra e as propostas tecnicas dela. `equipe` (o
 * Set dos enderecos) pode vir pronto, para o cron nao ler de novo a cada
 * obra. Devolve o resumo, ou null quando nao ha o que fazer (sem
 * SharePoint, sem a atualizacao 64).
 */
export async function acertarAcessoDaObra(obraId, { equipe = null } = {}) {
  if (!sharepointConfigurado() || !obraId) return null
  try {
    let { rows: itens } = await query('SELECT item_id, tipo FROM sharepoint_item WHERE obra_id = $1', [obraId])
    if (!itens.some((i) => i.tipo === 'pasta')) {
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

    const todos = equipe ?? (await emailsDaEquipe())
    const total = { dados: 0, tirados: 0, falhas: 0 }
    /* a pasta primeiro: o arquivo que ganha acesso proprio copia o dela */
    const emOrdem = [...itens].sort((a, b) => Number(b.tipo === 'pasta') - Number(a.tipo === 'pasta'))
    for (const item of emOrdem) {
      const r = await acertarItem(item.item_id, todos)
      total.dados += r.dados
      total.tirados += r.tirados
      total.falhas += r.falhas
    }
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
  const equipe = await emailsDaEquipe()
  const resumo = { obras: obras.length, feitas: 0, restam: 0, dados: 0, tirados: 0, falhas: 0 }
  for (const obra of obras) {
    if (prazo && Date.now() - inicio > prazo) break
    const r = await acertarAcessoDaObra(obra.id, { equipe })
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
