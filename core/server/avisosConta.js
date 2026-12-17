/**
 * Avisos da CONTA no Teams (server/teams.js).
 *
 * mandarSenhaDoCadastro: a senha sorteada no cadastro vai para a propria
 * pessoa (POST /api/equipe/usuarios).
 *
 * avisarSenhaPadrao: quem entra pelo Outlook e ainda esta com a senha padrao
 * do site (123456, a SENHA_PADRAO do cadastro) recebe no Teams o pedido
 * para trocar. Sai sozinho no login com o Outlook (no maximo uma vez por
 * dia por pessoa). (A rota POST /api/push/teams/senha-padrao, que avisa
 * todo mundo de uma vez, continua no servidor, sem botao na tela.)
 *
 * A senha padrao e conferida no hash (bcrypt), e nao pela marca
 * senha_temporaria: o vinculo com o Outlook liga essa marca de proposito,
 * mesmo para quem ja trocou.
 */
import bcrypt from 'bcryptjs'
import { query } from './db.js'
import { logger } from './logger.js'
import { registrarAtividade } from './atividade.js'
import { linkDoSite, mandarNoTeams } from './teams.js'
import { SENHA_PADRAO } from './routes/equipe.js'

/**
 * Manda a senha provisoria a quem acabou de ser cadastrado. Nunca derruba o
 * cadastro: devolve { enviada } e, quando nao saiu, o `motivo` — a tela
 * mostra, e quem cadastrou passa a senha por fora. A senha nao vai para
 * log nem para a atividade.
 */
export async function mandarSenhaDoCadastro({ id, email, senha }) {
  if (!email) return { enviada: false, motivo: 'a pessoa foi cadastrada sem e-mail' }
  const { entregues, motivo, motivos } = await mandarNoTeams([id], {
    titulo: 'Seu acesso ao Atmosfera LWN',
    linhas: [
      'Sua conta no site foi criada.',
      `E-mail: **${email}**`,
      `Senha provisória: **${senha}**`,
      'No primeiro acesso, o site pede para você criar a sua própria senha. Não passe esta senha a ninguém.',
    ],
    link: linkDoSite('/core/login'),
    rotuloLink: 'Entrar no site',
  })
  if (entregues.includes(String(id))) return { enviada: true }
  return { enviada: false, motivo: motivo ?? motivos?.[String(id)] ?? 'não chegou no Teams' }
}

const UM_DIA = "now() - interval '1 day'"

/**
 * Manda o pedido de troca a quem entrou pelo Outlook e continua com a
 * senha padrao. `usuarioIds` null = todo mundo ativo. Quem ja recebeu nas
 * ultimas 24 horas fica de fora. Devolve { avisados }.
 */
export async function avisarSenhaPadrao({ usuarioIds = null, quemPediu = null } = {}) {
  try {
    const { rows } = await query(
      `SELECT u.id, u.name, u.senha_hash
         FROM usuario u
         LEFT JOIN cargo c ON c.id = u.cargo_id
        WHERE coalesce(u.ativo, true) AND u.outlook = true AND u.senha_hash IS NOT NULL
          AND NOT coalesce((to_jsonb(c) ->> 'painel_tv')::boolean, false)
          AND ($1::bigint[] IS NULL OR u.id = ANY($1::bigint[]))
          AND NOT EXISTS (SELECT 1 FROM atividade a
                           WHERE a.acao = 'conta.lembrete_senha' AND a.entidade_tipo = 'usuario'
                             AND a.entidade_id = u.id::text AND a.criado_em > ${UM_DIA})`,
      [usuarioIds ? usuarioIds.map(String) : null],
    )
    const comPadrao = []
    for (const pessoa of rows) {
      if (await bcrypt.compare(SENHA_PADRAO, pessoa.senha_hash)) comPadrao.push(pessoa)
    }
    if (comPadrao.length === 0) return { avisados: 0 }

    const { enviados } = await mandarNoTeams(
      comPadrao.map((p) => p.id),
      {
        titulo: 'Troque a sua senha do Atmosfera LWN',
        linhas: [
          `A senha da sua conta no site ainda é a senha padrão (**${SENHA_PADRAO}**).`,
          'Para a segurança da sua conta, troque agora em Configurações > Senha.',
        ],
        link: linkDoSite('/core/app/configuracoes'),
        rotuloLink: 'Trocar a senha',
      },
    )
    if (enviados > 0) {
      for (const pessoa of comPadrao) {
        await registrarAtividade(quemPediu ?? pessoa.id, {
          acao: 'conta.lembrete_senha',
          categoria: 'conta',
          entidade: ['usuario', pessoa.id],
          descricao: 'Lembrete de troca da senha padrão enviado no Teams',
          detalhes: { pessoa: pessoa.name },
        })
      }
    }
    return { avisados: enviados }
  } catch (erro) {
    logger.error('avisos/senha', erro.message)
    return { avisados: 0 }
  }
}
