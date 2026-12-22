import { Router } from 'express'
import { query } from '../db.js'
import { registrarAtividade } from '../atividade.js'
import { exige, exigeSessao, tratar } from '../sessao.js'

/* ============================================================
   HISTORICO — /api/atividades

     GET /?limite=30&antes=<id>&tipo=   as MINHAS atividades, da mais
                                        nova para a mais antiga;
                                        `antes` pagina

   So as de quem esta logado, e isso nao e parametro: o usuario sai
   do token. Nao existe `?usuario=` — nao ha como pedir o historico
   de outra pessoa por aqui.

   `tipo` recorta pelo assunto, no proprio SELECT:
     (vazio) | todos   tudo
     checks            check marcado / desmarcado
     despesas          despesa, refeicao e bonus enviados

     GET /usuario/:id?antes=&tipo=      o historico INTEIRO de uma pessoa
                                        (Usuarios > card > Historico), so
                                        com ver_historico_usuarios
     POST /offline                      o que foi feito sem internet no
                                        app: enviado ou nao, com a lista

   A pagina inicial nao mostra as linhas genericas (site.*): elas sao o
   rastro completo, para o historico de cada usuario.

   E so os ultimos 7 DIAS, contados pelo carimbo de cada linha
   (agora - 7 dias, na hora exata). O que passou disso nao sai daqui —
   mas continua no banco: e so o historico da pagina inicial que
   esquece. A despesa, o check, a obra... nada disso e tocado.
   ============================================================ */

const router = Router()

const JANELA = "interval '7 days'"

/** o `tipo` da tela -> a `categoria` gravada por server/atividade.js */
const TIPOS = { checks: 'check', despesas: 'despesa' }

const paraAtividade = (l) => ({
  id: String(l.id),
  acao: l.acao,
  categoria: l.categoria,
  entidadeTipo: l.entidade_tipo ?? null,
  entidadeId: l.entidade_id ?? null,
  descricao: l.descricao,
  detalhes: l.detalhes ?? {},
  criadoEm: l.criado_em,
})

/* ------------------------------------------------------------
   GET /checks-recentes?depois=<id> — o AVISO VERDE da tela da TV

   Os checks concluidos por QUALQUER pessoa (check.marcado) depois da
   atividade `depois`: a TV pergunta de tempos em tempos e mostra
   "Fulano concluiu uma tarefa" por 30 segundos. Sem `depois`, devolve
   so onde a lista esta agora (`ultimo`), para a TV comecar dali e nao
   anunciar o que ja tinha acontecido. Os de mais de 10 minutos nao vem
   (a TV que ficou desligada nao despeja tudo de uma vez).

   Quem marcou o que ja aparece no Quadro (a coluna Concluida, com o
   nome), por isso basta ver a pagina inicial.
   ------------------------------------------------------------ */
router.get('/checks-recentes', exigeSessao, exige('ver_inicio'), async (req, res) => {
  const depois = String(req.query.depois ?? '').trim()
  if (depois && !/^\d{1,15}$/.test(depois)) return res.status(400).json({ erro: 'Ponto de partida inválido.' })
  try {
    if (!depois) {
      const { rows } = await query('SELECT coalesce(max(id), 0) AS ultimo FROM atividade')
      return res.json({ ultimo: String(rows[0].ultimo), checks: [] })
    }
    const { rows } = await query(
      `SELECT a.id, a.detalhes, a.criado_em, u.name AS quem
         FROM atividade a LEFT JOIN usuario u ON u.id = a.usuario_id
        WHERE a.id > $1
          AND a.acao = 'check.marcado'
          AND a.criado_em >= now() - interval '10 minutes'
        ORDER BY a.id
        LIMIT 20`,
      [depois],
    )
    return res.json({
      ultimo: rows.length ? String(rows[rows.length - 1].id) : depois,
      checks: rows.map((l) => ({
        id: String(l.id),
        quem: l.quem ?? 'Alguém',
        check: l.detalhes?.check ?? null,
        obra: l.detalhes?.obra ?? null,
        cliente: l.detalhes?.cliente ?? null,
        criadoEm: l.criado_em,
      })),
    })
  } catch (erro) {
    if (erro.code === '42P01') return res.json({ ultimo: depois || '0', checks: [] })
    return tratar(erro, res, 'atividades/checks-recentes')
  }
})

/* o Historico e da pagina inicial, mas nem toda tela inicial o mostra:
   a da TV nao tem (ver_historico, atualizacao 27) */
router.get('/', exigeSessao, exige('ver_historico'), async (req, res) => {
  const limite = Math.min(Math.max(Number.parseInt(req.query.limite, 10) || 30, 1), 100)
  const antes = String(req.query.antes ?? '').trim()
  if (antes && !/^\d{1,15}$/.test(antes)) {
    return res.status(400).json({ erro: 'Página inválida.' })
  }
  const tipo = String(req.query.tipo ?? '').trim()
  if (tipo && tipo !== 'todos' && !TIPOS[tipo]) {
    return res.status(400).json({ erro: 'Filtro do histórico inválido.' })
  }

  try {
    /* Uma a mais que o pedido: e assim que se sabe se ha outra pagina.
       A ordem e pelo id, que cresce junto com o relogio (e o carimbo de
       quando a linha entrou) e e o que a pagina seguinte usa de corte. */
    const params = [req.dono.sub, limite + 1]
    const filtros = []
    if (antes) {
      params.push(antes)
      filtros.push(`AND id < $${params.length}`)
    }
    if (TIPOS[tipo]) {
      params.push(TIPOS[tipo])
      filtros.push(`AND categoria = $${params.length}`)
    }
    const { rows } = await query(
      `SELECT id, acao, categoria, entidade_tipo, entidade_id, descricao, detalhes, criado_em
         FROM atividade
        WHERE usuario_id = $1
          AND criado_em >= now() - ${JANELA}
          AND acao NOT LIKE 'site.%'
          ${filtros.join(' ')}
        ORDER BY id DESC
        LIMIT $2`,
      params,
    )
    const temMais = rows.length > limite
    return res.json({ atividades: rows.slice(0, limite).map(paraAtividade), temMais })
  } catch (erro) {
    if (erro.code === '42P01') {
      /* banco sem a atualizacao-9: a pagina inicial abre com o historico
         vazio e o recado, em vez de quebrar */
      return res.json({
        atividades: [],
        temMais: false,
        aviso: 'O histórico ainda não está ativo: falta rodar db/atualizacao-9.sql.txt.',
      })
    }
    return tratar(erro, res, 'atividades/ler')
  }
})

/* ------------------------------------------------------------
   GET /usuario/:id — o historico inteiro de uma pessoa, do mais novo
   para o mais antigo, sem a janela de 7 dias. `tipo` recorta pelas
   categorias (separadas por virgula) (a area do site, 'offline' para o que foi feito sem
   internet). Junto vai a lista das categorias que a pessoa tem, com a
   contagem, para os filtros da tela.
   ------------------------------------------------------------ */
router.get('/usuario/:id', exigeSessao, exige('ver_historico_usuarios'), async (req, res) => {
  const id = String(req.params.id ?? '')
  if (!/^\d{1,15}$/.test(id)) return res.status(400).json({ erro: 'Usuário inválido.' })
  const limite = Math.min(Math.max(Number.parseInt(req.query.limite, 10) || 40, 1), 100)
  const antes = String(req.query.antes ?? '').trim()
  if (antes && !/^\d{1,15}$/.test(antes)) return res.status(400).json({ erro: 'Página inválida.' })
  /* uma ou mais categorias, separadas por virgula (o filtro junta as de mesmo nome) */
  const tipos = String(req.query.tipo ?? '')
    .split(',')
    .map((t) => t.trim().slice(0, 40))
    .filter((t) => t && t !== 'todos')
    .slice(0, 12)

  try {
    const pessoa = await query('SELECT id, name FROM usuario WHERE id = $1', [id])
    if (!pessoa.rows.length) return res.status(404).json({ erro: 'Usuário não encontrado.' })
    const params = [id, limite + 1]
    const filtros = []
    if (antes) {
      params.push(antes)
      filtros.push(`AND id < ${params.length}`)
    }
    if (tipos.length) {
      params.push(tipos)
      filtros.push(`AND categoria = ANY(${params.length}::text[])`)
    }
    const [linhas, categorias] = await Promise.all([
      query(
        `SELECT id, acao, categoria, entidade_tipo, entidade_id, descricao, detalhes, criado_em
           FROM atividade
          WHERE usuario_id = $1 ${filtros.join(' ')}
          ORDER BY id DESC
          LIMIT $2`,
        params,
      ),
      antes
        ? Promise.resolve(null)
        : query('SELECT categoria, count(*)::int AS total FROM atividade WHERE usuario_id = $1 GROUP BY categoria ORDER BY total DESC', [id]),
    ])
    const temMais = linhas.rows.length > limite
    return res.json({
      pessoa: { id: String(pessoa.rows[0].id), nome: pessoa.rows[0].name },
      atividades: linhas.rows.slice(0, limite).map(paraAtividade),
      temMais,
      categorias: categorias?.rows ?? undefined,
    })
  } catch (erro) {
    if (erro.code === '42P01') return res.json({ atividades: [], temMais: false, categorias: [], aviso: 'O histórico ainda não está ativo.' })
    return tratar(erro, res, 'atividades/usuario')
  }
})

/* ------------------------------------------------------------
   POST /offline — a decisao sobre o que foi feito sem internet

   O app guarda o que a pessoa fez sem internet e, quando a conexao
   volta, pergunta (duas vezes) se envia. A resposta vem aqui:

     { decisao: 'enviou' | 'nao_enviou',
       itens: [{ descricao, feitoEm, resultado?: 'enviado' | 'recusado', motivo? }] }

   Cada alteracao enviada ja entra no historico sozinha (com a hora em
   que foi feita); esta linha guarda a decisao e a lista inteira.
   ------------------------------------------------------------ */
const texto = (valor, max) => String(valor ?? '').trim().slice(0, max)

router.post('/offline', exigeSessao, async (req, res) => {
  const decisao = req.body?.decisao
  if (decisao !== 'enviou' && decisao !== 'nao_enviou') return res.status(400).json({ erro: 'Decisão inválida.' })
  const itens = Array.isArray(req.body?.itens) ? req.body.itens.slice(0, 300) : []
  if (!itens.length) return res.status(400).json({ erro: 'Nenhuma alteração na lista.' })

  const lista = itens.map((i) => {
    const feito = new Date(i?.feitoEm)
    return {
      descricao: texto(i?.descricao, 200) || 'Alteração',
      feitoEm: Number.isNaN(feito.getTime()) ? null : feito.toISOString(),
      resultado: ['enviado', 'recusado'].includes(i?.resultado) ? i.resultado : null,
      motivo: texto(i?.motivo, 200) || null,
    }
  })
  const enviados = lista.filter((i) => i.resultado === 'enviado').length
  const recusados = lista.filter((i) => i.resultado === 'recusado').length
  const n = lista.length
  const quantas = n === 1 ? '1 alteração feita sem internet' : `${n} alterações feitas sem internet`
  await registrarAtividade(req, {
    acao: decisao === 'enviou' ? 'offline.enviou' : 'offline.nao_enviou',
    categoria: 'offline',
    descricao: decisao === 'enviou' ? `Enviou ${quantas}` : `Não enviou ${quantas}`,
    detalhes: {
      itens: n,
      enviados: decisao === 'enviou' ? enviados : undefined,
      recusados: recusados || undefined,
      lista,
    },
  })
  return res.status(201).json({ ok: true })
})

export default router
