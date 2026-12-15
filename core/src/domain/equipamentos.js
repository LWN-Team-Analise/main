/* ============================================================
   NOTEBOOKS E PCS (atualizacao 59) — o mapeamento dos equipamentos de
   informatica: o que a empresa tem, com quem esta e em que estado.
   Sem React e sem imports: a tela e a API (server/routes/equipamentos.js)
   conferem as mesmas listas e os mesmos limites.
   ============================================================ */

/* do mouse ao roteador (atualizacao 65): o que fica num posto da planta
   do escritorio. O banco confere a mesma lista (equipamento_ti_tipo_ok) */
export const TIPOS_EQUIPAMENTO = [
  { id: 'notebook', rotulo: 'Notebook' },
  { id: 'desktop', rotulo: 'PC (desktop)' },
  { id: 'monitor', rotulo: 'Monitor' },
  { id: 'mouse', rotulo: 'Mouse' },
  { id: 'teclado', rotulo: 'Teclado' },
  { id: 'kit', rotulo: 'Kit' },
  { id: 'headset', rotulo: 'Headset' },
  { id: 'webcam', rotulo: 'Webcam' },
  { id: 'dock', rotulo: 'Dock / hub' },
  { id: 'roteador', rotulo: 'Roteador / rede' },
  { id: 'impressora', rotulo: 'Impressora' },
  { id: 'telefone', rotulo: 'Telefone' },
  { id: 'outro', rotulo: 'Outro' },
]

/* a CONFIGURACAO (processador, memoria, armazenamento, sistema) so existe
   no computador: monitor, mouse, teclado... nao pedem nada disso, e o
   cadastro esconde esses campos */
export const CAMPOS_CONFIGURACAO = ['processador', 'memoria', 'armazenamento', 'sistema']
export const TIPOS_COM_CONFIGURACAO = ['notebook', 'desktop']
export const temConfiguracao = (tipo) => TIPOS_COM_CONFIGURACAO.includes(tipo)

/* o KIT (atualizacao 76): varias coisas que vem juntas e contam como um
   item so. O que vem nele e opcional (`kitItens`: "mouse e teclado"), e a
   marca tambem */
export const ehKit = (tipo) => tipo === 'kit'

/** O tipo como se le na tela: "Monitor", "Kit" ou "Kit (mouse e teclado)". */
export function tipoDoEquipamento(e) {
  const itens = ehKit(e?.tipo) ? String(e?.kitItens ?? '').trim() : ''
  return itens ? `${rotuloDoTipo(e.tipo)} (${itens})` : rotuloDoTipo(e?.tipo)
}

/* os tipos de antes da 65: o filtro da lista mostra sempre estes; os
   outros so quando ha algum cadastrado */
export const TIPOS_DE_SEMPRE = ['notebook', 'desktop', 'monitor', 'outro']

/** "Dell Latitude 5440" — a marca e o modelo (o modelo saiu do cadastro, mas o antigo fica); '' sem nenhum. */
export const marcaDoEquipamento = (e) =>
  [e?.marca, e?.modelo]
    .map((x) => String(x ?? '').trim())
    .filter(Boolean)
    .join(' ')

/** "Dell Latitude 5440", ou o tipo quando nao ha marca nem modelo. */
export const nomeDoEquipamento = (e) => marcaDoEquipamento(e) || tipoDoEquipamento(e)

/* A TAG ("LWN-NOT-0142") e a coluna `patrimonio`: so o nome mudou na tela */
const tagDe = (e) => String(e?.patrimonio ?? '').trim()

/** O titulo do item nas listas: a TAG; sem ela, a marca (ou o tipo). */
export const tituloDoEquipamento = (e) => tagDe(e) || nomeDoEquipamento(e)

/** A linha de baixo do titulo: a marca quando o titulo e a TAG; "Sem TAG" quando nao ha. */
export const detalheDoEquipamento = (e) => (tagDe(e) ? marcaDoEquipamento(e) : 'Sem TAG')

/**
 * Com quem esta: alguem da equipe (responsavelId) ou, para quem nao tem
 * cadastro no sistema, o nome escrito a mao (atualizacao 66). '' = ninguem.
 */
export const quemUsaOEquipamento = (e) => String(e?.responsavelNome ?? '').trim() || String(e?.quemUsa ?? '').trim()

/**
 * O setor de quem usa: o da pessoa da equipe (`setorDaPessoa(id)`, que a
 * tela tira da equipe) ou o escrito a mao.
 */
export const setorDeQuemUsa = (e, setorDaPessoa) =>
  e?.responsavelId ? String(setorDaPessoa?.(e.responsavelId) ?? '').trim() : String(e?.quemUsaSetor ?? '').trim()

export const SITUACOES_EQUIPAMENTO = [
  { id: 'em_uso', rotulo: 'Em uso' },
  { id: 'disponivel', rotulo: 'Disponível' },
  { id: 'manutencao', rotulo: 'Em manutenção' },
  { id: 'baixado', rotulo: 'Baixado' },
]

/*
 * A SITUACAO E AUTOMATICA. Em uso e disponivel ninguem escolhe: com
 * alguem, o item esta em uso; sem ninguem, disponivel. "Com alguem" e
 * a pessoa da equipe (responsavelId), o nome escrito de quem nao tem
 * cadastro (quemUsa) ou quem senta no posto da planta onde o item esta
 * — o item num posto sem pessoa continua disponivel, menos no
 * equipamento independente (ligado, sem ninguem), onde fica em uso. So manutencao e
 * baixado sao escolhidos a mao, e ai ficam ate alguem tirar.
 */
export const SITUACOES_A_MAO = ['manutencao', 'baixado']
export const SITUACAO_AUTOMATICA = 'automatica'
export const situacaoEAutomatica = (situacao) => !SITUACOES_A_MAO.includes(situacao)

/** O item esta com alguem? `postoTemPessoa`: alguem senta no posto onde ele esta. */
export const estaComAlguem = (e, postoTemPessoa = false) =>
  Boolean(e?.responsavelId) || Boolean(String(e?.quemUsa ?? '').trim()) || Boolean(postoTemPessoa)

/** A situacao certa: manutencao e baixado ficam; o resto e em uso com alguem e disponivel sem ninguem. */
export const situacaoDoEquipamento = (e, postoTemPessoa = false) =>
  SITUACOES_A_MAO.includes(e?.situacao) ? e.situacao : estaComAlguem(e, postoTemPessoa) ? 'em_uso' : 'disponivel'

/* os campos de texto e o tamanho de cada um (o banco confere igual) */
export const CAMPOS_EQUIPAMENTO = {
  marca: 60,
  modelo: 80,
  patrimonio: 40,
  numeroSerie: 80,
  processador: 80,
  memoria: 40,
  armazenamento: 60,
  sistema: 60,
  local: 80,
  observacao: 500,
  /* quem esta usando: o nome e o setor escritos a mao (atualizacao 66) */
  quemUsa: 80,
  quemUsaSetor: 60,
  /* o que vem no kit (atualizacao 76) */
  kitItens: 120,
}

export const rotuloDoTipo = (id) => TIPOS_EQUIPAMENTO.find((t) => t.id === id)?.rotulo ?? id
export const rotuloDaSituacao = (id) => SITUACOES_EQUIPAMENTO.find((s) => s.id === id)?.rotulo ?? id
