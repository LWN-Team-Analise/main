/* ============================================================
   OS REGISTROS DA EXCELENCIA (atualizacao 95)

   Dezessete telas da Area da excelencia guardam a mesma coisa por baixo: um
   registro com titulo, situacao, responsavel, prazo e os campos proprios da
   tela. Aqui fica o que muda de uma para a outra. O servidor
   (server/routes/excelencia.js) confere por esta lista, e o formulario e o
   detalhe da tela sao desenhados por ela (pages/Excelencia/pecas).

   Cada MODULO tem:
     id            o da tela em domain/excelencia.js (e o do caminho)
     um, novo      como o registro se chama, e o botao que cria
     titulo        { rotulo, exemplo }
     situacoes     { id, rotulo, tom, fim?, auto? } na ordem; `fim` encerra o
                   registro (sai dos abertos), `auto` so o sistema coloca
     prazo         { rotulo, obrigatorio? } ou null; passou e nao encerrou,
                   esta atrasado
     responsavel   { rotulo, obrigatorio? } ou null
     cliente, obra true quando a tela liga o registro a um deles
     tarefa        true = aparece na aba Atualizações de quem e responsavel
     campos        os proprios da tela, guardados em `dados`. `executa` = o
                   responsavel muda mesmo sem poder editar a tela
     exige         { situacao: campo } que precisa estar preenchido
     todosCriam    quem so ve a tela tambem pode criar
   ============================================================ */

const s = (id, rotulo, tom, mais = {}) => ({ id, rotulo, tom, ...mais })
const o = (id, rotulo, tom) => ({ id, rotulo, ...(tom ? { tom } : {}) })
const FIM = { fim: true }

export const PRIORIDADES_EXC = [o('baixa', 'Baixa', 'cinza'), o('media', 'Média', 'azul'), o('alta', 'Alta', 'laranja'), o('critica', 'Crítica', 'vermelho')]
const TRES_NIVEIS = [o('baixo', 'Baixo', 'cinza'), o('medio', 'Médio', 'azul'), o('alto', 'Alto', 'verde')]
export const CANAIS_POST = [
  o('instagram', 'Instagram'),
  o('linkedin', 'LinkedIn'),
  o('youtube', 'YouTube'),
  o('site', 'Site'),
  o('email', 'E-mail'),
  o('whatsapp', 'WhatsApp'),
  o('evento', 'Evento'),
  o('outro', 'Outro'),
]
export const UNIDADES = [
  o('numero', 'Número'),
  o('percentual', 'Porcentagem (%)'),
  o('reais', 'Reais (R$)'),
  o('dias', 'Dias'),
  o('horas', 'Horas'),
  o('nota', 'Nota'),
]
export const HUMORES = [o('satisfeito', 'Satisfeito', 'verde'), o('neutro', 'Neutro', 'azul'), o('insatisfeito', 'Insatisfeito', 'vermelho')]
export const RESULTADOS_ITEM = [
  o('conforme', 'Conforme', 'verde'),
  o('nao_conforme', 'Não conforme', 'vermelho'),
  o('melhorar', 'Pode melhorar', 'laranja'),
  o('nao_se_aplica', 'Não se aplica', 'cinza'),
]

export const MODULOS = [
  /* ---------------- Experiencia do Cliente ---------------- */
  {
    id: 'relacionamento',
    um: 'Contato',
    novo: 'Novo contato',
    lead: 'As conversas com cada cliente e quando falar com ele de novo',
    titulo: { rotulo: 'Assunto', exemplo: 'Visita de acompanhamento, proposta nova...' },
    cliente: { obrigatorio: true },
    responsavel: { rotulo: 'Quem cuida' },
    prazo: { rotulo: 'Próximo contato' },
    tarefa: true,
    situacoes: [s('acompanhar', 'Em acompanhamento', 'azul'), s('concluido', 'Concluído', 'verde', FIM)],
    campos: [
      { id: 'feitoEm', rotulo: 'Data do contato', tipo: 'data', obrigatorio: true, hoje: true },
      {
        id: 'canal',
        rotulo: 'Como foi',
        tipo: 'opcao',
        obrigatorio: true,
        padrao: 'reuniao',
        opcoes: [o('reuniao', 'Reunião'), o('visita', 'Visita'), o('ligacao', 'Ligação'), o('whatsapp', 'WhatsApp'), o('email', 'E-mail'), o('evento', 'Evento')],
      },
      { id: 'contato', rotulo: 'Com quem falou', tipo: 'texto', max: 150 },
      { id: 'humor', rotulo: 'Como o cliente está', tipo: 'pastilhas', opcoes: HUMORES, largo: true },
      { id: 'resumo', rotulo: 'O que foi conversado', tipo: 'area', max: 4000 },
      { id: 'proximo', rotulo: 'Próximo passo', tipo: 'area', max: 1000, linhas: 2 },
    ],
  },
  {
    id: 'reclamacoes-e-sugestoes',
    um: 'Registro',
    novo: 'Novo registro',
    lead: 'O que os clientes e a equipe falaram, quem responde e até quando',
    titulo: { rotulo: 'Assunto', exemplo: 'Atraso na entrega do relatório...' },
    cliente: {},
    obra: true,
    responsavel: { rotulo: 'Quem responde' },
    prazo: { rotulo: 'Responder até' },
    tarefa: true,
    situacoes: [
      s('recebida', 'Recebida', 'laranja'),
      s('analise', 'Em análise', 'azul'),
      s('respondida', 'Respondida', 'verde', FIM),
      s('arquivada', 'Arquivada', 'cinza', FIM),
    ],
    exige: { respondida: 'resposta' },
    campos: [
      {
        id: 'tipo',
        rotulo: 'Tipo',
        tipo: 'pastilhas',
        obrigatorio: true,
        padrao: 'reclamacao',
        largo: true,
        opcoes: [o('reclamacao', 'Reclamação', 'vermelho'), o('sugestao', 'Sugestão', 'azul'), o('elogio', 'Elogio', 'verde')],
      },
      { id: 'recebidaEm', rotulo: 'Recebida em', tipo: 'data', obrigatorio: true, hoje: true },
      { id: 'prioridade', rotulo: 'Prioridade', tipo: 'opcao', opcoes: PRIORIDADES_EXC, obrigatorio: true, padrao: 'media' },
      { id: 'quem', rotulo: 'Quem falou', tipo: 'texto', max: 150, exemplo: 'Nome e contato, se tiver' },
      {
        id: 'canal',
        rotulo: 'Por onde chegou',
        tipo: 'opcao',
        opcoes: [o('email', 'E-mail'), o('whatsapp', 'WhatsApp'), o('ligacao', 'Ligação'), o('pessoalmente', 'Pessoalmente'), o('pesquisa', 'Pesquisa'), o('outro', 'Outro')],
      },
      { id: 'descricao', rotulo: 'O que foi dito', tipo: 'area', max: 4000, obrigatorio: true },
      { id: 'resposta', rotulo: 'Resposta dada', tipo: 'area', max: 4000, executa: true },
    ],
  },

  /* ---------------- Processos e Governanca ---------------- */
  {
    id: 'processos',
    um: 'Processo',
    novo: 'Novo processo',
    lead: 'Como o trabalho acontece, passo a passo, e quem cuida de cada processo',
    titulo: { rotulo: 'Nome do processo', exemplo: 'Emissão de relatório técnico' },
    responsavel: { rotulo: 'Dono do processo' },
    prazo: { rotulo: 'Próxima revisão' },
    situacoes: [
      s('desenho', 'Em desenho', 'laranja'),
      s('ativo', 'Ativo', 'verde'),
      s('revisao', 'Em revisão', 'azul'),
      s('desativado', 'Desativado', 'cinza', FIM),
    ],
    campos: [
      { id: 'setor', rotulo: 'Setor', tipo: 'setor' },
      { id: 'objetivo', rotulo: 'Objetivo', tipo: 'area', max: 2000, linhas: 2 },
      { id: 'entradas', rotulo: 'O que precisa para começar', tipo: 'area', max: 1000, linhas: 2 },
      { id: 'etapas', rotulo: 'Etapas, na ordem', tipo: 'etapas' },
      { id: 'saidas', rotulo: 'O que entrega no final', tipo: 'area', max: 1000, linhas: 2 },
    ],
  },
  {
    id: 'procedimentos',
    um: 'Procedimento',
    novo: 'Novo procedimento',
    lead: 'Os documentos que valem hoje, a versão de cada um e quem já leu',
    titulo: { rotulo: 'Nome', exemplo: 'POP de calibração de instrumentos' },
    responsavel: { rotulo: 'Quem mantém' },
    prazo: { rotulo: 'Revisar até' },
    resposta: 'ciente',
    situacoes: [
      s('elaboracao', 'Em elaboração', 'laranja'),
      s('vigente', 'Vigente', 'verde'),
      s('revisao', 'Em revisão', 'azul'),
      s('obsoleto', 'Obsoleto', 'cinza', FIM),
    ],
    campos: [
      {
        id: 'tipo',
        rotulo: 'Tipo',
        tipo: 'opcao',
        obrigatorio: true,
        padrao: 'pop',
        opcoes: [o('pop', 'POP'), o('it', 'Instrução de trabalho'), o('politica', 'Política'), o('manual', 'Manual'), o('formulario', 'Formulário')],
      },
      { id: 'codigo', rotulo: 'Código', tipo: 'texto', max: 40, exemplo: 'POP-012' },
      { id: 'versao', rotulo: 'Versão', tipo: 'texto', max: 20, obrigatorio: true, padrao: '1', dica: 'Mudou a versão, todos confirmam a leitura de novo.' },
      { id: 'setor', rotulo: 'Setor', tipo: 'setor' },
      { id: 'processoId', rotulo: 'Processo', tipo: 'registro', modulo: 'processos' },
      { id: 'link', rotulo: 'Link do documento', tipo: 'link' },
      { id: 'resumo', rotulo: 'Para que serve', tipo: 'area', max: 2000, linhas: 3 },
    ],
  },
  {
    id: 'decisoes-e-aprovacoes',
    um: 'Decisão',
    novo: 'Nova decisão',
    lead: 'O que precisa ser aprovado, por quem, e o que já foi decidido',
    titulo: { rotulo: 'O que precisa ser decidido', exemplo: 'Compra de notebook para a equipe técnica' },
    responsavel: { rotulo: 'Quem executa depois' },
    prazo: { rotulo: 'Decidir até' },
    resposta: 'voto',
    situacoes: [
      s('pendente', 'Aguardando', 'laranja'),
      s('aprovada', 'Aprovada', 'verde', { fim: true, auto: true }),
      s('rejeitada', 'Rejeitada', 'vermelho', { fim: true, auto: true }),
      s('registrada', 'Já decidida', 'azul', FIM),
      s('cancelada', 'Cancelada', 'cinza', FIM),
    ],
    campos: [
      {
        id: 'tipo',
        rotulo: 'Tipo',
        tipo: 'opcao',
        obrigatorio: true,
        padrao: 'compra',
        opcoes: [o('compra', 'Compra'), o('contratacao', 'Contratação'), o('investimento', 'Investimento'), o('processo', 'Processo'), o('politica', 'Política'), o('outro', 'Outro')],
      },
      { id: 'valor', rotulo: 'Valor', tipo: 'dinheiro' },
      { id: 'aprovadores', rotulo: 'Quem aprova', tipo: 'pessoas', dica: 'Só aparece quem tem acesso a esta tela. Todos precisam aprovar; um "não" rejeita.' },
      { id: 'descricao', rotulo: 'Contexto e motivo', tipo: 'area', max: 4000 },
    ],
  },

  /* ---------------- Auditorias e Melhoria Continua ---------------- */
  {
    id: 'auditorias',
    um: 'Auditoria',
    novo: 'Nova auditoria',
    lead: 'O que será verificado, quando, e o resultado de cada item',
    titulo: { rotulo: 'Nome da auditoria', exemplo: 'Auditoria interna do almoxarife' },
    responsavel: { rotulo: 'Quem audita' },
    prazo: { rotulo: 'Data da auditoria', obrigatorio: true },
    tarefa: true,
    situacoes: [
      s('planejada', 'Planejada', 'azul'),
      s('andamento', 'Em andamento', 'laranja'),
      s('concluida', 'Concluída', 'verde', FIM),
      s('cancelada', 'Cancelada', 'cinza', FIM),
    ],
    campos: [
      {
        id: 'tipo',
        rotulo: 'Tipo',
        tipo: 'opcao',
        obrigatorio: true,
        padrao: 'interna',
        opcoes: [o('interna', 'Interna'), o('externa', 'Externa'), o('cliente', 'Do cliente'), o('certificacao', 'Certificação')],
      },
      { id: 'setor', rotulo: 'Setor auditado', tipo: 'setor' },
      { id: 'escopo', rotulo: 'O que será verificado', tipo: 'area', max: 2000, linhas: 2 },
      { id: 'itens', rotulo: 'Lista de verificação', tipo: 'verificacao', executa: true },
      { id: 'conclusao', rotulo: 'Conclusão', tipo: 'area', max: 4000, executa: true },
    ],
  },
  {
    id: 'ocorrencias',
    um: 'Ocorrência',
    novo: 'Nova ocorrência',
    lead: 'O que saiu do esperado, a causa e o que foi feito',
    titulo: { rotulo: 'O que aconteceu', exemplo: 'Relatório enviado com dado trocado' },
    cliente: {},
    obra: true,
    responsavel: { rotulo: 'Quem trata' },
    prazo: { rotulo: 'Resolver até' },
    tarefa: true,
    situacoes: [
      s('aberta', 'Aberta', 'vermelho'),
      s('analise', 'Em análise', 'laranja'),
      s('tratamento', 'Em tratamento', 'azul'),
      s('resolvida', 'Resolvida', 'verde', FIM),
    ],
    exige: { resolvida: 'causa' },
    campos: [
      {
        id: 'tipo',
        rotulo: 'Tipo',
        tipo: 'opcao',
        obrigatorio: true,
        padrao: 'nao_conformidade',
        opcoes: [o('nao_conformidade', 'Não conformidade'), o('falha', 'Falha de processo'), o('incidente', 'Incidente'), o('acidente', 'Acidente'), o('outro', 'Outro')],
      },
      { id: 'gravidade', rotulo: 'Gravidade', tipo: 'opcao', opcoes: PRIORIDADES_EXC, obrigatorio: true, padrao: 'media' },
      { id: 'ocorreuEm', rotulo: 'Quando aconteceu', tipo: 'data', obrigatorio: true, hoje: true },
      { id: 'setor', rotulo: 'Setor', tipo: 'setor' },
      { id: 'descricao', rotulo: 'Descrição', tipo: 'area', max: 4000 },
      { id: 'imediata', rotulo: 'O que foi feito na hora', tipo: 'area', max: 2000, linhas: 2, executa: true },
      { id: 'causa', rotulo: 'Causa raiz (por que aconteceu)', tipo: 'area', max: 2000, linhas: 2, executa: true },
    ],
  },
  {
    id: 'planos-de-acao',
    um: 'Plano de ação',
    novo: 'Novo plano',
    lead: 'O que será feito, por quem, até quando e se deu certo',
    titulo: { rotulo: 'O que fazer', exemplo: 'Revisar o modelo de relatório' },
    responsavel: { rotulo: 'Quem faz', obrigatorio: true },
    prazo: { rotulo: 'Até quando', obrigatorio: true },
    tarefa: true,
    situacoes: [
      s('a_fazer', 'A fazer', 'cinza'),
      s('andamento', 'Em andamento', 'azul'),
      s('verificar', 'Conferir resultado', 'laranja'),
      s('concluido', 'Concluído', 'verde', FIM),
      s('cancelado', 'Cancelado', 'cinza', FIM),
    ],
    campos: [
      { id: 'porque', rotulo: 'Por que fazer', tipo: 'area', max: 2000, linhas: 2 },
      { id: 'onde', rotulo: 'Onde', tipo: 'texto', max: 200 },
      { id: 'custo', rotulo: 'Quanto custa', tipo: 'dinheiro' },
      { id: 'como', rotulo: 'Como fazer', tipo: 'area', max: 4000, linhas: 3 },
      { id: 'acoes', rotulo: 'Ações', tipo: 'marcas', executa: true },
      { id: 'resultado', rotulo: 'Deu certo? O que mudou', tipo: 'area', max: 2000, linhas: 2, executa: true },
    ],
  },
  {
    id: 'melhorias',
    um: 'Melhoria',
    novo: 'Nova ideia',
    lead: 'As ideias da equipe, o apoio de cada uma e em que pé estão',
    titulo: { rotulo: 'A ideia em uma frase', exemplo: 'Padronizar as etiquetas dos instrumentos' },
    responsavel: { rotulo: 'Quem cuida' },
    prazo: { rotulo: 'Previsão' },
    tarefa: true,
    todosCriam: true,
    resposta: 'apoio',
    situacoes: [
      s('ideia', 'Ideia', 'cinza'),
      s('avaliacao', 'Em avaliação', 'laranja'),
      s('implantacao', 'Sendo feita', 'azul'),
      s('implantada', 'Implantada', 'verde', FIM),
      s('descartada', 'Descartada', 'cinza', FIM),
    ],
    campos: [
      { id: 'setor', rotulo: 'Setor', tipo: 'setor' },
      { id: 'problema', rotulo: 'O que incomoda hoje', tipo: 'area', max: 2000, linhas: 2 },
      { id: 'solucao', rotulo: 'Como ficaria', tipo: 'area', max: 2000, linhas: 2 },
      { id: 'impacto', rotulo: 'Ganho', tipo: 'pastilhas', opcoes: TRES_NIVEIS },
      { id: 'esforco', rotulo: 'Esforço', tipo: 'pastilhas', opcoes: TRES_NIVEIS.map(({ id, rotulo }) => ({ id, rotulo })) },
      { id: 'ganho', rotulo: 'O que mudou depois', tipo: 'area', max: 2000, linhas: 2, executa: true },
    ],
  },

  /* ---------------- Comunicacao e Marketing ---------------- */
  {
    id: 'calendario-editorial',
    um: 'Publicação',
    novo: 'Nova publicação',
    lead: 'O que vai ao ar, em qual canal e em que dia',
    titulo: { rotulo: 'Tema', exemplo: 'Dia do Engenheiro' },
    responsavel: { rotulo: 'Quem produz' },
    prazo: { rotulo: 'Dia', obrigatorio: true },
    tarefa: true,
    situacoes: [
      s('ideia', 'Ideia', 'cinza'),
      s('producao', 'Em produção', 'laranja'),
      s('aprovacao', 'Em aprovação', 'azul'),
      s('agendada', 'Agendada', 'azul'),
      s('publicada', 'Publicada', 'verde', FIM),
    ],
    campos: [
      { id: 'hora', rotulo: 'Horário', tipo: 'hora' },
      { id: 'canal', rotulo: 'Canal', tipo: 'opcao', opcoes: CANAIS_POST, obrigatorio: true, padrao: 'instagram' },
      {
        id: 'formato',
        rotulo: 'Formato',
        tipo: 'opcao',
        opcoes: [o('post', 'Post'), o('carrossel', 'Carrossel'), o('video', 'Vídeo ou reels'), o('story', 'Story'), o('artigo', 'Artigo'), o('disparo', 'Disparo')],
      },
      { id: 'campanhaId', rotulo: 'Campanha', tipo: 'registro', modulo: 'campanhas' },
      { id: 'legenda', rotulo: 'Legenda ou texto', tipo: 'area', max: 4000 },
      { id: 'link', rotulo: 'Link da arte ou da publicação', tipo: 'link', executa: true },
    ],
  },
  {
    id: 'comunicacao',
    um: 'Comunicado',
    novo: 'Novo comunicado',
    lead: 'Os comunicados para a equipe, do rascunho ao Quadro de avisos',
    titulo: { rotulo: 'Título', exemplo: 'Recesso de fim de ano', max: 120 },
    responsavel: { rotulo: 'Quem escreve' },
    prazo: { rotulo: 'Publicar em' },
    situacoes: [
      s('rascunho', 'Rascunho', 'cinza'),
      s('pronto', 'Pronto para publicar', 'laranja'),
      s('publicado', 'Publicado', 'verde', { fim: true, auto: true }),
      s('arquivado', 'Arquivado', 'cinza', FIM),
    ],
    campos: [
      { id: 'setor', rotulo: 'Para quem', tipo: 'setor', vazio: 'Todos os setores' },
      { id: 'ate', rotulo: 'Fica no quadro até', tipo: 'data', dica: 'Sem data, fica até alguém encerrar.' },
      { id: 'importante', rotulo: 'Destaque', tipo: 'pastilhas', opcoes: [o('nao', 'Normal'), o('sim', 'Importante', 'vermelho')], obrigatorio: true, padrao: 'nao', largo: true },
      { id: 'mensagem', rotulo: 'Mensagem', tipo: 'area', max: 2000, linhas: 6, obrigatorio: true },
    ],
  },
  {
    id: 'campanhas',
    um: 'Campanha',
    novo: 'Nova campanha',
    lead: 'Cada campanha, quanto foi investido e o que ela trouxe',
    titulo: { rotulo: 'Nome da campanha', exemplo: 'Lançamento do serviço de termografia' },
    responsavel: { rotulo: 'Responsável' },
    prazo: { rotulo: 'Fim' },
    situacoes: [
      s('planejada', 'Planejada', 'azul'),
      s('no_ar', 'No ar', 'verde'),
      s('pausada', 'Pausada', 'laranja'),
      s('encerrada', 'Encerrada', 'cinza', FIM),
    ],
    campos: [
      { id: 'inicio', rotulo: 'Início', tipo: 'data' },
      { id: 'canal', rotulo: 'Canal principal', tipo: 'opcao', opcoes: CANAIS_POST },
      { id: 'publico', rotulo: 'Para quem', tipo: 'texto', max: 200 },
      { id: 'objetivo', rotulo: 'Objetivo', tipo: 'area', max: 2000, linhas: 2 },
      { id: 'orcamento', rotulo: 'Orçamento', tipo: 'dinheiro' },
      { id: 'investido', rotulo: 'Já investido', tipo: 'dinheiro', executa: true },
      { id: 'alcance', rotulo: 'Pessoas alcançadas', tipo: 'inteiro', executa: true },
      { id: 'cliques', rotulo: 'Cliques', tipo: 'inteiro', executa: true },
      { id: 'contatos', rotulo: 'Contatos gerados', tipo: 'inteiro', executa: true },
      { id: 'vendas', rotulo: 'Vendas geradas', tipo: 'dinheiro', executa: true },
      { id: 'aprendizado', rotulo: 'O que aprendemos', tipo: 'area', max: 2000, linhas: 2, executa: true },
    ],
  },

  /* ---------------- Indicadores e Estrategia ---------------- */
  {
    id: 'indicadores',
    um: 'Indicador',
    novo: 'Novo indicador',
    lead: 'Os números que a empresa acompanha todo mês, contra a meta de cada um',
    titulo: { rotulo: 'Nome do indicador', exemplo: 'Relatórios entregues no prazo' },
    responsavel: { rotulo: 'Quem mede' },
    prazo: null,
    valores: 'mes',
    situacoes: [s('ativo', 'Ativo', 'verde'), s('pausado', 'Pausado', 'cinza', FIM)],
    campos: [
      { id: 'setor', rotulo: 'Setor', tipo: 'setor' },
      { id: 'unidade', rotulo: 'Unidade', tipo: 'opcao', opcoes: UNIDADES, obrigatorio: true, padrao: 'percentual' },
      { id: 'meta', rotulo: 'Meta do mês', tipo: 'numero', obrigatorio: true },
      {
        id: 'sentido',
        rotulo: 'Está bom quando',
        tipo: 'pastilhas',
        obrigatorio: true,
        padrao: 'maior',
        opcoes: [o('maior', 'Fica na meta ou acima'), o('menor', 'Fica na meta ou abaixo')],
        largo: true,
      },
      { id: 'como', rotulo: 'Como é calculado e de onde vem', tipo: 'area', max: 2000, linhas: 2 },
    ],
  },
  {
    id: 'metas',
    um: 'Meta',
    novo: 'Nova meta',
    lead: 'Onde queremos chegar, até quando, e se estamos no ritmo',
    titulo: { rotulo: 'Meta', exemplo: 'Reduzir o retrabalho em relatórios' },
    responsavel: { rotulo: 'Responsável' },
    prazo: { rotulo: 'Até quando', obrigatorio: true },
    tarefa: true,
    valores: 'dia',
    situacoes: [
      s('andamento', 'Em andamento', 'azul'),
      s('alcancada', 'Alcançada', 'verde', FIM),
      s('encerrada', 'Encerrada sem alcançar', 'cinza', FIM),
    ],
    campos: [
      { id: 'inicio', rotulo: 'Início', tipo: 'data', obrigatorio: true, hoje: true },
      { id: 'unidade', rotulo: 'Unidade', tipo: 'opcao', opcoes: UNIDADES, obrigatorio: true, padrao: 'numero' },
      { id: 'inicial', rotulo: 'Valor de hoje', tipo: 'numero', obrigatorio: true, padrao: '0' },
      { id: 'alvo', rotulo: 'Valor que queremos', tipo: 'numero', obrigatorio: true },
      { id: 'indicadorId', rotulo: 'Indicador ligado', tipo: 'registro', modulo: 'indicadores' },
      { id: 'descricao', rotulo: 'Como vamos chegar lá', tipo: 'area', max: 2000, linhas: 3 },
    ],
  },
  {
    id: 'riscos',
    um: 'Risco',
    novo: 'Novo risco',
    lead: 'O que pode dar errado, o tamanho de cada risco e como tratar',
    titulo: { rotulo: 'O que pode acontecer', exemplo: 'Perder o prazo de renovação de uma licença' },
    responsavel: { rotulo: 'Quem acompanha' },
    prazo: { rotulo: 'Próxima revisão' },
    situacoes: [
      s('identificado', 'Identificado', 'laranja'),
      s('tratamento', 'Em tratamento', 'azul'),
      s('controlado', 'Controlado', 'verde'),
      s('encerrado', 'Encerrado', 'cinza', FIM),
    ],
    campos: [
      {
        id: 'categoria',
        rotulo: 'Categoria',
        tipo: 'opcao',
        obrigatorio: true,
        padrao: 'operacional',
        opcoes: [o('operacional', 'Operacional'), o('financeiro', 'Financeiro'), o('pessoas', 'Pessoas'), o('tecnologia', 'Tecnologia'), o('legal', 'Legal'), o('cliente', 'Cliente'), o('estrategico', 'Estratégico')],
      },
      {
        id: 'tratamento',
        rotulo: 'O que fazer com ele',
        tipo: 'opcao',
        opcoes: [o('reduzir', 'Reduzir'), o('evitar', 'Evitar'), o('transferir', 'Transferir'), o('aceitar', 'Aceitar')],
      },
      {
        id: 'probabilidade',
        rotulo: 'Chance de acontecer',
        tipo: 'opcao',
        obrigatorio: true,
        padrao: '3',
        opcoes: [o('1', '1 - Muito baixa'), o('2', '2 - Baixa'), o('3', '3 - Média'), o('4', '4 - Alta'), o('5', '5 - Muito alta')],
      },
      {
        id: 'impacto',
        rotulo: 'Estrago se acontecer',
        tipo: 'opcao',
        obrigatorio: true,
        padrao: '3',
        opcoes: [o('1', '1 - Muito baixo'), o('2', '2 - Baixo'), o('3', '3 - Médio'), o('4', '4 - Alto'), o('5', '5 - Muito alto')],
      },
      { id: 'causa', rotulo: 'O que causaria', tipo: 'area', max: 2000, linhas: 2 },
      { id: 'consequencia', rotulo: 'O que aconteceria depois', tipo: 'area', max: 2000, linhas: 2 },
      { id: 'mitigacao', rotulo: 'O que já fazemos para evitar', tipo: 'area', max: 2000, linhas: 2, executa: true },
    ],
  },

  /* ---------------- Gestao da Excelencia ---------------- */
  {
    id: 'planejamento',
    um: 'Iniciativa',
    novo: 'Nova iniciativa',
    lead: 'As iniciativas do ano, trimestre a trimestre',
    titulo: { rotulo: 'Iniciativa', exemplo: 'Implantar a pesquisa de clima' },
    responsavel: { rotulo: 'Responsável' },
    prazo: { rotulo: 'Entregar até' },
    tarefa: true,
    situacoes: [
      s('planejada', 'Planejada', 'cinza'),
      s('andamento', 'Em andamento', 'azul'),
      s('adiada', 'Adiada', 'laranja'),
      s('concluida', 'Concluída', 'verde', FIM),
      s('cancelada', 'Cancelada', 'cinza', FIM),
    ],
    campos: [
      { id: 'ano', rotulo: 'Ano', tipo: 'ano', obrigatorio: true },
      {
        id: 'trimestre',
        rotulo: 'Trimestre',
        tipo: 'opcao',
        obrigatorio: true,
        padrao: '1',
        opcoes: [o('1', '1º trimestre'), o('2', '2º trimestre'), o('3', '3º trimestre'), o('4', '4º trimestre')],
      },
      {
        id: 'pilar',
        rotulo: 'Pilar',
        tipo: 'opcao',
        obrigatorio: true,
        padrao: 'processos',
        opcoes: [o('cliente', 'Cliente'), o('processos', 'Processos'), o('pessoas', 'Pessoas'), o('tecnologia', 'Tecnologia'), o('financeiro', 'Financeiro'), o('crescimento', 'Crescimento')],
      },
      { id: 'avanco', rotulo: 'Quanto já foi feito (%)', tipo: 'inteiro', maximo: 100, executa: true },
      { id: 'descricao', rotulo: 'O que envolve', tipo: 'area', max: 4000 },
    ],
  },
  {
    id: 'orcamento',
    um: 'Item',
    novo: 'Novo item',
    lead: 'Quanto a Excelência pode gastar no ano e quanto já gastou',
    titulo: { rotulo: 'Categoria ou item', exemplo: 'Treinamentos externos' },
    responsavel: { rotulo: 'Responsável' },
    prazo: null,
    valores: 'gasto',
    situacoes: [s('ativo', 'Ativo', 'verde'), s('encerrado', 'Encerrado', 'cinza', FIM)],
    campos: [
      { id: 'ano', rotulo: 'Ano', tipo: 'ano', obrigatorio: true },
      { id: 'previsto', rotulo: 'Previsto para o ano', tipo: 'dinheiro', obrigatorio: true },
      { id: 'observacao', rotulo: 'Observações', tipo: 'area', max: 2000, linhas: 2 },
    ],
  },
]

export const MODULO_POR_ID = Object.fromEntries(MODULOS.map((m) => [m.id, m]))

const comUnderline = (id) => id.replaceAll('-', '_')
/** A caixa que abre a tela e a que mexe nela (domain/permissoes.js). */
export const permissaoDeVer = (id) => `ver_exc_${comUnderline(id)}`
export const permissaoDeEditar = (id) => `exc_${comUnderline(id)}_editar`

export const situacaoDe = (r) => {
  const m = MODULO_POR_ID[r.modulo]
  return m?.situacoes.find((x) => x.id === r.situacao) ?? { id: r.situacao, rotulo: r.situacao, tom: 'cinza' }
}
export const campoDe = (modulo, id) => MODULO_POR_ID[modulo]?.campos.find((c) => c.id === id)
/** A opcao escolhida num campo: { id, rotulo, tom? } ou null. */
export const opcaoDe = (r, campo) => campoDe(r.modulo, campo)?.opcoes?.find((x) => x.id === r.dados[campo]) ?? null
export const encerrado = (r) => Boolean(situacaoDe(r).fim)
export const atrasado = (r, hoje) => Boolean(r.prazo && r.prazo < hoje && !encerrado(r))

const DIA = 86_400_000
export const diasEntre = (de, ate) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / DIA)
export const somarDiasISO = (dia, n) => new Date(Date.parse(`${dia}T00:00:00Z`) + n * DIA).toISOString().slice(0, 10)

/* ---------------- as contas de cada tela ---------------- */

/** O valor com a unidade: 12,5% ou R$ 1.200,00. */
export function comUnidade(valor, unidade) {
  if (valor === null || valor === undefined || valor === '') return '–'
  const n = Number(valor)
  if (unidade === 'reais') return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  const texto = n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
  if (unidade === 'percentual') return `${texto}%`
  if (unidade === 'dias') return `${texto} ${Math.abs(n) === 1 ? 'dia' : 'dias'}`
  if (unidade === 'horas') return `${texto} h`
  return texto
}

/** A medicao mais nova ({ dia, valor }), ou null. Os valores vem em ordem de dia. */
export const ultimoValor = (r) => r.valores?.at(-1) ?? null

/** O indicador contra a meta: 'dentro', 'fora' ou 'sem' (nunca medido). */
export function estadoDoIndicador(r) {
  const ultimo = ultimoValor(r)
  if (!ultimo) return 'sem'
  const meta = Number(r.dados.meta)
  const bom = r.dados.sentido === 'menor' ? ultimo.valor <= meta : ultimo.valor >= meta
  return bom ? 'dentro' : 'fora'
}

/** A meta: { atual, feito (0 a 100), esperado (0 a 100), ritmo }. */
export function andamentoDaMeta(r, hoje) {
  const inicial = Number(r.dados.inicial)
  const alvo = Number(r.dados.alvo)
  const atual = ultimoValor(r)?.valor ?? inicial
  const limitar = (n) => Math.max(0, Math.min(100, n))
  const feito = alvo === inicial ? 100 : limitar(((atual - inicial) / (alvo - inicial)) * 100)
  const total = r.prazo ? diasEntre(r.dados.inicio, r.prazo) : 0
  const esperado = total > 0 ? limitar((diasEntre(r.dados.inicio, hoje) / total) * 100) : hoje >= (r.prazo ?? hoje) ? 100 : 0
  /* dez pontos de folga: o ritmo so vira atraso quando a diferenca pesa */
  const ritmo = feito >= 100 ? 'chegou' : feito + 10 >= esperado ? 'no_ritmo' : 'atrasada'
  return { atual, feito: Math.round(feito), esperado: Math.round(esperado), ritmo }
}

export const NIVEIS_RISCO = [
  { id: 'baixo', rotulo: 'Baixo', tom: 'verde' },
  { id: 'medio', rotulo: 'Médio', tom: 'azul' },
  { id: 'alto', rotulo: 'Alto', tom: 'laranja' },
  { id: 'critico', rotulo: 'Crítico', tom: 'vermelho' },
]
/** O nivel pela chance vezes o estrago (1 a 25). */
export function nivelDoRisco(probabilidade, impacto) {
  const nota = Number(probabilidade) * Number(impacto)
  return NIVEIS_RISCO[nota >= 15 ? 3 : nota >= 9 ? 2 : nota >= 4 ? 1 : 0]
}

/** Quanto da lista de verificacao esta conforme, sem contar o que nao se aplica. */
export function conformidade(itens = []) {
  const valem = itens.filter((i) => i.resultado && i.resultado !== 'nao_se_aplica')
  const conformes = valem.filter((i) => i.resultado === 'conforme').length
  return {
    total: itens.length,
    vistos: itens.filter((i) => i.resultado).length,
    naoConformes: valem.filter((i) => i.resultado === 'nao_conforme').length,
    porcento: valem.length ? Math.round((conformes / valem.length) * 100) : null,
  }
}

export const marcadas = (acoes = []) => acoes.filter((a) => a.feita).length

/** O gasto de um item do orcamento, em centavos (os lancamentos sao em reais). */
export const gastoDe = (r) => Math.round((r.valores ?? []).reduce((soma, v) => soma + v.valor, 0) * 100)
/** 0,85 = 85% do previsto. */
export const usoDoOrcamento = (gasto, previsto) => (previsto > 0 ? gasto / previsto : gasto > 0 ? Infinity : 0)
export const tomDoGasto = (uso) => (uso > 1 ? 'vermelho' : uso >= 0.85 ? 'laranja' : 'azul')

/** As confirmacoes que valem: no procedimento, so as da versao de agora. */
export const respostasDaVersao = (r) => (r.respostas ?? []).filter((x) => x.versao === (r.dados.versao ?? ''))

/** As situacoes que a pessoa pode colocar agora, com a atual junto. */
export function situacoesPossiveis(r) {
  const { situacoes } = MODULO_POR_ID[r.modulo]
  const so = (...ids) => situacoes.filter((x) => x.id === r.situacao || ids.includes(x.id))
  if (r.modulo === 'decisoes-e-aprovacoes') {
    if (['aprovada', 'rejeitada'].includes(r.situacao)) return so()
    if (r.respostas.length > 0) return so('cancelada')
  }
  if (r.modulo === 'comunicacao' && r.dados.avisoId) return so('arquivado')
  return situacoes.filter((x) => x.id === r.situacao || !x.auto)
}

/** Ja nao da para mudar o que foi pedido: so a situacao e quem executa. */
export const travado = (r) =>
  (r.modulo === 'decisoes-e-aprovacoes' && (r.respostas.length > 0 || ['aprovada', 'rejeitada'].includes(r.situacao))) ||
  Boolean(r.modulo === 'comunicacao' && r.dados.avisoId)
