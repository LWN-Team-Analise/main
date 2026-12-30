/* ============================================================
   AREA DA EXCELENCIA: as telas do menu, por grupo

   No menu a area abre em grupos, e cada grupo abre com as telas dele
   (components/AppShell/AppShell.jsx). Sao telas demais para uma lista so.

   Tela com `rota` tem a rota dela em routes/AppRoutes.jsx e a permissao
   escrita aqui. Sem `rota`, ela mora em /app/excelencia/<id>
   (pages/Excelencia/index.jsx, atualizacao 95) e tem a permissao
   `ver_exc_<id>`; a caixa dela em Gerenciar permissoes e a linha da busca
   saem daqui (domain/permissoes.js e domain/busca.js).

   O GRUPO tambem tem permissao (`permissao`, atualizacao 82): e a caixa da
   aba principal. Sem ela, nenhuma tela do grupo vale e ele some do menu.
   ============================================================ */

const GRUPOS = [
  {
    id: 'g-cliente',
    rotulo: 'Experiência do Cliente',
    permissao: 'grupo_exc_cliente',
    icone: 'avaliacoes',
    telas: [
      /* a jornada de cada obra e o rastreio publico (atualizacao 92) */
      {
        id: 'jornada-do-cliente',
        rotulo: 'Jornada do Cliente',
        rota: '/app/excelencia/jornada-do-cliente',
        permissao: 'ver_exc_jornada_do_cliente',
      },
      { id: 'avaliacoes', rotulo: 'Avaliações e NPS', rota: '/app/avaliacoes', permissao: 'ver_avaliacoes' },
      { id: 'relacionamento', rotulo: 'Relacionamento' },
      { id: 'reclamacoes-e-sugestoes', rotulo: 'Reclamações e Sugestões' },
    ],
  },
  {
    id: 'g-processos',
    rotulo: 'Processos e Governança',
    permissao: 'grupo_exc_processos',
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
    permissao: 'grupo_exc_auditorias',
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
    permissao: 'grupo_exc_tecnologia',
    icone: 'tecnologia',
    telas: [
      { id: 'usuarios', rotulo: 'Usuários', rota: '/app/usuarios', permissao: 'ver_usuarios' },
      /* as quatro de baixo sao da atualizacao 93 */
      { id: 'chamados', rotulo: 'Chamados', rota: '/app/excelencia/chamados', permissao: 'ver_exc_chamados' },
      { id: 'desenvolvimento', rotulo: 'Desenvolvimento', rota: '/app/excelencia/desenvolvimento', permissao: 'ver_exc_desenvolvimento' },
      { id: 'licencas', rotulo: 'Licenças', rota: '/app/excelencia/licencas', permissao: 'ver_exc_licencas' },
      { id: 'seguranca-digital', rotulo: 'Segurança Digital', rota: '/app/excelencia/seguranca-digital', permissao: 'ver_exc_seguranca_digital' },
      /* o backup do banco (atualizacao 96) */
      { id: 'saude-do-site', rotulo: 'Saúde do Site', rota: '/app/excelencia/saude-do-site', permissao: 'ver_exc_saude_do_site' },
    ],
  },
  {
    id: 'g-pessoas',
    rotulo: 'Pessoas e Cultura',
    permissao: 'grupo_exc_pessoas',
    icone: 'usuarios',
    telas: [
      /* as etapas de quem chegou, o POP e quem saiu (atualizacao 90) */
      {
        id: 'integracao-e-desligamento',
        rotulo: 'Integração e Desligamento',
        rota: '/app/excelencia/integracao-e-desligamento',
        permissao: 'ver_exc_integracao_e_desligamento',
      },
      /* quem nao iniciou, quem esta assistindo e quem terminou (atualizacao 67) */
      {
        id: 'acompanhar-treinamentos',
        rotulo: 'Treinamentos',
        rota: '/app/treinamentos/acompanhamento',
        permissao: 'gerenciar_treinamentos',
      },
      {
        id: 'avaliacao-de-desempenho',
        rotulo: 'Avaliação de Desempenho',
        rota: '/app/excelencia/avaliacao-de-desempenho',
        permissao: 'ver_exc_avaliacao_de_desempenho',
      },
      {
        id: 'desenvolvimento-e-cultura',
        rotulo: 'Desenvolvimento e Cultura',
        rota: '/app/excelencia/desenvolvimento-e-cultura',
        permissao: 'ver_exc_desenvolvimento_e_cultura',
      },
    ],
  },
  {
    id: 'g-comunicacao',
    rotulo: 'Comunicação e Marketing',
    permissao: 'grupo_exc_comunicacao',
    icone: 'megafone',
    telas: [
      { id: 'calendario-editorial', rotulo: 'Calendário Editorial' },
      { id: 'comunicacao', rotulo: 'Comunicação' },
      { id: 'campanhas', rotulo: 'Campanhas' },
      /* os eventos e o LWN Cast (atualizacao 87): a caixa e a mesma de
         quando a tela era em branco; criar e editar e `editar_eventos` */
      {
        id: 'eventos-e-lwn-cast',
        rotulo: 'Eventos e LWN Cast',
        rota: '/app/excelencia/eventos-e-lwn-cast',
        permissao: 'ver_exc_eventos_e_lwn_cast',
      },
    ],
  },
  {
    id: 'g-inventario',
    rotulo: 'Inventário',
    permissao: 'grupo_exc_inventario',
    icone: 'inventario',
    telas: [
      /* os notebooks e PCs da empresa (atualizacao 59), com a planta do
         escritorio dentro */
      { id: 'equipamentos', rotulo: 'Equipamentos', rota: '/app/equipamentos', permissao: 'ver_equipamentos' },
      /* o historico de cada item e as manutencoes (atualizacao 89): a tela
         de verdade, com a mesma permissao de quando estava em branco */
      { id: 'movimentacoes', rotulo: 'Movimentações', rota: '/app/excelencia/movimentacoes', permissao: 'ver_exc_movimentacoes' },
      { id: 'manutencoes', rotulo: 'Manutenções', rota: '/app/excelencia/manutencoes', permissao: 'ver_exc_manutencoes' },
    ],
  },
  {
    id: 'g-indicadores',
    rotulo: 'Indicadores e Estratégia',
    permissao: 'grupo_exc_indicadores',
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
    permissao: 'grupo_exc_gestao',
    icone: 'gestao',
    telas: [
      /* as solicitacoes da empresa a Excelencia (atualizacao 82) */
      { id: 'demandas', rotulo: 'Central de Demandas', rota: '/app/excelencia/demandas', permissao: 'ver_exc_demandas' },
      /* os tipos de projeto, os projetos e o % de avanco (atualizacao 88) */
      { id: 'projetos', rotulo: 'Projetos', rota: '/app/excelencia/projetos', permissao: 'ver_exc_projetos' },
      { id: 'equipe', rotulo: 'Equipe' },
      { id: 'planejamento', rotulo: 'Planejamento' },
      { id: 'orcamento', rotulo: 'Orçamento' },
    ],
  },
]

/** Os grupos (as abas principais), na ordem do menu: { id, rotulo, permissao, icone }. */
export const GRUPOS_EXCELENCIA = GRUPOS.map(({ id, rotulo, permissao, icone }) => ({ id, rotulo, permissao, icone }))

/** As telas na ordem do menu; a de um grupo traz `grupo` ({ id, rotulo, permissao, icone }). */
export const TELAS_EXCELENCIA = [
  { id: 'painel', rotulo: 'Painel da Excelência' },
  ...GRUPOS.flatMap(({ telas, ...grupo }) => telas.map((tela) => ({ ...tela, grupo }))),
].map((tela) =>
  tela.rota
    ? tela
    : {
        ...tela,
        semRota: true,
        rota: `/app/excelencia/${tela.id}`,
        permissao: `ver_exc_${tela.id.replaceAll('-', '_')}`,
      },
)

/** As de /app/excelencia/<id>: o painel, a equipe, os relatorios e as de registros. */
export const TELAS_DA_AREA = TELAS_EXCELENCIA.filter((tela) => tela.semRota)
