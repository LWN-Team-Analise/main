import { Router } from 'express'
import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import { emTransacao, query } from '../db.js'
import { cargoPode, exige, exigeSessao, meuCargo, tratar } from '../sessao.js'
import {
  CANAIS_AVISO,
  CHAVES_PAINEL,
  TODAS,
  VISUALIZACAO,
  limparGuardadas,
  normalizar,
  avisosDeFabrica,
  normalizarCanal,
  normalizarEspecificas,
  normalizarPessoais,
  painelPorChave,
} from '../../src/domain/permissoes.js'
import { lerRegrasCheck } from '../../src/domain/regrasCheck.js'
import { IMAGEM_INVALIDA, imagemValida } from '../utils/imagem.js'
import { gerarSenhaProvisoria } from '../utils/senha.js'
import { registrarAtividade } from '../atividade.js'
import { avisarSetores, linkDoSite, nomeDe } from '../avisosSetor.js'
import { mandarSenhaDoCadastro } from '../avisosConta.js'
import { SemPermissao, atualizarFotosDoOutlook, buscaAutomatica } from '../fotosOutlook.js'
import { camposDaPlanilha, gravarPendentes, levarGrupoParaPlanilha, levarParaPlanilha } from '../planilhaColaboradores.js'
import { REGIMES, limparRG, rgValido } from '../../src/domain/colaborador.js'

const router = Router()

/* ------------------------------------------------------------
   A trava do ACESSO TOTAL

   O setor com acesso total passa por qualquer permissao. Entao dar
   acesso total — ligando a chave num setor, ou pondo alguem num
   setor que ja a tem — e dar TUDO, e so quem ja tem tudo pode.

   Sem esta trava, quem tinha "editar setor" ligava o acesso total
   no proprio setor, e quem tinha "editar usuario" cadastrava (ou
   movia) alguem para a diretoria e ficava com a senha dele.
   ------------------------------------------------------------ */
const SO_ACESSO_TOTAL = 'Só quem tem acesso total pode dar acesso total a alguém.'

/* A mesma trava no sentido contrario: a CONTA de quem tem acesso total
   so e mexida por quem tambem tem. Sem ela, quem tinha "editar usuario"
   trocava o e-mail do diretor pelo proprio, pedia o "esqueci minha
   senha" e entrava como diretor — ou desativava a diretoria inteira. */
const SO_ACESSO_TOTAL_MEXE = 'Só quem tem acesso total pode alterar o cadastro de quem tem acesso total.'

/** A pessoa `id` esta num setor com acesso total? */
async function temAcessoTotal(id) {
  const { rows } = await query(
    `SELECT c.acesso_total FROM usuario u LEFT JOIN cargo c ON c.id = u.cargo_id WHERE u.id = $1`,
    [id],
  )
  return rows[0]?.acesso_total === true
}

/* o nome de cada coluna do usuario como o historico escreve "o que mudou" */
const ROTULO_CAMPO_USUARIO = {
  name: 'nome',
  email: 'e-mail',
  telefone: 'telefone',
  foto: 'foto',
  foto_original: 'foto',
  recorte_foto: 'foto',
  data_nascimento: 'nascimento',
  cargo_titulo_id: 'cargo',
  cargo_titulo: 'cargo',
  cargo_id: 'setor',
  cargo: 'setor',
  cpf: 'CPF',
  rg: 'RG',
  empresa_id: 'empresa',
  regime: 'regime de contrato',
  permissoes_pessoais: 'quadro de avisos e agenda',
}

const FALTA_A_75 = 'O banco ainda não tem o RG, a empresa e o regime (atualização 75 em core/db). Rode npm run db:atualizar.'
const semA75 = (erro) => erro.code === '42703' || erro.code === '42P01'

/** A senha com que todo colaborador novo entrava, e que esta escrita no
    repositorio publico. Nao abre mais conta nenhuma (ver /auth/login): fica
    aqui para achar quem ainda esta com ela (server/avisosConta.js e o "!"
    dos cards de Usuarios, em GET /usuarios/senha-padrao). */
export const SENHA_PADRAO = '123456'

const soDigitos = (valor) => String(valor ?? '').replace(/\D/g, '')
const texto = (valor) => String(valor ?? '').trim()
const EMAIL_VALIDO = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i

/**
 * Nome provisorio de quem foi cadastrado so pelo e-mail:
 * "joao.silva@empresa.com.br" -> "Joao Silva".
 *
 * A coluna name e obrigatoria e aparece em toda tela (cards, mencoes,
 * historico); vazia, quebraria as iniciais do avatar e a ordenacao.
 * A pessoa troca pelo nome completo em Configuracoes.
 */
function nomeDoEmail(email) {
  return email
    .split('@')[0]
    .split(/[._-]+/)
    .filter(Boolean)
    .map((parte) => parte.charAt(0).toUpperCase() + parte.slice(1).toLowerCase())
    .join(' ')
}

const paraCargo = (linha) => ({
  id: String(linha.id),
  chave: linha.chave,
  nome: linha.nome,
  curto: linha.curto,
  cor: linha.cor,
  acessoTotal: linha.acesso_total,
  // a tela da TV (atualizacao 27): pagina inicial que se troca sozinha, sem Outlook
  painelTv: linha.painel_tv === true,
  fixo: linha.fixo,
  ordem: linha.ordem,
  // cargo novo nasce sem nenhuma; quem administra marca uma a uma
  permissoes: normalizar(linha.permissoes ?? []),
  /* as alteracoes guardadas (atualizacao 45): marcadas, mas com a aba
     desmarcada — nao valem, e voltam com a aba. null = o banco ainda
     nao tem a coluna, e a tela volta a derrubar tudo junto com a aba */
  permissoesGuardadas:
    linha.permissoes_guardadas === undefined
      ? null
      : limparGuardadas(linha.permissoes_guardadas, normalizar(linha.permissoes ?? [])),
  /* as notificacoes fora do Teams: avisosSite, avisosEmail e avisosWhatsapp
     (atualizacoes 73 e 79). null = o banco ainda nao tem a coluna, e a tela
     nao mostra o canal */
  ...Object.fromEntries(
    CANAIS_AVISO.filter((c) => c.campo).map((c) => [
      c.campo,
      linha[c.coluna] === undefined ? null : normalizarCanal(linha[c.coluna]),
    ]),
  ),
  /* quem do setor marca qual check (atualizacao 37): por cargo e por
     pessoa, a partir de que etapa e os checks de fora. null = o banco
     ainda nao tem a coluna, e a tela de Setores esconde a parte */
  regrasCheck: linha.regras_check === undefined ? null : lerRegrasCheck(linha.regras_check),
  /* o PAINEL do setor (atualizacao 53): o "Meu painel" de quem esta nele.
     `painelDisponivel` false = o banco ainda nao tem a coluna, e a tela de
     Setores esconde a escolha */
  painelDisponivel: linha.painel !== undefined,
  painel: CHAVES_PAINEL.includes(linha.painel) ? linha.painel : null,
  painelExclusivo: CHAVES_PAINEL.includes(linha.painel) && linha.painel_exclusivo === true,
  /* o ORGANOGRAMA (atualizacao 59): quem fica no topo do time. null = o
     cargo de cada um decide (ou o banco ainda sem a coluna) */
  liderId: linha.lider_id ? String(linha.lider_id) : null,
})

/* ------------------------------------------------------------
   Cargos
   ------------------------------------------------------------ */

router.get('/cargos', exigeSessao, async (_req, res) => {
  try {
    const { rows } = await query('SELECT * FROM cargo ORDER BY ordem, nome')
    return res.json({ cargos: rows.map(paraCargo) })
  } catch (erro) {
    return tratar(erro, res, 'equipe/cargos')
  }
})

/**
 * PUT /api/equipe/cargos-ordem — { ids: [...] }: a ordem dos setores, do
 * jeito que ficou depois de arrastar no pop-up (o primeiro e o de cima).
 * Os que nao vierem na lista vao para o fim, como estavam.
 */
router.put('/cargos-ordem', exigeSessao, exige('editar_cargo'), async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : null
  if (!ids || ids.length === 0 || ids.length > 200 || !ids.every((id) => /^\d{1,15}$/.test(id))) {
    return res.status(400).json({ erro: 'Envie a lista dos setores na ordem.' })
  }
  if (new Set(ids).size !== ids.length) return res.status(400).json({ erro: 'Setor repetido na lista.' })
  try {
    await emTransacao(async (db) => {
      await db.query(
        `UPDATE cargo SET ordem = x.n * 10
           FROM unnest($1::bigint[]) WITH ORDINALITY AS x(id, n)
          WHERE cargo.id = x.id`,
        [ids],
      )
      await db.query(
        `UPDATE cargo SET ordem = ($2::int + 1) * 10 + ordem
          WHERE NOT (id = ANY ($1::bigint[]))`,
        [ids, ids.length],
      )
    })
    const { rows } = await query('SELECT id, nome FROM cargo ORDER BY ordem, nome')
    await registrarAtividade(req, {
      acao: 'setor.ordem',
      categoria: 'equipe',
      descricao: 'Ordem dos setores alterada',
      detalhes: { ordem: rows.map((l) => l.nome).join(', ') },
    })
    return res.json({ ids: rows.map((l) => String(l.id)) })
  } catch (erro) {
    return tratar(erro, res, 'equipe/cargos-ordem')
  }
})

/** Gera a chave a partir do nome: "Recursos Humanos" -> "recursos_humanos". */
function chaveDe(nome) {
  return String(nome ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
}

router.post('/cargos', exigeSessao, exige('editar_cargo'), async (req, res) => {
  const nome = texto(req.body?.nome)
  const cor = texto(req.body?.cor) || '#6b7280'
  const curto = texto(req.body?.curto).slice(0, 6) || chaveDe(nome).slice(0, 3)
  const acessoTotal = Boolean(req.body?.acessoTotal)

  if (!nome) return res.status(400).json({ erro: 'Informe o nome do cargo.' })
  if (!/^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(cor)) return res.status(400).json({ erro: 'Cor inválida.' })
  if (acessoTotal && !req.cargo?.acessoTotal) return res.status(403).json({ erro: SO_ACESSO_TOTAL })

  const chave = chaveDe(nome)
  if (!/^[a-z][a-z0-9_]*$/.test(chave)) {
    return res.status(400).json({ erro: 'O nome precisa começar com uma letra.' })
  }

  /* o setor nasce com as Obras (todo mundo abre a obra, a proposta e os
     anexos) e com as notificacoes de fabrica; o resto quem administra marca.
     As do Teams cuja aba ainda nao esta marcada ficam guardadas e valem
     quando ela for */
  const marcadas = ['area_atmosfera', 'ver_obras', ...avisosDeFabrica('teams', chave), ...(req.body?.permissoes ?? [])]
  const permissoes = normalizar(marcadas)

  try {
    let { rows } = await query(
      `INSERT INTO cargo (chave, nome, curto, cor, acesso_total, fixo, ordem, permissoes)
       VALUES ($1, $2, $3, $4, $5, false, (SELECT coalesce(max(ordem), 0) + 10 FROM cargo), $6)
       RETURNING *`,
      [chave, nome, curto, cor, acessoTotal, permissoes],
    )
    /* as colunas que o banco ja tiver (as guardadas e os outros canais) */
    const deFabrica = [
      ['permissoes_guardadas', limparGuardadas(marcadas, permissoes)],
      ...CANAIS_AVISO.filter((c) => c.coluna).map((c) => [c.coluna, avisosDeFabrica(c.id, chave)]),
    ].filter(([coluna]) => rows[0][coluna] !== undefined)
    if (deFabrica.length > 0) {
      ;({ rows } = await query(
        `UPDATE cargo SET ${deFabrica.map(([coluna], i) => `${coluna} = $${i + 2}`).join(', ')} WHERE id = $1 RETURNING *`,
        [rows[0].id, ...deFabrica.map(([, lista]) => lista)],
      ))
    }
    await registrarAtividade(req, {
      acao: 'setor.criado',
      categoria: 'equipe',
      entidade: ['cargo', rows[0].id],
      descricao: 'Setor criado',
      detalhes: { setor: nome, permissoes: `${permissoes.length} permissão(ões)` },
    })
    return res.status(201).json({ cargo: paraCargo(rows[0]) })
  } catch (erro) {
    if (erro.code === '23505') {
      return res.status(409).json({ erro: 'Já existe um cargo com esse nome.' })
    }
    return tratar(erro, res, 'equipe/cargos-criar')
  }
})

/**
 * PUT /api/equipe/cargos/:id/organograma — { liderId } (atualizacao 59).
 *
 * Quem fica no topo do time no organograma (null = o cargo de cada um
 * decide). Todos os times respondem a diretoria, entao nao ha o que mais
 * escolher. Quem mexe e `editar_organograma`.
 */
router.put('/cargos/:id/organograma', exigeSessao, exige('editar_organograma'), async (req, res) => {
  const id = String(req.params.id)
  const idOuNulo = (valor) => (/^\d{1,15}$/.test(String(valor ?? '')) ? String(valor) : null)
  const liderId = idOuNulo(req.body?.liderId)
  if (!/^\d{1,15}$/.test(id)) return res.status(404).json({ erro: 'Setor não encontrado.' })

  try {
    if (liderId) {
      const { rows } = await query('SELECT 1 FROM usuario WHERE id = $1 AND ativo', [liderId])
      if (!rows[0]) return res.status(400).json({ erro: 'A pessoa escolhida não está mais na equipe.', campo: 'liderId' })
    }
    const { rows } = await query('UPDATE cargo SET lider_id = $2 WHERE id = $1 RETURNING *', [id, liderId])
    if (!rows[0]) return res.status(404).json({ erro: 'Setor não encontrado.' })
    /* o topo escolhido aqui vale mais que uma linha arrastada antes: sem
       a linha guardada, a pessoa sobe para o topo do time */
    if (liderId) {
      await query('UPDATE usuario SET org_y = NULL WHERE id = $1', [liderId]).catch((erro) => {
        if (erro.code !== '42703') throw erro
      })
    }
    await registrarAtividade(req, {
      acao: 'setor.organograma',
      categoria: 'equipe',
      entidade: ['cargo', id],
      descricao: 'Organograma atualizado',
      detalhes: { setor: rows[0].nome, lider_id: liderId },
    })
    return res.json({ cargo: paraCargo(rows[0]) })
  } catch (erro) {
    if (erro.code === '42703') {
      return res.status(503).json({ erro: 'O banco ainda não tem o organograma (atualização 59 em core/db).' })
    }
    return tratar(erro, res, 'equipe/organograma')
  }
})

/* ------------------------------------------------------------
   O LUGAR de cada pessoa dentro do time no organograma

   Usa as duas colunas da atualizacao 62 (sem atualizacao nova):

     usuario.org_y  a LINHA da pessoa no time, na mesma escala do nivel
                    do cargo (src/domain/organograma.js: gestor 10,
                    supervisor 20, tecnico 4 = 36...). NULL = o cargo
                    decide. Arrastar para uma linha que ja existe grava
                    o numero dela; para o meio de duas, um numero entre
                    as duas — e quem entra depois, sem linha guardada,
                    cai no lugar certo pelo cargo.
     usuario.org_x  a ORDEM da pessoa dentro da linha (0, 1, 2...).
                    NULL = pelo nome, depois de quem tem ordem.

   O organograma livre de antes guardava pixels nelas (y de 173 para
   cima): linha fora de -150..150 e ignorada na leitura.

   So muda o desenho: o setor da pessoa nao muda por aqui (arrastar
   para outro time nao vale, nem na tela).
   ------------------------------------------------------------ */
const LINHA_MAXIMA = 140

/**
 * PUT /api/equipe/organograma — { pessoas: [{ id, linha?, ordem? }] }.
 * So os campos que vierem mudam; null devolve a decisao ao cargo (linha)
 * ou ao nome (ordem). Tudo numa transacao. Quem mexe e `editar_organograma`.
 */
router.put('/organograma', exigeSessao, exige('editar_organograma'), async (req, res) => {
  const lista = Array.isArray(req.body?.pessoas) ? req.body.pessoas : []
  if (lista.length === 0 || lista.length > 300) return res.status(400).json({ erro: 'Nada para alterar.' })

  const porId = new Map()
  for (const item of lista) {
    const id = String(item?.id ?? '')
    if (!/^\d{1,15}$/.test(id)) return res.status(400).json({ erro: 'Pessoa inválida.' })
    const entrada = porId.get(id) ?? { id }
    if (item && 'linha' in item) {
      const linha = item.linha === null ? null : Number(item.linha)
      if (linha !== null && (!Number.isFinite(linha) || Math.abs(linha) > LINHA_MAXIMA)) {
        return res.status(400).json({ erro: 'Posição inválida.' })
      }
      entrada.linha = linha
    }
    if (item && 'ordem' in item) {
      const ordem = item.ordem === null ? null : Number(item.ordem)
      if (ordem !== null && (!Number.isInteger(ordem) || ordem < 0 || ordem > 999)) {
        return res.status(400).json({ erro: 'Posição inválida.' })
      }
      entrada.ordem = ordem
    }
    if ('linha' in entrada || 'ordem' in entrada) porId.set(id, entrada)
  }
  const itens = [...porId.values()]
  if (itens.length === 0) return res.status(400).json({ erro: 'Nada para alterar.' })

  try {
    const { rows } = await query('SELECT id FROM usuario WHERE id = ANY($1::bigint[])', [itens.map((i) => i.id)])
    if (rows.length !== itens.length) {
      return res.status(404).json({ erro: 'Alguém da lista não está mais na equipe. Recarregue a página.' })
    }
    await emTransacao(async (db) => {
      for (const item of itens) {
        const campos = []
        const valores = []
        if ('linha' in item) {
          valores.push(item.linha)
          campos.push(`org_y = $${valores.length}`)
        }
        if ('ordem' in item) {
          valores.push(item.ordem)
          campos.push(`org_x = $${valores.length}`)
        }
        valores.push(item.id)
        await db.query(`UPDATE usuario SET ${campos.join(', ')} WHERE id = $${valores.length}`, valores)
      }
    })
    await registrarAtividade(req, {
      acao: 'organograma.ordem',
      categoria: 'equipe',
      entidade: ['usuario', itens[0].id],
      descricao: 'Ordem do organograma atualizada',
      detalhes: { pessoas: itens.length },
    })
    return res.json({ ok: true })
  } catch (erro) {
    if (erro.code === '42703') {
      return res.status(503).json({ erro: 'O banco ainda não tem as posições do organograma (atualização 62 em core/db).' })
    }
    return tratar(erro, res, 'equipe/organograma-ordem')
  }
})

/**
 * PUT /api/equipe/usuarios/:id/organograma — o CARGO da pessoa, trocado
 * na propria folha: { cargoTituloId } (um do cadastro) ou { cargoTitulo }
 * (o nome: o que ja existe e usado, o que nao existe vira cargo novo).
 * Os dois vazios tiram o cargo. Os outros que tem o cargo de antes nao
 * mudam. Quem mexe e `editar_organograma`.
 */
router.put('/usuarios/:id/organograma', exigeSessao, exige('editar_organograma'), async (req, res) => {
  const id = String(req.params.id)
  if (!/^\d{1,15}$/.test(id)) return res.status(404).json({ erro: 'Pessoa não encontrada.' })

  try {
    const { rows: alvo } = await query('SELECT id, name FROM usuario WHERE id = $1', [id])
    if (!alvo[0]) return res.status(404).json({ erro: 'Pessoa não encontrada.' })

    let titulo = null
    const tituloId = texto(req.body?.cargoTituloId)
    const nome = texto(req.body?.cargoTitulo).slice(0, 80)
    if (tituloId) {
      titulo = await acharTitulo(tituloId)
      if (!titulo) return res.status(400).json({ erro: 'Esse cargo não existe mais. Recarregue a página.' })
    } else if (nome) {
      titulo = await acharTitulo(null, nome)
      if (!titulo) {
        try {
          titulo = (await query('INSERT INTO cargo_titulo (nome) VALUES ($1) RETURNING id, nome', [nome])).rows[0]
        } catch (erro) {
          /* alguem criou o mesmo nome no meio do caminho: usa o dele */
          if (erro.code !== '23505') throw erro
          titulo = await acharTitulo(null, nome)
        }
      }
    }

    await query('UPDATE usuario SET cargo_titulo_id = $1, cargo_titulo = $2 WHERE id = $3', [
      titulo?.id ?? null,
      titulo?.nome ?? null,
      id,
    ])
    await registrarAtividade(req, {
      acao: 'usuario.cargo',
      categoria: 'equipe',
      entidade: ['usuario', id],
      descricao: 'Cargo alterado no organograma',
      detalhes: { pessoa: alvo[0].name, cargo: titulo?.nome ?? 'sem cargo' },
    })
    return res.json({ ok: true })
  } catch (erro) {
    if (erro.code === '42P01' || erro.code === '42703') {
      return res.status(503).json({ erro: 'O banco ainda não tem o cadastro de cargos (atualização 4 em core/db).' })
    }
    return tratar(erro, res, 'equipe/organograma-cargo')
  }
})

router.patch('/cargos/:id', exigeSessao, exige('editar_cargo'), async (req, res) => {
  const campos = []
  const valores = []

  if (req.body?.nome !== undefined) {
    const nome = texto(req.body.nome)
    if (!nome) return res.status(400).json({ erro: 'Informe o nome do cargo.' })
    valores.push(nome)
    campos.push(`nome = $${valores.length}`)
  }
  if (req.body?.cor !== undefined) {
    const cor = texto(req.body.cor)
    if (!/^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(cor)) return res.status(400).json({ erro: 'Cor inválida.' })
    valores.push(cor)
    campos.push(`cor = $${valores.length}`)
  }
  if (req.body?.curto !== undefined) {
    valores.push(texto(req.body.curto).slice(0, 6))
    campos.push(`curto = $${valores.length}`)
  }
  if (
    campos.length === 0 &&
    req.body?.acessoTotal === undefined &&
    req.body?.painelTv === undefined &&
    req.body?.permissoes === undefined &&
    req.body?.permissoesGuardadas === undefined &&
    CANAIS_AVISO.every((c) => !c.campo || req.body?.[c.campo] === undefined) &&
    req.body?.regrasCheck === undefined &&
    req.body?.painel === undefined &&
    req.body?.painelExclusivo === undefined
  ) {
    return res.status(400).json({ erro: 'Nada para alterar.' })
  }

  try {
    const alvo = await query('SELECT * FROM cargo WHERE id = $1', [req.params.id])
    if (!alvo.rows[0]) return res.status(404).json({ erro: 'Cargo não encontrado.' })

    /* ligar OU desligar o acesso total so por quem o tem — desligar o
       da diretoria trancaria a empresa do lado de fora */
    if (req.body?.acessoTotal !== undefined) {
      const novo = Boolean(req.body.acessoTotal)
      if (novo !== Boolean(alvo.rows[0].acesso_total)) {
        if (!req.cargo?.acessoTotal) return res.status(403).json({ erro: SO_ACESSO_TOTAL })
        valores.push(novo)
        campos.push(`acesso_total = $${valores.length}`)
      }
    }

    /* a tela da TV tambem e so de quem tem acesso total: quem esta num
       setor marcado assim entra SEM o Outlook */
    if (req.body?.painelTv !== undefined) {
      const novo = Boolean(req.body.painelTv)
      if (novo !== (alvo.rows[0].painel_tv === true)) {
        if (!req.cargo?.acessoTotal) return res.status(403).json({ erro: SO_ACESSO_TOTAL })
        valores.push(novo)
        campos.push(`painel_tv = $${valores.length}`)
      }
    }

    /* a lista passa pelo mesmo `normalizar` da tela: alteracao sem a
       visualizacao dela nao entra, venha de onde vier.

       As permissoes do PROPRIO setor so mudam por quem tem acesso
       total: senao "editar setor" virava "dar a mim mesmo qualquer
       permissao". Enviar a mesma lista de antes nao conta como troca. */
    /* As GUARDADAS (atualizacao 45) vao junto: as alteracoes marcadas
       cuja aba esta desmarcada. Elas nunca valem — so `permissoes`
       vale — e passam por `limparGuardadas` contra a lista nova: o que
       a tela mandar como guardada com a aba marcada nao entra. Sem a
       coluna no banco, elas sao ignoradas e o resto grava igual. */
    const temGuardadas = alvo.rows[0].permissoes_guardadas !== undefined
    if (req.body?.permissoes !== undefined || (temGuardadas && req.body?.permissoesGuardadas !== undefined)) {
      const antes = normalizar(alvo.rows[0].permissoes ?? [])
      const lista = req.body?.permissoes !== undefined ? normalizar(req.body.permissoes) : antes
      const guardadasAntes = temGuardadas ? limparGuardadas(alvo.rows[0].permissoes_guardadas, antes) : []
      const guardadas = temGuardadas
        ? limparGuardadas(req.body?.permissoesGuardadas ?? alvo.rows[0].permissoes_guardadas, lista)
        : []
      const mudou = lista.join('|') !== antes.join('|')
      const mudouGuardadas = temGuardadas && guardadas.join('|') !== guardadasAntes.join('|')
      if (mudou || mudouGuardadas) {
        const meuSetor = await query('SELECT cargo_id FROM usuario WHERE id = $1', [req.dono.sub])
        const ehOMeu = String(meuSetor.rows[0]?.cargo_id) === String(req.params.id)
        if (ehOMeu && !req.cargo?.acessoTotal) {
          return res.status(403).json({ erro: 'Você não pode mudar as permissões do seu próprio setor.' })
        }
      }
      if (mudou) {
        valores.push(lista)
        campos.push(`permissoes = $${valores.length}`)
      }
      /* regrava a coluna tambem quando so a lista mudou: a aba que voltou
         leva as guardadas dela (a tela ja as mandou em `permissoes`) */
      if (temGuardadas && (mudou || mudouGuardadas)) {
        valores.push(guardadas)
        campos.push(`permissoes_guardadas = $${valores.length}`)
      }
    }

    /* as notificacoes fora do Teams (atualizacoes 73 e 79): a mesma trava
       das permissoes (as do proprio setor so com acesso total) */
    for (const canal of CANAIS_AVISO.filter((c) => c.campo)) {
      if (req.body?.[canal.campo] === undefined) continue
      if (alvo.rows[0][canal.coluna] === undefined) {
        return res.status(503).json({
          erro: `O banco ainda não tem o canal "${canal.rotulo}" das notificações. Rode npm run db:atualizar.`,
        })
      }
      const lista = normalizarCanal(req.body[canal.campo])
      if (lista.join('|') === normalizarCanal(alvo.rows[0][canal.coluna]).join('|')) continue
      const meuSetor = await query('SELECT cargo_id FROM usuario WHERE id = $1', [req.dono.sub])
      if (String(meuSetor.rows[0]?.cargo_id) === String(req.params.id) && !req.cargo?.acessoTotal) {
        return res.status(403).json({ erro: 'Você não pode mudar as notificações do seu próprio setor.' })
      }
      valores.push(lista)
      campos.push(`${canal.coluna} = $${valores.length}`)
    }

    /* as regras de check por cargo e por pessoa (atualizacao 37) seguem a
       mesma trava das permissoes: as do proprio setor so com acesso total */
    if (req.body?.regrasCheck !== undefined) {
      if (alvo.rows[0].regras_check === undefined) {
        return res.status(503).json({ erro: 'O banco ainda não tem as regras de check por cargo. Rode npm run db:atualizar (atualização 37).' })
      }
      const regras = lerRegrasCheck(req.body.regrasCheck)
      if (JSON.stringify(regras) !== JSON.stringify(lerRegrasCheck(alvo.rows[0].regras_check))) {
        const meuSetor = await query('SELECT cargo_id FROM usuario WHERE id = $1', [req.dono.sub])
        if (String(meuSetor.rows[0]?.cargo_id) === String(req.params.id) && !req.cargo?.acessoTotal) {
          return res.status(403).json({ erro: 'Você não pode mudar as regras de check do seu próprio setor.' })
        }
        valores.push(JSON.stringify(regras))
        campos.push(`regras_check = $${valores.length}::jsonb`)
      }
    }

    /* O PAINEL do setor (atualizacao 53), o "Meu painel" de quem esta nele.
       So quem tem acesso total escolhe — e a mesma trava do acesso total e
       da TV. Exclusivo: o painel e so deste setor, e nenhum outro pode te-lo;
       o que ja e exclusivo de outro fica travado ate o setor de la mudar.
       O Almoxarife so e painel de quem ve a aba dele (`exige`). */
    if (req.body?.painel !== undefined || req.body?.painelExclusivo !== undefined || alvo.rows[0].painel) {
      const recusa = await conferirPainel(req, alvo.rows[0])
      if (recusa?.erro) return res.status(recusa.status).json({ erro: recusa.erro })
      if (recusa?.painel !== undefined) {
        valores.push(recusa.painel)
        campos.push(`painel = $${valores.length}`)
        valores.push(recusa.exclusivo)
        campos.push(`painel_exclusivo = $${valores.length}`)
      }
    }

    if (campos.length === 0) {
      const igual = await query('SELECT * FROM cargo WHERE id = $1', [req.params.id])
      return res.json({ cargo: paraCargo(igual.rows[0]) })
    }

    valores.push(req.params.id)

    const { rows } = await query(
      `UPDATE cargo SET ${campos.join(', ')} WHERE id = $${valores.length} RETURNING *`,
      valores,
    )
    if (!rows[0]) return res.status(404).json({ erro: 'Cargo não encontrado.' })
    await registrarAtividade(req, {
      acao: 'setor.editado',
      categoria: 'equipe',
      entidade: ['cargo', rows[0].id],
      descricao: campos.some((c) => /^(permissoes|acesso_total|painel|regras_check|avisos_)/.test(c))
        ? 'Permissões do setor alteradas'
        : 'Setor editado',
      detalhes: { setor: rows[0].nome },
    })
    return res.json({ cargo: paraCargo(rows[0]) })
  } catch (erro) {
    return tratar(erro, res, 'equipe/cargos-editar')
  }
})

/**
 * O painel que o setor fica tendo depois deste PATCH, conferido.
 *
 * Volta { erro, status } para recusar, { painel, exclusivo } quando muda e
 * nada quando fica como estava. A conta usa o estado FINAL do setor (a lista
 * nova de permissoes e o acesso total novo, se vieram no mesmo pedido): o
 * painel do Almoxarife cai junto se a aba dele for desmarcada.
 */
async function conferirPainel(req, linha) {
  if (linha.painel === undefined) {
    if (req.body?.painel === undefined && req.body?.painelExclusivo === undefined) return null
    return { status: 503, erro: 'O banco ainda não tem o Meu painel. Rode npm run db:atualizar (atualização 53).' }
  }
  const antes = CHAVES_PAINEL.includes(linha.painel) ? linha.painel : null
  const exclusivoAntes = Boolean(antes) && linha.painel_exclusivo === true
  const pedido = req.body?.painel !== undefined ? texto(req.body.painel) || null : antes
  if (pedido !== null && !CHAVES_PAINEL.includes(pedido)) return { status: 400, erro: 'Painel inválido.' }

  /* o painel que pede uma aba some quando o setor deixa de ver a aba */
  const def = pedido ? painelPorChave(pedido) : null
  const lista = req.body?.permissoes !== undefined ? normalizar(req.body.permissoes) : normalizar(linha.permissoes ?? [])
  const total = req.body?.acessoTotal !== undefined ? Boolean(req.body.acessoTotal) : linha.acesso_total === true
  const semAba = def?.exige && !total && !lista.includes(def.exige)
  if (semAba && req.body?.painel !== undefined) {
    const aba = VISUALIZACAO.find((v) => v.chave === def.exige)?.rotulo ?? def.exige
    return { status: 400, erro: `Para o painel ${def.rotulo}, marque "${aba}" em Visualização.` }
  }
  const painel = semAba ? null : pedido
  const exclusivo = painel
    ? req.body?.painelExclusivo !== undefined
      ? req.body.painelExclusivo === true
      : exclusivoAntes
    : false
  if (painel === antes && exclusivo === exclusivoAntes) return null

  /* o painel que cai so porque a aba dele foi desmarcada nao e escolha:
     quem pode desmarcar a aba pode deixar o setor sem o painel dela */
  const soCaiu = semAba && req.body?.painel === undefined && req.body?.painelExclusivo === undefined
  if (!soCaiu && !req.cargo?.acessoTotal) {
    return { status: 403, erro: 'Só quem tem acesso total escolhe o painel do setor.' }
  }

  if (painel) {
    const { rows: outros } = await query(
      'SELECT nome, painel_exclusivo FROM cargo WHERE painel = $1 AND id <> $2 ORDER BY ordem, nome',
      [painel, req.params.id],
    )
    const dono = outros.find((o) => o.painel_exclusivo)
    if (dono) {
      return {
        status: 409,
        erro: `O painel ${def.rotulo} é exclusivo do setor ${dono.nome}. Para usá-lo aqui, libere primeiro no setor ${dono.nome}.`,
      }
    }
    if (exclusivo && outros.length > 0) {
      return {
        status: 409,
        erro: `O painel ${def.rotulo} também é de ${outros.map((o) => o.nome).join(', ')}. Tire de lá antes de deixá-lo só deste setor.`,
      }
    }
  }
  return { painel, exclusivo }
}

router.delete('/cargos/:id', exigeSessao, exige('editar_cargo'), async (req, res) => {
  try {
    const alvo = await query('SELECT fixo, nome FROM cargo WHERE id = $1', [req.params.id])
    if (!alvo.rows[0]) return res.status(404).json({ erro: 'Cargo não encontrado.' })
    if (alvo.rows[0].fixo) {
      return res
        .status(409)
        .json({ erro: `"${alvo.rows[0].nome}" é usado pelas etapas da obra e não pode ser apagado.` })
    }
    /* daqui para baixo "cargo" e a TABELA: na tela ela se chama Setor */

    /* So quem esta na equipe conta. O colaborador EXCLUIDO continua no
       banco (o historico aponta para ele) com o setor que tinha: contar
       ele travava o setor que a tela mostra vazio ("Há 1 usuário(s)" no
       Admin, sem ninguem nele). Os excluidos ficam sem setor e o setor sai. */
    const emUso = await query(
      'SELECT count(*)::int AS n FROM usuario WHERE cargo_id = $1 AND coalesce(ativo, true)',
      [req.params.id],
    )
    if (emUso.rows[0].n > 0) {
      return res
        .status(409)
        .json({ erro: `Há ${emUso.rows[0].n} usuário(s) nesse setor. Troque o setor deles antes.` })
    }

    await emTransacao(async (db) => {
      await db.query('UPDATE usuario SET cargo_id = NULL WHERE cargo_id = $1 AND NOT coalesce(ativo, true)', [
        req.params.id,
      ])
      await db.query('DELETE FROM cargo WHERE id = $1', [req.params.id])
    })
    await registrarAtividade(req, {
      acao: 'setor.excluido',
      categoria: 'equipe',
      entidade: ['cargo', req.params.id],
      descricao: 'Setor excluído',
      detalhes: { setor: alvo.rows[0].nome },
    })
    return res.status(204).end()
  } catch (erro) {
    if (erro.code === '23503') {
      return res.status(409).json({ erro: 'Esse setor ainda está em uso nas tarefas antigas das obras e não pode ser apagado.' })
    }
    return tratar(erro, res, 'equipe/cargos-apagar')
  }
})

/* ------------------------------------------------------------
   Cargos da equipe (tabela cargo_titulo)

   Aqui e o CARGO de verdade — "Analista de Qualidade",
   "Coordenador de Obras" —, e nao o setor. Ele nao tem cor e nao
   decide permissao nenhuma: serve para a pessoa aparecer com o
   titulo certo no card e nos relatorios.

   Quem mexe (e quem ATRIBUI um cargo a alguem) precisa de
   `editar_cargo_titulo`. Sem ela ninguem se promove sozinho no
   proprio perfil, que era o buraco de deixar o campo aberto.
   ------------------------------------------------------------ */

const paraTitulo = (l) => ({
  id: String(l.id),
  nome: l.nome,
  ordem: l.ordem,
})

/**
 * O cargo escolhido no cadastro, pelo id.
 *
 * Aceita tambem o nome, que e o que os cadastros antigos mandavam:
 * assim uma tela desatualizada continua gravando o cargo certo em vez
 * de silenciosamente limpar o campo.
 *
 * Devolve null quando nao veio nada — cargo e opcional.
 */
async function acharTitulo(id, nome) {
  const porId = texto(id)
  if (porId) {
    const { rows } = await query('SELECT id, nome FROM cargo_titulo WHERE id = $1', [porId])
    return rows[0] ?? null
  }
  const porNome = texto(nome)
  if (!porNome) return null
  const { rows } = await query(
    'SELECT id, nome FROM cargo_titulo WHERE lower(nome) = lower($1)',
    [porNome],
  )
  return rows[0] ?? null
}

router.get('/titulos', exigeSessao, async (_req, res) => {
  try {
    const { rows } = await query('SELECT * FROM cargo_titulo ORDER BY ordem, nome')
    return res.json({ titulos: rows.map(paraTitulo) })
  } catch (erro) {
    /* banco sem a atualizacao-4 ainda: a tela abre com a lista vazia
       em vez de quebrar inteira por causa de um cadastro novo */
    if (erro.code === '42P01') return res.json({ titulos: [] })
    return tratar(erro, res, 'equipe/titulos')
  }
})

router.post('/titulos', exigeSessao, exige('editar_cargo_titulo'), async (req, res) => {
  const nome = texto(req.body?.nome)
  if (!nome) return res.status(400).json({ erro: 'Informe o nome do cargo.' })

  try {
    const { rows } = await query(
      'INSERT INTO cargo_titulo (nome) VALUES ($1) RETURNING *',
      [nome],
    )
    await registrarAtividade(req, {
      acao: 'cargo.criado',
      categoria: 'equipe',
      entidade: ['cargo_titulo', rows[0].id],
      descricao: 'Cargo criado',
      detalhes: { cargo: nome },
    })
    return res.status(201).json({ titulo: paraTitulo(rows[0]) })
  } catch (erro) {
    if (erro.code === '23505') {
      return res.status(409).json({ erro: 'Já existe um cargo com esse nome.' })
    }
    return tratar(erro, res, 'equipe/titulos-criar')
  }
})

router.patch('/titulos/:id', exigeSessao, exige('editar_cargo_titulo'), async (req, res) => {
  const nome = texto(req.body?.nome)
  if (!nome) return res.status(400).json({ erro: 'Informe o nome do cargo.' })

  try {
    const { rows } = await query(
      'UPDATE cargo_titulo SET nome = $1 WHERE id = $2 RETURNING *',
      [nome, req.params.id],
    )
    if (!rows[0]) return res.status(404).json({ erro: 'Cargo não encontrado.' })
    /* a coluna de texto do usuario acompanha: e ela que as telas leem,
       e renomear um cargo tem de valer para quem ja esta nele */
    await query('UPDATE usuario SET cargo_titulo = $1 WHERE cargo_titulo_id = $2', [
      nome,
      req.params.id,
    ])
    await registrarAtividade(req, {
      acao: 'cargo.editado',
      categoria: 'equipe',
      entidade: ['cargo_titulo', rows[0].id],
      descricao: 'Cargo renomeado',
      detalhes: { cargo: nome },
    })
    await levarGrupoParaPlanilha('cargo_titulo_id', req.params.id)
    return res.json({ titulo: paraTitulo(rows[0]) })
  } catch (erro) {
    if (erro.code === '23505') {
      return res.status(409).json({ erro: 'Já existe um cargo com esse nome.' })
    }
    return tratar(erro, res, 'equipe/titulos-editar')
  }
})

router.delete('/titulos/:id', exigeSessao, exige('editar_cargo_titulo'), async (req, res) => {
  try {
    /* so quem esta na equipe conta: o colaborador excluido fica sem o
       cargo sozinho (cargo_titulo_id e ON DELETE SET NULL) */
    const emUso = await query(
      'SELECT count(*)::int AS n FROM usuario WHERE cargo_titulo_id = $1 AND coalesce(ativo, true)',
      [req.params.id],
    )
    if (emUso.rows[0].n > 0) {
      return res.status(409).json({
        erro: `Há ${emUso.rows[0].n} pessoa(s) neste cargo. Troque o cargo delas antes.`,
      })
    }

    const { rows } = await query('DELETE FROM cargo_titulo WHERE id = $1 RETURNING nome', [
      req.params.id,
    ])
    if (!rows[0]) return res.status(404).json({ erro: 'Cargo não encontrado.' })
    await registrarAtividade(req, {
      acao: 'cargo.excluido',
      categoria: 'equipe',
      entidade: ['cargo_titulo', req.params.id],
      descricao: 'Cargo excluído',
      detalhes: { cargo: rows[0].nome },
    })
    return res.status(204).end()
  } catch (erro) {
    return tratar(erro, res, 'equipe/titulos-apagar')
  }
})

/* ------------------------------------------------------------
   EMPRESAS do colaborador (atualizacao 75): LWN, Análise, F&C...

     GET    /empresas       { empresas: [{ id, nome }] }
     POST   /empresas       { nome }
     PATCH  /empresas/:id   { nome } — vale na hora para quem esta nela
     DELETE /empresas/:id   quem estava nela fica sem empresa

   Quem mexe e quem cadastra colaborador (`editar_usuario`).
   ------------------------------------------------------------ */

const paraEmpresa = (l) => ({ id: String(l.id), nome: l.nome })

async function lerEmpresas() {
  try {
    const { rows } = await query('SELECT id, nome FROM empresa_colaborador ORDER BY ordem, nome')
    return rows.map(paraEmpresa)
  } catch (erro) {
    if (erro.code === '42P01') return []
    throw erro
  }
}

function falhouEmpresa(erro, res, onde) {
  if (erro.code === '23505') return res.status(409).json({ erro: 'Já existe uma empresa com esse nome.' })
  if (semA75(erro)) return res.status(503).json({ erro: FALTA_A_75 })
  return tratar(erro, res, onde)
}

/** O nome da empresa do corpo: { nome } ou { erro }. */
function nomeDaEmpresa(corpo) {
  const nome = texto(corpo?.nome).replace(/\s+/g, ' ')
  if (!nome) return { erro: 'Informe o nome da empresa.' }
  if (nome.length > 80) return { erro: 'O nome da empresa tem até 80 letras.' }
  return { nome }
}

router.get('/empresas', exigeSessao, async (_req, res) => {
  try {
    return res.json({ empresas: await lerEmpresas() })
  } catch (erro) {
    return falhouEmpresa(erro, res, 'equipe/empresas')
  }
})

router.post('/empresas', exigeSessao, exige('editar_usuario'), async (req, res) => {
  const { nome, erro: falta } = nomeDaEmpresa(req.body)
  if (falta) return res.status(400).json({ erro: falta })
  try {
    const { rows } = await query(
      `INSERT INTO empresa_colaborador (nome, ordem)
       VALUES ($1, (SELECT coalesce(max(ordem), 0) + 1 FROM empresa_colaborador)) RETURNING id, nome`,
      [nome],
    )
    await registrarAtividade(req, {
      acao: 'empresa.criada',
      categoria: 'equipe',
      entidade: ['empresa_colaborador', rows[0].id],
      descricao: 'Empresa do cadastro de colaborador criada',
      detalhes: { empresa: nome },
    })
    return res.status(201).json({ empresa: paraEmpresa(rows[0]) })
  } catch (erro) {
    return falhouEmpresa(erro, res, 'equipe/empresas-criar')
  }
})

router.patch('/empresas/:id', exigeSessao, exige('editar_usuario'), async (req, res) => {
  if (!/^\d{1,15}$/.test(req.params.id)) return res.status(404).json({ erro: 'Empresa não encontrada.' })
  const { nome, erro: falta } = nomeDaEmpresa(req.body)
  if (falta) return res.status(400).json({ erro: falta })
  try {
    const { rows } = await query('UPDATE empresa_colaborador SET nome = $1 WHERE id = $2 RETURNING id, nome', [
      nome,
      req.params.id,
    ])
    if (!rows[0]) return res.status(404).json({ erro: 'Empresa não encontrada.' })
    await registrarAtividade(req, {
      acao: 'empresa.editada',
      categoria: 'equipe',
      entidade: ['empresa_colaborador', rows[0].id],
      descricao: 'Empresa do cadastro de colaborador renomeada',
      detalhes: { empresa: nome },
    })
    await levarGrupoParaPlanilha('empresa_id', rows[0].id)
    return res.json({ empresa: paraEmpresa(rows[0]) })
  } catch (erro) {
    return falhouEmpresa(erro, res, 'equipe/empresas-editar')
  }
})

router.delete('/empresas/:id', exigeSessao, exige('editar_usuario'), async (req, res) => {
  if (!/^\d{1,15}$/.test(req.params.id)) return res.status(404).json({ erro: 'Empresa não encontrada.' })
  try {
    const { rows } = await query('DELETE FROM empresa_colaborador WHERE id = $1 RETURNING nome', [req.params.id])
    if (!rows[0]) return res.status(404).json({ erro: 'Empresa não encontrada.' })
    await registrarAtividade(req, {
      acao: 'empresa.excluida',
      categoria: 'equipe',
      entidade: ['empresa_colaborador', req.params.id],
      descricao: 'Empresa do cadastro de colaborador excluída',
      detalhes: { empresa: rows[0].nome },
    })
    return res.status(204).end()
  } catch (erro) {
    return falhouEmpresa(erro, res, 'equipe/empresas-apagar')
  }
})

/* ------------------------------------------------------------
   PERMISSOES ESPECIFICAS (atualizacao 63) — Usuarios > Permissoes
   especificas

     GET /permissoes-especificas              quem tem: { usuarios, cargos, negadas },
                                              cada um { id, permissoes, negadas }
     PUT /permissoes-especificas/usuarios/:id { permissoes, negadas? } de UMA pessoa
     PUT /permissoes-especificas/cargos/:id   { permissoes, negadas? } de UM cargo

   As NEGADAS (atualizacao 74) sao o contrario: a permissao que vem do
   setor e a pessoa (ou o cargo) NAO tem. A pessoa decide por ultimo
   (somarPermissoes). Sem a coluna, `negadas` vem false e o PUT com elas
   responde 503.

   Uma permissao a mais para a pessoa (ou para quem tem o cargo), sem
   mexer no setor — o resto do setor continua como esta. Vale a soma
   setor + cargo + pessoa (meuCargo, em sessao.js). Lista vazia tira tudo.

   Quem cuida e quem edita setor (`editar_cargo`), com a mesma trava da
   tela do setor: as SUAS permissoes (e as do seu cargo) so mudam por quem
   tem acesso total — senao "editar setor" virava "me dar o que eu quiser".
   ------------------------------------------------------------ */

const SEM_ESPECIFICAS =
  'O banco ainda não tem as permissões específicas (atualização 63). Rode npm run db:atualizar.'

const SEM_NEGADAS =
  'O banco ainda não tem as permissões tiradas de pessoa e de cargo (atualização 74). Rode npm run db:atualizar.'

const ROTULO_DA_PERMISSAO = Object.fromEntries(TODAS.map((p) => [p.chave, p.rotulo]))

router.get('/permissoes-especificas', exigeSessao, exige('ver_usuarios'), async (_req, res) => {
  /* com as negadas (atualizacao 74) e, sem a coluna, so as extras */
  const comNegadas = () =>
    Promise.all([
      query(
        "SELECT id, permissoes_extras, permissoes_negadas FROM usuario WHERE coalesce(ativo, true) AND (permissoes_extras <> '{}' OR permissoes_negadas <> '{}')",
      ),
      query(
        "SELECT id, permissoes_extras, permissoes_negadas FROM cargo_titulo WHERE permissoes_extras <> '{}' OR permissoes_negadas <> '{}'",
      ),
    ])
  const soExtras = () =>
    Promise.all([
      query("SELECT id, permissoes_extras FROM usuario WHERE coalesce(ativo, true) AND permissoes_extras <> '{}'"),
      query("SELECT id, permissoes_extras FROM cargo_titulo WHERE permissoes_extras <> '{}'"),
    ])
  try {
    let negadas = true
    let usuarios
    let cargos
    try {
      ;[usuarios, cargos] = await comNegadas()
    } catch (erro) {
      if (erro.code !== '42703') throw erro
      negadas = false
      ;[usuarios, cargos] = await soExtras()
    }
    const limpa = (l) => ({
      id: String(l.id),
      permissoes: normalizarEspecificas(l.permissoes_extras),
      negadas: normalizarEspecificas(l.permissoes_negadas ?? []),
    })
    const temAlgo = (l) => l.permissoes.length + l.negadas.length > 0
    return res.json({
      disponivel: true,
      negadas,
      usuarios: usuarios.rows.map(limpa).filter(temAlgo),
      cargos: cargos.rows.map(limpa).filter(temAlgo),
    })
  } catch (erro) {
    /* banco sem a atualizacao 63: a tela abre com o recado */
    if (erro.code === '42703') return res.json({ disponivel: false, negadas: false, usuarios: [], cargos: [] })
    return tratar(erro, res, 'equipe/especificas')
  }
})

async function gravarEspecificas(req, res, tipo) {
  const id = String(req.params.id ?? '')
  const daPessoa = tipo === 'usuario'
  if (!/^\d{1,15}$/.test(id)) {
    return res.status(404).json({ erro: daPessoa ? 'Usuário não encontrado.' : 'Cargo não encontrado.' })
  }
  if (!Array.isArray(req.body?.permissoes)) return res.status(400).json({ erro: 'Envie a lista de permissões.' })
  if (req.body?.negadas !== undefined && !Array.isArray(req.body.negadas)) {
    return res.status(400).json({ erro: 'A lista das permissões tiradas veio errada.' })
  }
  const lista = normalizarEspecificas(req.body.permissoes)
  /* as TIRADAS (atualizacao 74): so as que nao estao na lista das extras */
  const comNegadas = Array.isArray(req.body?.negadas)
  const negadas = comNegadas ? normalizarEspecificas(req.body.negadas).filter((c) => !lista.includes(c)) : []
  const tabela = daPessoa ? 'usuario' : 'cargo_titulo'

  try {
    let alvo
    try {
      alvo = await query(
        daPessoa
          ? `SELECT name AS nome, permissoes_extras${comNegadas ? ', permissoes_negadas' : ''} FROM usuario WHERE id = $1 AND coalesce(ativo, true)`
          : `SELECT nome, permissoes_extras${comNegadas ? ', permissoes_negadas' : ''} FROM cargo_titulo WHERE id = $1`,
        [id],
      )
    } catch (erro) {
      if (erro.code === '42703' && comNegadas) return res.status(503).json({ erro: SEM_NEGADAS })
      throw erro
    }
    if (!alvo.rows[0]) {
      return res.status(404).json({ erro: daPessoa ? 'Usuário não encontrado.' : 'Cargo não encontrado.' })
    }
    const antes = normalizarEspecificas(alvo.rows[0].permissoes_extras)
    const negadasAntes = comNegadas ? normalizarEspecificas(alvo.rows[0].permissoes_negadas ?? []) : []
    if (antes.join('|') === lista.join('|') && negadasAntes.join('|') === negadas.join('|')) {
      return res.json({ id, permissoes: lista, negadas })
    }

    if (!req.cargo?.acessoTotal) {
      const { rows: eu } = await query('SELECT cargo_titulo_id FROM usuario WHERE id = $1', [req.dono.sub])
      const minha = daPessoa ? id === String(req.dono.sub) : id === String(eu[0]?.cargo_titulo_id ?? '')
      if (minha) {
        return res.status(403).json({
          erro: daPessoa
            ? 'Você não pode mudar as suas próprias permissões específicas.'
            : 'Você não pode mudar as permissões específicas do seu próprio cargo.',
        })
      }
    }

    if (comNegadas) {
      await query(`UPDATE ${tabela} SET permissoes_extras = $1, permissoes_negadas = $2 WHERE id = $3`, [lista, negadas, id])
    } else {
      await query(`UPDATE ${tabela} SET permissoes_extras = $1 WHERE id = $2`, [lista, id])
    }
    const nomes = (l) => (l.length ? l.map((c) => ROTULO_DA_PERMISSAO[c] ?? c).join(', ') : 'nenhuma')
    await registrarAtividade(req, {
      acao: 'permissoes.especificas',
      categoria: 'equipe',
      entidade: [tabela, id],
      descricao: lista.length + negadas.length ? 'Permissões específicas alteradas' : 'Permissões específicas retiradas',
      detalhes: {
        [daPessoa ? 'pessoa' : 'cargo']: alvo.rows[0].nome,
        permissoes: nomes(lista),
        ...(comNegadas ? { tiradas: nomes(negadas) } : {}),
      },
    })
    return res.json({ id, permissoes: lista, negadas })
  } catch (erro) {
    if (erro.code === '42703') return res.status(503).json({ erro: SEM_ESPECIFICAS })
    return tratar(erro, res, 'equipe/especificas-gravar')
  }
}

router.put('/permissoes-especificas/usuarios/:id', exigeSessao, exige('editar_cargo'), (req, res) =>
  gravarEspecificas(req, res, 'usuario'),
)
router.put('/permissoes-especificas/cargos/:id', exigeSessao, exige('editar_cargo'), (req, res) =>
  gravarEspecificas(req, res, 'cargo'),
)

/* ------------------------------------------------------------
   Usuarios — com o cargo e a media das obras avaliadas
   ------------------------------------------------------------ */

/* SETOR x CARGO, para nao se perder na leitura daqui:

     c.* (tabela cargo) = o SETOR da pessoa. E dele que saem as
                          permissoes, a cor e os cards da obra;
     u.cargo_titulo     = o CARGO dela ("Analista de Qualidade").
                          Texto livre, opcional, sem efeito nenhum
                          em permissao.

   A tabela do banco continua se chamando `cargo` de proposito:
   renomea-la derrubaria as chaves estrangeiras de meia duzia de
   outras tabelas sem mudar nada do que o sistema faz. */
/* `foto_versao` e a impressao digital da foto: a carga LEVE (server/carga.js)
   manda so ela, e a tela reaproveita a foto que ja tem quando bate. */
const consultaUsuarios = (comFoto) => `
  SELECT u.id, u.name, u.email, u.telefone, u.cpf, ${comFoto ? 'u.foto, ' : ''}u.data_nascimento,
         md5(coalesce(u.foto, '')) AS foto_versao,
         u.senha_temporaria, u.cargo_titulo, u.cargo_titulo_id, u.recorte_foto,
         u.outlook, u.outlook_email,
         c.id AS cargo_id, c.chave AS cargo_chave, c.nome AS cargo_nome,
         c.cor AS cargo_cor, c.curto AS cargo_curto, c.acesso_total, c.permissoes,
         t.nome AS titulo_nome,
         m.media, m.obras_avaliadas
    FROM usuario u
    LEFT JOIN cargo c          ON c.id = u.cargo_id
    LEFT JOIN cargo_titulo t   ON t.id = u.cargo_titulo_id
    LEFT JOIN usuario_media m  ON m.usuario_id = u.id
   WHERE u.ativo
`

const CONSULTA_USUARIOS = consultaUsuarios(true)

/* As permissoes da PESSOA (atualizacao 53: quadro de avisos e agenda),
   lidas a parte: a consulta de cima continua a mesma em banco sem a
   coluna. null = sem a coluna (a tela volta a regra do setor). */
async function pessoaisDaEquipe() {
  try {
    const { rows } = await query("SELECT id, permissoes_pessoais FROM usuario WHERE permissoes_pessoais <> '{}'")
    return new Map(rows.map((l) => [String(l.id), normalizarPessoais(l.permissoes_pessoais)]))
  } catch (erro) {
    if (erro.code === '42703') return null
    throw erro
  }
}

/* O RG, a empresa, o regime e a planilha do Excel (atualizacao 75), lidos a
   parte como as pessoais. null = banco sem as colunas: a tela esconde os
   campos. */
async function contratosDaEquipe(id = null) {
  try {
    const { rows } = await query(
      `SELECT u.id, u.rg, u.empresa_id, e.nome AS empresa_nome, u.regime, u.planilha_em, cardinality(u.planilha_campos) > 0 AS planilha_pendente
         FROM usuario u LEFT JOIN empresa_colaborador e ON e.id = u.empresa_id
        WHERE ${id ? 'u.id = $1' : 'u.ativo'}`,
      id ? [id] : [],
    )
    return new Map(rows.map((l) => [String(l.id), l]))
  } catch (erro) {
    if (semA75(erro)) return null
    throw erro
  }
}

const comContrato = (contratos) => (u) => {
  if (!contratos) return u
  const l = contratos.get(String(u.id))
  return {
    ...u,
    rg: l?.rg ?? null,
    empresaId: l?.empresa_id ? String(l.empresa_id) : null,
    empresaNome: l?.empresa_nome ?? null,
    regime: l?.regime ?? null,
    planilha: l?.planilha_pendente ? 'pendente' : l?.planilha_em ? 'gravada' : null,
  }
}

const comPessoais = (pessoais) => (u) => ({
  ...u,
  permissoesPessoais: pessoais ? pessoais.get(String(u.id)) ?? [] : null,
})

/* O LUGAR de cada um no organograma (org_y = linha, org_x = ordem; ver
   PUT /organograma): lido a parte, como as pessoais — a consulta de cima
   continua a mesma em banco sem as colunas. null = banco antigo. A linha
   fora de -150..150 e pixel do organograma livre de antes: ignorada. */
async function posicoesDoOrg() {
  try {
    const { rows } = await query('SELECT id, org_x, org_y FROM usuario WHERE org_x IS NOT NULL OR org_y IS NOT NULL')
    return new Map(
      rows.map((l) => {
        const linha = l.org_y === null ? null : Number(l.org_y)
        const ordem = l.org_x === null ? null : Number(l.org_x)
        return [
          String(l.id),
          {
            linha: Number.isFinite(linha) && Math.abs(linha) < 150 ? linha : null,
            ordem: Number.isInteger(ordem) && ordem >= 0 && ordem < 1000 ? ordem : null,
          },
        ]
      }),
    )
  } catch (erro) {
    if (erro.code === '42703') return null
    throw erro
  }
}

const comPosicoes = (posicoes) => (u) => {
  const pos = posicoes?.get(String(u.id))
  return { ...u, orgLinha: pos?.linha ?? null, orgOrdem: pos?.ordem ?? null }
}

const paraUsuario = (l) => ({
  id: String(l.id),
  nome: l.name,
  email: l.email,
  telefone: l.telefone,
  cpf: l.cpf,
  nascimento: l.data_nascimento,
  /* so o DIA e o MES ('MM-DD'), sem o ano: e o que os Aniversariantes do
     Mes (aba Panorama da pagina inicial) precisam, e vai para todo mundo.
     A data inteira continua cortada para quem nao edita usuario
     (recortarPessoal) — a idade de cada um nao e assunto da equipe */
  aniversario: /^\d{4}-\d{2}-\d{2}/.test(String(l.data_nascimento ?? ''))
    ? String(l.data_nascimento).slice(5, 10)
    : null,
  /* sem a coluna (carga leve) a chave nem vai: a tela entende que a
     foto e a mesma de antes quando a `fotoVersao` bate */
  ...('foto' in l ? { foto: l.foto } : {}),
  fotoVersao: l.foto_versao ?? null,
  /* O enquadramento vem; a imagem INTEIRA nao. Ela so serve para
     reabrir o editor, e uma copia dela por pessoa em toda carga da
     equipe pesaria a lista inteira por causa de um clique que quase
     nunca acontece. Quem precisa dela busca em /usuarios/:id/foto. */
  recorteFoto: l.recorte_foto ?? null,
  /* `cargo`/`cargoNome`/`cargoCor` continuam sendo o SETOR: e assim que
     umas trinta telas os leem, e trocar o nome do campo aqui nao mudaria
     nada alem de quebrar todas elas de uma vez */
  cargoId: l.cargo_id ? String(l.cargo_id) : null,
  cargo: l.cargo_chave,
  cargoNome: l.cargo_nome,
  cargoCor: l.cargo_cor,
  cargoCurto: l.cargo_curto,
  /* o cargo especifico da pessoa; '' quando ninguem preencheu. O nome
     vem do cadastro (cargo_titulo) quando ha vinculo — assim renomear
     um cargo la vale aqui na hora — e cai no texto antigo para quem
     ainda nao foi migrado */
  cargoTituloId: l.cargo_titulo_id ? String(l.cargo_titulo_id) : null,
  cargoTitulo: l.titulo_nome ?? l.cargo_titulo ?? '',
  acessoTotal: l.acesso_total ?? false,
  cargoPermissoes: normalizar(l.permissoes ?? []),
  outlook: l.outlook ?? false,
  outlookEmail: l.outlook_email ?? null,
  senhaTemporaria: l.senha_temporaria ?? false,
  /* cadastrado so pelo e-mail e ainda sem CPF: a tela de Usuarios
     marca o card. Sai daqui, e nao do `cpf`, porque o CPF dos outros
     e cortado para quem nao edita usuario (recortarPessoal). */
  cadastroPendente: !l.cpf,
  // media vem das obras avaliadas; sem obra avaliada ainda, e null
  avaliacao: l.media === null || l.media === undefined ? null : Number(l.media),
  obrasAvaliadas: l.obras_avaliadas ?? 0,
})

/* ------------------------------------------------------------
   O que cada um ve dos colegas

   A lista da equipe vai para TODA tela (nome, foto, setor, cargo:
   e o que pinta cards, mencoes e avatares). Os dados pessoais nao:

     CPF                para quem edita usuario ou tem a permissao
                        do CPF (`editar_cpf`);
     RG                 como o CPF;
     nascimento, empresa e regime de contrato
                        so para quem edita usuario;
     telefone           para quem abre a tela de Usuarios (`ver_usuarios`);

   e cada um sempre ve os proprios. Antes a lista inteira, com CPF,
   ia para qualquer pessoa logada — bastava abrir a resposta.
   ------------------------------------------------------------ */
function recortarPessoal(usuario, meu, meuId) {
  if (String(usuario.id) === String(meuId)) return usuario
  const gestor = cargoPode(meu, 'editar_usuario')
  const abreUsuarios = gestor || cargoPode(meu, 'ver_usuarios')
  const veCpf = gestor || cargoPode(meu, 'editar_cpf')
  return {
    ...usuario,
    cpf: veCpf ? usuario.cpf : null,
    nascimento: gestor ? usuario.nascimento : null,
    telefone: abreUsuarios ? usuario.telefone : null,
    ...('rg' in usuario
      ? {
          rg: veCpf ? usuario.rg : null,
          empresaId: gestor ? usuario.empresaId : null,
          empresaNome: gestor ? usuario.empresaNome : null,
          regime: gestor ? usuario.regime : null,
          planilha: gestor ? usuario.planilha : null,
        }
      : {}),
  }
}

/* Quem SAIU da equipe (excluido ou desativado): so o id, o nome e o cargo,
   para o historico (checks, mensagens, turnos que passaram...) continuar
   dizendo quem foi. Nenhum outro dado. */
async function lerAntigos() {
  const { rows } = await query('SELECT id, name, cargo_titulo FROM usuario WHERE NOT coalesce(ativo, true) ORDER BY name')
  return rows.map((l) => ({ id: String(l.id), nome: l.name, cargoTitulo: l.cargo_titulo ?? '' }))
}

/**
 * Os cargos, os titulos e a equipe de uma vez — o pedaco "equipe" da
 * carga (server/carga.js). `imagens: false` deixa as fotos de fora.
 */
export async function lerEquipe(usuarioId, { imagens = true } = {}) {
  const [cargos, titulos, usuarios, meu, pessoais, posicoes, antigos, contratos, empresas] = await Promise.all([
    query('SELECT * FROM cargo ORDER BY ordem, nome'),
    query('SELECT * FROM cargo_titulo ORDER BY ordem, nome').catch((erro) => {
      if (erro.code === '42P01') return { rows: [] }
      throw erro
    }),
    query(`${consultaUsuarios(imagens)} ORDER BY c.ordem NULLS LAST, u.name`),
    meuCargo(usuarioId),
    pessoaisDaEquipe(),
    posicoesDoOrg(),
    lerAntigos(),
    contratosDaEquipe(),
    lerEmpresas(),
  ])
  return {
    cargos: cargos.rows.map(paraCargo),
    titulos: titulos.rows.map(paraTitulo),
    usuarios: usuarios.rows
      .map(paraUsuario)
      .map(comPessoais(pessoais))
      .map(comPosicoes(posicoes))
      .map(comContrato(contratos))
      .map((u) => recortarPessoal(u, meu, usuarioId)),
    antigos,
    /* as empresas do cadastro (atualizacao 75): so quem cadastra as escolhe */
    empresas: cargoPode(meu, 'editar_usuario') ? empresas : [],
  }
}

router.get('/usuarios', exigeSessao, async (req, res) => {
  try {
    const [{ rows }, meu, pessoais, posicoes, contratos] = await Promise.all([
      query(`${CONSULTA_USUARIOS} ORDER BY c.ordem NULLS LAST, u.name`),
      meuCargo(req.dono.sub),
      pessoaisDaEquipe(),
      posicoesDoOrg(),
      contratosDaEquipe(),
    ])
    return res.json({
      usuarios: rows
        .map(paraUsuario)
        .map(comPessoais(pessoais))
        .map(comPosicoes(posicoes))
        .map(comContrato(contratos))
        .map((u) => recortarPessoal(u, meu, req.dono.sub)),
    })
  } catch (erro) {
    return tratar(erro, res, 'equipe/usuarios')
  }
})

/* cada conferencia e lenta de proposito (bcrypt custo 12, uns 0,25 s):
   a tela pede de lote em lote, e nenhuma chamada fica pendurada */
const LOTE_SENHA_PADRAO = 10

/* o resultado so muda quando o hash muda, entao o hash e a chave: reabrir
   a aba nao refaz a conta. Numa funcao nova da Vercel ela e refeita. */
const senhaPadraoPorHash = new Map()

async function usaSenhaPadrao(hash) {
  if (!senhaPadraoPorHash.has(hash)) {
    senhaPadraoPorHash.set(hash, await bcrypt.compare(SENHA_PADRAO, hash))
  }
  return senhaPadraoPorHash.get(hash)
}

/**
 * GET /api/equipe/usuarios/senha-padrao?desde=0 — quem ainda nao trocou a
 * senha padrao: o "!" dos cards de Usuarios.
 *
 * Confere no hash, como server/avisosConta.js: a marca senha_temporaria
 * nao serve (o vinculo com o Outlook a liga de proposito, e conta antiga
 * nasceu com ela desligada).
 *
 * Devolve { ids, proximo }: `proximo` e o `desde` da chamada seguinte, ou
 * null quando acabou. So os ids saem daqui, nunca o hash.
 */
router.get('/usuarios/senha-padrao', exigeSessao, exige('ver_senha_padrao'), async (req, res) => {
  const desde = Math.max(0, Number.parseInt(req.query.desde, 10) || 0)
  try {
    const { rows } = await query(
      `SELECT u.id, u.senha_hash
         FROM usuario u
         LEFT JOIN cargo c ON c.id = u.cargo_id
        WHERE coalesce(u.ativo, true) AND u.senha_hash IS NOT NULL
          AND NOT coalesce((to_jsonb(c) ->> 'painel_tv')::boolean, false)
        ORDER BY u.id
       OFFSET $1 LIMIT $2`,
      [desde, LOTE_SENHA_PADRAO + 1],
    )
    const ids = []
    for (const pessoa of rows.slice(0, LOTE_SENHA_PADRAO)) {
      if (await usaSenhaPadrao(pessoa.senha_hash)) ids.push(String(pessoa.id))
    }
    return res.json({ ids, proximo: rows.length > LOTE_SENHA_PADRAO ? desde + LOTE_SENHA_PADRAO : null })
  } catch (erro) {
    return tratar(erro, res, 'equipe/senha-padrao')
  }
})

/**
 * A foto INTEIRA da pessoa — a que o editor precisa para reenquadrar
 * sem recortar o recorte anterior.
 *
 * Rota propria porque ela e pesada e serve a um clique so. Cadastro
 * antigo nao tem original: volta a propria foto, que e o melhor que
 * existe ali.
 */
router.get('/usuarios/:id/foto', exigeSessao, async (req, res) => {
  try {
    const { rows } = await query(
      'SELECT coalesce(foto_original, foto) AS original FROM usuario WHERE id = $1',
      [req.params.id],
    )
    if (!rows[0]) return res.status(404).json({ erro: 'Usuário não encontrado.' })
    return res.json({ fotoOriginal: rows[0].original })
  } catch (erro) {
    return tratar(erro, res, 'equipe/usuario-foto')
  }
})

/**
 * POST /api/equipe/usuarios/fotos-outlook — o "Fotos do Outlook" de
 * Usuarios: a foto de cada pessoa passa a ser a da conta Microsoft dela
 * (server/fotosOutlook.js). Quem nao tem foto no Outlook fica com a de
 * agora. Quem pode editar os usuarios pode.
 */
router.post('/usuarios/fotos-outlook', exigeSessao, exige('editar_usuario'), async (req, res) => {
  try {
    const resumo = await atualizarFotosDoOutlook({ todas: true })
    await registrarAtividade(req, {
      acao: 'usuario.fotos_outlook',
      categoria: 'equipe',
      entidade: ['usuario', req.dono.sub],
      descricao: 'Fotos de perfil trazidas do Outlook',
      detalhes: { atualizadas: resumo.atualizadas, semFoto: resumo.semFoto, falharam: resumo.falharam },
    })
    return res.json(resumo)
  } catch (erro) {
    if (erro instanceof SemPermissao) return res.status(409).json({ erro: erro.message })
    return tratar(erro, res, 'equipe/fotos-outlook')
  }
})

/**
 * POST /api/equipe/usuarios/fotos-outlook/automatica — a tela chama logo
 * que alguem abre o site: quem ainda esta sem foto ganha a do Outlook, no
 * maximo uma vez a cada duas horas para o site todo (buscaAutomatica, em
 * server/fotosOutlook.js). Qualquer pessoa logada dispara: so preenche
 * quem esta SEM foto, nunca troca a de ninguem.
 */
router.post('/usuarios/fotos-outlook/automatica', exigeSessao, async (req, res) => {
  try {
    return res.json(await buscaAutomatica())
  } catch (erro) {
    return tratar(erro, res, 'equipe/fotos-outlook-automatica')
  }
})

/**
 * GET /api/equipe/usuarios/fotos-outlook/cron — a busca do dia, pelo cron
 * da Vercel (vercel.json, com o CRON_SECRET no cabecalho): so quem ainda
 * esta SEM foto nenhuma ganha a do Outlook. Quem ja tem foto nao muda —
 * trocar todas e o botao de Usuarios. Sem a permissao do aplicativo, pula
 * sem erro (o botao e que explica o que conceder).
 */
router.get('/usuarios/fotos-outlook/cron', async (req, res) => {
  if (!cronConfere(req)) return res.status(401).json({ erro: 'Sem permissão.' })
  try {
    return res.json(await atualizarFotosDoOutlook({ todas: false }))
  } catch (erro) {
    if (erro instanceof SemPermissao) return res.json({ pulou: erro.message })
    return tratar(erro, res, 'equipe/fotos-outlook-cron')
  }
})

/** O pedido veio das tarefas do dia (server/tarefas.json, vercel.json)? */
function cronConfere(req) {
  const segredo = process.env.CRON_SECRET
  if (!segredo) return false
  const a = crypto.createHash('sha256').update(String(req.headers.authorization ?? '')).digest()
  const b = crypto.createHash('sha256').update(`Bearer ${segredo}`).digest()
  return crypto.timingSafeEqual(a, b)
}

/**
 * GET /api/equipe/planilha/cron — a tarefa do dia: leva para a planilha de
 * colaboradores do Excel quem ficou pendente (server/planilhaColaboradores.js).
 */
router.get('/planilha/cron', async (req, res) => {
  if (!cronConfere(req)) return res.status(401).json({ erro: 'Sem permissão.' })
  return res.json(await gravarPendentes())
})

/**
 * POST /api/equipe/usuarios/:id/planilha — "Tentar agora": a pessoa vai para
 * a planilha de colaboradores na hora, e a resposta espera o Excel.
 */
router.post('/usuarios/:id/planilha', exigeSessao, exige('editar_usuario'), async (req, res) => {
  const alvo = String(req.params.id)
  if (!/^\d{1,15}$/.test(alvo)) return res.status(400).json({ erro: 'Usuário inválido.' })
  try {
    const { rowCount } = await query("UPDATE usuario SET planilha_campos = '{tudo}' WHERE id = $1 AND ativo", [alvo])
    if (rowCount === 0) return res.status(404).json({ erro: 'Usuário não encontrado.' })
    const r = await gravarPendentes({ id: alvo })
    if (r.motivo) return res.status(502).json({ erro: r.motivo })
    return res.json({ ok: true })
  } catch (erro) {
    if (semA75(erro)) return res.status(503).json({ erro: FALTA_A_75 })
    return tratar(erro, res, 'equipe/planilha')
  }
})

/**
 * O RG, a empresa e o regime do corpo, ja conferidos: { colunas } com so o
 * que veio, ou { erro }.
 */
async function lerContrato(corpo) {
  const colunas = {}
  if (corpo?.rg !== undefined) {
    if (!rgValido(corpo.rg)) return { erro: 'RG inválido.' }
    colunas.rg = limparRG(corpo.rg) || null
  }
  if (corpo?.regime !== undefined) {
    const regime = texto(corpo.regime)
    if (regime && !REGIMES.includes(regime)) return { erro: 'Escolha o regime de contrato da lista.' }
    colunas.regime = regime || null
  }
  if (corpo?.empresaId !== undefined) {
    const id = texto(corpo.empresaId)
    if (id) {
      if (!/^\d{1,15}$/.test(id)) return { erro: 'Escolha a empresa da lista.' }
      const { rows } = await query('SELECT 1 FROM empresa_colaborador WHERE id = $1', [id])
      if (!rows[0]) return { erro: 'Esta empresa não existe mais. Escolha outra.' }
    }
    colunas.empresa_id = id || null
  }
  return { colunas }
}

/**
 * POST /api/equipe/usuarios — cadastra o colaborador.
 *
 * Entra com uma senha provisoria sorteada so para ela, e
 * senha_temporaria = true: no primeiro acesso a tela cobra a troca. Quem
 * cadastra precisa da permissao `editar_usuario`.
 *
 * Dois jeitos de cadastrar, e o SETOR e obrigatorio nos dois (e ele
 * que decide o que a pessoa pode fazer):
 *
 *   PELO E-MAIL  basta o e-mail. Nome, nascimento e CPF a propria
 *                pessoa completa em Configuracoes; ate la o nome e o
 *                provisorio tirado do e-mail e o CPF fica NULL
 *                (db/atualizacao-12.sql.txt).
 *   PELO CPF     para quem nao tem e-mail corporativo: nome e CPF.
 *                E pelo CPF que essa pessoa entra.
 */
router.post('/usuarios', exigeSessao, async (req, res) => {
  try {
    const meu = await meuCargo(req.dono.sub)
    if (!cargoPode(meu, 'editar_usuario')) {
      return res.status(403).json({ erro: 'Seu setor não pode cadastrar colaboradores.' })
    }

    const email = texto(req.body?.email)
    const nome = texto(req.body?.nome) || (email ? nomeDoEmail(email) : '')
    const cpf = soDigitos(req.body?.cpf)
    const nascimento = req.body?.nascimento || null
    const telefone = soDigitos(req.body?.telefone)
    const chaveCargo = texto(req.body?.cargo)

    /* Vindo preenchido, todo campo continua tendo de ser valido; o que
       muda e o que pode ficar vazio. Sem e-mail, a pessoa so tem o CPF
       para entrar — ai nome e CPF voltam a ser obrigatorios. */
    if (email && !EMAIL_VALIDO.test(email)) {
      return res.status(400).json({ erro: 'E-mail inválido.' })
    }
    if (!email && (!nome || !cpf)) {
      return res.status(400).json({
        erro: 'Informe o e-mail. Sem e-mail, o nome e o CPF são obrigatórios — é pelo CPF que a pessoa entra.',
      })
    }
    if (telefone && telefone.length < 10) {
      return res.status(400).json({ erro: 'Telefone incompleto: informe o DDD e o número.' })
    }
    if (cpf && cpf.length !== 11) {
      return res.status(400).json({ erro: 'O CPF precisa ter 11 dígitos.' })
    }
    if (!imagemValida(req.body?.foto) || !imagemValida(req.body?.fotoOriginal)) {
      return res.status(400).json({ erro: IMAGEM_INVALIDA })
    }

    const cargo = await query('SELECT id, nome, acesso_total FROM cargo WHERE chave = $1', [chaveCargo])
    if (!cargo.rows[0]) return res.status(400).json({ erro: 'Escolha o setor.' })
    if (cargo.rows[0].acesso_total && !meu.acessoTotal) {
      return res.status(403).json({ erro: SO_ACESSO_TOTAL })
    }

    /* atribuir CARGO e permissao a parte: quem nao a tem cadastra a
       pessoa do mesmo jeito, so que sem cargo */
    const titulo = cargoPode(meu, 'editar_cargo_titulo')
      ? await acharTitulo(req.body?.cargoTituloId, req.body?.cargoTitulo)
      : null

    /* o RG, a empresa e o regime (atualizacao 75): so os preenchidos, para o
       cadastro continuar funcionando em banco sem as colunas */
    const contrato = await lerContrato(
      Object.fromEntries(['rg', 'empresaId', 'regime'].filter((c) => texto(req.body?.[c])).map((c) => [c, req.body[c]])),
    )
    if (contrato.erro) return res.status(400).json({ erro: contrato.erro })
    const extras = Object.entries(contrato.colunas)

    const senhaProvisoria = gerarSenhaProvisoria()
    const hash = await bcrypt.hash(senhaProvisoria, 12)

    const { rows } = await query(
      `INSERT INTO usuario (name, email, cpf, data_nascimento, telefone,
                            cargo, cargo_id, cargo_titulo, cargo_titulo_id,
                            foto, foto_original, recorte_foto, senha_hash, senha_temporaria${extras.map(([c]) => `, ${c}`).join('')})
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, true${extras.map((_, i) => `, $${14 + i}`).join('')})
       RETURNING id`,
      [
        nome,
        // '' seria um e-mail repetido em todo mundo sem e-mail: guarda NULL
        email || null,
        // o mesmo vale para o CPF de quem foi cadastrado so pelo e-mail
        cpf || null,
        nascimento,
        telefone || null,
        cargo.rows[0].nome,
        cargo.rows[0].id,
        titulo?.nome ?? null,
        titulo?.id ?? null,
        req.body?.foto || null,
        req.body?.fotoOriginal || null,
        req.body?.recorteFoto ? JSON.stringify(req.body.recorteFoto) : null,
        hash,
        ...extras.map(([, valor]) => valor),
      ],
    )
    /* o colaborador novo entra na planilha do Excel, no lugar dele */
    await levarParaPlanilha(rows[0].id, { nova: true })

    const criado = await query(`${CONSULTA_USUARIOS} AND u.id = $1`, [rows[0].id])
    await registrarAtividade(req, {
      acao: 'usuario.cadastrado',
      categoria: 'equipe',
      entidade: ['usuario', rows[0].id],
      descricao: 'Colaborador cadastrado',
      detalhes: { pessoa: nome, setor: cargo.rows[0].nome },
    })
    /* a senha sorteada vai para a propria pessoa, no Teams dela */
    const senhaNoTeams = await mandarSenhaDoCadastro({ id: rows[0].id, email, senha: senhaProvisoria })
    /* a notificacao no Teams de quem tem aviso_usuario_novo (o proprio
       recem-chegado nao: ele ainda nem entrou) */
    const quem = await nomeDe(req.dono.sub)
    await avisarSetores(
      'aviso_usuario_novo',
      {
        titulo: 'Colaborador novo',
        linhas: [
          `**${nome}** foi cadastrado no setor **${cargo.rows[0].nome}**${titulo?.nome ? ` como ${titulo.nome}` : ''}.`,
          quem ? `Cadastrado por ${quem}.` : null,
        ],
        link: linkDoSite('/core/app/usuarios'),
        rotuloLink: 'Abrir Usuários',
      },
      { exceto: req.dono.sub, tambemFora: [String(rows[0].id)] },
    )
    return res
      .status(201)
      .json({
        usuario: comContrato(await contratosDaEquipe(rows[0].id))(paraUsuario(criado.rows[0])),
        senhaPadrao: senhaProvisoria,
        senhaNoTeams,
      })
  } catch (erro) {
    if (semA75(erro)) return res.status(503).json({ erro: FALTA_A_75 })
    if (erro.code === '23505') {
      const qual = String(erro.detail ?? '').includes('cpf') ? 'CPF' : 'e-mail'
      return res.status(409).json({ erro: `Já existe alguém cadastrado com esse ${qual}.` })
    }
    return tratar(erro, res, 'equipe/usuarios-criar')
  }
})

/**
 * PATCH /api/equipe/usuarios/:id — edita o cadastro.
 *
 * Cada um edita o proprio; quem tem `editar_usuario` edita qualquer um.
 * O CPF dos OUTROS pede a permissao "Incluir / editar / excluir CPF"
 * (`editar_cpf`) — a diretoria continua podendo, como antes dela. O
 * proprio CPF cada um preenche e corrige em Configuracoes: e assim que
 * quem foi cadastrado so pelo e-mail completa o cadastro.
 */
router.patch('/usuarios/:id', exigeSessao, async (req, res) => {
  const alvo = String(req.params.id)
  const souEu = String(req.dono.sub) === alvo

  try {
    const meu = await meuCargo(req.dono.sub)
    if (!souEu && !cargoPode(meu, 'editar_usuario')) {
      return res.status(403).json({ erro: 'Você só pode editar o seu próprio cadastro.' })
    }
    if (!souEu && !meu.acessoTotal && (await temAcessoTotal(alvo))) {
      return res.status(403).json({ erro: SO_ACESSO_TOTAL_MEXE })
    }

    const campos = []
    const valores = []
    const por = (coluna, valor) => {
      valores.push(valor)
      campos.push(`${coluna} = $${valores.length}`)
    }

    if (req.body?.nome !== undefined) {
      const nome = texto(req.body.nome)
      if (!nome) return res.status(400).json({ erro: 'Informe o nome.' })
      por('name', nome)
    }
    /* o e-mail e a porta de entrada (e o vinculo com o Outlook): ninguem
       troca o proprio. Quem cadastra colaborador troca o dos outros. */
    if (req.body?.email !== undefined && texto(req.body.email) !== '') {
      if (souEu) {
        return res.status(403).json({
          erro: 'O e-mail do seu acesso não pode ser alterado. Fale com a diretoria.',
        })
      }
      const email = texto(req.body.email)
      if (!EMAIL_VALIDO.test(email)) {
        return res.status(400).json({ erro: 'E-mail inválido.' })
      }
      por('email', email)
    }
    if (req.body?.telefone !== undefined) {
      const telefone = soDigitos(req.body.telefone)
      if (telefone && telefone.length < 10) {
        return res.status(400).json({ erro: 'Telefone incompleto: informe o DDD e o número.' })
      }
      // opcional: apagado vira NULL, nao string vazia
      por('telefone', telefone || null)
    }
    if (!imagemValida(req.body?.foto) || !imagemValida(req.body?.fotoOriginal)) {
      return res.status(400).json({ erro: IMAGEM_INVALIDA })
    }
    if (req.body?.foto !== undefined) por('foto', req.body.foto || null)
    if (req.body?.fotoOriginal !== undefined) por('foto_original', req.body.fotoOriginal || null)
    if (req.body?.recorteFoto !== undefined) {
      por('recorte_foto', req.body.recorteFoto ? JSON.stringify(req.body.recorteFoto) : null)
    }
    if (req.body?.nascimento !== undefined) por('data_nascimento', req.body.nascimento || null)
    /* o CARGO especifico ("Coordenador de Obras"). Nao confundir com o
       campo `cargo` logo abaixo, que e o SETOR e vem por chave.

       Atribuir cargo pede `editar_cargo_titulo`, e a trava vale
       INCLUSIVE para o proprio cadastro: sem ela, qualquer um se daria
       o cargo que quisesse em Configuracoes. */
    if (req.body?.cargoTitulo !== undefined || req.body?.cargoTituloId !== undefined) {
      if (!cargoPode(meu, 'editar_cargo_titulo')) {
        return res.status(403).json({ erro: 'Seu setor não pode definir o cargo de alguém.' })
      }
      const titulo = await acharTitulo(req.body?.cargoTituloId, req.body?.cargoTitulo)
      por('cargo_titulo_id', titulo?.id ?? null)
      por('cargo_titulo', titulo?.nome ?? null)
    }
    /* O SETOR decide as permissoes, entao trocar setor e trocar o que a
       pessoa pode fazer. Antes isso passava so com o "cada um edita o
       proprio" la de cima: qualquer um se mudava para a diretoria pela
       API. Agora pede "editar usuario" — tambem para o proprio — e, se
       o setor novo tem acesso total, pede acesso total.

       Mandar o mesmo setor de antes (a tela de Configuracoes manda o
       formulario inteiro) nao e troca e nao pede nada. */
    if (req.body?.cargo !== undefined) {
      const cargo = await query('SELECT id, nome, acesso_total FROM cargo WHERE chave = $1', [
        req.body.cargo,
      ])
      if (!cargo.rows[0]) return res.status(400).json({ erro: 'Setor não encontrado.' })
      const atual = await query('SELECT cargo_id FROM usuario WHERE id = $1', [alvo])
      const troca = String(atual.rows[0]?.cargo_id) !== String(cargo.rows[0].id)
      if (troca) {
        if (!cargoPode(meu, 'editar_usuario')) {
          return res.status(403).json({ erro: 'Seu setor não pode mudar o setor de ninguém.' })
        }
        /* mudar o PROPRIO setor e escolher as proprias permissoes: com
           "editar setor" junto, dava para encher um setor de permissoes
           e se mudar para ele */
        if (souEu && !meu.acessoTotal) {
          return res.status(403).json({ erro: 'Você não pode mudar o seu próprio setor. Peça à diretoria.' })
        }
        if (cargo.rows[0].acesso_total && !meu.acessoTotal) {
          return res.status(403).json({ erro: SO_ACESSO_TOTAL })
        }
        por('cargo_id', cargo.rows[0].id)
        por('cargo', cargo.rows[0].nome)
      }
    }

    if (req.body?.cpf !== undefined) {
      if (!souEu && !cargoPode(meu, 'editar_cpf') && meu.chave !== 'diretor') {
        return res.status(403).json({ erro: 'Seu setor não pode mexer no CPF de outra pessoa.' })
      }
      const cpf = soDigitos(req.body.cpf)
      if (!cpf && !souEu) {
        /* tirar o CPF de alguem: so de quem tem e-mail — sem os dois, a
           pessoa nao tem por onde entrar. O proprio nao se tira. */
        const { rows: dono } = await query('SELECT email FROM usuario WHERE id = $1', [alvo])
        if (!texto(dono[0]?.email)) {
          return res.status(400).json({ erro: 'Sem e-mail, o CPF não pode ficar vazio — é por ele que a pessoa entra.' })
        }
        por('cpf', null)
      } else {
        if (cpf.length !== 11) return res.status(400).json({ erro: 'O CPF precisa ter 11 dígitos.' })
        por('cpf', cpf)
      }
    }

    /* o RG cada um corrige o proprio; a empresa e o regime sao de quem
       cadastra colaborador (atualizacao 75) */
    if (['rg', 'empresaId', 'regime'].some((c) => req.body?.[c] !== undefined)) {
      if ((req.body?.empresaId !== undefined || req.body?.regime !== undefined) && !cargoPode(meu, 'editar_usuario')) {
        return res.status(403).json({ erro: 'Seu setor não pode definir a empresa e o regime de contrato.' })
      }
      const contrato = await lerContrato(req.body)
      if (contrato.erro) return res.status(400).json({ erro: contrato.erro })
      for (const [coluna, valor] of Object.entries(contrato.colunas)) por(coluna, valor)
    }

    /* as permissoes da PESSOA (atualizacao 53): colocar informacoes no
       quadro de avisos e na agenda da pagina inicial. So quem tem acesso
       total marca — e nao sao do setor, entao trocar de setor nao as leva */
    if (req.body?.permissoesPessoais !== undefined) {
      const lista = normalizarPessoais(req.body.permissoesPessoais)
      const { rows: antes } = await query('SELECT permissoes_pessoais FROM usuario WHERE id = $1', [alvo]).catch((erro) => {
        if (erro.code === '42703') return { rows: null }
        throw erro
      })
      if (!antes) {
        return res.status(503).json({ erro: 'O banco ainda não tem as permissões da pessoa. Rode npm run db:atualizar (atualização 53).' })
      }
      if (lista.join('|') !== normalizarPessoais(antes[0]?.permissoes_pessoais).join('|')) {
        if (!meu.acessoTotal) {
          return res.status(403).json({ erro: 'Só quem tem acesso total marca quem coloca informações no quadro de avisos e na agenda.' })
        }
        por('permissoes_pessoais', lista)
      }
    }

    if (campos.length === 0) return res.status(400).json({ erro: 'Nada para alterar.' })

    valores.push(alvo)
    const { rows } = await query(
      `UPDATE usuario SET ${campos.join(', ')} WHERE id = $${valores.length} RETURNING id`,
      valores,
    )
    if (!rows[0]) return res.status(404).json({ erro: 'Usuário não encontrado.' })

    /* quem o site pos na planilha de colaboradores muda la tambem */
    const mudados = camposDaPlanilha(campos.map((c) => c.split(' ')[0]))
    if (mudados.length > 0) await levarParaPlanilha(alvo, { mudados })

    const salvo = await query(`${CONSULTA_USUARIOS} AND u.id = $1`, [alvo])
    await registrarAtividade(req, {
      acao: souEu ? 'perfil.editado' : 'usuario.editado',
      categoria: souEu ? 'conta' : 'equipe',
      entidade: ['usuario', alvo],
      descricao: souEu ? 'Seu cadastro foi atualizado' : 'Cadastro de colaborador editado',
      detalhes: {
        pessoa: souEu ? null : salvo.rows[0]?.name,
        alterado: campos
          .map((c) => ROTULO_CAMPO_USUARIO[c.split(' ')[0]])
          .filter(Boolean)
          .filter((v, i, todos) => todos.indexOf(v) === i)
          .join(', '),
      },
    })
    const usuario = comContrato(await contratosDaEquipe(alvo))(paraUsuario(salvo.rows[0]))
    return res.json({ usuario: comPessoais(await pessoaisDaEquipe())(usuario) })
  } catch (erro) {
    if (erro.code === '42703' && ['rg', 'empresaId', 'regime'].some((c) => req.body?.[c] !== undefined)) {
      return res.status(503).json({ erro: FALTA_A_75 })
    }
    if (erro.code === '23505') {
      const qual = String(erro.detail ?? '').includes('cpf') ? 'CPF' : 'e-mail'
      return res.status(409).json({ erro: `Já existe alguém cadastrado com esse ${qual}.` })
    }
    // o usuario id=1 e protegido por gatilho no banco
    if (erro.message?.includes('protegido')) {
      return res.status(409).json({
        erro: 'Este usuário está protegido no banco. Destrave com SET LOCAL app.desbloqueio.',
      })
    }
    return tratar(erro, res, 'equipe/usuarios-editar')
  }
})

/**
 * POST /api/equipe/usuarios/:id/senha-provisoria — sorteia uma senha nova.
 *
 * E o caminho de quem nao recebe o codigo do "esqueci minha senha" (quem
 * entra so pelo CPF, ou nao tem e-mail). Derruba as sessoes abertas da
 * pessoa: o token leva a marca da senha antiga.
 */
router.post('/usuarios/:id/senha-provisoria', exigeSessao, exige('editar_usuario'), async (req, res) => {
  const alvo = String(req.params.id)
  if (!/^\d{1,15}$/.test(alvo)) return res.status(400).json({ erro: 'Usuário inválido.' })
  if (String(req.dono.sub) === alvo) {
    return res.status(400).json({ erro: 'Troque a sua própria senha em Configurações.' })
  }

  try {
    if (!req.cargo?.acessoTotal && (await temAcessoTotal(alvo))) {
      return res.status(403).json({ erro: SO_ACESSO_TOTAL_MEXE })
    }
    const senhaProvisoria = gerarSenhaProvisoria()
    const { rows } = await query(
      `UPDATE usuario SET senha_hash = $1, senha_temporaria = true
        WHERE id = $2 AND ativo RETURNING id, name`,
      [await bcrypt.hash(senhaProvisoria, 12), alvo],
    )
    if (!rows[0]) return res.status(404).json({ erro: 'Usuário não encontrado.' })
    await registrarAtividade(req, {
      acao: 'usuario.senha_provisoria',
      categoria: 'equipe',
      entidade: ['usuario', alvo],
      descricao: 'Senha provisória gerada',
      detalhes: { pessoa: rows[0].name },
    })
    return res.json({ senhaProvisoria })
  } catch (erro) {
    if (erro.message?.includes('protegido')) {
      return res.status(409).json({ erro: 'Este usuário está protegido no banco e não pode ter a senha trocada pela tela.' })
    }
    return tratar(erro, res, 'equipe/senha-provisoria')
  }
})

/* ------------------------------------------------------------
   EXCLUIR um colaborador — de vez

   Some tudo o que e da pessoa: e-mail, CPF, telefone, nascimento, foto,
   senha, a conta do Outlook, as permissoes, as notificacoes, os aparelhos
   do celular, os cronogramas, os turnos de amanha em diante, o lugar no
   organograma e nas obras em andamento. Ela sai de todas as listas, nao
   entra mais (a sessao aberta cai na hora: sessao.js recusa conta
   inativa) e nao tem como voltar — cadastrar de novo e uma pessoa nova.

   Fica so o HISTORICO, com o NOME dela: os checks que marcou, as
   mensagens, as despesas, o ponto, os turnos que ja passaram, o
   historico de atividade, as obras concluidas. Por isso a linha do
   usuario continua no banco so com o nome (as dezenas de tabelas do
   historico apontam para ela), sem nada que identifique ou de acesso.
   Na tela, o nome de quem saiu vem em `antigos` (lerEquipe).
   ------------------------------------------------------------ */

/* o que e apagado da linha do usuario; coluna que o banco ainda nao tem
   fica de fora (lida do information_schema na hora) */
const APAGAR_DO_USUARIO = {
  email: null,
  cpf: null,
  telefone: null,
  data_nascimento: null,
  foto: null,
  foto_original: null,
  recorte_foto: null,
  senha_temporaria: false,
  outlook: false,
  outlook_email: null,
  outlook_id: null,
  outlook_em: null,
  permissoes: [],
  permissoes_pessoais: [],
  permissoes_extras: [],
  avisos_email: false,
  rg: null,
  empresa_id: null,
  regime: null,
  planilha_em: null,
  planilha_nome: null,
  planilha_campos: [],
  org_x: null,
  org_y: null,
}

/* o que e so da pessoa e nao e historico: sai junto */
const APAGAR_DAS_TABELAS = [
  ['push_inscricao', 'usuario_id = $1'],
  ['senha_codigo', 'usuario_id = $1'],
  ['notificacao', 'usuario_id = $1'],
  ['presenca', 'usuario_id = $1'],
  ['aviso_leitura', 'usuario_id = $1'],
  ['chat_site_leitura', 'usuario_id = $1'],
  ['chat_site_mencao', 'usuario_id = $1'],
  ['chat_site_oculta', 'usuario_id = $1'],
  ['obra_chat_mencao', 'usuario_id = $1'],
  ['obra_chat_oculta', 'usuario_id = $1'],
  ['cronograma_membro', 'usuario_id = $1'],
  /* o formulario da equipe que ela ainda nao respondeu (o respondido fica) */
  ['formulario_envio', 'usuario_id = $1 AND respondido_em IS NULL'],
  /* os turnos de AMANHA em diante; os de hoje para tras sao historico */
  ['turno', 'usuario_id = $1 AND data_inicio > $2'],
  /* o check com horario dos proximos dias */
  ['obra_horario_membro', 'usuario_id = $1 AND dia > $2'],
  /* a equipe das obras em andamento; nas concluidas ela continua */
  ['obra_membro', 'usuario_id = $1 AND obra_id IN (SELECT id FROM obra WHERE concluida_em IS NULL)'],
  ['obra_membro_parcial', 'usuario_id = $1 AND obra_id IN (SELECT id FROM obra WHERE concluida_em IS NULL)'],
]

/** 'AAAA-MM-DD' de hoje em Brasilia. */
const hojeEmBrasilia = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())

/* Dentro da transacao, um comando que pode falhar so por o banco ainda nao
   ter a tabela/coluna (banco antigo) nao derruba o resto. */
async function seExistir(db, sql, valores) {
  await db.query('SAVEPOINT talvez')
  try {
    await db.query(sql, valores)
    await db.query('RELEASE SAVEPOINT talvez')
  } catch (erro) {
    await db.query('ROLLBACK TO SAVEPOINT talvez')
    if (erro.code !== '42P01' && erro.code !== '42703') throw erro
  }
}

/** Apaga a pessoa `id` deixando so o nome dela (ver o comentario acima). */
export async function excluirDeVez(id) {
  const senhaInutil = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10)
  const hoje = hojeEmBrasilia()
  await emTransacao(async (db) => {
    for (const [tabela, onde] of APAGAR_DAS_TABELAS) {
      const valores = onde.includes('$2') ? [id, hoje] : [id]
      await seExistir(db, `DELETE FROM ${tabela} WHERE ${onde}`, valores)
    }
    await seExistir(db, 'UPDATE cargo SET lider_id = NULL WHERE lider_id = $1', [id])

    const { rows: colunas } = await db.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'usuario'",
    )
    const existe = new Set(colunas.map((c) => c.column_name))
    const campos = ['ativo = false', 'senha_hash = $2']
    const valores = [id, senhaInutil]
    for (const [coluna, valor] of Object.entries(APAGAR_DO_USUARIO)) {
      if (!existe.has(coluna)) continue
      valores.push(valor)
      campos.push(`${coluna} = $${valores.length}`)
    }
    await db.query(`UPDATE usuario SET ${campos.join(', ')} WHERE id = $1`, valores)
  })
}

/**
 * DELETE /api/equipe/usuarios/:id — exclui o colaborador de vez, deixando
 * so o historico (ver excluirDeVez). Pede `editar_usuario`, menos para o
 * proprio cadastro; quem tem acesso total so sai por quem tambem tem.
 */
router.delete('/usuarios/:id', exigeSessao, async (req, res) => {
  const id = String(req.params.id)
  if (!/^\d{1,15}$/.test(id)) return res.status(404).json({ erro: 'Usuário não encontrado.' })
  try {
    const meu = await meuCargo(req.dono.sub)
    const souEu = String(req.dono.sub) === id
    if (!cargoPode(meu, 'editar_usuario') && !souEu) {
      return res.status(403).json({ erro: 'Seu setor não pode excluir colaboradores.' })
    }
    if (!souEu && !meu.acessoTotal && (await temAcessoTotal(id))) {
      return res.status(403).json({ erro: SO_ACESSO_TOTAL_MEXE })
    }

    const { rows } = await query('SELECT id, name, protegido FROM usuario WHERE id = $1 AND ativo', [id])
    if (!rows[0]) return res.status(404).json({ erro: 'Usuário não encontrado.' })
    if (rows[0].protegido) {
      return res.status(409).json({ erro: 'Este usuário está protegido no banco e não pode ser excluído pela tela.' })
    }

    const anotar = () =>
      registrarAtividade(req, {
        acao: 'usuario.excluido',
        categoria: 'equipe',
        entidade: ['usuario', id],
        descricao: 'Colaborador excluído do sistema',
        detalhes: { pessoa: rows[0].name },
      })
    await excluirDeVez(id)
    await anotar()
    return res.status(204).end()
  } catch (erro) {
    if (erro.message?.includes('protegido')) {
      return res.status(409).json({
        erro: 'Este usuário está protegido no banco e não pode ser excluído pela tela.',
      })
    }
    return tratar(erro, res, 'equipe/usuarios-apagar')
  }
})

export default router
