import express, { Router } from 'express'
import { query } from '../db.js'
import { cargoPode, exige, exigeSessao, meuCargo } from '../sessao.js'
import { registrarAtividade } from '../atividade.js'
import { cifrar, decifrar } from '../cifra.js'
import { logger } from '../logger.js'
import { Recusa, hojeNoBrasil, idDaRota, lerData, lerId, lerOpcao, lerTexto, rota } from '../rota.js'
import { apagarDoLink, baixarDoLink, bytesDoDataUrl, guardarArquivo, nomeLimpo, sharepointConfigurado } from '../sharepoint.js'
import {
  ARQUIVOS_LICENCA,
  LIMITE_ARQUIVO_LICENCA,
  PERIODICIDADES,
  TIPOS_LICENCA,
  enderecoValido,
  extensaoDe,
} from '../../src/domain/licencas.js'

/* ============================================================
   /api/licencas — Tecnologia e Segurança > Licenças (atualizacao 93)

     GET    /               { hoje, licencas, pode } (`ver_exc_licencas`);
                            a senha nunca vem aqui, so se existe (`temSenha`)
     POST   /               cria (`licencas_editar`)
     PATCH  /:id            muda; `senha` so quando vem: '' apaga
     DELETE /:id
     POST   /:id/senha      { senha }: mostra a senha (`licencas_senhas`) e
                            anota no historico quem viu. E POST para a
                            resposta nao ser guardada em lugar nenhum
     PUT    /:id/arquivo    o arquivo cru, com o nome em X-Nome-Arquivo
     GET    /:id/arquivo    abre (PDF e imagem) ou baixa
     DELETE /:id/arquivo
   ============================================================ */

const router = Router()
const VER = 'ver_exc_licencas'
const EDITAR = 'licencas_editar'
const SENHAS = 'licencas_senhas'
const PASTA = 'Licenças'
const USO = 'licenca'

const COLUNAS = `l.id, l.nome, l.tipo, l.fornecedor, l.numero, l.url, l.login, l.senha_cifrada IS NOT NULL AS tem_senha,
  l.responsavel_id, r.name AS responsavel, l.inicio, l.vencimento, l.valor_centavos, l.periodicidade, l.quantidade,
  l.observacao, l.arquivo_nome, l.arquivo_tamanho, l.atualizado_em`

const paraLicenca = (l) => ({
  id: String(l.id),
  nome: l.nome,
  tipo: l.tipo,
  fornecedor: l.fornecedor ?? '',
  numero: l.numero ?? '',
  url: l.url ?? '',
  login: l.login ?? '',
  temSenha: l.tem_senha,
  responsavelId: l.responsavel_id ? String(l.responsavel_id) : '',
  responsavel: l.responsavel ?? null,
  inicio: l.inicio ?? '',
  vencimento: l.vencimento ?? '',
  valorCentavos: l.valor_centavos,
  periodicidade: l.periodicidade ?? '',
  quantidade: l.quantidade,
  observacao: l.observacao ?? '',
  arquivo: l.arquivo_nome ? { nome: l.arquivo_nome, tamanho: Number(l.arquivo_tamanho) } : null,
})

async function lerUma(id) {
  const { rows } = await query(
    `SELECT ${COLUNAS} FROM licenca l LEFT JOIN usuario r ON r.id = l.responsavel_id WHERE l.id = $1`,
    [id],
  )
  if (!rows[0]) throw new Recusa(404, 'Esta licença não existe mais.')
  return paraLicenca(rows[0])
}

const lerInteiro = (valor, rotulo, maximo) => {
  if (valor === null || valor === undefined || valor === '') return null
  const n = Number(valor)
  if (!Number.isInteger(n) || n < 0 || n > maximo) throw new Recusa(400, `Confira o campo ${rotulo}.`)
  return n
}

/** O corpo conferido, { coluna: valor }. */
function lerCampos(corpo = {}) {
  const url = lerTexto(corpo.url, 'Endereço', 1000)
  if (url && !enderecoValido(url)) throw new Recusa(400, 'O endereço precisa começar com https:// ou http://.')
  const campos = {
    nome: lerTexto(corpo.nome, 'Nome', 150, { obrigatorio: true }),
    tipo: lerOpcao(corpo.tipo, TIPOS_LICENCA, 'Tipo'),
    fornecedor: lerTexto(corpo.fornecedor, 'Fornecedor', 150),
    numero: lerTexto(corpo.numero, 'Número ou chave', 300),
    url,
    login: lerTexto(corpo.login, 'Login', 200),
    responsavel_id: lerId(corpo.responsavelId),
    inicio: lerData(corpo.inicio, 'início'),
    vencimento: lerData(corpo.vencimento, 'vencimento'),
    valor_centavos: lerInteiro(corpo.valorCentavos, 'Valor', 100_000_000_000),
    periodicidade: corpo.periodicidade ? lerOpcao(corpo.periodicidade, PERIODICIDADES, 'Pagamento') : null,
    quantidade: lerInteiro(corpo.quantidade, 'Quantidade', 1_000_000),
    observacao: lerTexto(corpo.observacao, 'Observações', 2000),
  }
  if (campos.inicio && campos.vencimento && campos.vencimento < campos.inicio) {
    throw new Recusa(400, 'O vencimento não pode ser antes do início.')
  }
  if (corpo.senha !== undefined) {
    const senha = String(corpo.senha ?? '')
    if (senha.length > 500) throw new Recusa(400, 'Senha: até 500 caracteres.')
    campos.senha_cifrada = senha ? cifrar(senha, USO) : null
  }
  return campos
}

const anotar = (req, acao, descricao, licenca) =>
  registrarAtividade(req, {
    acao: `licenca.${acao}`,
    categoria: 'licencas',
    entidade: ['licenca', licenca.id],
    descricao,
    detalhes: { licenca: licenca.nome },
  })

router.get(
  '/',
  exigeSessao,
  exige(VER),
  rota('licencas/ler', async (req, res) => {
    const [{ rows }, meu] = await Promise.all([
      query(`SELECT ${COLUNAS} FROM licenca l LEFT JOIN usuario r ON r.id = l.responsavel_id
              ORDER BY l.vencimento NULLS LAST, lower(l.nome)`),
      meuCargo(req.dono.sub),
    ])
    return res.json({
      hoje: hojeNoBrasil(),
      licencas: rows.map(paraLicenca),
      pode: { editar: cargoPode(meu, EDITAR), senhas: cargoPode(meu, SENHAS) },
    })
  }),
)

router.post(
  '/',
  exigeSessao,
  exige(EDITAR),
  rota('licencas/criar', async (req, res) => {
    const campos = { ...lerCampos(req.body), criado_por: req.dono.sub }
    const nomes = Object.keys(campos)
    const { rows } = await query(
      `INSERT INTO licenca (${nomes.join(', ')}) VALUES (${nomes.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
      Object.values(campos),
    )
    const licenca = await lerUma(rows[0].id)
    await anotar(req, 'criada', 'Licença cadastrada', licenca)
    return res.status(201).json({ licenca })
  }),
)

router.patch(
  '/:id',
  exigeSessao,
  exige(EDITAR),
  rota('licencas/mudar', async (req, res) => {
    const id = idDaRota(req)
    const campos = lerCampos(req.body)
    const nomes = Object.keys(campos)
    await query(
      `UPDATE licenca SET ${nomes.map((n, i) => `${n} = $${i + 2}`).join(', ')}, atualizado_em = now() WHERE id = $1`,
      [id, ...Object.values(campos)],
    )
    const licenca = await lerUma(id)
    await anotar(req, 'editada', 'Licença editada', licenca)
    return res.json({ licenca })
  }),
)

/** O arquivo antigo vai para a lixeira do SharePoint; erro so vai ao log. */
const tirarDoSharePoint = (url) =>
  url && apagarDoLink(url).catch((erro) => logger.warn('licencas/arquivo', `nao saiu do SharePoint: ${erro.message}`))

router.delete(
  '/:id',
  exigeSessao,
  exige(EDITAR),
  rota('licencas/excluir', async (req, res) => {
    const { rows } = await query('DELETE FROM licenca WHERE id = $1 RETURNING id, nome, arquivo_url', [idDaRota(req)])
    if (!rows[0]) throw new Recusa(404, 'Esta licença não existe mais.')
    await tirarDoSharePoint(rows[0].arquivo_url)
    await anotar(req, 'excluida', 'Licença excluída', rows[0])
    return res.status(204).end()
  }),
)

router.post(
  '/:id/senha',
  exigeSessao,
  exige(VER),
  exige(SENHAS),
  rota('licencas/senha', async (req, res) => {
    const { rows } = await query('SELECT id, nome, senha_cifrada FROM licenca WHERE id = $1', [idDaRota(req)])
    if (!rows[0]?.senha_cifrada) throw new Recusa(404, 'Esta licença não tem senha guardada.')
    const senha = decifrar(rows[0].senha_cifrada, USO)
    if (senha === null) {
      throw new Recusa(409, 'Esta senha foi guardada com a chave antiga do servidor e não abre mais. Edite a licença e salve a senha de novo.')
    }
    await anotar(req, 'senha_vista', 'Senha de licença visualizada', rows[0])
    res.set('Cache-Control', 'no-store')
    return res.json({ senha })
  }),
)

router.put(
  '/:id/arquivo',
  exigeSessao,
  exige(EDITAR),
  express.raw({ type: () => true, limit: LIMITE_ARQUIVO_LICENCA }),
  rota('licencas/arquivo-enviar', async (req, res) => {
    const id = idDaRota(req)
    await lerUma(id)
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
        url = (await guardarArquivo([PASTA], nome, bytes, tipo)).webUrl
      } catch (erro) {
        logger.error('licencas/sharepoint', erro.message)
        throw new Recusa(502, 'Não foi possível guardar o arquivo no SharePoint agora. Tente de novo.')
      }
    } else {
      conteudo = `data:${tipo.split(';')[0]};base64,${bytes.toString('base64')}`
    }
    const { rows: antes } = await query('SELECT arquivo_url FROM licenca WHERE id = $1', [id])
    await query(
      `UPDATE licenca SET arquivo_nome = $2, arquivo_tipo = $3, arquivo_tamanho = $4, arquivo_url = $5,
              arquivo_conteudo = $6, atualizado_em = now() WHERE id = $1`,
      [id, nome, tipo, bytes.length, url, conteudo],
    )
    if (antes[0]?.arquivo_url !== url) await tirarDoSharePoint(antes[0]?.arquivo_url)
    const licenca = await lerUma(id)
    await anotar(req, 'arquivo', 'Arquivo de licença enviado', licenca)
    return res.json({ licenca })
  }),
)

router.get(
  '/:id/arquivo',
  exigeSessao,
  exige(VER),
  rota('licencas/arquivo', async (req, res) => {
    const { rows } = await query('SELECT arquivo_nome, arquivo_tipo, arquivo_url, arquivo_conteudo FROM licenca WHERE id = $1', [
      idDaRota(req),
    ])
    const l = rows[0]
    if (!l?.arquivo_nome) throw new Recusa(404, 'Esta licença não tem arquivo.')
    const bytes = l.arquivo_url ? (await baixarDoLink(l.arquivo_url))?.bytes : bytesDoDataUrl(l.arquivo_conteudo)?.bytes
    if (!bytes) throw new Recusa(404, 'O arquivo não está mais no SharePoint. Envie de novo.')
    const abre = /^(application\/pdf|image\/)/.test(l.arquivo_tipo)
    res.set('Content-Type', l.arquivo_tipo)
    res.set('Content-Disposition', `${abre ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(l.arquivo_nome)}`)
    res.set('Cache-Control', 'private, no-store')
    res.set('X-Content-Type-Options', 'nosniff')
    return res.send(bytes)
  }),
)

router.delete(
  '/:id/arquivo',
  exigeSessao,
  exige(EDITAR),
  rota('licencas/arquivo-excluir', async (req, res) => {
    const id = idDaRota(req)
    const { rows } = await query('SELECT arquivo_url FROM licenca WHERE id = $1', [id])
    await query(
      `UPDATE licenca SET arquivo_nome = NULL, arquivo_tipo = NULL, arquivo_tamanho = NULL, arquivo_url = NULL,
              arquivo_conteudo = NULL, atualizado_em = now() WHERE id = $1`,
      [id],
    )
    await tirarDoSharePoint(rows[0]?.arquivo_url)
    const licenca = await lerUma(id)
    await anotar(req, 'arquivo_excluido', 'Arquivo de licença excluído', licenca)
    return res.json({ licenca })
  }),
)

export default router
