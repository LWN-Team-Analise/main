import express, { Router } from 'express'
import { emTransacao, query } from '../db.js'
import { cargoPode, exige, exigeSessao, meuCargo, podePessoal } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { avisar, concluir, pessoasComPermissao } from '../notificacoes.js'
import { nomeDe } from '../avisosSetor.js'
import { logger } from '../logger.js'
import { Recusa, hojeNoBrasil, idDaRota, lerData, lerTexto, rota } from '../rota.js'
import { apagarDoLink, baixarDoLink, bytesDoDataUrl, guardarArquivo, nomeLimpo, sharepointConfigurado } from '../sharepoint.js'
import {
  conferirInteiro,
  iguais,
  lerCorpo,
  lerDiaDoValor,
  lerLigados,
  lerNumero,
  lerOpcoesDe,
  lerRegistro,
  lerRegistros,
  moduloDaRota,
} from '../registrosExcelencia.js'
import { ARQUIVOS_LICENCA, LIMITE_ARQUIVO_LICENCA, extensaoDe } from '../../src/domain/licencas.js'
import { TELAS_EXCELENCIA } from '../../src/domain/excelencia.js'
import { MODULOS, permissaoDeEditar, permissaoDeVer } from '../../src/domain/registrosExcelencia.js'

/* ============================================================
   /api/excelencia — as telas de registros da Area da excelencia
   (atualizacao 95). `:modulo` e o id da tela (domain/registrosExcelencia.js)

     GET    /painel                 o resumo de todas as telas que a pessoa ve
     GET    /equipe                 quem cuida de que, e quanto cada um tem
     GET    /:modulo                { hoje, registros, opcoes, pode }
     POST   /:modulo                cria
     GET    /:modulo/:id            um, com os comentarios e o que esta ligado
     PATCH  /:modulo/:id            muda so o que veio
     DELETE /:modulo/:id
     POST   /:modulo/:id/notas      { texto }: comentar, quem ve a tela
     POST   /:modulo/:id/resposta   o voto, o "li" ou o apoio de quem pede
     POST   /:modulo/:id/valores    { dia, valor, descricao }
     DELETE /:modulo/:id/valores/:valor
     POST   /:modulo/:id/arquivos   o arquivo cru, com o nome em X-Nome-Arquivo
     GET    /:modulo/:id/arquivos/:arquivo
     DELETE /:modulo/:id/arquivos/:arquivo
     POST   /comunicacao/:id/publicar   leva ao Quadro de avisos

   Ver e `ver_exc_<tela>`; mexer e `exc_<tela>_editar`. O responsavel, mesmo
   sem poder editar, muda a situacao, os campos `executa`, as medicoes e os
   arquivos do registro dele.
   ============================================================ */

const router = Router()
router.use(exigeSessao)

const ARQUIVOS_POR_REGISTRO = 20
const DECISOES = 'decisoes-e-aprovacoes'
const COMUNICACAO = 'comunicacao'
const tela = (id) => TELAS_EXCELENCIA.find((t) => t.id === id)
const endereco = (modulo, id) => `/core/app/excelencia/${modulo}?registro=${id}`

async function acesso(req) {
  const modulo = moduloDaRota(req)
  const cargo = await meuCargo(req.dono.sub)
  if (!cargoPode(cargo, permissaoDeVer(modulo.id))) throw new Recusa(403, 'Seu setor não pode ver esta tela.')
  const editar = cargoPode(cargo, permissaoDeEditar(modulo.id))
  return { modulo, cargo, eu: String(req.dono.sub), editar, criar: editar || Boolean(modulo.todosCriam) }
}

const anotar = (req, modulo, registro, acao, descricao) =>
  registrarAtividade(req, {
    acao: `excelencia.${acao}`,
    categoria: 'excelencia',
    entidade: ['exc_registro', registro.id],
    descricao: `${tela(modulo.id).rotulo}: ${descricao}`,
    detalhes: { registro: registro.titulo },
  })

const nota = (db, id, eu, nome, tipo, texto) =>
  db.query('INSERT INTO exc_nota (registro_id, autor_id, autor_nome, tipo, texto) VALUES ($1, $2, $3, $4, $5)', [id, eu, nome, tipo, texto])

/* so informa: sai do sino quando a pessoa ve */
const informar = (req, pessoa, modulo, registro, titulo, corpo) =>
  pessoa &&
  avisar(
    [pessoa],
    { tipo: 'excelencia', chave: `exc_recado:${registro.id}`, titulo, corpo, url: endereco(modulo.id, registro.id), detalhes: { informe: true } },
    { exceto: req.dono.sub },
  )

/** Quem ainda nao votou fica com a decisao no sino ate votar. */
async function pedirVotos(registro) {
  if (registro.situacao !== 'pendente') return concluir(`exc_voto:${registro.id}:`)
  const votou = new Set(registro.respostas.map((x) => x.usuarioId))
  await concluir(`exc_voto:${registro.id}:`)
  for (const pessoa of registro.dados.aprovadores.filter((p) => !votou.has(p))) {
    await avisar([pessoa], {
      tipo: 'excelencia',
      chave: `exc_voto:${registro.id}:${pessoa}`,
      titulo: 'Decisão esperando a sua resposta',
      corpo: registro.titulo,
      url: endereco(DECISOES, registro.id),
    })
  }
  return undefined
}

async function conferirAprovadores(modulo, dados) {
  if (modulo.id !== DECISOES || !dados.aprovadores?.length) return
  const podem = new Set((await pessoasComPermissao(permissaoDeVer(DECISOES))).map(String))
  if (dados.aprovadores.some((p) => !podem.has(p))) throw new Recusa(400, 'Quem aprova precisa ter acesso a esta tela.')
}

/* ---------------- o painel e a equipe ---------------- */

/* as outras telas da area que entram no resumo, cada uma com a caixa dela */
const OUTRAS = [
  {
    id: 'demandas',
    permissao: 'demandas_todas',
    sql: `SELECT count(*)::int AS abertos, count(*) FILTER (WHERE prazo < $1::date)::int AS atrasados FROM demanda
           WHERE status NOT IN ('concluida', 'rejeitada', 'cancelada', 'convertida_projeto')`,
  },
  {
    id: 'projetos',
    permissao: 'ver_exc_projetos',
    sql: `SELECT count(*)::int AS abertos, count(*) FILTER (WHERE coalesce(novo_prazo, previsao) < $1::date)::int AS atrasados
            FROM demanda_projeto WHERE situacao <> 'concluido'`,
  },
  {
    id: 'chamados',
    permissao: 'ver_exc_chamados',
    sql: `SELECT count(*)::int AS abertos, 0 AS atrasados FROM chamado
           WHERE situacao NOT IN ('resolvido', 'cancelado') AND $1::date IS NOT NULL`,
  },
]

/* o painel nao precisa dos textos longos */
const LONGOS = Object.fromEntries(
  MODULOS.map((m) => [m.id, new Set(m.campos.filter((c) => ['area', 'etapas'].includes(c.tipo)).map((c) => c.id))]),
)
const resumido = (r) => ({ ...r, dados: Object.fromEntries(Object.entries(r.dados).filter(([c]) => !LONGOS[r.modulo].has(c))) })

router.get(
  '/painel',
  exige('ver_exc_painel'),
  rota('excelencia/painel', async (req, res) => {
    const hoje = hojeNoBrasil()
    const visiveis = MODULOS.filter((m) => cargoPode(req.cargo, permissaoDeVer(m.id))).map((m) => m.id)
    const [registros, outras] = await Promise.all([
      lerRegistros(visiveis),
      Promise.all(
        OUTRAS.filter((x) => cargoPode(req.cargo, x.permissao)).map(async (x) => ({ id: x.id, ...(await query(x.sql, [hoje])).rows[0] })),
      ),
    ])
    return res.json({ hoje, eu: String(req.dono.sub), telas: visiveis, registros: registros.map(resumido), outras })
  }),
)

/* o que cada pessoa tem na mao, e o que terminou em 30 dias */
const TAREFAS = MODULOS.filter((m) => m.tarefa).map((m) => m.id)
const ABERTOS = `
  SELECT r.responsavel_id AS pessoa, r.modulo AS tela, r.id, r.titulo, r.prazo
    FROM exc_registro r WHERE r.encerrado_em IS NULL AND r.modulo = ANY($1::text[])
  UNION ALL
  SELECT d.responsavel_id, 'demandas', d.id, d.assunto, d.prazo
    FROM demanda d WHERE d.status IN ('aprovada', 'em_andamento', 'aguardando_informacoes', 'aguardando_terceiros')
  UNION ALL
  SELECT p.responsavel_id, 'projetos', p.id, p.nome, coalesce(p.novo_prazo, p.previsao)
    FROM demanda_projeto p WHERE p.situacao <> 'concluido'
  UNION ALL
  SELECT c.responsavel_id, 'chamados', c.id, c.titulo, NULL
    FROM chamado c WHERE c.situacao NOT IN ('resolvido', 'cancelado')
  UNION ALL
  SELECT i.responsavel_id, 'desenvolvimento', i.id, i.titulo, i.previsto_em
    FROM desenvolvimento_item i WHERE i.situacao NOT IN ('ideia', 'publicado')`
const FEITOS = `
  SELECT responsavel_id AS pessoa FROM exc_registro
   WHERE modulo = ANY($1::text[]) AND encerrado_em > now() - interval '30 days'
  UNION ALL
  SELECT responsavel_id FROM demanda WHERE status = 'concluida' AND encerrada_em > now() - interval '30 days'
  UNION ALL
  SELECT responsavel_id FROM chamado WHERE situacao = 'resolvido' AND encerrado_em > now() - interval '30 days'
  UNION ALL
  SELECT responsavel_id FROM desenvolvimento_item WHERE situacao = 'publicado' AND publicado_em > now() - interval '30 days'`

const LINK_DA_TELA = {
  demandas: (id) => `/app/excelencia/demandas/${id}`,
  projetos: (id) => `/app/excelencia/projetos/${id}`,
  chamados: (id) => `/app/excelencia/chamados?chamado=${id}`,
  desenvolvimento: () => '/app/excelencia/desenvolvimento',
}

router.get(
  '/equipe',
  exige('ver_exc_equipe'),
  rota('excelencia/equipe', async (req, res) => {
    const [abertos, feitos, pessoas] = await Promise.all([
      query(`SELECT * FROM (${ABERTOS}) x WHERE pessoa IS NOT NULL ORDER BY prazo NULLS LAST, id`, [TAREFAS]),
      query(`SELECT pessoa, count(*)::int AS total FROM (${FEITOS}) x WHERE pessoa IS NOT NULL GROUP BY pessoa`, [TAREFAS]),
      query(`SELECT u.id, u.name, c.chave, c.nome AS setor, t.nome AS cargo
               FROM usuario u LEFT JOIN cargo c ON c.id = u.cargo_id LEFT JOIN cargo_titulo t ON t.id = u.cargo_titulo_id
              WHERE coalesce(u.ativo, true) ORDER BY u.name`),
    ])
    const doDono = Map.groupBy(abertos.rows, (l) => String(l.pessoa))
    const prontos = new Map(feitos.rows.map((l) => [String(l.pessoa), l.total]))
    return res.json({
      hoje: hojeNoBrasil(),
      pessoas: pessoas.rows
        /* o setor inteiro, e quem e de fora mas cuida de algo da Excelencia */
        .filter((p) => p.chave === 'excelencia' || (doDono.get(String(p.id)) ?? []).some((l) => TAREFAS.includes(l.tela)))
        .map((p) => ({
          id: String(p.id),
          nome: p.name,
          setor: p.setor,
          cargo: p.cargo,
          daExcelencia: p.chave === 'excelencia',
          concluidos: prontos.get(String(p.id)) ?? 0,
          itens: (doDono.get(String(p.id)) ?? []).map((l) => {
            const daTela = tela(l.tela)
            /* a tarefa conta sempre; o nome dela, so para quem ve a tela */
            const ve = cargoPode(req.cargo, daTela.permissao)
            return {
              id: `${l.tela}-${l.id}`,
              tela: daTela.rotulo,
              titulo: ve ? l.titulo : null,
              prazo: l.prazo ?? '',
              link: ve ? (LINK_DA_TELA[l.tela]?.(l.id) ?? `/app/excelencia/${l.tela}?registro=${l.id}`) : null,
            }
          }),
        })),
    })
  }),
)

/* ---------------- os registros ---------------- */

router.get(
  '/:modulo',
  rota('excelencia/ler', async (req, res) => {
    const { modulo, eu, editar, criar } = await acesso(req)
    const [registros, opcoes, aprovam, publicar] = await Promise.all([
      lerRegistros([modulo.id]),
      lerOpcoesDe(modulo),
      modulo.id === DECISOES ? pessoasComPermissao(permissaoDeVer(DECISOES)) : null,
      modulo.id === COMUNICACAO && editar ? podePessoal(eu, 'publicar_avisos') : false,
    ])
    return res.json({
      hoje: hojeNoBrasil(),
      eu,
      registros,
      opcoes,
      ...(aprovam ? { aprovam: aprovam.map(String) } : {}),
      pode: { editar, criar, publicar },
    })
  }),
)

router.post(
  '/:modulo',
  rota('excelencia/criar', async (req, res) => {
    const { modulo, eu, editar, criar } = await acesso(req)
    if (!criar) throw new Recusa(403, 'Seu setor não pode cadastrar nesta tela.')
    /* quem so ve manda a ideia; a situacao e o responsavel sao de quem cuida */
    const corpo = editar ? req.body : { ...req.body, situacao: undefined, responsavelId: undefined, prazo: undefined }
    const { colunas, dados } = await lerCorpo(modulo, corpo, { novo: true })
    const situacao = modulo.situacoes.find((s) => s.id === colunas.situacao)
    if (situacao.auto) throw new Recusa(400, `"${situacao.rotulo}" é colocada pelo sistema.`)
    conferirInteiro(modulo, { situacao: situacao.id, prazo: colunas.prazo, dados })
    await conferirAprovadores(modulo, dados)

    let origem = null
    if (req.body?.origemId) {
      const { rows } = await query('SELECT id, modulo FROM exc_registro WHERE id = $1', [idDaRota({ params: { id: req.body.origemId } })])
      if (!rows[0]) throw new Recusa(400, 'O registro de origem não existe mais.')
      origem = rows[0]
    }
    const campos = {
      ...colunas,
      modulo: modulo.id,
      dados: JSON.stringify(dados),
      origem_id: origem?.id ?? null,
      criado_por: eu,
      criado_por_nome: await nomeDe(eu),
      encerrado_em: situacao.fim ? new Date() : null,
    }
    const nomes = Object.keys(campos)
    const { rows } = await query(
      `INSERT INTO exc_registro (${nomes.join(', ')}) VALUES (${nomes.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
      Object.values(campos),
    )
    const registro = await lerRegistro(modulo.id, rows[0].id)
    await anotar(req, modulo, registro, 'criado', 'registro novo')
    if (origem) {
      await nota({ query }, origem.id, eu, campos.criado_por_nome, 'mudanca', `Gerou em ${tela(modulo.id).rotulo}: ${registro.titulo}`)
    }
    await informar(req, registro.responsavelId, modulo, registro, `${tela(modulo.id).rotulo}: você é responsável`, registro.titulo)
    if (modulo.id === DECISOES) await pedirVotos(registro)
    return res.status(201).json({ registro })
  }),
)

router.get(
  '/:modulo/:id',
  rota('excelencia/um', async (req, res) => {
    const { modulo, cargo } = await acesso(req)
    const registro = await lerRegistro(modulo.id, idDaRota(req))
    const [ligados, { rows }] = await Promise.all([
      lerLigados(registro, (id) => cargoPode(cargo, permissaoDeVer(id))),
      query(
        `SELECT n.id, n.tipo, n.texto, n.criado_em, coalesce(u.name, n.autor_nome) AS autor
           FROM exc_nota n LEFT JOIN usuario u ON u.id = n.autor_id WHERE n.registro_id = $1 ORDER BY n.id`,
        [registro.id],
      ),
    ])
    return res.json({
      registro,
      ligados,
      notas: rows.map((n) => ({ id: String(n.id), tipo: n.tipo, texto: n.texto, autor: n.autor ?? 'Sem nome', em: n.criado_em })),
    })
  }),
)

/* o nome de cada coluna no corpo do pedido */
const NO_CORPO = {
  titulo: 'titulo',
  situacao: 'situacao',
  responsavel_id: 'responsavelId',
  cliente_id: 'clienteId',
  obra_id: 'obraId',
  prazo: 'prazo',
}

/** O que nao muda mais: a decisao com voto e o comunicado publicado. */
function conferirTravas(modulo, antes, mudou, situacaoNova, votos) {
  const so = (...livres) => [...mudou].every((c) => livres.includes(c))
  if (modulo.id === DECISOES) {
    if (['aprovada', 'rejeitada'].includes(antes.situacao) && !so('responsavelId')) {
      throw new Recusa(409, 'Esta decisão já foi tomada. Abra outra se algo mudou.')
    }
    if (votos > 0 && antes.situacao === 'pendente' && !(so('responsavelId', 'situacao') && (!mudou.has('situacao') || situacaoNova === 'cancelada'))) {
      throw new Recusa(409, 'Já há resposta nesta decisão. Cancele e abra outra para mudar o que foi pedido.')
    }
  }
  if (modulo.id === COMUNICACAO && antes.dados.avisoId) {
    if (!so('responsavelId', 'situacao') || (mudou.has('situacao') && situacaoNova !== 'arquivado')) {
      throw new Recusa(409, 'Este comunicado já foi publicado. Ele só pode ser arquivado.')
    }
  }
}

router.patch(
  '/:modulo/:id',
  rota('excelencia/mudar', async (req, res) => {
    const { modulo, eu, editar } = await acesso(req)
    const id = idDaRota(req)
    const { colunas, dados } = await lerCorpo(modulo, req.body)
    await conferirAprovadores(modulo, dados)
    const nome = await nomeDe(eu)

    const antes = await emTransacao(async (db) => {
      const { rows } = await db.query('SELECT * FROM exc_registro WHERE id = $1 AND modulo = $2 FOR UPDATE', [id, modulo.id])
      const atual = rows[0]
      if (!atual) throw new Recusa(404, 'Este registro não existe mais.')

      const mudou = new Set([
        ...Object.keys(colunas).filter((c) => !iguais(colunas[c] ?? '', atual[c] === null ? '' : String(atual[c]))).map((c) => NO_CORPO[c]),
        ...Object.keys(dados).filter((c) => !iguais(dados[c], atual.dados[c])),
      ])
      if (!editar) {
        const executa = new Set(['situacao', ...modulo.campos.filter((c) => c.executa).map((c) => c.id)])
        if (String(atual.responsavel_id) !== eu) throw new Recusa(403, 'Seu setor não pode editar nesta tela.')
        if ([...mudou].some((c) => !executa.has(c))) throw new Recusa(403, 'Como responsável, você muda a situação e o andamento. O resto é de quem edita a tela.')
      }
      const { rows: respondeu } = await db.query('SELECT count(*)::int AS n FROM exc_resposta WHERE registro_id = $1', [id])
      const situacaoNova = colunas.situacao ?? atual.situacao
      conferirTravas(modulo, atual, mudou, situacaoNova, respondeu[0].n)
      const situacao = modulo.situacoes.find((s) => s.id === situacaoNova)
      if (mudou.has('situacao') && situacao.auto) throw new Recusa(400, `"${situacao.rotulo}" é colocada pelo sistema.`)
      const inteiro = { ...atual.dados, ...dados }
      if (mudou.size > 0) conferirInteiro(modulo, { situacao: situacaoNova, prazo: colunas.prazo === undefined ? atual.prazo : colunas.prazo, dados: inteiro })

      const campos = { ...colunas, dados: JSON.stringify(inteiro) }
      const nomes = Object.keys(campos)
      await db.query(
        `UPDATE exc_registro SET ${nomes.map((n, i) => `${n} = $${i + 3}`).join(', ')}, atualizado_em = now(),
                encerrado_em = CASE WHEN $2 THEN coalesce(encerrado_em, now()) END
          WHERE id = $1`,
        [id, Boolean(situacao?.fim), ...Object.values(campos)],
      )
      if (mudou.has('situacao')) {
        const de = modulo.situacoes.find((s) => s.id === atual.situacao)?.rotulo ?? atual.situacao
        await nota(db, id, eu, nome, 'mudanca', `Situação: ${de} → ${situacao.rotulo}`)
      }
      return { mudou, responsavelId: atual.responsavel_id ? String(atual.responsavel_id) : '' }
    })

    const registro = await lerRegistro(modulo.id, id)
    if (antes.mudou.size > 0) await anotar(req, modulo, registro, 'editado', antes.mudou.has('situacao') ? 'situação alterada' : 'registro editado')
    if (antes.mudou.has('responsavelId')) {
      await informar(req, registro.responsavelId, modulo, registro, `${tela(modulo.id).rotulo}: você é responsável`, registro.titulo)
    }
    if (modulo.id === DECISOES && (antes.mudou.has('situacao') || antes.mudou.has('aprovadores'))) await pedirVotos(registro)
    return res.json({ registro })
  }),
)

/** O arquivo antigo vai para a lixeira do SharePoint; erro so vai ao log. */
const tirarDoSharePoint = (url) =>
  url && apagarDoLink(url).catch((erro) => logger.warn('excelencia/arquivo', `nao saiu do SharePoint: ${erro.message}`))

router.delete(
  '/:modulo/:id',
  rota('excelencia/excluir', async (req, res) => {
    const { modulo, editar } = await acesso(req)
    if (!editar) throw new Recusa(403, 'Seu setor não pode excluir nesta tela.')
    const registro = await lerRegistro(modulo.id, idDaRota(req))
    const { rows } = await query('SELECT url FROM exc_arquivo WHERE registro_id = $1 AND url IS NOT NULL', [registro.id])
    await query('DELETE FROM exc_registro WHERE id = $1', [registro.id])
    await Promise.all(rows.map((l) => tirarDoSharePoint(l.url)))
    await concluir(`exc_voto:${registro.id}:`)
    await concluir(`exc_recado:${registro.id}`)
    await anotar(req, modulo, registro, 'excluido', 'registro excluído')
    return res.status(204).end()
  }),
)

router.post(
  '/:modulo/:id/notas',
  rota('excelencia/comentar', async (req, res) => {
    const { modulo, eu } = await acesso(req)
    const registro = await lerRegistro(modulo.id, idDaRota(req))
    const texto = lerTexto(req.body?.texto, 'Comentário', 2000, { obrigatorio: true })
    const nome = await nomeDe(eu)
    await nota({ query }, registro.id, eu, nome, 'comentario', texto)
    await informar(req, registro.responsavelId, modulo, registro, `${nome} comentou em ${registro.titulo}`.slice(0, 200), texto)
    return res.status(201).json({ ok: true })
  }),
)

/* ---------------- o voto, o "li" e o apoio ---------------- */

async function votar(req, registro, eu) {
  const voto = req.body?.resposta
  if (!['aprovado', 'rejeitado'].includes(voto)) throw new Recusa(400, 'Escolha aprovar ou rejeitar.')
  const comentario = lerTexto(req.body?.comentario, 'Motivo', 1000, { obrigatorio: voto === 'rejeitado' })
  const nome = await nomeDe(eu)
  const situacao = await emTransacao(async (db) => {
    /* dois votos ao mesmo tempo entram um depois do outro */
    const { rows } = await db.query('SELECT situacao, dados FROM exc_registro WHERE id = $1 FOR UPDATE', [registro.id])
    if (!rows[0]) throw new Recusa(404, 'Este registro não existe mais.')
    if (rows[0].situacao !== 'pendente') throw new Recusa(409, 'Esta decisão já foi encerrada.')
    const aprovadores = rows[0].dados.aprovadores ?? []
    if (!aprovadores.includes(eu)) throw new Recusa(403, 'Você não está entre quem aprova esta decisão.')
    await db.query(
      `INSERT INTO exc_resposta (registro_id, usuario_id, resposta, comentario) VALUES ($1, $2, $3, $4)
       ON CONFLICT (registro_id, usuario_id, versao) DO UPDATE SET resposta = EXCLUDED.resposta, comentario = EXCLUDED.comentario, em = now()`,
      [registro.id, eu, voto, comentario],
    )
    const { rows: votos } = await db.query('SELECT usuario_id, resposta FROM exc_resposta WHERE registro_id = $1', [registro.id])
    const deAcordo = new Set(votos.filter((v) => v.resposta === 'aprovado').map((v) => String(v.usuario_id)))
    const nova = voto === 'rejeitado' ? 'rejeitada' : aprovadores.every((p) => deAcordo.has(p)) ? 'aprovada' : 'pendente'
    await nota(db, registro.id, eu, nome, 'mudanca', `${voto === 'aprovado' ? 'Aprovou' : 'Rejeitou'}${comentario ? `: ${comentario}` : ''}`)
    if (nova !== 'pendente') await db.query('UPDATE exc_registro SET situacao = $2, encerrado_em = now(), atualizado_em = now() WHERE id = $1', [registro.id, nova])
    return nova
  })
  await concluir(situacao === 'pendente' ? `exc_voto:${registro.id}:${eu}` : `exc_voto:${registro.id}:`)
  return situacao
}

router.post(
  '/:modulo/:id/resposta',
  rota('excelencia/responder', async (req, res) => {
    const { modulo, eu } = await acesso(req)
    const registro = await lerRegistro(modulo.id, idDaRota(req))
    if (modulo.resposta === 'voto') {
      const situacao = await votar(req, registro, eu)
      if (situacao !== 'pendente') {
        const palavra = situacao === 'aprovada' ? 'aprovada' : 'rejeitada'
        for (const pessoa of new Set([registro.criadoPorId, registro.responsavelId])) {
          await informar(req, pessoa, modulo, registro, `Decisão ${palavra}`, registro.titulo)
        }
      }
    } else if (modulo.resposta === 'ciente') {
      if (registro.situacao !== 'vigente') throw new Recusa(409, 'Só dá para confirmar a leitura do procedimento vigente.')
      await query(
        `INSERT INTO exc_resposta (registro_id, usuario_id, resposta, versao) VALUES ($1, $2, 'ciente', $3)
         ON CONFLICT (registro_id, usuario_id, versao) DO NOTHING`,
        [registro.id, eu, registro.dados.versao ?? ''],
      )
    } else if (modulo.resposta === 'apoio') {
      const { rowCount } = await query('DELETE FROM exc_resposta WHERE registro_id = $1 AND usuario_id = $2', [registro.id, eu])
      if (!rowCount) {
        await query(
          `INSERT INTO exc_resposta (registro_id, usuario_id, resposta) VALUES ($1, $2, 'apoio')
           ON CONFLICT (registro_id, usuario_id, versao) DO NOTHING`,
          [registro.id, eu],
        )
      }
    } else {
      throw new Recusa(404, 'Não encontrado.')
    }
    return res.json({ registro: await lerRegistro(modulo.id, registro.id) })
  }),
)

/* ---------------- as medicoes e os gastos ---------------- */

/** O registro, para quem edita a tela ou responde por ele. */
async function paraExecutar(req) {
  const quem = await acesso(req)
  const registro = await lerRegistro(quem.modulo.id, idDaRota(req))
  if (!quem.editar && registro.responsavelId !== quem.eu) throw new Recusa(403, 'Só quem edita a tela ou é responsável pode fazer isso.')
  return { ...quem, registro }
}

router.post(
  '/:modulo/:id/valores',
  rota('excelencia/valor', async (req, res) => {
    const { modulo, eu, registro } = await paraExecutar(req)
    if (!modulo.valores) throw new Recusa(404, 'Não encontrado.')
    const gasto = modulo.valores === 'gasto'
    const dia = lerDiaDoValor(modulo, req.body?.dia)
    const valor = lerNumero(req.body?.valor, 'Valor', gasto ? { minimo: 0.01 } : {})
    if (valor === null) throw new Recusa(400, 'Preencha: Valor.')
    const descricao = lerTexto(req.body?.descricao, 'Descrição', 300, { obrigatorio: gasto })
    await query(
      `INSERT INTO exc_valor (registro_id, tipo, dia, valor, descricao, feito_por, feito_por_nome) VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (registro_id, dia) WHERE tipo = 'medicao'
       DO UPDATE SET valor = EXCLUDED.valor, descricao = EXCLUDED.descricao, feito_por = EXCLUDED.feito_por,
                     feito_por_nome = EXCLUDED.feito_por_nome, criado_em = now()`,
      [registro.id, gasto ? 'gasto' : 'medicao', dia, valor, descricao, eu, await nomeDe(eu)],
    )
    await anotar(req, modulo, registro, 'valor', gasto ? 'gasto lançado' : 'medição registrada')
    return res.status(201).json({ registro: await lerRegistro(modulo.id, registro.id) })
  }),
)

router.delete(
  '/:modulo/:id/valores/:valor',
  rota('excelencia/valor-excluir', async (req, res) => {
    const { modulo, registro } = await paraExecutar(req)
    await query('DELETE FROM exc_valor WHERE id = $1 AND registro_id = $2', [idDaRota(req, 'valor'), registro.id])
    await anotar(req, modulo, registro, 'valor_excluido', modulo.valores === 'gasto' ? 'gasto excluído' : 'medição excluída')
    return res.json({ registro: await lerRegistro(modulo.id, registro.id) })
  }),
)

/* ---------------- os arquivos ---------------- */

router.post(
  '/:modulo/:id/arquivos',
  express.raw({ type: () => true, limit: LIMITE_ARQUIVO_LICENCA }),
  rota('excelencia/arquivo-enviar', async (req, res) => {
    const { modulo, eu, registro } = await paraExecutar(req)
    if (registro.arquivos.length >= ARQUIVOS_POR_REGISTRO) throw new Recusa(400, `Até ${ARQUIVOS_POR_REGISTRO} arquivos em cada registro.`)
    const bytes = req.body
    if (!Buffer.isBuffer(bytes) || !bytes.length) throw new Recusa(400, 'O arquivo veio vazio.')
    let nome = ''
    try {
      nome = decodeURIComponent(String(req.headers['x-nome-arquivo'] ?? ''))
    } catch {
      nome = ''
    }
    nome = nomeLimpo(nome.split(/[\\/]/).pop(), 150)
    const tipo = ARQUIVOS_LICENCA[extensaoDe(nome)]
    if (!tipo) throw new Recusa(400, 'Envie PDF, imagem (PNG, JPG ou WebP), Word, Excel ou TXT.')
    if (extensaoDe(nome) === 'pdf' && bytes.subarray(0, 5).toString('latin1') !== '%PDF-') {
      throw new Recusa(400, 'Este arquivo não é um PDF de verdade.')
    }
    let url = null
    let conteudo = null
    if (sharepointConfigurado()) {
      try {
        url = (await guardarArquivo(['Excelência', tela(modulo.id).rotulo], nome, bytes, tipo)).webUrl
      } catch (erro) {
        logger.error('excelencia/sharepoint', erro.message)
        throw new Recusa(502, 'Não foi possível guardar o arquivo no SharePoint agora. Tente de novo.')
      }
    } else {
      conteudo = `data:${tipo.split(';')[0]};base64,${bytes.toString('base64')}`
    }
    await query(
      'INSERT INTO exc_arquivo (registro_id, nome, tipo, tamanho, url, conteudo, enviado_por) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [registro.id, nome, tipo, bytes.length, url, conteudo, eu],
    )
    await anotar(req, modulo, registro, 'arquivo', 'arquivo enviado')
    return res.status(201).json({ registro: await lerRegistro(modulo.id, registro.id) })
  }),
)

router.get(
  '/:modulo/:id/arquivos/:arquivo',
  rota('excelencia/arquivo', async (req, res) => {
    const { modulo } = await acesso(req)
    const { rows } = await query(
      `SELECT a.nome, a.tipo, a.url, a.conteudo FROM exc_arquivo a JOIN exc_registro r ON r.id = a.registro_id
        WHERE a.id = $1 AND r.id = $2 AND r.modulo = $3`,
      [idDaRota(req, 'arquivo'), idDaRota(req), modulo.id],
    )
    const a = rows[0]
    if (!a) throw new Recusa(404, 'Este arquivo não existe mais.')
    const bytes = a.url ? (await baixarDoLink(a.url))?.bytes : bytesDoDataUrl(a.conteudo)?.bytes
    if (!bytes) throw new Recusa(404, 'O arquivo não está mais no SharePoint. Envie de novo.')
    const abre = /^(application\/pdf|image\/)/.test(a.tipo)
    res.set('Content-Type', a.tipo)
    res.set('Content-Disposition', `${abre ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(a.nome)}`)
    res.set('Cache-Control', 'private, no-store')
    res.set('X-Content-Type-Options', 'nosniff')
    return res.send(bytes)
  }),
)

router.delete(
  '/:modulo/:id/arquivos/:arquivo',
  rota('excelencia/arquivo-excluir', async (req, res) => {
    const { modulo, registro } = await paraExecutar(req)
    const { rows } = await query('DELETE FROM exc_arquivo WHERE id = $1 AND registro_id = $2 RETURNING url', [
      idDaRota(req, 'arquivo'),
      registro.id,
    ])
    await tirarDoSharePoint(rows[0]?.url)
    await anotar(req, modulo, registro, 'arquivo_excluido', 'arquivo excluído')
    return res.json({ registro: await lerRegistro(modulo.id, registro.id) })
  }),
)

/* ---------------- o comunicado no Quadro de avisos ---------------- */

router.post(
  '/:modulo/:id/publicar',
  rota('excelencia/publicar', async (req, res) => {
    const { modulo, eu, editar } = await acesso(req)
    if (modulo.id !== COMUNICACAO) throw new Recusa(404, 'Não encontrado.')
    /* publicar para a empresa e a mesma permissao da pessoa que vale no botao "+" */
    if (!editar || !(await podePessoal(eu, 'publicar_avisos'))) throw new Recusa(403, 'Você não tem a permissão de publicar avisos.')
    const nome = await nomeDe(eu)
    const id = idDaRota(req)
    await emTransacao(async (db) => {
      const { rows } = await db.query('SELECT titulo, situacao, dados FROM exc_registro WHERE id = $1 AND modulo = $2 FOR UPDATE', [id, modulo.id])
      const r = rows[0]
      if (!r) throw new Recusa(404, 'Este registro não existe mais.')
      if (r.dados.avisoId) throw new Recusa(409, 'Este comunicado já foi publicado.')
      if (lerData(r.dados.ate, 'até quando') && r.dados.ate < hojeNoBrasil()) throw new Recusa(400, 'A data em que ele sai do quadro já passou.')
      const { rows: aviso } = await db.query(
        `INSERT INTO aviso_geral (titulo, mensagem, importante, enviado_por, setor_chave, expira_em) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [r.titulo, r.dados.mensagem, r.dados.importante === 'sim', eu, r.dados.setor || null, r.dados.ate || null],
      )
      await db.query(
        `UPDATE exc_registro SET situacao = 'publicado', dados = dados || jsonb_build_object('avisoId', $2::text),
                encerrado_em = now(), atualizado_em = now() WHERE id = $1`,
        [id, String(aviso[0].id)],
      )
      await nota(db, id, eu, nome, 'mudanca', 'Publicado no Quadro de avisos')
    })
    const registro = await lerRegistro(modulo.id, id)
    await anotar(req, modulo, registro, 'publicado', 'comunicado publicado no Quadro de avisos')
    return res.json({ registro })
  }),
)

export default router
