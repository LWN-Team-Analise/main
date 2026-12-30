import crypto from 'node:crypto'
import { query } from './db.js'
import { logger, ouvirErros } from './logger.js'
import { avisarSetores, linkDoSite } from './avisosSetor.js'
import { concluir } from './notificacoes.js'

/* ============================================================
   OS ERROS DO SITE (atualizacao 97)

   Junta num lugar so (Saúde do Site) o que quebrou:
     - numa TELA: o navegador conta (services/errosDaTela.js e, no
       Almoxarife, public/almoxarife/erros.js);
     - no SERVIDOR: tudo o que vai ao logger.error, com `ligarErros()`;
     - ao PUBLICAR: a versao que nao montou (server/servidor.js).

   O mesmo erro nao vira cem linhas: a `impressao` (origem, lugar e mensagem
   sem os numeros) diz que e o mesmo, e so soma `vezes`. O sino toca na
   primeira vez, e de novo se um resolvido voltar.

   Nada aqui pode piorar o que ja quebrou: o erro entra numa fila curta, a
   fila grava de tempos em tempos, e o que falhar so vai ao console.
   ============================================================ */

const ESPERA = 3000
const NA_FILA = 100
/* os avisos por hora: num dia ruim, o sino nao pode virar uma metralhadora.
   Os que passam disso continuam na tela */
const AVISOS_POR_HORA = 5
const TELA = '/app/excelencia/saude-do-site'
const TITULOS = {
  tela: 'Uma tela do site deu erro',
  servidor: 'O servidor do site registrou um erro',
  publicacao: 'A versão nova do site não foi ao ar',
}

/** "Obra 812 não existe" e "Obra 9 não existe" sao o mesmo erro. */
const semNumeros = (texto) =>
  String(texto)
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '#')
    .replace(/\d+/g, '#')

const cortar = (texto, maximo) => String(texto ?? '').trim().slice(0, maximo)

export function impressaoDe({ origem, onde, mensagem }) {
  /* a publicacao e por versao: o numero dela conta */
  const partes = origem === 'publicacao' ? [origem, onde] : [origem, semNumeros(onde), semNumeros(mensagem)]
  return crypto.createHash('sha256').update(partes.join('\n')).digest('hex').slice(0, 32)
}

const fila = new Map()
let relogio = null
let avisos = []

/** Anota um erro. Nao espera nem estoura: a fila grava sozinha. */
export function anotarErro({ origem, onde, mensagem, detalhe = null, pessoaId = null, navegador = null }) {
  const erro = {
    origem,
    onde: cortar(onde, 200) || 'site',
    mensagem: cortar(mensagem, 500) || 'Erro sem mensagem',
    detalhe: cortar(detalhe, 6000) || null,
    pessoaId,
    navegador: cortar(navegador, 60) || null,
  }
  const impressao = impressaoDe(erro)
  const ja = fila.get(impressao)
  if (!ja && fila.size >= NA_FILA) return
  fila.set(impressao, { ...erro, impressao, vezes: (ja?.vezes ?? 0) + 1 })
  relogio ??= setTimeout(gravarFila, ESPERA).unref()
}

/** Grava o que esta na fila. Sem banco agora, fica para a proxima volta. */
export async function gravarFila() {
  clearTimeout(relogio)
  relogio = null
  for (const [impressao, erro] of [...fila]) {
    fila.delete(impressao)
    try {
      await gravar(erro)
    } catch (falha) {
      /* sem a tabela (a 97 ainda nao entrou), nao ha onde guardar */
      if (falha.code === '42P01') continue
      console.error('[erros] nao gravou:', falha.message)
      if (!falha.code || !/^(22|23)/.test(falha.code)) {
        fila.set(impressao, { ...erro, vezes: erro.vezes + (fila.get(impressao)?.vezes ?? 0) })
        relogio ??= setTimeout(gravarFila, 60_000).unref()
        return
      }
    }
  }
}

async function gravar(e) {
  const { rows } = await query(
    `WITH antes AS (SELECT resolvido_em FROM erro_site WHERE impressao = $1)
     INSERT INTO erro_site AS s (impressao, origem, onde, mensagem, detalhe, vezes, pessoa_id, navegador)
     VALUES ($1, $2, $3, $4, $5, $6, (SELECT id FROM usuario WHERE id = $7), $8)
     ON CONFLICT (impressao) DO UPDATE
        SET vezes = s.vezes + EXCLUDED.vezes, ultima_em = now(), mensagem = EXCLUDED.mensagem, onde = EXCLUDED.onde,
            detalhe = coalesce(EXCLUDED.detalhe, s.detalhe), pessoa_id = coalesce(EXCLUDED.pessoa_id, s.pessoa_id),
            navegador = coalesce(EXCLUDED.navegador, s.navegador), resolvido_em = NULL, resolvido_por = NULL
     RETURNING id, (SELECT count(*) = 0 OR bool_or(resolvido_em IS NOT NULL) FROM antes) AS avisa`,
    [e.impressao, e.origem, e.onde, e.mensagem, e.detalhe, e.vezes, e.pessoaId, e.navegador],
  )
  const { id, avisa } = rows[0]
  if (!avisa) return
  avisos = avisos.filter((quando) => quando > Date.now() - 60 * 60_000)
  /* a versao que nao foi ao ar avisa sempre */
  if (e.origem !== 'publicacao' && avisos.length >= AVISOS_POR_HORA) return
  avisos.push(Date.now())
  const titulo = TITULOS[e.origem]
  /* a mensagem da publicacao ja diz qual versao */
  const corpo = (e.origem === 'publicacao' ? e.mensagem : `${e.onde}: ${e.mensagem}`).slice(0, 300)
  await avisarSetores(
    'aviso_erro_site',
    { titulo, linhas: [corpo], link: linkDoSite(`/core${TELA}`), rotuloLink: 'Abrir a Saúde do Site' },
    { sino: { tipo: 'saude_do_site', chave: `erro_site:${id}`, titulo, corpo, url: TELA } },
  )
}

/** Resolve um erro (ou os de uma versao que ja foi ao ar) e tira do sino. */
export async function resolverErros(ids, pessoaId = null) {
  if (ids.length === 0) return 0
  const { rowCount } = await query(
    'UPDATE erro_site SET resolvido_em = now(), resolvido_por = $2 WHERE id = ANY ($1::bigint[]) AND resolvido_em IS NULL',
    [ids, pessoaId],
  )
  await Promise.all(ids.map((id) => concluir(`erro_site:${id}`)))
  return rowCount
}

/* estes ja avisam por conta propria (server/backup.js) */
const JA_AVISAM = /^backup/

/** Liga o registro do que vai ao logger.error (so no servidor de verdade). */
export function ligarErros() {
  ouvirErros((modulo, mensagem) => {
    if (!JA_AVISAM.test(modulo)) anotarErro({ origem: 'servidor', onde: modulo, mensagem })
  })
}

/** A versao mais nova esta no ar: as que falharam antes dela ficam resolvidas. */
export async function publicacaoEmDia() {
  const { rows } = await query("SELECT id FROM erro_site WHERE origem = 'publicacao' AND resolvido_em IS NULL")
  await resolverErros(rows.map((l) => l.id))
  /* e o que nao acontece ha meio ano sai */
  await query("DELETE FROM erro_site WHERE ultima_em < now() - interval '180 days'")
}
