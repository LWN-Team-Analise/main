/* ============================================================
   MOVIMENTACOES DO INVENTARIO (atualizacao 89) — o historico de cada
   item, como se le na tela. Sem React e sem o '@': a API
   (server/historicoDoInventario.js) e as telas usam as mesmas contas.

   Cada evento vem da API assim:

     { id, equipamentoId, em, por: { id, nome } | null,
       acao: 'cadastrado' | 'alterado' | 'excluido',
       origem: 'cadastro' | 'planta' | 'manutencao' | 'automatica' | null,
       nota, antes, depois, item: { tipo, marca, modelo, patrimonio, kitItens },
       excluido?,                   o item nao existe mais
       antigo?, descricao?, detalhes?   do Historico geral, de antes da 89 }

   `antes` e `depois` tem so os campos que mudaram, com os nomes do banco
   (responsavel_id, planta_lugar...). Campo ausente = nao mudou; presente
   com null = estava (ou ficou) vazio.
   ============================================================ */
import { marcaDoEquipamento, rotuloDaSituacao, rotuloDoTipo, tipoDoEquipamento } from './equipamentos.js'

const texto = (v) => String(v ?? '').trim()
const tem = (lado, campo) => Boolean(lado) && Object.prototype.hasOwnProperty.call(lado, campo)
const dataBR = (iso) => {
  const [ano, mes, dia] = texto(iso).slice(0, 10).split('-')
  return dia ? `${dia}/${mes}/${ano}` : texto(iso)
}

/* de onde a mudanca veio */
const ORIGENS = { cadastro: 'Cadastro', planta: 'Planta', manutencao: 'Manutenção', automatica: 'Automático' }
export const rotuloDaOrigem = (origem) => ORIGENS[origem] ?? ''

/** "Notebook Dell · LWN-NOT-0142": o item do evento, como as listas mostram. */
export function nomeDoItem(item) {
  if (!item) return 'Item'
  const nome = [tipoDoEquipamento(item), marcaDoEquipamento(item)].filter(Boolean).join(' ')
  const tag = texto(item.patrimonio)
  return [nome || 'Item', tag].filter(Boolean).join(' · ')
}

/**
 * Com quem o item estava (ou ficou), de um lado do evento: o responsavel
 * (o nome de quando mudou) ou o nome escrito de quem nao tem cadastro.
 * null = ninguem.
 */
export function pessoaDoLado(lado) {
  if (!lado) return null
  if (lado.responsavel_id != null) return texto(lado.responsavel_nome) || 'Alguém que saiu do site'
  const nome = texto(lado.quem_usa)
  if (!nome) return null
  return texto(lado.quem_usa_setor) ? `${nome} (${texto(lado.quem_usa_setor)})` : nome
}

/** O lugar na planta de um lado do evento ("Principal · Assento de Fulana"); null = fora da planta. */
export function lugarDoLado(lado) {
  if (!lado) return null
  return texto(lado.planta_lugar) || (lado.planta_sala_id != null ? 'Um lugar da planta' : null)
}

const mudouPessoa = (e) => ['responsavel_id', 'quem_usa'].some((c) => tem(e.antes, c) || tem(e.depois, c))
const mudouLugar = (e) => ['planta_sala_id', 'planta_posto'].some((c) => tem(e.antes, c) || tem(e.depois, c))
const mudou = (e, campo) => tem(e.antes, campo) || tem(e.depois, campo)

/* os outros campos do cadastro, na ordem do pop-up do item */
const CAMPOS = [
  ['tipo', 'Tipo', rotuloDoTipo],
  ['patrimonio', 'TAG'],
  ['marca', 'Marca'],
  ['modelo', 'Modelo'],
  ['numero_serie', 'Número de série'],
  ['kit_itens', 'O que vem no kit'],
  ['processador', 'Processador'],
  ['memoria', 'Memória'],
  ['armazenamento', 'Armazenamento'],
  ['sistema', 'Sistema'],
  ['local', 'Local'],
  ['aquisicao', 'Data da compra', dataBR],
  ['garantia_ate', 'Garantia até', dataBR],
  ['observacao', 'Observação'],
]

/* os campos do Historico geral (antes da 89) que viram linha */
const DETALHES_ANTIGOS = [
  ['quem_usa', 'Com quem está', 'para'],
  ['veio_de', 'Na planta', 'de'],
  ['posto', 'Na planta', 'para'],
  ['saiu', 'Trocado com', 'para'],
]

/**
 * As linhas do evento: [{ chave, rotulo, de, para }]. No cadastrado so
 * `para` (como ele entrou); no excluido so `de` (como ele estava).
 */
export function linhasDoEvento(e) {
  if (e.antigo) {
    const linhas = []
    for (const [campo, rotulo, lado] of DETALHES_ANTIGOS) {
      const valor = texto(e.detalhes?.[campo])
      if (!valor) continue
      const junto = linhas.find((l) => l.rotulo === rotulo)
      if (junto) junto[lado] = valor
      else linhas.push({ chave: campo, rotulo, de: lado === 'de' ? valor : null, para: lado === 'para' ? valor : null })
    }
    return linhas
  }
  const so = e.acao === 'cadastrado' ? 'para' : e.acao === 'excluido' ? 'de' : null
  const linha = (chave, rotulo, de, para, vazio) => ({
    chave,
    rotulo,
    de: so === 'para' ? null : de ?? vazio,
    para: so === 'de' ? null : para ?? vazio,
  })
  const linhas = []
  if (mudouPessoa(e)) linhas.push(linha('pessoa', 'Com quem está', pessoaDoLado(e.antes), pessoaDoLado(e.depois), 'Ninguém'))
  else if (mudou(e, 'quem_usa_setor')) {
    linhas.push(linha('setor', 'Setor de quem usa', texto(e.antes?.quem_usa_setor) || null, texto(e.depois?.quem_usa_setor) || null, 'Vazio'))
  }
  if (mudouLugar(e)) linhas.push(linha('lugar', 'Na planta', lugarDoLado(e.antes), lugarDoLado(e.depois), 'Fora da planta'))
  if (mudou(e, 'situacao')) {
    const de = e.antes?.situacao ? rotuloDaSituacao(e.antes.situacao) : null
    const para = e.depois?.situacao ? rotuloDaSituacao(e.depois.situacao) : null
    linhas.push(linha('situacao', 'Situação', de, para, '—'))
  }
  /* no cadastrado e no excluido, so o que diz onde o item esta: o nome dele ja esta no titulo */
  if (!so) {
    for (const [campo, rotulo, formato] of CAMPOS) {
      if (!mudou(e, campo)) continue
      const valor = (v) => (texto(v) ? (formato ? formato(v) : texto(v)) : null)
      linhas.push(linha(campo, rotulo, valor(e.antes?.[campo]), valor(e.depois?.[campo]), 'Vazio'))
    }
  } else if (mudou(e, 'local')) {
    linhas.push(linha('local', 'Local', texto(e.antes?.local) || null, texto(e.depois?.local) || null, 'Vazio'))
  }
  return linhas
}

/** O titulo do evento: "Enviado para manutenção", "Mudou de pessoa"... */
export function tituloDoEvento(e) {
  if (e.antigo) return texto(e.descricao) || 'Registro antigo'
  if (e.acao === 'cadastrado') return e.depois?.situacao === 'manutencao' ? 'Cadastrado em manutenção' : 'Cadastrado'
  if (e.acao === 'excluido') return 'Excluído do inventário'
  if (e.depois?.situacao === 'manutencao') return 'Enviado para manutenção'
  if (e.antes?.situacao === 'manutencao') return 'Voltou da manutenção'
  if (e.depois?.situacao === 'baixado') return 'Baixado'
  if (e.antes?.situacao === 'baixado') return 'Saiu dos baixados'
  if (mudouPessoa(e)) {
    const de = pessoaDoLado(e.antes)
    const para = pessoaDoLado(e.depois)
    if (!de && para) return `Passou a ficar com ${para}`
    if (de && !para) return `Saiu de ${de}`
    return 'Mudou de pessoa'
  }
  if (mudouLugar(e)) {
    const de = lugarDoLado(e.antes)
    const para = lugarDoLado(e.depois)
    if (!de && para) return 'Foi para a planta'
    if (de && !para) return 'Saiu da planta'
    return 'Mudou de lugar na planta'
  }
  if (mudou(e, 'situacao')) return 'Mudou de situação'
  return 'Cadastro editado'
}

/* os filtros da tela de Movimentacoes */
export const TIPOS_DE_MOVIMENTACAO = [
  { id: 'todas', rotulo: 'Tudo' },
  { id: 'pessoa', rotulo: 'Pessoas' },
  { id: 'lugar', rotulo: 'Planta' },
  { id: 'situacao', rotulo: 'Situação' },
  { id: 'manutencao', rotulo: 'Manutenção' },
  { id: 'cadastro', rotulo: 'Cadastro' },
]

/** De que tipos o evento e (os ids de TIPOS_DE_MOVIMENTACAO). */
export function tiposDoEvento(e) {
  const tipos = new Set()
  if (e.antigo) {
    if (texto(e.detalhes?.quem_usa)) tipos.add('pessoa')
    if (texto(e.detalhes?.posto) || texto(e.detalhes?.veio_de) || String(e.descricao ?? '').includes('planta')) tipos.add('lugar')
    if (e.acao !== 'alterado' || !tipos.size) tipos.add('cadastro')
    return tipos
  }
  if (e.acao !== 'alterado') tipos.add('cadastro')
  if (mudouPessoa(e)) tipos.add('pessoa')
  if (mudouLugar(e)) tipos.add('lugar')
  if (mudou(e, 'situacao')) tipos.add('situacao')
  if (e.origem === 'manutencao' || e.antes?.situacao === 'manutencao' || e.depois?.situacao === 'manutencao') tipos.add('manutencao')
  if (CAMPOS.some(([campo]) => mudou(e, campo))) tipos.add('cadastro')
  return tipos
}

const campos = (e) => new Set([...Object.keys(e.antes ?? {}), ...Object.keys(e.depois ?? {})])
const autor = (e) => (e.por?.id ? `#${e.por.id}` : texto(e.por?.nome))
const JUNTOS_MS = 15_000

/**
 * Junta os pedacos de um mesmo gesto: por o item no assento de alguem
 * grava o lugar, depois a pessoa e, por ultimo, a situacao automatica.
 * Na tela vira um evento so — do mesmo item, da mesma pessoa, com poucos
 * segundos entre eles e sem repetir campo. `eventos` e devolvido do mais
 * novo para o mais antigo, como chegou.
 */
export function juntarEventos(eventos) {
  const saida = []
  for (const e of [...(eventos ?? [])].reverse()) {
    const ultimo = saida[saida.length - 1]
    const pode =
      ultimo &&
      !ultimo.antigo &&
      !e.antigo &&
      ultimo.acao === 'alterado' &&
      e.acao === 'alterado' &&
      ultimo.equipamentoId === e.equipamentoId &&
      autor(ultimo) === autor(e) &&
      (ultimo.origem === e.origem || e.origem === 'automatica' || ultimo.origem === 'automatica') &&
      Math.abs(new Date(e.em) - new Date(ultimo.em)) <= JUNTOS_MS &&
      ![...campos(e)].some((c) => campos(ultimo).has(c))
    if (pode) {
      saida[saida.length - 1] = {
        ...ultimo,
        em: e.em,
        origem: ultimo.origem === 'automatica' ? e.origem : ultimo.origem,
        nota: ultimo.nota || e.nota,
        antes: { ...e.antes, ...ultimo.antes },
        depois: { ...ultimo.depois, ...e.depois },
        item: e.item ?? ultimo.item,
      }
    } else {
      saida.push(e)
    }
  }
  return saida.reverse()
}
