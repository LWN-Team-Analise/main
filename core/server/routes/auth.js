import crypto from 'node:crypto'
import { Router } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { query } from '../db.js'
import { apagarSessao, donoDoToken, gravarSessao, marcaDaSenha, revogarSessao, SEGREDO, tokenDo } from '../sessao.js'
import { anotar, chaveDaConta, esquecer, estourou, ipDe } from '../limite.js'
import { chaveDoRecaptcha, chavePublicaDoRecaptcha, conferirRecaptcha } from '../recaptcha.js'
import { enviarCodigo, temEmail } from '../email.js'
import { configurado as temOutlook, perfilDoCodigo, urlDeEntrada } from '../outlook.js'
import { CHAVES_PAINEL, normalizarPessoais, somarPermissoes } from '../../src/domain/permissoes.js'
import { regraDoUsuario } from '../../src/domain/regrasCheck.js'
import { logger } from '../logger.js'
import { validarForcaSenha } from '../utils/senha.js'
import { SENHA_PADRAO_ANTIGA } from '../utils/senhaPadrao.js'
import { registrarAtividade } from '../atividade.js'
import { avisarSenhaPadrao } from '../avisosConta.js'
import { conferirCodigoDeEntrada, lembrarAparelho, lerPermissao, mandarCodigo, pedeCodigo } from '../aparelho.js'
import { navegadorDe } from '../navegador.js'

const router = Router()

const EXPIRA = process.env.JWT_EXPIRES || '8h'
const EXPIRA_TV = '30d'

/** O codigo do "esqueci minha senha" vale 3 minutos, como pedido. */
const MINUTOS_DO_CODIGO = 3
/** Depois de cinco palpites errados, o codigo morre. */
const TENTATIVAS_MAXIMAS = 5

/* O freio da forca bruta (server/limite.js). A janela e de 15 minutos:
   oito senhas erradas numa conta travam aquela conta; quarenta vindas
   do mesmo endereco travam o endereco — e o que pega quem testa uma
   senha em muitas contas. */
const JANELA = 15
const ERROS_POR_CONTA = 8
const ERROS_POR_IP = 40
const CODIGOS_POR_CONTA = 3
const CODIGOS_POR_IP = 10
const PALPITES_POR_IP = 20
/* os e-mails de aparelho novo que uma conta recebe por janela */
const ENTRADAS_POR_CONTA = 5
/* quem roubou uma sessao nao pode ficar testando a senha da pessoa */
const SENHA_ATUAL_POR_CONTA = 8
const MUITAS = 'Muitas tentativas. Aguarde 15 minutos e tente de novo.'

/* hash de uma senha que ninguem tem: a conta que NAO existe tambem paga
   o bcrypt, e o tempo da resposta deixa de dizer quem esta cadastrado */
const HASH_VAZIO = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 12)

const soDigitos = (valor) => String(valor ?? '').replace(/\D/g, '')
const texto = (valor) => String(valor ?? '').trim()

/* O campo de entrada aceita e-mail ou CPF. Sem digito nenhum (ou com um
   e-mail no campo) nao ha CPF para procurar: o '' acharia quem foi gravado
   com o CPF vazio. */
const cpfDe = (identificador) => (String(identificador).includes('@') ? null : soDigitos(identificador) || null)

/** Converte a linha do banco no formato que o front consome. */
function paraUsuario(linha) {
  return {
    id: linha.id,
    name: linha.name,
    email: linha.email,
    cpf: linha.cpf,
    dataNascimento: linha.data_nascimento,
    telefone: linha.telefone,
    /* `cargo` aqui e o SETOR (a tabela cargo, onde moram as permissoes);
       o cargo especifico da pessoa vem em cargoTitulo, logo abaixo */
    cargo: linha.cargo,
    permissoes: linha.permissoes ?? [],
    avaliacao: linha.avaliacao === null ? null : Number(linha.avaliacao),
    outlook: linha.outlook ?? false,
    outlookEmail: linha.outlook_email ?? null,
    foto: linha.foto ?? null,
    // o cargo vem da tabela cargo (db/sistema.sql.txt): e dele que saem a
    // cor das etiquetas e a permissao de editar etapa de outro setor
    cargoId: linha.cargo_id ? String(linha.cargo_id) : null,
    cargoChave: linha.cargo_chave ?? null,
    cargoNome: linha.cargo_nome ?? linha.cargo,
    cargoCor: linha.cargo_cor ?? null,
    // "Analista de Qualidade" — texto livre, nao decide permissao nenhuma
    cargoTitulo: linha.cargo_titulo ?? '',
    cargoTituloId: linha.cargo_titulo_id ? String(linha.cargo_titulo_id) : null,
    // o que o cargo (ou a propria pessoa) marca dentro do setor: a partir de
    // que etapa e quais checks ficam de fora (atualizacao 37). null = todos
    regraCheck: regraDoUsuario(linha.cargo_regras_check, linha.id, linha.cargo_titulo_id),
    acessoTotal: linha.acesso_total ?? false,
    // o que o cargo pode fazer; e por esta lista que o menu e os botoes
    // se escondem (db/atualizacao.sql.txt cria a coluna)
    // ...somado as permissoes ESPECIFICAS do cargo e da propria pessoa
    // (atualizacao 63) e sem as que foram TIRADAS deles (atualizacao 74;
    // sem as colunas, vem null e fica so o setor)
    cargoPermissoes: somarPermissoes(linha.cargo_permissoes ?? [], {
      cargoExtras: linha.titulo_permissoes_extras,
      cargoNegadas: linha.titulo_permissoes_negadas,
      pessoaExtras: linha.permissoes_extras,
      pessoaNegadas: linha.permissoes_negadas,
    }),
    // true = ainda esta com a senha padrao; a tela obriga a trocar no primeiro acesso
    senhaTemporaria: linha.senha_temporaria ?? false,
    // setor da TV da empresa (atualizacao 27): tela inicial que se troca
    // sozinha, e o unico login que nao passa pelo Outlook
    painelTv: linha.painel_tv === true,
    // cadastrado so pelo e-mail: falta a pessoa completar nome, nascimento e CPF
    cadastroPendente: !linha.cpf,
    // o "Nao me mostrar essa mensagem novamente" do aviso do cadastro (atualizacao 53)
    avisoCadastroDispensado: linha.aviso_cadastro_dispensado === true,
    // o painel do setor, o "Meu painel" do menu da foto (atualizacao 53): null = nenhum
    painel: painelValido(linha.cargo_painel),
    // as permissoes da PESSOA (quadro de avisos e agenda). null = o banco
    // ainda nao tem a coluna, e vale a `enviar_avisos` do setor
    permissoesPessoais:
      linha.permissoes_pessoais === undefined || linha.permissoes_pessoais === null
        ? null
        : normalizarPessoais(linha.permissoes_pessoais),
  }
}

/** O painel gravado no setor, se ainda e um painel que existe. */
const painelValido = (chave) => (CHAVES_PAINEL.includes(chave) ? chave : null)

const CAMPOS_BASE = `u.id, u.name, u.email, u.cpf, u.data_nascimento, u.telefone,
                     u.cargo, u.permissoes, u.avaliacao, u.outlook, u.senha_hash, u.ativo,
                     u.senha_temporaria`

const CAMPOS_CARGO = `, u.foto, u.cargo_id, u.cargo_titulo, u.outlook_email,
                      u.outlook_id,
                      c.chave AS cargo_chave, c.nome AS cargo_nome,
                      c.cor AS cargo_cor, c.acesso_total,
                      c.permissoes AS cargo_permissoes,
                      (to_jsonb(u) ->> 'cargo_titulo_id') AS cargo_titulo_id,
                      (to_jsonb(c) -> 'regras_check') AS cargo_regras_check,
                      (to_jsonb(c) ->> 'painel_tv')::boolean AS painel_tv,
                      (to_jsonb(c) ->> 'painel') AS cargo_painel,
                      (to_jsonb(u) -> 'permissoes_pessoais') AS permissoes_pessoais,
                      (to_jsonb(u) -> 'permissoes_extras') AS permissoes_extras,
                      (SELECT to_jsonb(t) -> 'permissoes_extras' FROM cargo_titulo t
                        WHERE t.id::text = (to_jsonb(u) ->> 'cargo_titulo_id')) AS titulo_permissoes_extras,
                      (to_jsonb(u) -> 'permissoes_negadas') AS permissoes_negadas,
                      (SELECT to_jsonb(t) -> 'permissoes_negadas' FROM cargo_titulo t
                        WHERE t.id::text = (to_jsonb(u) ->> 'cargo_titulo_id')) AS titulo_permissoes_negadas,
                      (to_jsonb(u) ->> 'aviso_cadastro_dispensado')::boolean AS aviso_cadastro_dispensado`

/**
 * Busca o usuario ja com o cargo. Se db/sistema.sql.txt ainda nao foi
 * rodado, a tabela cargo (ou a coluna cargo_id) nao existe: o Postgres
 * devolve 42P01/42703 e caimos na consulta simples, sem cargo. Assim o
 * login continua funcionando em quem so rodou a PARTE 1.
 */
async function buscarUsuario(condicao, valores) {
  try {
    return await query(
      `SELECT ${CAMPOS_BASE}${CAMPOS_CARGO}
         FROM usuario u LEFT JOIN cargo c ON c.id = u.cargo_id
        WHERE ${condicao} LIMIT 1`,
      valores,
    )
  } catch (erro) {
    if (erro.code !== '42P01' && erro.code !== '42703') throw erro
    return query(`SELECT ${CAMPOS_BASE} FROM usuario u WHERE ${condicao} LIMIT 1`, valores)
  }
}

/** Entrega o cookie da sessao e carimba o ultimo acesso. */
async function abrirSessao(linha, res) {
  const usuario = paraUsuario(linha)
  /* a TV fica ligada dias seguidos, sem ninguem para entrar de novo a
     cada 8 horas; a conta dela so ve a pagina inicial */
  gravarSessao(res, { sub: usuario.id, senhaHash: linha.senha_hash, expira: usuario.painelTv ? EXPIRA_TV : EXPIRA })
  await query('UPDATE usuario SET ultimo_acesso = now() WHERE id = $1', [usuario.id])
  return { user: usuario }
}

/** GET /api/auth/recaptcha — a chave publica do "Nao sou um robo" da entrada, ou null (sem ele). */
router.get('/recaptcha', async (_req, res) => {
  res.json({ recaptcha: await chavePublicaDoRecaptcha() })
})

/** POST /api/auth/login — aceita e-mail ou CPF no mesmo campo. */
router.post('/login', async (req, res) => {
  const identificador = String(req.body?.identifier ?? '').trim()
  const senha = String(req.body?.password ?? '')

  if (!identificador || !senha) {
    return res.status(400).json({ erro: 'Informe seu e-mail ou CPF e a senha.' })
  }

  /* A 123456 era a senha de toda conta nova e esta escrita no repositorio
     publico: quem soubesse um e-mail da empresa entrava. Ela nao abre mais
     conta nenhuma. A resposta vem antes de olhar o banco, entao nao conta
     se a conta existe. */
  if (senha === SENHA_PADRAO_ANTIGA) {
    return res.status(401).json({
      erro: 'A senha padrão 123456 não é mais aceita. Use "Esqueci minha senha" ou entre pelo Outlook.',
    })
  }

  const contaChave = `login:${chaveDaConta(identificador)}`
  const ip = ipDe(req)
  const ipChave = ip ? `login-ip:${ip}` : null

  try {
    if (
      await estourou([
        { chave: contaChave, maximo: ERROS_POR_CONTA, minutos: JANELA },
        { chave: ipChave, maximo: ERROS_POR_IP, minutos: JANELA },
      ])
    ) {
      return res.status(429).json({ erro: MUITAS })
    }

    /* com a chave do reCAPTCHA no servidor, o "Nao sou um robo" e
       conferido no Google antes da senha: robo nenhum chega a testar senhas */
    const chave = await chaveDoRecaptcha()
    if (chave) {
      const recusa = await conferirRecaptcha(req.body?.recaptcha, ip, { chave })
      if (recusa) return res.status(400).json({ erro: recusa, robo: true })
    }

    const { rows } = await buscarUsuario(
      'lower(u.email) = lower($1) OR u.cpf = $2',
      [identificador, cpfDe(identificador)],
    )

    const linha = rows[0]
    // mensagem unica para usuario inexistente e senha errada: nao entrega
    // ao atacante a informacao de qual e-mail/CPF existe no sistema
    const generica = 'E-mail/CPF ou senha incorretos.'

    /* a senha e conferida ANTES de qualquer outra resposta, e a conta
       que nao existe compara com um hash qualquer: nem o tempo nem o
       "acesso desativado" contam a quem nao sabe a senha que a conta
       existe */
    const confere = await bcrypt.compare(senha, linha?.senha_hash || HASH_VAZIO)
    if (!linha || !linha.senha_hash || !confere) {
      await anotar(contaChave, ipChave)
      return res.status(401).json({ erro: generica })
    }

    if (linha.ativo === false) {
      return res.status(403).json({ erro: 'Este acesso está desativado. Fale com o administrador.' })
    }

    await esquecer(contaChave)

    /* a senha esta certa, mas o aparelho e novo: falta o codigo do e-mail */
    const pessoa = donoDaConta(linha)
    if (await pedeCodigo(req, pessoa)) {
      const pedido = await pedirCodigoDeEntrada(req, pessoa)
      if (pedido.muitos) return res.status(429).json({ erro: MUITOS_CODIGOS })
      /* `erro` e para a pagina aberta antes desta versao, que nao conhece o `codigo` */
      if (pedido.codigo) {
        return res.status(403).json({
          erro: 'Falta o código que mandamos para o seu e-mail. Se o campo dele não aparecer, recarregue a página.',
          codigo: pedido.codigo,
        })
      }
      /* o e-mail nao saiu: a senha sozinha vale (server/aparelho.js) */
    } else {
      lembrarAparelho(req, res, linha.id)
    }
    return res.json(await abrirSessao(linha, res))
  } catch (erro) {
    if (erro.code === '42P01') {
      return res
        .status(503)
        .json({ erro: 'A tabela "usuario" ainda não existe no banco. Rode o SQL de db/usuario.sql.txt.' })
    }
    logger.error('auth/login', erro.message)
    return res.status(500).json({ erro: 'Não foi possível entrar agora. Tente de novo.' })
  }
})

/* o que o codigo de aparelho novo precisa saber da conta */
const donoDaConta = (linha) => ({
  id: linha.id,
  nome: linha.name,
  email: linha.email,
  senhaHash: linha.senha_hash,
  painelTv: linha.painel_tv === true,
})

const MUITOS_CODIGOS = 'Muitos códigos pedidos. Aguarde 15 minutos ou entre pelo Outlook.'

/** Manda um codigo, com o freio por conta: { muitos: true }, ou { codigo } (null se o e-mail nao saiu). */
async function pedirCodigoDeEntrada(req, pessoa) {
  const chave = `entrada:${pessoa.id}`
  if (await estourou([{ chave, maximo: ENTRADAS_POR_CONTA, minutos: JANELA }])) return { muitos: true }
  await anotar(chave)
  return { codigo: await mandarCodigo(req, pessoa) }
}

/** A conta de uma permissao de entrada, se a senha ainda e a mesma e ela esta ativa. */
async function contaDaPermissao(dono) {
  const { rows } = await buscarUsuario('u.id = $1', [dono.sub])
  const linha = rows[0]
  return linha && linha.ativo !== false && marcaDaSenha(linha.senha_hash) === dono.sh ? linha : null
}

const RECOMECE = 'O tempo acabou. Entre de novo com a sua senha.'

/** POST /api/auth/login/codigo { permissao, codigo, lembrar } — o fim da entrada em aparelho novo. */
router.post('/login/codigo', async (req, res) => {
  const dono = lerPermissao(req.body?.permissao)
  const codigo = soDigitos(req.body?.codigo)
  if (!dono) return res.status(401).json({ erro: RECOMECE, recomecar: true })
  if (codigo.length !== 6) return res.status(400).json({ erro: 'O código tem 6 números.' })

  const ip = ipDe(req)
  const ipChave = ip ? `codigo-ip:${ip}` : null
  try {
    if (await estourou([{ chave: ipChave, maximo: PALPITES_POR_IP, minutos: JANELA }])) {
      return res.status(429).json({ erro: MUITAS })
    }
    const linha = await contaDaPermissao(dono)
    if (!linha) return res.status(401).json({ erro: RECOMECE, recomecar: true })
    if (!(await conferirCodigoDeEntrada(dono, codigo))) {
      await anotar(ipChave)
      return res.status(400).json({ erro: 'Código incorreto ou expirado.' })
    }
    if (req.body?.lembrar === true) lembrarAparelho(req, res, linha.id)
    await registrarAtividade(linha.id, {
      acao: 'conta.aparelho_novo',
      categoria: 'conta',
      entidade: ['usuario', linha.id],
      descricao: `Entrou em um aparelho novo${navegadorDe(req) ? ` (${navegadorDe(req)})` : ''}`,
    })
    return res.json(await abrirSessao(linha, res))
  } catch (erro) {
    logger.error('auth/login-codigo', erro.message)
    return res.status(500).json({ erro: 'Não foi possível conferir o código agora. Tente de novo.' })
  }
})

/** POST /api/auth/login/codigo/novo { permissao } — "Enviar outro código". */
router.post('/login/codigo/novo', async (req, res) => {
  const dono = lerPermissao(req.body?.permissao)
  if (!dono) return res.status(401).json({ erro: RECOMECE, recomecar: true })
  try {
    const linha = await contaDaPermissao(dono)
    if (!linha) return res.status(401).json({ erro: RECOMECE, recomecar: true })
    const pedido = await pedirCodigoDeEntrada(req, donoDaConta(linha))
    if (pedido.muitos) return res.status(429).json({ erro: MUITOS_CODIGOS })
    if (!pedido.codigo) return res.status(502).json({ erro: 'O e-mail não saiu agora. Tente de novo em instantes.' })
    return res.json({ codigo: pedido.codigo })
  } catch (erro) {
    logger.error('auth/login-codigo-novo', erro.message)
    return res.status(500).json({ erro: 'Não foi possível enviar o código agora. Tente de novo.' })
  }
})

/** GET /api/auth/me — devolve o usuario do token. */
router.get('/me', async (req, res) => {
  const token = tokenDo(req)
  if (!token) return res.status(401).json({ erro: 'Sessão não informada.', sessao: false })

  try {
    const dono = await donoDoToken(token)
    if (!dono) return res.status(401).json({ erro: 'Sessão expirada. Entre de novo.', sessao: false })
    const { rows } = await buscarUsuario('u.id = $1', [dono.sub])
    if (!rows[0]) return res.status(401).json({ erro: 'Sessão inválida.', sessao: false })
    return res.json({ user: paraUsuario(rows[0]) })
  } catch (erro) {
    logger.error('auth/me', erro.message)
    return res.status(503).json({ erro: 'Não foi possível conferir a sessão agora.' })
  }
})

/**
 * POST /api/auth/sair — encerra a sessao no servidor e apaga o cookie.
 *
 * Responde sempre que deu certo: quem chega sem sessao ja esta fora.
 */
router.post('/sair', async (req, res) => {
  const token = tokenDo(req)
  try {
    const dono = token ? jwt.verify(token, SEGREDO, { algorithms: ['HS256'] }) : null
    if (dono?.jti) {
      await revogarSessao(dono.jti, dono.exp)
      await query('DELETE FROM presenca WHERE usuario_id = $1', [dono.sub]).catch((erro) => {
        logger.error('auth/sair', erro.message)
      })
    }
  } catch (erro) {
    /* token vencido ou forjado nao tem o que encerrar */
    if (erro.name !== 'JsonWebTokenError' && erro.name !== 'TokenExpiredError' && erro.name !== 'NotBeforeError') {
      logger.error('auth/sair', erro.message)
    }
  }
  apagarSessao(res)
  return res.json({ ok: true })
})

/**
 * POST /api/auth/migrar — troca o token antigo do localStorage pelo cookie.
 *
 * Existe para ninguem cair quando o site atualizar, sobretudo a TV, que
 * tem sessao de 30 dias e ninguem por perto para entrar de novo. Vale uma
 * vez por token e so para token sem `jti`, entao a rota morre sozinha
 * quando o ultimo token antigo vencer.
 */
router.post('/migrar', async (req, res) => {
  const cabecalho = req.headers.authorization ?? ''
  const antigo = cabecalho.startsWith('Bearer ') ? cabecalho.slice(7) : ''
  const recusar = () => res.status(401).json({ erro: 'Sessão expirada. Entre de novo.', sessao: false })

  let dono
  try {
    dono = jwt.verify(antigo, SEGREDO, { algorithms: ['HS256'] })
  } catch {
    return recusar()
  }
  if (dono.uso || !dono.sub || dono.jti) return recusar()

  try {
    const { rows } = await query('SELECT ativo, senha_hash FROM usuario WHERE id = $1', [dono.sub])
    const conta = rows[0]
    if (!conta || conta.ativo === false) return recusar()
    if (dono.sh && dono.sh !== marcaDaSenha(conta.senha_hash)) return recusar()

    /* gasta o token numa conta so: quem tivesse copiado o antigo nao abre
       uma segunda sessao com ele */
    const numero = `antigo:${crypto.createHash('sha256').update(antigo).digest('base64url')}`
    const gasto = await query(
      `INSERT INTO sessao_revogada (jti, expira_em) VALUES ($1, to_timestamp($2))
       ON CONFLICT (jti) DO NOTHING RETURNING jti`,
      [numero, dono.exp],
    ).catch((erro) => {
      if (erro.code === '42P01') return { rows: [{ jti: numero }] }
      throw erro
    })
    if (!gasto.rows[0]) return recusar()

    gravarSessao(res, {
      sub: dono.sub,
      senhaHash: conta.senha_hash,
      expira: Math.max(60, dono.exp - Math.floor(Date.now() / 1000)),
    })
    return res.json({ ok: true })
  } catch (erro) {
    logger.error('auth/migrar', erro.message)
    return res.status(503).json({ erro: 'Não foi possível conferir a sessão agora.' })
  }
})

/**
 * POST /api/auth/aviso-cadastro — o "Não me mostrar essa mensagem
 * novamente" do aviso de cadastro incompleto, que aparece ao entrar no
 * site (atualizacao 53). Vale para a propria conta, em todo aparelho.
 * Completar o cadastro continua tirando o aviso de qualquer jeito.
 */
router.post('/aviso-cadastro', async (req, res) => {
  const token = tokenDo(req)
  if (!token) return res.status(401).json({ erro: 'Sessão não informada.', sessao: false })
  try {
    const dono = await donoDoToken(token)
    if (!dono) return res.status(401).json({ erro: 'Sessão expirada. Entre de novo.', sessao: false })
    await query('UPDATE usuario SET aviso_cadastro_dispensado = true WHERE id = $1', [dono.sub])
    return res.json({ ok: true })
  } catch (erro) {
    /* banco sem a atualizacao 53: o aviso volta na proxima entrada */
    if (erro.code === '42703') return res.json({ ok: false })
    logger.error('auth/aviso-cadastro', erro.message)
    return res.status(500).json({ erro: 'Não foi possível guardar a escolha agora.' })
  }
})

/**
 * POST /api/auth/senha — troca a propria senha.
 *
 * E por onde o colaborador novo sai da senha temporária: ao trocar,
 * senha_temporaria vira false e a tela para de cobrar.
 */
router.post('/senha', async (req, res) => {
  const token = tokenDo(req)
  if (!token) return res.status(401).json({ erro: 'Sessão não informada.', sessao: false })

  const atual = String(req.body?.atual ?? '')
  const nova = String(req.body?.nova ?? '')

  /* a regra da senha (src/domain/senha.js): o erro ja diz o que falta */
  const validacao = validarForcaSenha(nova)
  if (!validacao.valido) {
    return res.status(400).json({ erro: validacao.erros.join(' '), detalhes: validacao.erros })
  }
  if (nova === atual) return res.status(400).json({ erro: 'A nova senha precisa ser diferente da atual.' })

  try {
    const dono = await donoDoToken(token)
    if (!dono) return res.status(401).json({ erro: 'Sessão expirada. Entre de novo.', sessao: false })
    const { sub } = dono
    const { rows } = await query('SELECT senha_hash FROM usuario WHERE id = $1', [sub])
    if (!rows[0]) return res.status(401).json({ erro: 'Sessão inválida.', sessao: false })

    const freio = `senha-atual:${sub}`
    if (await estourou([{ chave: freio, maximo: SENHA_ATUAL_POR_CONTA, minutos: JANELA }])) {
      return res.status(429).json({ erro: MUITAS })
    }
    const confere = await bcrypt.compare(atual, rows[0].senha_hash)
    if (!confere) {
      await anotar(freio)
      return res.status(401).json({ erro: 'A senha atual não confere.' })
    }
    await esquecer(freio)

    const hash = await bcrypt.hash(nova, 12)
    await query('UPDATE usuario SET senha_hash = $1, senha_temporaria = false WHERE id = $2', [
      hash,
      sub,
    ])
    await registrarAtividade(sub, {
      acao: 'senha.alterada',
      categoria: 'conta',
      entidade: ['usuario', sub],
      descricao: 'Senha alterada',
    })
    /* a senha nova derruba as sessoes abertas com a antiga — inclusive
       esta. O cookie novo volta junto para quem trocou nao cair. */
    gravarSessao(res, { sub, senhaHash: hash, expira: EXPIRA })
    return res.json({ ok: true })
  } catch (erro) {
    if (erro.name === 'JsonWebTokenError' || erro.name === 'TokenExpiredError') {
      return res.status(401).json({ erro: 'Sessão expirada. Entre de novo.', sessao: false })
    }
    // o usuario id=1 e protegido por gatilho: a troca de senha e uma alteracao de conteudo
    if (erro.message?.includes('protegido')) {
      return res.status(409).json({
        erro: 'Este usuário está protegido no banco. Troque a senha pelo SQL, com SET LOCAL app.desbloqueio.',
      })
    }
    logger.error('auth/senha', erro.message)
    return res.status(500).json({ erro: 'Não foi possível trocar a senha agora.' })
  }
})

/* ============================================================
   ESQUECI MINHA SENHA

   Tres passos, e a tela caminha por eles sem sair do pop-up:

     1. /recuperar  — informa e-mail ou CPF; sai um codigo por e-mail
     2. /codigo     — confere o codigo e devolve uma permissao curta
     3. /redefinir  — com essa permissao, grava a senha nova

   Duas decisoes de seguranca que valem explicar:

   - o passo 1 responde SEMPRE a mesma coisa, exista ou nao a conta.
     Se respondesse diferente, qualquer um descobriria quais e-mails
     estao cadastrados so testando um por um.
   - o codigo nunca e guardado como esta: vai o hash. Quem lesse a
     tabela nao conseguiria entrar na conta de ninguem.
   ============================================================ */

/* crypto, e nao Math.random: o Math.random nao e feito para segredo, e
   da para prever a sequencia dele a partir de saidas anteriores */
const seisDigitos = () => String(crypto.randomInt(100000, 1000000))

/* A conta que existe gasta o tempo do hash e do envio do e-mail; a que nao
   existe voltava na hora, e o relogio dizia quem esta cadastrado. Toda
   resposta sai depois de pelo menos este tanto. */
const ESPERA_DO_RECUPERAR = 2000

router.post('/recuperar', async (req, res) => {
  const inicio = Date.now()
  const responder = async () => {
    const falta = ESPERA_DO_RECUPERAR - (Date.now() - inicio)
    if (falta > 0) await new Promise((pronto) => setTimeout(pronto, falta))
    return res.json(resposta)
  }
  const identificador = texto(req.body?.identificador)
  if (!identificador) {
    return res.status(400).json({ erro: 'Informe seu e-mail ou CPF.' })
  }

  /* a resposta e a mesma para conta que existe e conta que nao existe —
     inclusive sem o e-mail mascarado, que so a conta que existe tinha e
     por isso respondia "existe" para quem estivesse testando */
  const resposta = {
    ok: true,
    validoPor: MINUTOS_DO_CODIGO * 60,
    recado: 'Se essa conta existir, o código chega em instantes no e-mail cadastrado.',
  }

  if (!temEmail()) {
    return res.status(503).json({
      erro: 'O envio de e-mail não está configurado no servidor. Fale com a diretoria.',
    })
  }

  /* cada pedido manda um e-mail de verdade: sem freio, dava para
     encher a caixa de alguem de codigos */
  const contaChave = `recuperar:${chaveDaConta(identificador)}`
  const ip = ipDe(req)
  const ipChave = ip ? `recuperar-ip:${ip}` : null

  try {
    if (
      await estourou([
        { chave: contaChave, maximo: CODIGOS_POR_CONTA, minutos: JANELA },
        { chave: ipChave, maximo: CODIGOS_POR_IP, minutos: JANELA },
      ])
    ) {
      return res.status(429).json({ erro: 'Muitos pedidos de código. Aguarde 15 minutos e tente de novo.' })
    }
    await anotar(contaChave, ipChave)

    const { rows } = await query(
      `SELECT id, name, email FROM usuario
        WHERE ativo AND (lower(email) = lower($1) OR cpf = $2) LIMIT 1`,
      [identificador, cpfDe(identificador)],
    )
    const pessoa = rows[0]
    if (!pessoa) return await responder()

    // pedido novo invalida o anterior: so o ultimo codigo funciona
    await query(
      `UPDATE senha_codigo SET usado_em = now()
        WHERE usuario_id = $1 AND usado_em IS NULL`,
      [pessoa.id],
    )

    const codigo = seisDigitos()
    await query(
      `INSERT INTO senha_codigo (usuario_id, codigo_hash, expira_em)
       VALUES ($1, $2, now() + ($3 || ' minutes')::interval)`,
      [pessoa.id, await bcrypt.hash(codigo, 10), String(MINUTOS_DO_CODIGO)],
    )

    const envio = await enviarCodigo({
      para: pessoa.email,
      nome: pessoa.name,
      codigo,
      minutos: MINUTOS_DO_CODIGO,
    })
    if (!envio.ok) {
      /* a falha fica no log; a resposta continua a mesma, senao ela
         diria que a conta existe */
      logger.error('auth/recuperar', `envio falhou: ${envio.motivo}`)
    }
    return await responder()
  } catch (erro) {
    if (erro.code === '42P01') {
      return res.status(503).json({
        erro: 'O banco ainda não tem a tabela de códigos. Rode o SQL de db/atualizacao.sql.txt.',
      })
    }
    logger.error('auth/recuperar', erro.message)
    return res.status(500).json({ erro: 'Não foi possível enviar o código agora.' })
  }
})

/* A mesma resposta para conta que nao existe, codigo vencido, codigo errado e
   tentativas esgotadas: quem esta testando nao aprende quem esta cadastrado. */
const CODIGO_RECUSADO = 'Código incorreto ou expirado.'

router.post('/codigo', async (req, res) => {
  const identificador = texto(req.body?.identificador)
  const codigo = soDigitos(req.body?.codigo)

  if (codigo.length !== 6) return res.status(400).json({ erro: 'O código tem 6 dígitos.' })

  /* cada codigo morre em 5 palpites; o freio por endereco pega quem
     tenta muitos codigos (de muitas contas) seguidos */
  const ip = ipDe(req)
  const ipChave = ip ? `codigo-ip:${ip}` : null

  try {
    if (await estourou([{ chave: ipChave, maximo: PALPITES_POR_IP, minutos: JANELA }])) {
      return res.status(429).json({ erro: MUITAS })
    }
    const pessoa = await query(
      `SELECT id FROM usuario
        WHERE ativo AND (lower(email) = lower($1) OR cpf = $2) LIMIT 1`,
      [identificador, cpfDe(identificador)],
    )
    if (!pessoa.rows[0]) {
      await anotar(ipChave)
      return res.status(400).json({ erro: CODIGO_RECUSADO })
    }

    const { rows } = await query(
      `SELECT id, codigo_hash FROM senha_codigo
        WHERE usuario_id = $1 AND usado_em IS NULL AND expira_em > now()
        ORDER BY criado_em DESC LIMIT 1`,
      [pessoa.rows[0].id],
    )
    const guardado = rows[0]
    if (!guardado) {
      await anotar(ipChave)
      return res.status(400).json({ erro: CODIGO_RECUSADO })
    }
    /* O palpite e contado ANTES de conferir, numa conta so no banco. Ler o
       contador e somar depois deixava varios palpites simultaneos passarem
       todos pelo mesmo "ainda tem tentativa". */
    const palpite = await query(
      `UPDATE senha_codigo SET tentativas = tentativas + 1
        WHERE id = $1 AND usado_em IS NULL AND tentativas < $2
        RETURNING id`,
      [guardado.id, TENTATIVAS_MAXIMAS],
    )
    if (!palpite.rows[0]) {
      await query('UPDATE senha_codigo SET usado_em = now() WHERE id = $1', [guardado.id])
      await anotar(ipChave)
      return res.status(400).json({ erro: CODIGO_RECUSADO })
    }

    const confere = await bcrypt.compare(codigo, guardado.codigo_hash)
    if (!confere) {
      await anotar(ipChave)
      return res.status(400).json({ erro: CODIGO_RECUSADO })
    }

    /* permissao curta para o ultimo passo: 10 minutos, e so serve para
       redefinir a senha (o `uso` no token impede reaproveitar em /me) */
    const permissao = jwt.sign(
      { sub: pessoa.rows[0].id, uso: 'redefinir', cod: guardado.id },
      SEGREDO,
      { expiresIn: '10m', algorithm: 'HS256' },
    )
    return res.json({ ok: true, permissao })
  } catch (erro) {
    if (erro.code === '42P01') {
      return res.status(503).json({
        erro: 'O banco ainda não tem a tabela de códigos. Rode o SQL de db/atualizacao.sql.txt.',
      })
    }
    logger.error('auth/codigo', erro.message)
    return res.status(500).json({ erro: 'Não foi possível conferir o código agora.' })
  }
})

router.post('/redefinir', async (req, res) => {
  const permissao = texto(req.body?.permissao)
  const nova = String(req.body?.nova ?? '')

  /* a regra da senha (src/domain/senha.js): o erro ja diz o que falta */
  const validacao = validarForcaSenha(nova)
  if (!validacao.valido) {
    return res.status(400).json({ erro: validacao.erros.join(' '), detalhes: validacao.erros })
  }

  try {
    const dono = jwt.verify(permissao, SEGREDO, { algorithms: ['HS256'] })
    if (dono.uso !== 'redefinir') {
      return res.status(401).json({ erro: 'Permissão inválida. Recomece a recuperação.' })
    }

    /* gasta o codigo numa conta so: dois pedidos juntos nao passam os dois,
       e a permissao so vale para a pessoa do proprio codigo */
    const codigo = await query(
      `UPDATE senha_codigo SET usado_em = now()
        WHERE id = $1 AND usuario_id = $2 AND usado_em IS NULL
        RETURNING id`,
      [dono.cod, dono.sub],
    )
    if (!codigo.rows[0]) {
      return res.status(400).json({ erro: 'Este código já foi usado. Peça um novo.' })
    }

    const hash = await bcrypt.hash(nova, 12)
    await query(
      'UPDATE usuario SET senha_hash = $1, senha_temporaria = false WHERE id = $2',
      [hash, dono.sub],
    )
    await registrarAtividade(dono.sub, {
      acao: 'senha.redefinida',
      categoria: 'conta',
      entidade: ['usuario', dono.sub],
      descricao: 'Senha redefinida pelo código do e-mail',
    })
    /* acabou de provar que le o e-mail da conta: nao pede outro codigo ao entrar */
    lembrarAparelho(req, res, dono.sub)

    return res.json({ ok: true })
  } catch (erro) {
    if (erro.name === 'JsonWebTokenError' || erro.name === 'TokenExpiredError') {
      return res.status(401).json({ erro: 'O tempo acabou. Recomece a recuperação.' })
    }
    if (erro.message?.includes('protegido')) {
      return res.status(409).json({
        erro: 'Este usuário está protegido no banco e não pode trocar a senha pela tela.',
      })
    }
    logger.error('auth/redefinir', erro.message)
    return res.status(500).json({ erro: 'Não foi possível gravar a senha nova.' })
  }
})

/* ============================================================
   OUTLOOK

   Dois usos do mesmo fluxo:

     entrar   — sem estar logado, no lugar de CPF/e-mail + senha
     vincular — ja logado, em Configuracoes, para passar a poder
                entrar pelo botao (e para o sistema puxar a foto)

   O vinculo casa pelo E-MAIL: a conta Microsoft precisa ser a mesma
   que esta no cadastro. E por isso que o e-mail do usuario nao pode
   mais ser trocado pela propria tela.
   ============================================================ */

router.get('/outlook/config', (_req, res) => {
  res.json({ configurado: temOutlook() })
})

router.post('/outlook/inicio', (req, res) => {
  if (!temOutlook()) {
    return res.status(503).json({
      erro: 'O login com Outlook ainda não foi configurado no servidor (OUTLOOK_CLIENT_ID).',
    })
  }
  const redirecionar = texto(req.body?.redirecionar)
  if (!redirecionar) return res.status(400).json({ erro: 'Endereço de retorno não informado.' })

  const estado = crypto.randomBytes(16).toString('base64url')
  return res.json({ url: urlDeEntrada({ redirecionar, estado }), estado })
})

/** Entra no sistema com a conta Microsoft ja vinculada. */
router.post('/outlook/entrar', async (req, res) => {
  if (!temOutlook()) {
    return res.status(503).json({ erro: 'O login com Outlook ainda não foi configurado.' })
  }

  try {
    const perfil = await perfilDoCodigo(texto(req.body?.codigo), texto(req.body?.redirecionar))
    if (!perfil.email) {
      return res.status(400).json({ erro: 'A conta Microsoft não tem e-mail.' })
    }

    const { rows } = await buscarUsuario(
      'lower(u.email) = $1 OR lower(u.outlook_email) = $1',
      [perfil.email],
    )
    const linha = rows[0]
    if (!linha) {
      return res.status(404).json({
        erro: `Nenhum cadastro com o e-mail ${perfil.email}. Entre com CPF e senha e vincule o Outlook em Configurações.`,
      })
    }
    if (linha.ativo === false) {
      return res.status(403).json({ erro: 'Este acesso está desativado. Fale com o administrador.' })
    }
    if (!linha.outlook) {
      return res.status(403).json({
        erro: 'Esta conta ainda não foi vinculada ao Outlook. Entre com a senha e vincule em Configurações.',
      })
    }

    /* O vinculo e com a CONTA Microsoft (o id dela), e nao com o texto do
       e-mail: o campo de e-mail do diretorio pode ser preenchido com
       qualquer coisa, e outra conta com o mesmo texto entraria no lugar. */
    if (linha.outlook_id && perfil.id && String(linha.outlook_id) !== String(perfil.id)) {
      logger.error('auth/outlook-entrar', `conta Microsoft diferente da vinculada (usuario ${linha.id})`)
      return res.status(403).json({ erro: 'Esta conta Microsoft não é a que foi vinculada a este cadastro.' })
    }
    if (!linha.outlook_id && perfil.id) {
      await query('UPDATE usuario SET outlook_id = $1 WHERE id = $2 AND outlook_id IS NULL', [perfil.id, linha.id]).catch(
        (erro) => logger.error('auth/outlook-entrar', erro.message),
      )
    }

    // a foto do Outlook e a mais atual; se a conta tiver uma, ela entra
    if (perfil.foto) {
      await query('UPDATE usuario SET foto = $1 WHERE id = $2', [perfil.foto, linha.id])
      linha.foto = perfil.foto
    }

    const sessao = await abrirSessao(linha, res)
    /* entrou pelo Outlook e a senha do site ainda e a padrao: o Teams pede
       para trocar (no maximo uma vez por dia) */
    await avisarSenhaPadrao({ usuarioIds: [linha.id] })
    return res.json(sessao)
  } catch (erro) {
    /* o texto cru da Microsoft (com identificadores internos) fica no log */
    logger.error('auth/outlook-entrar', erro.message)
    return res.status(400).json({ erro: 'Não foi possível entrar com o Outlook. Tente de novo.' })
  }
})

/**
 * Vincula a conta Microsoft ao usuario logado.
 *
 * Depois de vincular, `senha_temporaria` volta a true de proposito: a
 * tela passa a cobrar que a senha do site vire a mesma do Outlook,
 * como pedido — assim ninguem fica com duas senhas para lembrar.
 */
router.post('/outlook/vincular', async (req, res) => {
  const token = tokenDo(req)
  if (!token) return res.status(401).json({ erro: 'Sessão não informada.', sessao: false })
  if (!temOutlook()) {
    return res.status(503).json({ erro: 'O login com Outlook ainda não foi configurado.' })
  }

  try {
    const dono = await donoDoToken(token)
    if (!dono) return res.status(401).json({ erro: 'Sessão expirada. Entre de novo.', sessao: false })
    const { sub } = dono
    const perfil = await perfilDoCodigo(texto(req.body?.codigo), texto(req.body?.redirecionar))

    const meu = await query('SELECT email FROM usuario WHERE id = $1', [sub])
    if (!meu.rows[0]) return res.status(401).json({ erro: 'Sessão inválida.', sessao: false })

    /* a conta Microsoft tem que ser a mesma do cadastro: senao alguem
       vincularia a conta pessoal e entraria como outra pessoa */
    if (perfil.email !== String(meu.rows[0].email).toLowerCase()) {
      return res.status(409).json({
        erro: `Esta conta Microsoft é ${perfil.email}, e o seu cadastro é ${meu.rows[0].email}. Entre com a conta da empresa.`,
      })
    }

    const jaUsada = await query(
      'SELECT id FROM usuario WHERE lower(outlook_email) = $1 AND id <> $2',
      [perfil.email, sub],
    )
    if (jaUsada.rows[0]) {
      return res.status(409).json({ erro: 'Esta conta Microsoft já está vinculada a outro usuário.' })
    }

    await query(
      `UPDATE usuario
          SET outlook = true, outlook_email = $1, outlook_id = $2, outlook_em = now(),
              foto = coalesce($3, foto), senha_temporaria = true
        WHERE id = $4`,
      [perfil.email, perfil.id ?? null, perfil.foto, sub],
    )
    await registrarAtividade(sub, {
      acao: 'outlook.vinculado',
      categoria: 'conta',
      entidade: ['usuario', sub],
      descricao: 'Conta Microsoft (Outlook) vinculada',
      detalhes: { conta: perfil.email },
    })

    const { rows } = await buscarUsuario('u.id = $1', [sub])
    return res.json({
      user: paraUsuario(rows[0]),
      recado:
        'Outlook vinculado. Agora troque a senha do site para a mesma do Outlook — assim você não confunde as duas.',
    })
  } catch (erro) {
    if (erro.name === 'JsonWebTokenError' || erro.name === 'TokenExpiredError') {
      return res.status(401).json({ erro: 'Sessão expirada. Entre de novo.', sessao: false })
    }
    if (erro.message?.includes('protegido')) {
      return res.status(409).json({
        erro: 'Este usuário está protegido no banco. Vincule pelo SQL, com SET LOCAL app.desbloqueio.',
      })
    }
    logger.error('auth/outlook-vincular', erro.message)
    return res.status(400).json({ erro: 'Não foi possível vincular o Outlook. Tente de novo.' })
  }
})

export default router
