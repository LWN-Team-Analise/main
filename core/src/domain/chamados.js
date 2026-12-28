/* ============================================================
   CHAMADOS DE TI e DESENVOLVIMENTO (atualizacao 93)

   Chamado: qualquer pessoa abre em Seu espaço > Suporte de TI; quem tem
   `chamados_atender` atende em Tecnologia e Segurança > Chamados. O que
   vira mudanca no site segue para o quadro de Desenvolvimento.
   ============================================================ */

export const CATEGORIAS_CHAMADO = [
  { id: 'computador', rotulo: 'Computador ou notebook' },
  { id: 'internet', rotulo: 'Internet e rede' },
  { id: 'impressora', rotulo: 'Impressora' },
  { id: 'email', rotulo: 'E-mail e Teams' },
  { id: 'acesso', rotulo: 'Acesso ou senha' },
  { id: 'atmosfera', rotulo: 'Site Atmosfera' },
  { id: 'outro', rotulo: 'Outro assunto' },
]
export const CATEGORIA_POR_ID = Object.fromEntries(CATEGORIAS_CHAMADO.map((c) => [c.id, c]))

export const PRIORIDADES_TI = [
  { id: 'baixa', rotulo: 'Baixa', tom: 'cinza', ajuda: 'Dá para esperar' },
  { id: 'media', rotulo: 'Média', tom: 'azul', ajuda: 'Atrapalha, mas dá para trabalhar' },
  { id: 'alta', rotulo: 'Alta', tom: 'laranja', ajuda: 'Uma tarefa importante está parada' },
  { id: 'critica', rotulo: 'Crítica', tom: 'vermelho', ajuda: 'Ninguém consegue trabalhar' },
]
export const PRIORIDADE_TI_POR_ID = Object.fromEntries(PRIORIDADES_TI.map((p) => [p.id, p]))
export const pesoDaPrioridade = (id) => PRIORIDADES_TI.findIndex((p) => p.id === id)

export const SITUACOES_CHAMADO = [
  { id: 'aberto', rotulo: 'Aberto', tom: 'laranja' },
  { id: 'em_atendimento', rotulo: 'Em atendimento', tom: 'azul' },
  { id: 'aguardando', rotulo: 'Aguardando resposta', tom: 'laranja' },
  { id: 'resolvido', rotulo: 'Resolvido', tom: 'verde' },
  { id: 'cancelado', rotulo: 'Cancelado', tom: 'cinza' },
]
export const SITUACAO_CHAMADO_POR_ID = Object.fromEntries(SITUACOES_CHAMADO.map((s) => [s.id, s]))
export const CHAMADO_ENCERRADO = ['resolvido', 'cancelado']

/** As colunas do quadro de Desenvolvimento, na ordem do caminho. */
export const SITUACOES_DESENVOLVIMENTO = [
  { id: 'ideia', rotulo: 'Ideias', tom: 'cinza' },
  { id: 'planejado', rotulo: 'Planejado', tom: 'laranja' },
  { id: 'fazendo', rotulo: 'Em desenvolvimento', tom: 'azul' },
  { id: 'teste', rotulo: 'Em teste', tom: 'laranja' },
  { id: 'publicado', rotulo: 'Publicado', tom: 'verde' },
]
export const TIPOS_DESENVOLVIMENTO = [
  { id: 'novo', rotulo: 'Tela ou função nova', tom: 'azul' },
  { id: 'melhoria', rotulo: 'Melhoria', tom: 'verde' },
  { id: 'correcao', rotulo: 'Correção de erro', tom: 'vermelho' },
  { id: 'seguranca', rotulo: 'Segurança', tom: 'laranja' },
]
export const TIPO_DESENVOLVIMENTO_POR_ID = Object.fromEntries(TIPOS_DESENVOLVIMENTO.map((t) => [t.id, t]))

/** 7 -> 'TI-0007' */
export const numeroDoChamado = (id) => `TI-${String(id).padStart(4, '0')}`
