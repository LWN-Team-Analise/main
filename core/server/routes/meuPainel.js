import { Router } from 'express'
import { query } from '../db.js'
import { cargoPode, exigeSessao, meuCargo } from '../sessao.js'
import { logger } from '../logger.js'
import { Recusa, hojeNoBrasil, rota } from '../rota.js'
import { folhasPorAssinar } from './lembretes.js'
import { treinamentosDe } from './treinamentos.js'
import { provasDe } from './desempenho.js'
import { FUNIL_TAREFAS } from '../../src/domain/qualidade.js'
import { TELAS_EXCELENCIA } from '../../src/domain/excelencia.js'
import { MODULOS, permissaoDeVer } from '../../src/domain/registrosExcelencia.js'

/* ============================================================
   /api/meu-painel — a aba "Atualizações" da pagina inicial (28/12)

     GET /?dias=30     { hoje, pendentes, concluidas, avaliacoes }

   O retrato de UMA pessoa: a que esta logada, seja qual for o setor dela.
   Ninguem cadastra tarefa aqui: tudo sai do que ja existe no sistema com o
   nome dela, e some (ou vira concluida) quando ela resolve no lugar certo.

     pendentes    o que falta fazer hoje. O periodo nao vale para elas: o
                  atraso de tres meses atras continua sendo atraso;
     concluidas   o que ela terminou nos ultimos `dias` (sem `dias`, tudo);
     avaliacoes   as notas recebidas no mesmo periodo: as das obras em que
                  participou (0 a 5), as dos atendimentos que concluiu
                  (1 a 5) e as das provas (0 a 10).

   As tarefas PENDENTES das obras (os checks do setor dela) nao vem daqui: a
   tela ja tem as obras carregadas e sabe o que esta na vez
   (src/pages/Home/useTarefas.js). As CONCLUIDAS vem, porque ali a obra
   encerrada fica de fora.

   Cada fonte e independente: a que falhar (ou o banco sem a tabela dela)
   fica de fora, e as outras aparecem.
   ============================================================ */

const router = Router()

/* o bastante para um ano de quem mais marca check */
const MAXIMO = 500

async function fonte(nome, fazer) {
  try {
    return await fazer()
  } catch (erro) {
    if (erro.code !== '42P01' && erro.code !== '42703') logger.warn(`meu-painel/${nome}`, erro.message)
    return []
  }
}

const DIA = (coluna) => `to_char(${coluna}, 'YYYY-MM-DD')`
/* o carimbo vira o dia de Brasilia antes de comparar com o periodo */
const DESDE = (coluna) => `($2::date IS NULL OR (${coluna} AT TIME ZONE 'America/Sao_Paulo')::date >= $2::date)`

const nomeDaObra = (l) => [l.cliente, l.proposta].filter(Boolean).join(' - ') || 'Obra'

/* as telas da Excelencia que dao tarefa a alguem (atualizacao 95) */
const TELAS_COM_TAREFA = MODULOS.filter((m) => m.tarefa)
  .map((m) => `'${m.id}'`)
  .join(', ')
const contextoDoRegistro = (l) => [TELAS_EXCELENCIA.find((t) => t.id === l.modulo).rotulo, l.contexto].filter(Boolean).join(' · ')
const linkDoRegistro = (l, pode) => pode(permissaoDeVer(l.modulo)) && `/app/excelencia/${l.modulo}?registro=${l.id}`

/**
 * As fontes que sao uma consulta so. `link(l, pode)` devolve null quando a
 * pessoa nao tem a tela: a tarefa aparece mesmo assim, sem o clique.
 */
const PENDENTES = [
  {
    tipo: 'demanda',
    sql: `SELECT d.id, d.assunto AS titulo, d.solicitante_nome AS contexto, ${DIA('d.prazo')} AS prazo
            FROM demanda d
           WHERE d.responsavel_id = $1
             AND d.status IN ('aprovada', 'em_andamento', 'aguardando_informacoes', 'aguardando_terceiros')`,
    link: (l, pode) => pode('ver_exc_demandas') && `/app/excelencia/demandas/${l.id}`,
  },
  {
    tipo: 'demanda',
    chave: 'tarefa',
    sql: `SELECT t.id, t.titulo, d.id AS demanda_id, d.assunto AS contexto, ${DIA('coalesce(t.prazo, d.prazo)')} AS prazo
            FROM demanda_tarefa t JOIN demanda d ON d.id = t.demanda_id
           WHERE t.responsavel_id = $1 AND t.feita_em IS NULL
             AND d.status IN ('aprovada', 'em_andamento', 'aguardando_informacoes', 'aguardando_terceiros')`,
    link: (l, pode) => pode('ver_exc_demandas') && `/app/excelencia/demandas/${l.demanda_id}`,
  },
  {
    tipo: 'projeto',
    sql: `SELECT p.id, p.nome AS titulo, p.avanco || '% concluído' AS contexto,
                 ${DIA('coalesce(p.novo_prazo, p.previsao)')} AS prazo
            FROM demanda_projeto p
           WHERE p.responsavel_id = $1 AND p.situacao <> 'concluido'`,
    link: (l, pode) => pode('ver_exc_projetos') && `/app/excelencia/projetos/${l.id}`,
  },
  {
    tipo: 'chamado',
    sql: `SELECT c.id, c.titulo, c.solicitante_nome AS contexto, NULL AS prazo
            FROM chamado c
           WHERE c.responsavel_id = $1 AND c.situacao NOT IN ('resolvido', 'cancelado')`,
    link: (l, pode) => pode('ver_exc_chamados') && `/app/excelencia/chamados?chamado=${l.id}`,
  },
  {
    tipo: 'desenvolvimento',
    sql: `SELECT i.id, i.titulo, i.tela AS contexto, ${DIA('i.previsto_em')} AS prazo
            FROM desenvolvimento_item i
           WHERE i.responsavel_id = $1 AND i.situacao NOT IN ('ideia', 'publicado')`,
    link: (l, pode) => pode('ver_exc_desenvolvimento') && '/app/excelencia/desenvolvimento',
  },
  {
    tipo: 'documento',
    sql: `SELECT d.id, d.titulo, cl.nome AS contexto, ${DIA('d.prazo')} AS prazo
            FROM qualidade_documento d LEFT JOIN cliente cl ON cl.id = d.cliente_id
           WHERE d.responsavel_id = $1 AND d.status = 'aberto' AND d.funil <> '${FUNIL_TAREFAS}'`,
    link: (l, pode) => pode('ver_documentos') && '/app/qualidade/documentos',
  },
  {
    tipo: 'qualidade',
    sql: `SELECT d.id, d.titulo, cl.nome AS contexto, ${DIA('d.prazo')} AS prazo
            FROM qualidade_documento d LEFT JOIN cliente cl ON cl.id = d.cliente_id
           WHERE d.responsavel_id = $1 AND d.status = 'aberto' AND d.funil = '${FUNIL_TAREFAS}'`,
    link: (l, pode) => pode('ver_tarefas') && '/app/tarefas',
  },
  {
    tipo: 'plano',
    /* o plano fecha quando todas as acoes dele estao feitas */
    sql: `SELECT p.id, p.objetivo AS titulo, ${DIA('p.prazo')} AS prazo,
                 (SELECT count(*) FROM jsonb_array_elements(p.acoes) a WHERE a ->> 'feita' = 'true')
                   || ' de ' || jsonb_array_length(p.acoes) || ' ações feitas' AS contexto
            FROM pdi p
           WHERE p.usuario_id = $1
             AND EXISTS (SELECT 1 FROM jsonb_array_elements(p.acoes) a WHERE a ->> 'feita' IS DISTINCT FROM 'true')`,
    link: (l, pode) => pode('ver_exc_desenvolvimento_e_cultura') && '/app/excelencia/desenvolvimento-e-cultura',
  },
  {
    tipo: 'excelencia',
    sql: `SELECT r.id, r.modulo, r.titulo, cl.nome AS contexto, ${DIA('r.prazo')} AS prazo
            FROM exc_registro r LEFT JOIN cliente cl ON cl.id = r.cliente_id
           WHERE r.responsavel_id = $1 AND r.encerrado_em IS NULL AND r.modulo IN (${TELAS_COM_TAREFA})`,
    contexto: contextoDoRegistro,
    link: linkDoRegistro,
  },
  {
    tipo: 'decisao',
    /* a decisao que espera o voto da pessoa */
    sql: `SELECT r.id, r.modulo, r.titulo, r.criado_por_nome AS contexto, ${DIA('r.prazo')} AS prazo
            FROM exc_registro r
           WHERE r.modulo = 'decisoes-e-aprovacoes' AND r.situacao = 'pendente' AND r.dados -> 'aprovadores' ? $1::text
             AND NOT EXISTS (SELECT 1 FROM exc_resposta x WHERE x.registro_id = r.id AND x.usuario_id = $1::bigint)`,
    link: linkDoRegistro,
  },
]

const CONCLUIDAS = [
  {
    tipo: 'obra',
    sql: `SELECT oc.obra_id || '-' || oc.check_id AS id, oc.obra_id, ck.titulo, o.proposta, cl.nome AS cliente,
                 o.concluida_em IS NOT NULL AS encerrada, oc.feito_em AS feita_em
            FROM obra_check oc
            JOIN etapa_check ck  ON ck.id = oc.check_id
            JOIN obra o          ON o.id = oc.obra_id
            LEFT JOIN cliente cl ON cl.id = o.cliente_id
           WHERE oc.feito_por = $1 AND ${DESDE('oc.feito_em')}`,
    contexto: nomeDaObra,
    link: (l, pode) =>
      l.encerrada ? pode('ver_concluidas') && `/app/concluidas/${l.obra_id}` : pode('ver_obras') && `/app/obras/${l.obra_id}`,
  },
  {
    tipo: 'demanda',
    sql: `SELECT d.id, d.assunto AS titulo, d.solicitante_nome AS contexto, d.encerrada_em AS feita_em
            FROM demanda d
           WHERE d.responsavel_id = $1 AND d.status = 'concluida' AND ${DESDE('d.encerrada_em')}`,
    link: PENDENTES[0].link,
  },
  {
    tipo: 'demanda',
    chave: 'tarefa',
    sql: `SELECT t.id, t.titulo, d.id AS demanda_id, d.assunto AS contexto, t.feita_em
            FROM demanda_tarefa t JOIN demanda d ON d.id = t.demanda_id
           WHERE t.responsavel_id = $1 AND t.feita_em IS NOT NULL AND ${DESDE('t.feita_em')}`,
    link: PENDENTES[1].link,
  },
  {
    tipo: 'projeto',
    /* sem a data da entrega, vale a do ultimo avanco */
    sql: `SELECT * FROM (
            SELECT p.id, p.nome AS titulo, coalesce(p.entregue_em::timestamp AT TIME ZONE 'America/Sao_Paulo', p.avanco_em, p.atualizado_em) AS feita_em
              FROM demanda_projeto p
             WHERE p.responsavel_id = $1 AND p.situacao = 'concluido') x
           WHERE ${DESDE('x.feita_em')}`,
    link: PENDENTES[2].link,
  },
  {
    tipo: 'chamado',
    sql: `SELECT c.id, c.titulo, c.solicitante_nome AS contexto, c.encerrado_em AS feita_em
            FROM chamado c
           WHERE c.responsavel_id = $1 AND c.situacao = 'resolvido' AND ${DESDE('c.encerrado_em')}`,
    link: PENDENTES[3].link,
  },
  {
    tipo: 'desenvolvimento',
    sql: `SELECT i.id, i.titulo, i.tela AS contexto, i.publicado_em AS feita_em
            FROM desenvolvimento_item i
           WHERE i.responsavel_id = $1 AND i.situacao = 'publicado' AND ${DESDE('i.publicado_em')}`,
    link: PENDENTES[4].link,
  },
  {
    tipo: 'documento',
    sql: `SELECT d.id, d.titulo, cl.nome AS contexto, d.concluido_em AS feita_em, d.funil = '${FUNIL_TAREFAS}' AS tarefa
            FROM qualidade_documento d LEFT JOIN cliente cl ON cl.id = d.cliente_id
           WHERE d.responsavel_id = $1 AND d.status = 'concluido' AND ${DESDE('d.concluido_em')}`,
    link: (l, pode) =>
      l.tarefa ? pode('ver_tarefas') && '/app/tarefas' : pode('ver_documentos') && '/app/qualidade/documentos',
  },
  {
    tipo: 'excelencia',
    sql: `SELECT r.id, r.modulo, r.titulo, cl.nome AS contexto, r.encerrado_em AS feita_em
            FROM exc_registro r LEFT JOIN cliente cl ON cl.id = r.cliente_id
           WHERE r.responsavel_id = $1 AND r.modulo IN (${TELAS_COM_TAREFA}) AND ${DESDE('r.encerrado_em')}
             AND r.encerrado_em IS NOT NULL`,
    contexto: contextoDoRegistro,
    link: linkDoRegistro,
  },
]

const montar = (f, l, hoje, pode) => ({
  id: [f.tipo, f.chave, l.id].filter(Boolean).join('-'),
  tipo: l.tarefa ? 'qualidade' : f.tipo,
  titulo: l.titulo,
  contexto: (f.contexto ? f.contexto(l) : l.contexto) ?? '',
  prazo: l.prazo ?? null,
  atrasada: Boolean(l.prazo && l.prazo < hoje),
  feitaEm: l.feita_em ?? null,
  link: f.link(l, pode) || null,
})

/** O que tem regra propria de quem e de quando: os treinamentos, as provas e a folha de ponto. */
async function dosOutros(eu, hoje, desde, pode) {
  const noPeriodo = (quando) => !desde || new Date(quando) >= new Date(`${desde}T00:00:00-03:00`)
  const [treinamentos, provas, folhas] = await Promise.all([
    pode('ver_treinamentos') ? fonte('treinamentos', () => treinamentosDe(eu)) : [],
    pode('ver_minhas_avaliacoes') ? fonte('provas', () => provasDe(eu)) : [],
    pode('ver_ponto') ? fonte('ponto', () => folhasPorAssinar(eu, hoje)) : [],
  ])
  const item = (tipo, x, link) => ({
    id: `${tipo}-${x.id}`,
    tipo,
    titulo: x.titulo,
    contexto: x.contexto ?? '',
    prazo: x.prazo || null,
    atrasada: Boolean(x.prazo && x.prazo < hoje),
    feitaEm: null,
    link,
  })
  return {
    provas,
    pendentes: [
      ...treinamentos
        .filter((t) => !t.progresso?.concluidoEm && !t.bloqueado)
        .map((t) =>
          item(
            'treinamento',
            {
              ...t,
              contexto: [
                t.trilhas?.[0] ? `Trilha ${t.trilhas[0].titulo}` : '',
                t.progresso?.assistidoEm ? 'Falta o questionário' : t.progresso ? 'Começado, falta terminar' : '',
              ]
                .filter(Boolean)
                .join(' · '),
            },
            '/app/treinamentos',
          ),
        ),
      ...provas
        .filter((p) => !p.feitaEm)
        .map((p) => item('avaliacao', { ...p, contexto: p.comecou ? 'Começada, falta terminar' : '' }, `/app/minhas-avaliacoes/${p.id}`)),
      ...folhas.map((f) => ({ ...item('ponto', { ...f, contexto: 'Confira e assine' }, f.link), id: f.id, atrasada: f.atrasado })),
    ],
    concluidas: [
      ...treinamentos
        .filter((t) => t.progresso?.concluidoEm && noPeriodo(t.progresso.concluidoEm))
        .map((t) => ({ ...item('treinamento', t, '/app/treinamentos'), atrasada: false, feitaEm: t.progresso.concluidoEm })),
      ...provas
        .filter((p) => p.feitaEm && noPeriodo(p.feitaEm))
        .map((p) => ({ ...item('avaliacao', p, `/app/minhas-avaliacoes/${p.id}`), atrasada: false, feitaEm: p.feitaEm })),
    ],
  }
}

/** As notas recebidas no periodo, da mais nova para a mais antiga. */
async function avaliacoesDe(eu, desde, provas, pode) {
  const noPeriodo = (quando) => !desde || new Date(quando) >= new Date(`${desde}T00:00:00-03:00`)
  const [obras, atendimentos] = await Promise.all([
    /* as mesmas obras da view usuario_media: membro, ou parcial que aceitou */
    fonte('notas das obras', async () => {
      const { rows } = await query(
        `SELECT a.obra_id AS id, a.nota, a.avaliado_em, o.proposta, cl.nome AS cliente
           FROM obra_avaliacao a
           JOIN obra o          ON o.id = a.obra_id
           LEFT JOIN cliente cl ON cl.id = o.cliente_id
          WHERE a.obra_id IN (SELECT obra_id FROM obra_membro WHERE usuario_id = $1
                              UNION SELECT obra_id FROM obra_membro_parcial WHERE usuario_id = $1 AND status = 'aceito')
            AND ${DESDE('a.avaliado_em')}
          ORDER BY a.avaliado_em DESC LIMIT ${MAXIMO}`,
        [eu, desde],
      )
      return rows.map((l) => ({
        id: `obra-${l.id}`,
        tipo: 'obra',
        titulo: nomeDaObra(l),
        /* as notas antigas iam ate 10; a escala da tela e de cinco estrelas */
        nota: Math.min(5, Number(l.nota)),
        escala: 5,
        em: l.avaliado_em,
        link: pode('ver_concluidas') ? `/app/concluidas/${l.id}` : null,
      }))
    }),
    fonte('notas dos atendimentos', async () => {
      const { rows } = await query(
        `SELECT d.id, d.assunto, d.nota, d.avaliada_em FROM demanda d
          WHERE d.responsavel_id = $1 AND d.nota IS NOT NULL AND ${DESDE('d.avaliada_em')}
          ORDER BY d.avaliada_em DESC LIMIT ${MAXIMO}`,
        [eu, desde],
      )
      return rows.map((l) => ({
        id: `demanda-${l.id}`,
        tipo: 'demanda',
        titulo: l.assunto,
        nota: Number(l.nota),
        escala: 5,
        em: l.avaliada_em,
        link: PENDENTES[0].link(l, pode) || null,
      }))
    }),
  ])
  const dasProvas = provas
    .filter((p) => p.feitaEm && p.nota !== null && noPeriodo(p.feitaEm))
    .map((p) => ({ id: `prova-${p.id}`, tipo: 'avaliacao', titulo: p.titulo, nota: p.nota, escala: 10, em: p.feitaEm, link: `/app/minhas-avaliacoes/${p.id}` }))
  return [...obras, ...atendimentos, ...dasProvas].sort((a, b) => new Date(b.em) - new Date(a.em))
}

router.get(
  '/',
  exigeSessao,
  rota('meu-painel', async (req, res) => {
    const eu = req.dono.sub
    const dias = String(req.query.dias ?? '').trim()
    if (dias && !/^\d{1,4}$/.test(dias)) throw new Recusa(400, 'Período inválido.')
    const hoje = hojeNoBrasil()
    const desde = dias ? new Date(Date.parse(`${hoje}T12:00:00Z`) - Number(dias) * 86_400_000).toISOString().slice(0, 10) : null
    const cargo = await meuCargo(eu)
    const pode = (chave) => cargoPode(cargo, chave)

    const [outros, pendentes, concluidas] = await Promise.all([
      dosOutros(eu, hoje, desde, pode),
      Promise.all(
        PENDENTES.map((f) =>
          fonte(f.tipo, async () =>
            (await query(`${f.sql} ORDER BY prazo NULLS LAST LIMIT ${MAXIMO}`, [eu])).rows.map((l) => montar(f, l, hoje, pode)),
          ),
        ),
      ),
      Promise.all(
        CONCLUIDAS.map((f) =>
          fonte(f.tipo, async () =>
            (await query(`${f.sql} ORDER BY feita_em DESC NULLS LAST LIMIT ${MAXIMO}`, [eu, desde])).rows.map((l) => montar(f, l, hoje, pode)),
          ),
        ),
      ),
    ])
    return res.json({
      hoje,
      pendentes: [...pendentes.flat(), ...outros.pendentes],
      concluidas: [...concluidas.flat(), ...outros.concluidas].sort((a, b) => new Date(b.feitaEm ?? 0) - new Date(a.feitaEm ?? 0)),
      avaliacoes: await avaliacoesDe(eu, desde, outros.provas, pode),
    })
  }),
)

export default router
