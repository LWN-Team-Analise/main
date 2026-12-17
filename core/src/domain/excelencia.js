/* ============================================================
   AREA DA EXCELENCIA: as telas do menu, por grupo

   No menu a area abre em grupos, e cada grupo abre com as telas dele
   (components/AppShell/AppShell.jsx). Sao telas demais para uma lista so.

   Tela com `rota` ja existe, com a permissao dela. Sem `rota`, ela ainda
   esta em branco (pages/Excelencia/TelaEmBranco.jsx), em
   /app/excelencia/<id>, e tem a permissao `ver_exc_<id>` (a caixa dela em
   Gerenciar permissoes sai daqui: domain/permissoes.js). Para dar a uma
   delas a tela de verdade: a pagina em routes/AppRoutes.jsx e, aqui, a
   `rota` e a mesma `permissao`.
   ============================================================ */

const GRUPOS = [
  {
    id: 'g-cliente',
    rotulo: 'Experiência do Cliente',
    icone: 'avaliacoes',
    telas: [
      { id: 'jornada-do-cliente', rotulo: 'Jornada do Cliente' },
      { id: 'avaliacoes', rotulo: 'Avaliações e NPS', rota: '/app/avaliacoes', permissao: 'ver_avaliacoes' },
      { id: 'relacionamento', rotulo: 'Relacionamento' },
      { id: 'reclamacoes-e-sugestoes', rotulo: 'Reclamações e Sugestões' },
    ],
  },
  {
    id: 'g-processos',
    rotulo: 'Processos e Governança',
    icone: 'processos',
    telas: [
      { id: 'processos', rotulo: 'Processos' },
      { id: 'procedimentos', rotulo: 'Procedimentos' },
      { id: 'decisoes-e-aprovacoes', rotulo: 'Decisões e Aprovações' },
    ],
  },
  {
    id: 'g-auditorias',
    rotulo: 'Auditorias e Melhoria Contínua',
    icone: 'auditorias',
    telas: [
      { id: 'auditorias', rotulo: 'Auditorias' },
      { id: 'ocorrencias', rotulo: 'Ocorrências' },
      { id: 'planos-de-acao', rotulo: 'Planos de Ação' },
      { id: 'melhorias', rotulo: 'Melhorias' },
    ],
  },
  {
    id: 'g-tecnologia',
    rotulo: 'Tecnologia e Segurança',
    icone: 'tecnologia',
    telas: [
      { id: 'usuarios', rotulo: 'Usuários', rota: '/app/usuarios', permissao: 'ver_usuarios' },
      { id: 'chamados', rotulo: 'Chamados' },
      { id: 'desenvolvimento', rotulo: 'Desenvolvimento' },
      { id: 'licencas', rotulo: 'Licenças' },
      { id: 'seguranca-digital', rotulo: 'Segurança Digital' },
    ],
  },
  {
    id: 'g-pessoas',
    rotulo: 'Pessoas e Cultura',
    icone: 'usuarios',
    telas: [
      { id: 'integracao-e-desligamento', rotulo: 'Integração e Desligamento' },
      /* quem nao iniciou, quem esta assistindo e quem terminou (atualizacao 67) */
      {
        id: 'acompanhar-treinamentos',
        rotulo: 'Treinamentos',
        rota: '/app/treinamentos/acompanhamento',
        permissao: 'gerenciar_treinamentos',
      },
      { id: 'avaliacao-de-desempenho', rotulo: 'Avaliação de Desempenho' },
      { id: 'desenvolvimento-e-cultura', rotulo: 'Desenvolvimento e Cultura' },
    ],
  },
  {
    id: 'g-comunicacao',
    rotulo: 'Comunicação e Marketing',
    icone: 'megafone',
    telas: [
      { id: 'calendario-editorial', rotulo: 'Calendário Editorial' },
      { id: 'comunicacao', rotulo: 'Comunicação' },
      { id: 'campanhas', rotulo: 'Campanhas' },
      { id: 'eventos-e-lwn-cast', rotulo: 'Eventos e LWN Cast' },
    ],
  },
  {
    id: 'g-inventario',
    rotulo: 'Inventário',
    icone: 'inventario',
    telas: [
      /* os notebooks e PCs da empresa (atualizacao 59), com a planta do
         escritorio dentro */
      { id: 'equipamentos', rotulo: 'Equipamentos', rota: '/app/equipamentos', permissao: 'ver_equipamentos' },
      { id: 'movimentacoes', rotulo: 'Movimentações' },
      { id: 'manutencoes', rotulo: 'Manutenções' },
    ],
  },
  {
    id: 'g-indicadores',
    rotulo: 'Indicadores e Estratégia',
    icone: 'indicadores',
    telas: [
      { id: 'indicadores', rotulo: 'Indicadores' },
      { id: 'metas', rotulo: 'Metas' },
      { id: 'riscos', rotulo: 'Riscos' },
      { id: 'relatorios', rotulo: 'Relatórios' },
    ],
  },
  {
    id: 'g-gestao',
    rotulo: 'Gestão da Excelência',
    icone: 'gestao',
    telas: [
      { id: 'demandas', rotulo: 'Demandas' },
      { id: 'projetos', rotulo: 'Projetos' },
      { id: 'equipe', rotulo: 'Equipe' },
      { id: 'planejamento', rotulo: 'Planejamento' },
      { id: 'orcamento', rotulo: 'Orçamento' },
    ],
  },
]

/** As telas na ordem do menu; a de um grupo traz `grupo` ({ id, rotulo, icone }). */
export const TELAS_EXCELENCIA = [
  { id: 'painel', rotulo: 'Painel da Excelência' },
  ...GRUPOS.flatMap(({ telas, ...grupo }) => telas.map((tela) => ({ ...tela, grupo }))),
].map((tela) =>
  tela.rota
    ? tela
    : {
        ...tela,
        emBranco: true,
        rota: `/app/excelencia/${tela.id}`,
        permissao: `ver_exc_${tela.id.replaceAll('-', '_')}`,
      },
)

/** As que ainda nao tem conteudo. */
export const TELAS_EM_BRANCO = TELAS_EXCELENCIA.filter((tela) => tela.emBranco)
