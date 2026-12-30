/* as pessoas e os setores de mentira dos testes (preparar.js) */
export const SENHA = 'Teste#2026'

export const SETORES = {
  diretoria: { nome: 'Diretoria Teste', acessoTotal: true },
  equipe: { nome: 'Equipe Teste', permissoes: ['ver_despesas', 'ver_insumos', 'ver_almoxarife', 'almox_solicitacoes'] },
  revisao: { nome: 'Revisão Teste', permissoes: ['ver_despesas', 'revisar_despesa_geral', 'excluir_despesas'] },
  estoque: { nome: 'Estoque Teste', permissoes: ['ver_insumos', 'gerenciar_insumos'] },
  nada: { nome: 'Sem Permissão Teste' },
}

const pessoa = (chave, nome, setor, resto) => [chave, { nome, setor, email: `${chave}@teste.test`, ...resto }]

export const PESSOAS = Object.fromEntries([
  pessoa('diretora', 'Diretora Teste', 'diretoria'),
  pessoa('ana', 'Ana Teste', 'equipe'),
  pessoa('bruno', 'Bruno Teste', 'equipe'),
  pessoa('responsavel', 'Responsável Teste', 'equipe'),
  pessoa('revisora', 'Revisora Teste', 'revisao'),
  pessoa('estoquista', 'Estoquista Teste', 'estoque'),
  pessoa('visita', 'Visita Teste', 'nada'),
  pessoa('saiu', 'Quem Saiu Teste', 'equipe', { ativo: false }),
])
