import { enderecoNasUnidades, localDoEndereco } from './clientes'
import { TELAS_DA_AREA } from './excelencia'
import { tituloDaObra } from './obras'

/* ============================================================
   A BUSCA DA BARRA DE CIMA

   Um campo so para tres coisas que ate aqui viviam separadas: o
   cadastro (cliente, obra, pessoa), as telas e os ajustes. Quem
   digita nao sabe — nem tem por que saber — se "modo noturno" e
   uma tela, um botao ou uma preferencia; sabe o nome da coisa.

   Por isso os ajustes tem SINONIMOS escritos a mao. "Modo noturno"
   e o rotulo que aparece na tela, mas quem procura digita "escuro",
   "noite", "dark" ou "tema" — e um campo que so acha pelo rotulo
   exato e um campo que so serve para quem ja sabia onde estava.

   Tudo aqui e funcao pura: entra o termo e os dados, sai a lista.
   Quem navega, destaca e troca o tema e a tela.
   ============================================================ */

/** Tira acento e caixa: "Écio" acha por "ecio", "configuracoes" acha "Configurações". */
export const semAcento = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

/* as telas de /app/excelencia/<id>: o que cada uma faz, e com que outras
   palavras alguem a procura */
const NA_AREA = {
  painel: ['O resumo de tudo o que está aberto, atrasado e por decidir', 'resumo visao geral dashboard'],
  relacionamento: ['As conversas com cada cliente e o próximo contato', 'cliente contato visita reuniao ligacao crm'],
  'reclamacoes-e-sugestoes': ['O que clientes e equipe falaram e a resposta', 'reclamacao sugestao elogio ouvidoria sac'],
  processos: ['O passo a passo de cada processo e quem cuida', 'processo fluxo etapa mapa fluxograma'],
  procedimentos: ['Os documentos vigentes, a versão e quem já leu', 'pop instrucao politica manual formulario norma'],
  'decisoes-e-aprovacoes': ['O que precisa ser aprovado e o que já foi decidido', 'aprovar aprovacao decisao rejeitar compra'],
  auditorias: ['As verificações marcadas e o resultado de cada item', 'auditoria verificacao checklist conformidade iso'],
  ocorrencias: ['O que saiu do esperado, a causa e o tratamento', 'nao conformidade incidente acidente falha problema'],
  'planos-de-acao': ['O que fazer, quem faz e até quando', '5w2h acao tarefa plano corretiva'],
  melhorias: ['As ideias da equipe e em que pé estão', 'ideia sugestao kaizen inovacao'],
  'calendario-editorial': ['O que vai ao ar em cada canal e em que dia', 'post publicacao instagram linkedin redes sociais marketing'],
  comunicacao: ['Os comunicados para a equipe', 'comunicado aviso informe interno'],
  campanhas: ['O investimento e o resultado de cada campanha', 'marketing anuncio divulgacao'],
  indicadores: ['Os números do mês contra a meta', 'kpi indicador medicao grafico'],
  metas: ['Onde queremos chegar e se estamos no ritmo', 'meta objetivo okr progresso'],
  riscos: ['O que pode dar errado e o tamanho de cada risco', 'risco matriz probabilidade impacto'],
  relatorios: ['As telas da Excelência em planilha, por período', 'relatorio excel planilha exportar'],
  equipe: ['Quanto cada pessoa da Excelência tem na mão', 'carga trabalho pessoas time distribuicao'],
  planejamento: ['As iniciativas do ano por trimestre', 'plano anual trimestre iniciativa estrategia'],
  orcamento: ['Quanto foi previsto e quanto já foi gasto', 'verba gasto custo dinheiro financeiro'],
}

/**
 * Telas e ajustes.
 *
 * `termos` e o que a pessoa pode digitar; `titulo` e o que ela le na
 * lista. `acao` existe para o que NAO e um lugar: trocar o tema
 * acontece ali mesmo, sem sair da tela em que se esta.
 */
const ATALHOS = [
  /* ---------------- telas ---------------- */
  {
    id: 'tela-inicio',
    grupo: 'Telas',
    titulo: 'Página inicial',
    detalhe: 'Panorama, quadro das tarefas e histórico',
    rota: '/app',
    permissao: 'ver_inicio',
    termos: 'inicio home principal tarefas do dia quadro panorama grade agenda avisos',
  },
  /* a aba "Atualizações" da pagina inicial (28/12) */
  {
    id: 'tela-atualizacoes',
    grupo: 'Telas',
    titulo: 'Atualizações',
    detalhe: 'As suas tarefas pendentes, em atraso e concluídas, e as notas recebidas (Página inicial)',
    rota: '/app?aba=atualizacoes',
    permissao: 'ver_inicio',
    termos: 'atualizacoes meu desempenho minhas tarefas pendentes atraso atrasadas concluidas media avaliacao nota prazos meu painel',
  },
  /* o Dashboard saiu da pagina inicial: e a tela da Area da diretoria */
  {
    id: 'tela-dashboard',
    grupo: 'Telas',
    titulo: 'Dashboard',
    detalhe: 'Os números da empresa e o Power BI (Área da diretoria)',
    rota: '/app/diretoria',
    permissao: 'ver_dashboard',
    termos: 'dashboard graficos grafico painel numeros indicadores power bi diretoria tempo de obra prazo',
  },
  {
    id: 'tela-obras',
    grupo: 'Telas',
    titulo: 'Obras',
    detalhe: 'As obras em andamento',
    rota: '/app/obras',
    permissao: 'ver_obras',
    termos: 'obras em andamento abertas roteiro etapas checks servico',
  },
  {
    id: 'tela-clientes',
    grupo: 'Telas',
    titulo: 'Clientes',
    detalhe: 'Cadastro de clientes e setores',
    rota: '/app/clientes',
    permissao: 'ver_clientes',
    termos: 'clientes empresas cadastro contratante setor endereco',
  },
  /* o Ponto: a propria folha (Seu espaco) e a da equipe (Area admin) */
  {
    id: 'tela-ponto',
    grupo: 'Telas',
    titulo: 'Meu ponto',
    detalhe: 'A sua folha de ponto: conferir e assinar (Seu espaço)',
    rota: '/app/ponto',
    permissao: 'ver_ponto',
    termos: 'ponto meu ponto folha de ponto espelho marcacoes horas extras jornada assinatura assinar conferencia batida relogio',
  },
  {
    id: 'tela-ponto-equipe',
    grupo: 'Telas',
    titulo: 'Ponto da equipe',
    detalhe: 'A folha de cada pessoa, as assinaturas e o Importar (Área admin)',
    rota: '/app/ponto/equipe',
    permissao: 'gerenciar_ponto',
    termos: 'ponto da equipe folha de todos assinaturas importar calculo diario excel empresa',
  },
  /* os pedidos de insumos (atualizacao 57) */
  {
    id: 'tela-insumos',
    grupo: 'Telas',
    titulo: 'Pedir insumos',
    detalhe: 'Pedir material e acompanhar os seus pedidos (Seu espaço)',
    rota: '/app/insumos',
    permissao: 'ver_insumos',
    termos: 'insumos insumo pedir material pedido materiais escritorio limpeza luva compra',
  },
  /* as solicitacoes a Excelencia e a Central de Demandas (atualizacao 82) */
  {
    id: 'tela-solicitacoes',
    grupo: 'Telas',
    titulo: 'Solicitações à Excelência',
    detalhe: 'O que você pediu à Excelência, com o status e o prazo (Seu espaço)',
    rota: '/app/solicitacoes',
    permissao: 'ver_solicitacoes',
    termos: 'solicitacoes solicitacao excelencia pedir pedido chamado demanda suporte ajuda minhas avaliar atendimento',
  },
  {
    id: 'tela-solicitacao-nova',
    grupo: 'Telas',
    titulo: 'Nova solicitação à Excelência',
    detalhe: 'Pedir algo à Excelência, escrevendo ou ditando (Seu espaço)',
    rota: '/app/solicitacoes/nova',
    permissao: 'ver_solicitacoes',
    termos: 'nova solicitacao excelencia pedir abrir chamado demanda ditar voz microfone problema melhoria',
  },
  {
    id: 'tela-central-demandas',
    grupo: 'Telas',
    titulo: 'Central de Demandas',
    detalhe: 'Aprovar, distribuir e atender o que pedem à Excelência (Área da excelência)',
    rota: '/app/excelencia/demandas',
    permissao: 'ver_exc_demandas',
    termos: 'central demandas demanda solicitacoes excelencia aprovar rejeitar prioridade prazo horas indicadores regras categorias',
  },
  /* os projetos da Excelencia (atualizacao 88) */
  {
    id: 'tela-projetos',
    grupo: 'Telas',
    titulo: 'Projetos',
    detalhe: 'Os projetos da empresa e o % de avanço de cada um (Gestão da Excelência)',
    rota: '/app/excelencia/projetos',
    permissao: 'ver_exc_projetos',
    termos: 'projetos projeto tipos de projeto avanco andamento porcentagem progresso excelencia gestao',
  },
  /* os treinamentos (atualizacao 67) */
  {
    id: 'tela-treinamentos',
    grupo: 'Telas',
    titulo: 'Treinamentos',
    detalhe: 'Os vídeos de treinamento para assistir (Seu espaço)',
    rota: '/app/treinamentos',
    permissao: 'ver_treinamentos',
    termos: 'treinamento treinamentos trilha trilhas certificado questionario video videos curso aula assistir capacitacao',
  },
  {
    id: 'tela-acompanhar-treinamentos',
    grupo: 'Telas',
    titulo: 'Acompanhar treinamentos',
    detalhe: 'Cadastrar vídeos e ver quem assistiu (Área da excelência)',
    rota: '/app/treinamentos/acompanhamento',
    permissao: 'gerenciar_treinamentos',
    termos: 'treinamento treinamentos trilha trilhas aprendizagem montar acompanhamento andamento quem assistiu cadastrar video excelencia',
  },
  /* os eventos e o LWN Cast (atualizacao 87) */
  {
    id: 'tela-eventos',
    grupo: 'Telas',
    titulo: 'Eventos e LWN Cast',
    detalhe: 'Os eventos internos e externos e os episódios do LWN Cast (Área da excelência)',
    rota: '/app/excelencia/eventos-e-lwn-cast',
    permissao: 'ver_exc_eventos_e_lwn_cast',
    termos: 'eventos evento lwn cast podcast episodio palestra festa confraternizacao feira congresso fotos instagram spotify youtube',
  },
  /* o organograma (atualizacao 59) */
  {
    id: 'tela-organograma',
    grupo: 'Telas',
    titulo: 'Organograma',
    detalhe: 'Os setores, quem lidera cada um e quem está neles (Área admin)',
    rota: '/app/organograma',
    permissao: 'ver_organograma',
    termos: 'organograma hierarquia setores lider lideranca equipe estrutura',
  },
  /* os notebooks e PCs (atualizacao 59) */
  {
    id: 'tela-equipamentos',
    grupo: 'Telas',
    titulo: 'Inventário',
    detalhe: 'Os equipamentos de informática da empresa e com quem está cada um (Área da excelência)',
    rota: '/app/equipamentos',
    permissao: 'ver_equipamentos',
    termos: 'inventario inventário notebook notebooks pc pcs computador computadores desktop monitor equipamento patrimonio tag informatica ti mouse teclado kit headset roteador',
  },
  /* a planta do escritorio, dentro do Inventario (atualizacao 65) */
  {
    id: 'tela-planta',
    grupo: 'Telas',
    titulo: 'Planta do escritório',
    detalhe: 'As salas, os assentos, quem senta em cada um e os itens que estão lá (Inventário)',
    rota: '/app/equipamentos?ver=planta',
    permissao: 'ver_planta',
    termos: 'planta escritorio escritório sala salas mesa mesas cadeira assento assentos posto postos lugar onde senta deco roteador mapa layout',
  },
  /* o historico de cada item e as manutencoes (atualizacao 89) */
  {
    id: 'tela-excelencia-movimentacoes',
    grupo: 'Telas',
    titulo: 'Movimentações',
    detalhe: 'O histórico de cada equipamento: com quem esteve, onde e quem mudou (Inventário)',
    rota: '/app/excelencia/movimentacoes',
    permissao: 'ver_exc_movimentacoes',
    termos: 'movimentacoes movimentações historico histórico rastreio equipamento item quem mudou trocou transferencia inventario',
  },
  {
    id: 'tela-excelencia-manutencoes',
    grupo: 'Telas',
    titulo: 'Manutenções',
    detalhe: 'Os equipamentos em manutenção e os que já voltaram (Inventário)',
    rota: '/app/excelencia/manutencoes',
    permissao: 'ver_exc_manutencoes',
    termos: 'manutencao manutenção manutencoes conserto assistencia tecnica reparo equipamento inventario',
  },
  {
    id: 'tela-insumos-pedidos',
    grupo: 'Telas',
    titulo: 'Insumos',
    detalhe: 'Os pedidos da equipe, o estoque, as movimentações e o consumo (Área admin)',
    rota: '/app/insumos/pedidos',
    permissao: 'gerenciar_insumos',
    termos: 'insumos pedidos da equipe aprovar reprovar entregar entrega material estoque saldo minimo mínimo reposicao reposição previsao previsão consumo perda descarte ajuste movimentacoes movimentações',
  },
  /* a Area da qualidade (atualizacao 58) */
  {
    id: 'tela-documentos',
    grupo: 'Telas',
    titulo: 'Acompanhamento dos documentos',
    detalhe: 'Protocolos, relatórios, documentos gerais e tarefas pelas etapas (Área da qualidade)',
    rota: '/app/qualidade/documentos',
    permissao: 'ver_documentos',
    termos:
      'qualidade documentos documento protocolo relatorio certificado laudo procedimento pop revisao funil etapas ' +
      'tarefas cadastrar distribuir focal point responsavel cliente',
  },
  {
    id: 'tela-minhas-tarefas',
    grupo: 'Telas',
    titulo: 'Minhas tarefas',
    detalhe: 'As tarefas da Qualidade que estão com você (Seu espaço)',
    rota: '/app/tarefas',
    permissao: 'ver_tarefas',
    termos: 'minhas tarefas tarefa qualidade prazo pendente concluir andamento',
  },
  {
    id: 'tela-correio',
    grupo: 'Telas',
    titulo: 'Solicitação de correio',
    detalhe: 'Pedir o envio de documentos pelo correio e acompanhar o rastreio (Área da qualidade)',
    rota: '/app/qualidade/correio',
    permissao: 'ver_correio',
    termos: 'correio correios envio enviar sedex pac carta registrada pasta fisica etiqueta rastreio postagem',
  },
  {
    id: 'tela-encontros',
    grupo: 'Telas',
    titulo: 'Ponto de encontro',
    detalhe: 'O horário e o local de encontro das obras',
    rota: '/app/encontros',
    permissao: 'ver_encontros',
    termos: 'pontos de encontro ponto de encontro horario encontro saida obra local endereco quem vai',
  },
  {
    id: 'tela-frotas-adm',
    grupo: 'Telas',
    titulo: 'Últimas atualizações da frota',
    detalhe: 'Os carros em uso e os que voltaram com problema (Frotas)',
    rota: '/app/frotas/atualizacoes',
    permissao: 'ver_frotas',
    termos: 'frotas ultimas atualizacoes carros em uso atencao tanque combustivel oleo pneus devolvido problema',
  },
  {
    id: 'tela-frotas-localizacao',
    grupo: 'Telas',
    titulo: 'Localização dos carros',
    detalhe: 'Onde está cada carro: em uso, reservado ou na empresa, e quem usou nos dias que passaram (Frotas)',
    rota: '/app/frotas/localizacao',
    permissao: 'ver_frotas',
    termos: 'localizacao onde esta carro carros em uso reservado reservas empresa garagem calendario frotas quem usou',
  },
  /* saiu do menu (e o botao "Concluídas" de Obras), mas a busca ainda abre */
  {
    id: 'tela-concluidas',
    grupo: 'Telas',
    titulo: 'Concluídas',
    detalhe: 'As obras já encerradas (botão em Obras)',
    rota: '/app/concluidas',
    permissao: 'ver_concluidas',
    termos: 'concluidas finalizadas encerradas entregues arquivo historico',
  },
  {
    id: 'tela-avaliacoes',
    grupo: 'Telas',
    titulo: 'Avaliações',
    detalhe: 'As notas das obras e dos clientes',
    rota: '/app/avaliacoes',
    permissao: 'ver_avaliacoes',
    termos: 'avaliacoes notas nota estrelas satisfacao pesquisa desempenho',
  },
  {
    id: 'tela-formularios-equipe',
    grupo: 'Telas',
    titulo: 'Formulários dos colaboradores',
    detalhe: 'Montar um questionário, enviar à equipe e ver as respostas',
    rota: '/app/avaliacoes?formularios=equipe',
    permissao: 'formularios_equipe',
    termos: 'formulario formularios forms questionario enquete pesquisa interna colaborador equipe perguntas respostas',
  },
  {
    id: 'tela-despesas',
    grupo: 'Telas',
    titulo: 'Reembolsos',
    detalhe: 'Enviar despesa, refeição ou bônus (Seu espaço)',
    rota: '/app/despesas',
    permissao: 'ver_despesas',
    termos: 'despesas despesa reembolso gasto recibo comprovante nota fiscal vale transporte combustivel refeicao almoco janta bonus apartamento',
  },
  {
    id: 'tela-turnos',
    grupo: 'Telas',
    titulo: 'Turnos',
    detalhe: 'A escala da equipe por cronograma, dia a dia',
    rota: '/app/turnos',
    permissao: 'ver_turnos',
    termos: 'turnos escala cronograma folga plantao agenda equipe teams horario ponto de encontro',
  },
  {
    id: 'tela-meus-envios',
    grupo: 'Telas',
    titulo: 'Meus envios',
    detalhe: 'O que você já enviou em Despesas, por mês e por ano',
    rota: '/app/despesas/envios',
    permissao: 'ver_despesas',
    termos: 'meus envios despesas enviadas historico reembolso total do mes total anual',
  },
  {
    id: 'tela-envios-gerais',
    grupo: 'Telas',
    titulo: 'Dashboard de reembolso',
    detalhe: 'Os envios gerais: as despesas, refeições e bônus de cada pessoa (Área admin)',
    rota: '/app/despesas/gerais',
    permissao: 'revisar_despesa_geral',
    termos: 'dashboard de reembolso envios gerais despesas da equipe revisar despesa geral reembolsos de todos',
  },
  {
    id: 'tela-frotas',
    grupo: 'Telas',
    titulo: 'Frotas',
    detalhe: 'Saída e devolução dos veículos da empresa',
    rota: '/app/frotas',
    permissao: 'ver_frotas',
    termos: 'frotas frota veiculos veiculo carro carros saida devolucao condutor motorista km quilometragem placa',
  },
  {
    id: 'tela-frotas-registros',
    grupo: 'Telas',
    titulo: 'Saídas e devoluções',
    detalhe: 'Todos os registros de saída, troca e devolução dos veículos',
    rota: '/app/frotas/registros',
    permissao: 'ver_frotas',
    termos: 'saidas devolucoes registros frota veiculos historico rastreabilidade checklist oleo pneus fotos',
  },
  {
    id: 'tela-usuarios',
    grupo: 'Telas',
    titulo: 'Usuários',
    detalhe: 'A equipe, os setores e os cargos',
    rota: '/app/usuarios',
    permissao: 'ver_usuarios',
    termos: 'usuarios equipe pessoas colaboradores funcionarios cargos setores permissoes',
  },
  {
    id: 'tela-excelencia-integracao-e-desligamento',
    grupo: 'Telas',
    titulo: 'Integração e Desligamento',
    detalhe: 'As etapas de quem chegou, o POP da integração e quem saiu (Área da excelência)',
    rota: '/app/excelencia/integracao-e-desligamento',
    permissao: 'ver_exc_integracao_e_desligamento',
    termos: 'integracao desligamento novos colaboradores contratados admissao etapas pop procedimento onboarding excelencia',
  },
  /* as telas da atualizacao 93 */
  {
    id: 'tela-suporte',
    grupo: 'Telas',
    titulo: 'Suporte de TI',
    detalhe: 'Abrir um chamado e acompanhar os seus (Seu espaço)',
    rota: '/app/suporte',
    permissao: 'ver_suporte',
    termos: 'suporte ti chamado chamados computador internet impressora senha ajuda problema',
  },
  {
    id: 'tela-minhas-avaliacoes',
    grupo: 'Telas',
    titulo: 'Minhas avaliações',
    detalhe: 'As avaliações para responder e as suas notas (Seu espaço)',
    rota: '/app/minhas-avaliacoes',
    permissao: 'ver_minhas_avaliacoes',
    termos: 'avaliacao avaliacoes desempenho prova nota responder',
  },
  {
    id: 'tela-excelencia-chamados',
    grupo: 'Telas',
    titulo: 'Chamados',
    detalhe: 'Os chamados de TI da equipe (Área da excelência)',
    rota: '/app/excelencia/chamados',
    permissao: 'ver_exc_chamados',
    termos: 'chamado suporte ti atendimento excelencia',
  },
  {
    id: 'tela-excelencia-desenvolvimento',
    grupo: 'Telas',
    titulo: 'Desenvolvimento',
    detalhe: 'O quadro do que muda no site (Área da excelência)',
    rota: '/app/excelencia/desenvolvimento',
    permissao: 'ver_exc_desenvolvimento',
    termos: 'quadro kanban melhorias correcao versao site excelencia',
  },
  {
    id: 'tela-excelencia-licencas',
    grupo: 'Telas',
    titulo: 'Licenças',
    detalhe: 'Programas, documentos, links e acessos, com o vencimento (Área da excelência)',
    rota: '/app/excelencia/licencas',
    permissao: 'ver_exc_licencas',
    termos: 'licenca vencimento software senha login contrato documento excelencia',
  },
  {
    id: 'tela-excelencia-seguranca-digital',
    grupo: 'Telas',
    titulo: 'Segurança Digital',
    detalhe: 'O que protege o site e para que serve (Área da excelência)',
    rota: '/app/excelencia/seguranca-digital',
    permissao: 'ver_exc_seguranca_digital',
    termos: 'seguranca protecao recaptcha criptografia senha cookie excelencia',
  },
  {
    id: 'tela-excelencia-saude-do-site',
    grupo: 'Telas',
    titulo: 'Saúde do Site',
    detalhe: 'O que deu erro, a versão no ar e o backup (Área da excelência)',
    rota: '/app/excelencia/saude-do-site',
    permissao: 'ver_exc_saude_do_site',
    termos: 'erro falha bug versao backup copia seguranca restaurar recuperar banco sharepoint excelencia',
  },
  {
    id: 'tela-excelencia-avaliacao-de-desempenho',
    grupo: 'Telas',
    titulo: 'Avaliação de Desempenho',
    detalhe: 'Montar, publicar e ver as notas (Área da excelência)',
    rota: '/app/excelencia/avaliacao-de-desempenho',
    permissao: 'ver_exc_avaliacao_de_desempenho',
    termos: 'prova formulario teste nota cronometro colaborador excelencia',
  },
  {
    id: 'tela-excelencia-desenvolvimento-e-cultura',
    grupo: 'Telas',
    titulo: 'Desenvolvimento e Cultura',
    detalhe: 'Os planos de desenvolvimento e os reconhecimentos (Área da excelência)',
    rota: '/app/excelencia/desenvolvimento-e-cultura',
    permissao: 'ver_exc_desenvolvimento_e_cultura',
    termos: 'pdi plano carreira reconhecimento elogio mural cultura excelencia',
  },
  /* as telas de /app/excelencia/<id> (atualizacao 95) */
  ...TELAS_DA_AREA.map((tela) => ({
    id: `tela-excelencia-${tela.id}`,
    grupo: 'Telas',
    titulo: tela.rotulo,
    detalhe: `${NA_AREA[tela.id][0]} (Área da excelência)`,
    rota: tela.rota,
    permissao: tela.permissao,
    termos: `${tela.rotulo} ${NA_AREA[tela.id][1]} excelencia`,
  })),
  {
    id: 'tela-config',
    grupo: 'Telas',
    titulo: 'Configurações',
    detalhe: 'Sua conta e as preferências do sistema',
    rota: '/app/configuracoes',
    termos: 'configuracoes ajustes preferencias opcoes conta perfil minha conta',
  },

  /* ---------------- o tema: acontece na hora ---------------- */
  {
    id: 'tema-claro',
    grupo: 'Aparência',
    titulo: 'Modo claro',
    detalhe: 'Troca o tema agora',
    acao: 'tema:light',
    termos: 'modo claro tema claro dia luz branco light aparencia',
  },
  {
    id: 'tema-escuro',
    grupo: 'Aparência',
    titulo: 'Modo noturno',
    detalhe: 'Troca o tema agora',
    acao: 'tema:dark',
    termos: 'modo escuro noturno modo noturno noite tema escuro preto dark aparencia',
  },

  /* ---------------- ajustes, todos em Configuracoes ---------------- */
  {
    id: 'cfg-foto',
    grupo: 'Ajustes',
    titulo: 'Foto de perfil',
    detalhe: 'Em Configurações › Sua conta',
    rota: '/app/configuracoes',
    termos: 'foto imagem avatar retrato perfil enquadramento trocar foto',
  },
  {
    id: 'cfg-nome',
    grupo: 'Ajustes',
    titulo: 'Nome completo',
    detalhe: 'Em Configurações › Sua conta',
    rota: '/app/configuracoes',
    termos: 'nome completo meu nome',
  },
  {
    id: 'cfg-email',
    grupo: 'Ajustes',
    titulo: 'E-mail',
    detalhe: 'Em Configurações › Sua conta',
    rota: '/app/configuracoes',
    termos: 'email e-mail correio endereco eletronico',
  },
  {
    id: 'cfg-telefone',
    grupo: 'Ajustes',
    titulo: 'Telefone',
    detalhe: 'Em Configurações › Sua conta',
    rota: '/app/configuracoes',
    termos: 'telefone celular numero contato whatsapp ddd',
  },
  {
    id: 'cfg-nascimento',
    grupo: 'Ajustes',
    titulo: 'Data de nascimento',
    detalhe: 'Em Configurações › Sua conta',
    rota: '/app/configuracoes',
    termos: 'nascimento aniversario data de nascimento idade',
  },
  {
    id: 'cfg-cpf',
    grupo: 'Ajustes',
    titulo: 'CPF',
    detalhe: 'Em Configurações › Sua conta',
    rota: '/app/configuracoes',
    termos: 'cpf documento numero do documento',
  },
  {
    id: 'cfg-setor',
    grupo: 'Ajustes',
    titulo: 'Setor e cargo',
    detalhe: 'Em Configurações › Sua conta',
    rota: '/app/configuracoes',
    termos: 'setor cargo funcao area departamento titulo',
  },
  {
    id: 'cfg-senha',
    grupo: 'Ajustes',
    titulo: 'Trocar a senha',
    detalhe: 'Em Configurações › Senha',
    rota: '/app/configuracoes',
    termos: 'senha trocar senha alterar senha nova senha password seguranca',
  },
  {
    id: 'cfg-outlook',
    grupo: 'Ajustes',
    titulo: 'Conta Microsoft (Outlook)',
    detalhe: 'Em Configurações',
    rota: '/app/configuracoes',
    termos: 'outlook microsoft conta microsoft vincular entrar com office 365',
  },
]

/**
 * Quanto um texto responde ao que foi digitado.
 *
 * Tres degraus, e nao um "achou/nao achou": digitar "sao" tem de
 * trazer "São Paulo Engenharia" ANTES de "Construtora Vista de São
 * Sebastiao", senao a lista fica na ordem do banco e quem procura
 * continua procurando.
 *
 *   3  comeca com o termo
 *   2  alguma palavra comeca com o termo
 *   1  aparece em algum lugar
 *   0  nao aparece
 */
function nota(texto, alvo) {
  const t = semAcento(texto)
  if (!t) return 0
  if (t.startsWith(alvo)) return 3
  if (t.includes(` ${alvo}`)) return 2
  return t.includes(alvo) ? 1 : 0
}

/** A melhor nota entre varios campos. */
const melhor = (campos, alvo) => Math.max(0, ...campos.map((c) => nota(c, alvo)))

const TETO_POR_GRUPO = 5

/**
 * A busca.
 *
 * `pode` filtra por permissao: quem nao enxerga Concluidas nao acha
 * obra concluida aqui — a barra de busca nao e uma porta dos fundos
 * para o que a aba da frente esconde.
 */
/** O nome da tela de um endereco ('/core/app/obras/812' -> 'Obras'); sem nome conhecido, o proprio endereco. */
export function nomeDaTela(caminho) {
  const rota = String(caminho ?? '').replace(/^\/core(?=\/|$)/, '') || '/'
  const tela = ATALHOS.filter((a) => a.rota && !a.rota.includes('?') && (rota === a.rota || rota.startsWith(`${a.rota}/`))).sort(
    (a, b) => b.rota.length - a.rota.length,
  )[0]
  /* '/app' e comeco de todas: so vale para ela mesma */
  return tela && (tela.rota !== '/app' || rota === '/app') ? tela.titulo : rota
}

export function procurar(termo, dados) {
  const alvo = semAcento(termo).trim()
  if (alvo.length < 2) return []

  const {
    clientes = [],
    obras = [],
    equipe = [],
    concluida = () => false,
    clientePorId = () => null,
    pode = () => true,
  } = dados ?? {}

  const achados = []

  /* ---------------- clientes ---------------- */
  if (pode('ver_clientes')) {
    /* o cliente com unidade nao tem cidade: o detalhe diz quantas */
    const unidades = new Map()
    clientes.forEach((c) => c.matrizId && unidades.set(String(c.matrizId), (unidades.get(String(c.matrizId)) ?? 0) + 1))
    for (const c of clientes) {
      const peso = melhor([c.nome, c.cidade, c.estado, c.cnpj], alvo)
      if (!peso) continue
      const quantas = unidades.get(String(c.id)) ?? 0
      achados.push({
        grupo: 'Clientes',
        id: `cliente-${c.id}`,
        titulo: c.nome,
        detalhe: enderecoNasUnidades(quantas)
          ? `${quantas} unidade${quantas === 1 ? '' : 's'}`
          : localDoEndereco(c) || 'Sem cidade cadastrada',
        rota: '/app/clientes',
        destacar: c.nome,
        peso,
      })
    }
  }

  /* ---------------- obras ----------------
     O nome do cliente entra na busca da obra de proposito: uma obra
     nao tem nome proprio — ela e "a proposta 214 da Eurofirma". Quem
     digita "eurofirma" quer o cliente E as obras dele, e nao ter de
     adivinhar o numero da proposta. */
  for (const o of obras) {
    const fechada = concluida(o)
    if (!pode(fechada ? 'ver_concluidas' : 'ver_obras')) continue

    const cliente = clientePorId(o.clienteId)
    const peso = melhor([o.proposta, o.descricao, cliente?.nome, tituloDaObra(o, cliente)], alvo)
    if (!peso) continue

    achados.push({
      grupo: 'Obras',
      id: `obra-${o.id}`,
      titulo: tituloDaObra(o, cliente),
      detalhe: o.descricao?.trim() || (fechada ? 'Obra concluída' : 'Obra em andamento'),
      etiqueta: fechada ? 'Concluída' : 'Em aberto',
      fechada,
      rota: fechada ? `/app/concluidas/${o.id}` : `/app/obras/${o.id}`,
      peso,
    })
  }

  /* ---------------- pessoas ---------------- */
  if (pode('ver_usuarios')) {
    for (const p of equipe) {
      const peso = melhor([p.nome, p.email, p.cargoNome, p.cargoTitulo], alvo)
      if (!peso) continue
      achados.push({
        grupo: 'Pessoas',
        id: `pessoa-${p.id}`,
        titulo: p.nome,
        detalhe: p.cargoTitulo || p.cargoNome || p.email || 'Equipe',
        rota: '/app/usuarios',
        destacar: p.nome,
        peso,
      })
    }
  }

  /* ---------------- telas, aparencia e ajustes ---------------- */
  for (const a of ATALHOS) {
    const liberado = a.todas
      ? a.todas.every((p) => pode(p))
      : a.permissoes
        ? a.permissoes.some((p) => pode(p))
        : a.permissao
          ? pode(a.permissao)
          : true
    if (!liberado) continue

    const peso = Math.max(nota(a.titulo, alvo), nota(a.termos, alvo) ? 2 : 0)
    if (!peso) continue
    achados.push({ ...a, peso })
  }

  /* ---------------- a ordem e o teto ----------------
     Sem teto, digitar "a" traria o cadastro inteiro e a lista viraria
     uma segunda tela de clientes. Cinco por grupo e o que cabe na
     altura da caixa sem rolagem. */
  const ordem = ['Clientes', 'Obras', 'Pessoas', 'Aparência', 'Ajustes', 'Telas']
  const porGrupo = new Map(ordem.map((g) => [g, []]))

  for (const item of achados.sort((a, b) => b.peso - a.peso || a.titulo.localeCompare(b.titulo))) {
    const balde = porGrupo.get(item.grupo)
    if (balde && balde.length < TETO_POR_GRUPO) balde.push(item)
  }

  return ordem.flatMap((g) => porGrupo.get(g) ?? [])
}

/** Os grupos na ordem em que aparecem, para a tela desenhar os titulos. */
export function agrupar(resultados) {
  const grupos = []
  for (const r of resultados) {
    const ultimo = grupos[grupos.length - 1]
    if (ultimo && ultimo.nome === r.grupo) ultimo.itens.push(r)
    else grupos.push({ nome: r.grupo, itens: [r] })
  }
  return grupos
}
