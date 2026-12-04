/**
 * AS FOTOS DA FROTA NO SHAREPOINT — no lugar do banco.
 *
 * Cada saida, troca de condutor ou devolucao vira UM PDF (pdfFrota.js:
 * o formulario inteiro e as cinco fotos), guardado na pasta do Atmosfera:
 *
 *   05 - Atmosfera / Frotas / 2026 / 12 / Spin - ABC1D23 /
 *     04-12-2026 14h30 - Saída - Agener União - LWN-888-01 - João da Silva.pdf
 *
 * O ano e o mes sao os da DATA do registro; a pasta do carro e o modelo
 * com a placa (dois carros do mesmo modelo nao se misturam). O nome do
 * arquivo: a data e a hora, o tipo, a obra (quando tem) e o condutor.
 *
 * Quando o registro e de uma obra (a saida e a troca vao para uma; a
 * devolucao fecha a saida de uma), o MESMO PDF vai tambem para a pasta
 * da obra, numa pasta "Frotas" dentro dela:
 *
 *   05 - Atmosfera / 01 - Anexos de obra / 2026 / Outubro / Agener União - LWN-888-01 / Frotas / ...pdf
 *
 * e entra nos anexos da obra, como link (quem esta na obra ve a pasta:
 * acessoSharePoint.js).
 *
 * O banco guarda so os links (veiculo_registro.fotos_externas: o da
 * Frotas primeiro, o da obra depois) e nenhuma foto. A tela abre o PDF
 * por GET /api/frotas/registros/:id/pdf, que o servidor baixa com o
 * aplicativo: quem tem ver_frotas ve, mesmo sem acesso a pasta no
 * SharePoint.
 *
 * Sem o SharePoint (credenciais faltando, Microsoft fora do ar, foto que
 * nao entra no PDF), guardarRegistroNoSharePoint devolve false e as fotos
 * ficam no banco, como antes: o registro nunca perde as fotos. O botao
 * "Levar para o SharePoint" de Saidas e devolucoes (acesso total;
 * moverFotosDoBanco, em routes/frotas.js) leva depois essas e as de antes.
 */
import { query } from './db.js'
import { logger } from './logger.js'
import { TIPOS } from '../src/domain/frotas.js'
import { TIPO_LINK } from '../src/domain/anexos.js'
import { pdfDoRegistro } from './pdfFrota.js'
import {
  apagarDoLink,
  caminhoDaPastaDaObra,
  guardarArquivo,
  itemNoCaminho,
  nomeLimpo,
  sharepointConfigurado,
} from './sharepoint.js'
import { acertarAcessoDaObra, registrarAnexoNoSharePoint } from './acessoSharePoint.js'

export const PASTA_FROTAS = 'Frotas'

/** "04-12-2026 14h30 - Saída - Agener União - LWN-888-01 - João da Silva.pdf" */
export function nomeDoPdf({ data, hora, tipo, obraNome, condutor }) {
  const [ano, mes, dia] = String(data).slice(0, 10).split('-')
  const quando = [`${dia}-${mes}-${ano}`, hora ? String(hora).slice(0, 5).replace(':', 'h') : null].filter(Boolean).join(' ')
  /* o nome inteiro cabe nos 120 do SharePoint com o .pdf junto */
  return `${nomeLimpo([quando, TIPOS[tipo]?.rotulo, obraNome, condutor].filter(Boolean).join(' - '), 110)}.pdf`
}

/** Frotas / 2026 / 12 / Spin - ABC1D23 */
export function pastaDoVeiculo({ data, veiculo }) {
  const [ano, mes] = String(data).slice(0, 10).split('-')
  const carro = [veiculo?.modelo || veiculo?.nome, veiculo?.placa].filter(Boolean).join(' - ')
  return [PASTA_FROTAS, ano, mes, nomeLimpo(carro || 'Sem modelo', 100)]
}

/**
 * Gera o PDF e guarda no SharePoint (Frotas e, com obra, a pasta dela).
 * `registro`: o de pdfDoRegistro, mais { usuarioId, destino (o texto livre
 * dos registros antigos), enviadoEm (a data do anexo na obra; sem ela,
 * agora), obra: { id, nome, criadaEm, texto } | null }. true = guardado
 * (o banco ja tem o link);
 * false = nao deu, e quem chama guarda as fotos no banco.
 */
export async function guardarRegistroNoSharePoint(registro) {
  if (!sharepointConfigurado()) return false
  const nome = nomeDoPdf({
    data: registro.data,
    hora: registro.hora,
    tipo: registro.tipo,
    obraNome: registro.obra?.nome,
    condutor: registro.condutor,
  })

  let bytes
  try {
    bytes = await pdfDoRegistro({ ...registro, titulo: nome.replace(/\.pdf$/, ''), obra: registro.obra?.texto || registro.destino || '' })
    const principal = await guardarArquivo(pastaDoVeiculo(registro), nome, bytes, 'application/pdf')
    await query('UPDATE veiculo_registro SET fotos_externas = ARRAY[$2]::text[] WHERE id = $1', [registro.id, principal.webUrl])
  } catch (erro) {
    logger.error('frotas/sharepoint', `registro ${registro.id}: ${erro.message}`)
    return false
  }

  /* a copia na pasta da obra: falhar aqui nao tira o PDF da Frotas */
  if (registro.obra?.id) {
    try {
      const pastaDaObra = caminhoDaPastaDaObra(registro.obra.nome, registro.obra.criadaEm)
      const copia = await guardarArquivo([...pastaDaObra, PASTA_FROTAS], nome, bytes, 'application/pdf')
      await query('UPDATE veiculo_registro SET fotos_externas = array_append(fotos_externas, $2) WHERE id = $1', [
        registro.id,
        copia.webUrl,
      ])
      /* nos anexos da obra, como link (o mesmo formato do anexo que sobe pela tela) */
      await query(
        `INSERT INTO obra_anexo (obra_id, nome, tipo, tamanho, conteudo, enviado_por, autor_nome, enviado_em)
         VALUES ($1, $2, $3, $4, $5, $6, $7, coalesce($8::timestamptz, now()))`,
        [
          registro.obra.id,
          copia.nome,
          TIPO_LINK,
          copia.tamanho,
          copia.webUrl,
          registro.usuarioId ?? null,
          registro.quem ?? null,
          registro.enviadoEm ?? null,
        ],
      )
      /* quem esta na obra ve a pasta dela (e a Frotas de dentro, que herda) */
      const pasta = await itemNoCaminho(pastaDaObra)
      if (pasta?.id) await registrarAnexoNoSharePoint(registro.obra.id, { pastaId: pasta.id })
      await acertarAcessoDaObra(registro.obra.id)
    } catch (erro) {
      logger.error('frotas/sharepoint-obra', `registro ${registro.id}, obra ${registro.obra.id}: ${erro.message}`)
    }
  }
  return true
}

/**
 * O registro apagado leva os PDFs dele para a lixeira do SharePoint (de
 * onde voltam, se foi engano) e o link sai dos anexos da obra. Nunca
 * derruba a exclusao: o que falhar vai para o log.
 */
export async function apagarRegistroDoSharePoint(links) {
  const lista = (links ?? []).filter(Boolean)
  if (!lista.length) return
  try {
    await query('DELETE FROM obra_anexo WHERE tipo = $1 AND conteudo = ANY($2::text[])', [TIPO_LINK, lista])
  } catch (erro) {
    logger.error('frotas/sharepoint-apagar', `anexos da obra: ${erro.message}`)
  }
  if (!sharepointConfigurado()) return
  for (const link of lista) {
    try {
      await apagarDoLink(link)
    } catch (erro) {
      logger.error('frotas/sharepoint-apagar', erro.message)
    }
  }
}
