/**
 * AS FOTOS DO OUTLOOK — a foto de perfil da conta Microsoft 365 de cada
 * pessoa, trazida para o cadastro do site.
 *
 * Antes a foto so vinha quando a PROPRIA pessoa entrava com o Outlook (ou
 * vinculava a conta): quem entra com CPF e senha ficava sem a foto que
 * ja tem no Outlook. Aqui quem busca e o APLICATIVO (as credenciais de
 * cliente de graph.js, as mesmas do e-mail e dos Turnos do Teams), com a
 * permissao de aplicativo User.Read.All (ou ProfilePhoto.Read.All) — a
 * mesma que os Turnos do Teams ja usam para achar as pessoas.
 *
 * Duas formas:
 *
 *   todas: true    o "Fotos do Outlook" da tela de Usuarios: quem tem foto
 *                  no Outlook passa a ter ESSA foto no site (a recortada a
 *                  mao no site da lugar a ela); quem nao tem continua com
 *                  a de agora;
 *   todas: false   so quem ainda esta sem foto nenhuma: a busca do dia (o
 *                  cron do vercel.json, 7h de Brasilia) e a automatica de
 *                  quando alguem abre o site (buscaAutomatica, abaixo).
 *
 * A conta de cada um e o id da conta Microsoft (quem ja entrou com o
 * Outlook) ou o e-mail do cadastro.
 */
import { query } from './db.js'
import { aplicativoConfigurado, tokenDoAplicativo } from './graph.js'
import { logger } from './logger.js'

const GRAPH = 'https://graph.microsoft.com/v1.0'

/* a foto da Microsoft costuma ter menos de 100 KB; acima disso fica de fora,
   para nao inchar a linha do usuario (o mesmo teto do login com Outlook) */
const TAMANHO_MAXIMO = 1_500_000

/* de seis em seis, e parando antes do corte de 60 s da Vercel: o que faltar
   vem na proxima vez (quem esta sem foto vai na frente) */
const AO_MESMO_TEMPO = 6
const TEMPO_MAXIMO = 45_000

const PERMISSOES = ['User.Read.All', 'ProfilePhoto.Read.All', 'ProfilePhoto.ReadWrite.All', 'User.ReadWrite.All', 'Directory.Read.All']

export class SemPermissao extends Error {}

/** As permissoes de aplicativo concedidas, lidas do proprio token. */
function papeisDo(token) {
  try {
    return JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString()).roles ?? []
  } catch {
    return []
  }
}

/** A foto da conta como data URL; null quando a conta nao tem foto. */
async function fotoDaConta(token, conta) {
  const resposta = await fetch(`${GRAPH}/users/${encodeURIComponent(conta)}/photo/$value`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (resposta.status === 404) return null
  if (resposta.status === 401 || resposta.status === 403) {
    throw new SemPermissao('O aplicativo não tem permissão para ler as fotos das contas.')
  }
  if (!resposta.ok) throw new Error(`O Graph respondeu ${resposta.status}.`)
  const bytes = Buffer.from(await resposta.arrayBuffer())
  if (bytes.length === 0 || bytes.length > TAMANHO_MAXIMO) return null
  const tipo = resposta.headers.get('content-type') || 'image/jpeg'
  return `data:${tipo};base64,${bytes.toString('base64')}`
}

/**
 * Traz as fotos do Outlook para o cadastro. Devolve o resumo:
 * { verificadas, atualizadas, iguais, semFoto, falharam, faltaram, nomes }.
 */
export async function atualizarFotosDoOutlook({ todas = false } = {}) {
  if (!aplicativoConfigurado()) {
    throw new SemPermissao('A conta de aplicativo da Microsoft (GRAPH_TENANT_ID) não está configurada no servidor.')
  }
  const token = await tokenDoAplicativo()
  if (!PERMISSOES.some((p) => papeisDo(token).includes(p))) {
    throw new SemPermissao(
      'O aplicativo da Microsoft ainda não pode ler as fotos. No Entra ID: Permissões de API > Adicionar > Microsoft Graph > ' +
        'Permissões de APLICATIVO > User.Read.All (ou ProfilePhoto.Read.All) > "Conceder consentimento do administrador".',
    )
  }

  const { rows } = await query(
    `SELECT id, name, coalesce(outlook_id, '') AS outlook_id, coalesce(email, '') AS email,
            md5(coalesce(foto, '')) AS versao, foto IS NULL AS sem_foto
       FROM usuario
      WHERE coalesce(ativo, true)
        AND (outlook_id IS NOT NULL OR email LIKE '%@%')
        ${todas ? '' : 'AND foto IS NULL'}
      ORDER BY (foto IS NULL) DESC, id`,
  )

  const resumo = { verificadas: 0, atualizadas: 0, iguais: 0, semFoto: 0, falharam: 0, faltaram: 0, nomes: [] }
  const comeco = Date.now()
  const fila = [...rows]
  let semPermissao = null

  const trabalhar = async () => {
    while (fila.length > 0 && !semPermissao) {
      if (Date.now() - comeco > TEMPO_MAXIMO) return
      const pessoa = fila.shift()
      const conta = pessoa.outlook_id || pessoa.email
      try {
        resumo.verificadas += 1
        const foto = await fotoDaConta(token, conta)
        if (!foto) {
          resumo.semFoto += 1
          continue
        }
        /* a mesma foto de agora: nao regrava (a versao da foto nao muda e as
           telas nao baixam de novo) */
        const { rows: mudou } = await query(
          `UPDATE usuario
              SET foto = $1, foto_original = NULL, recorte_foto = NULL
            WHERE id = $2 AND md5(coalesce(foto, '')) <> md5($1)
            RETURNING id`,
          [foto, pessoa.id],
        )
        if (mudou.length) {
          resumo.atualizadas += 1
          resumo.nomes.push(pessoa.name)
        } else resumo.iguais += 1
      } catch (erro) {
        if (erro instanceof SemPermissao) {
          semPermissao = erro
          return
        }
        resumo.falharam += 1
        logger.error('fotos-outlook', `usuario ${pessoa.id}: ${erro.message}`)
      }
    }
  }
  await Promise.all(Array.from({ length: AO_MESMO_TEMPO }, trabalhar))
  if (semPermissao) throw semPermissao

  resumo.faltaram = fila.length
  resumo.nomes.sort((a, b) => a.localeCompare(b, 'pt-BR'))
  return resumo
}

/* a marca da ultima busca automatica, em configuracao (chave/valor: sem
   migracao), e de quanto em quanto tempo ela pode rodar de novo */
const CHAVE_AUTOMATICA = 'fotos_outlook_automatica'
const INTERVALO_AUTOMATICO = '2 hours'

/**
 * A busca que roda SOZINHA quando alguem abre o site (a tela chama logo
 * depois da carga): so quem esta sem foto, no maximo uma vez a cada duas
 * horas para o site todo — quem chega primeiro pega a vez (a marca e
 * gravada antes, numa linha so, e quem chega junto nao repete). Sem ela,
 * a foto de quem ainda nao tinha so viria no cron do dia seguinte.
 *
 * Devolve o resumo de atualizarFotosDoOutlook, ou { pulou } quando nao era
 * a vez ou o aplicativo nao tem a permissao.
 */
export async function buscaAutomatica() {
  let vez
  try {
    ;({ rows: vez } = await query(
      `INSERT INTO configuracao (chave, valor, atualizado_em) VALUES ($1, 'busca automatica', now())
       ON CONFLICT (chave) DO UPDATE SET atualizado_em = now()
        WHERE configuracao.atualizado_em < now() - interval '${INTERVALO_AUTOMATICO}'
       RETURNING chave`,
      [CHAVE_AUTOMATICA],
    ))
  } catch (erro) {
    if (erro.code === '42P01') return { pulou: 'O banco não tem a tabela configuracao.' }
    throw erro
  }
  if (!vez.length) return { pulou: 'A busca automática rodou há pouco.' }

  try {
    const resumo = await atualizarFotosDoOutlook({ todas: false })
    /* ficou gente para tras (o corte de tempo): a proxima abertura continua */
    if (resumo.faltaram > 0) {
      await query(`UPDATE configuracao SET atualizado_em = now() - interval '1 day' WHERE chave = $1`, [CHAVE_AUTOMATICA])
    }
    /* so os numeros (sem os nomes), para conferir nos logs da Vercel */
    console.log(
      `[fotos-outlook] busca automatica: ${resumo.verificadas} verificadas, ${resumo.atualizadas} com foto nova, ` +
        `${resumo.semFoto} sem foto no Outlook, ${resumo.falharam} falharam, ${resumo.faltaram} para depois`,
    )
    return resumo
  } catch (erro) {
    if (erro instanceof SemPermissao) {
      logger.warn('fotos-outlook', `busca automatica pulou: ${erro.message}`)
      return { pulou: erro.message }
    }
    throw erro
  }
}
