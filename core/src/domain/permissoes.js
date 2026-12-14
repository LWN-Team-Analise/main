/* ============================================================
   Permissoes do SETOR.

   O vocabulario desta versao, porque os dois se parecem:

     SETOR — o grupo da equipe (Comercial, Excelência, GQ...).
             E ele que carrega as permissoes, a cor e os cards
             da obra. No banco continua sendo a tabela `cargo`,
             e no codigo continua com esse nome: renomear a
             tabela derrubaria as chaves estrangeiras de meia
             duzia de outras sem mudar nada do que o sistema
             faz. Na TELA, ele se chama Setor.
     CARGO — o que a pessoa e dentro do setor (Analista,
             Coordenador). Tem cadastro proprio (tabela
             `cargo_titulo`), nao tem cor e nao decide permissao
             nenhuma. Quem cadastra e quem ATRIBUI um cargo a
             alguem e so quem tem `editar_cargo_titulo`.

   Sao dois grupos de permissao:

     VISUALIZACAO — que abas o setor enxerga no menu;
     ALTERACAO    — o que ele pode mexer dentro delas.

   A regra que amarra os dois: alteracao SEMPRE depende da
   visualizacao correspondente. Se o setor nao ve Obras, ele
   nao edita obra, nem etapa, nem card, nem check — a tela
   trava sozinha (`dependeDe`) e o servidor recusa igual.
   O que estava marcado dentro da aba desmarcada fica GUARDADO
   (sem valer) e volta com ela — ver `separar`, mais abaixo.

   Setor novo nasce com a lista VAZIA: quem administra marca
   uma a uma. A unica excecao e o setor com `acessoTotal`
   (diretoria), que passa por tudo sem depender da lista.
   ============================================================ */

/**
 * As abas e os poderes de dentro do Almoxarife, com a chave que o
 * lwncontrol usava (PERMISSOES_MODULOS, em public/almoxarife). No main
 * cada uma vira `almox_<chave>`, embaixo de "Almoxarife".
 *
 * "manutencao_somente_leitura" e uma RESTRICAO, nao um acesso: o setor
 * ve a Manutencao inteira, mas nao mexe. Por isso o acesso total nao a
 * ganha (ver db/atualizacao-38.sql.txt, a view almox.usuarios).
 * "responsavel_obra" era uma marca do CARGO no lwncontrol (quem pode ser
 * escolhido como responsavel da O.S. e receber remanejamento).
 */
export const ALMOXARIFE_MODULOS = [
  ['dashboard', 'Painel'],
  ['solicitacoes', 'Solicitação de OS'],
  ['gerenciar_os', 'Editar OS (ver todas, editar e excluir)'],
  ['aprovar_todas_os', 'Aprovar / editar qualquer OS'],
  ['conferencia', 'Retirada de OS'],
  ['separar_tags', 'Separar TAGs / bipagem de OS'],
  ['devolutiva', 'Devolutiva de OS'],
  ['conferir_devolucao', 'Conferir devolução (checar o que voltou da obra)'],
  ['prorrogar_os', 'Solicitar prorrogação de OS'],
  ['aceitar_prorrogacao', 'Aceitar prorrogação (aprovar, editar ou rejeitar)'],
  ['aprovar_remanejamento', 'Aprovar remanejamento'],
  ['concluidos', 'OS concluídas'],
  ['certificados', 'Certificados'],
  ['baias', 'Localização'],
  ['instrumentos', 'Inventário'],
  ['remanejamento', 'Remanejamento'],
  ['calibracao', 'Calibração'],
  ['relatorios', 'Dashboard do Almoxarife (página inicial)'],
  ['manutencao', 'Manutenção'],
  ['manutencao_somente_leitura', 'Manutenção — apenas visualizar'],
  ['responsavel_obra', 'Pode ser responsável por obra (OS e remanejamento)'],
]

/** Toda permissao de visualizacao. A ordem e a que aparece na tela. */
export const VISUALIZACAO = [
  { chave: 'ver_inicio', rotulo: 'Página inicial', rota: '/app' },
  { chave: 'ver_obras', rotulo: 'Obras', rota: '/app/obras' },
  { chave: 'ver_clientes', rotulo: 'Clientes', rota: '/app/clientes' },
  /* o Ponto (a folha de ponto: cada um ve e assina a propria) e os Pontos
     de encontro das obras, no menu principal (atualizacao 55: a area
     Administrativo saiu; ver_ponto foi para todos os setores) */
  { chave: 'ver_ponto', rotulo: 'Ponto', rota: '/app/ponto' },
  { chave: 'ver_encontros', rotulo: 'Ponto de encontro', rota: '/app/encontros' },
  { chave: 'ver_concluidas', rotulo: 'Concluídas', rota: '/app/concluidas' },
  { chave: 'ver_despesas', rotulo: 'Reembolso', rota: '/app/despesas' },
  /* os pedidos de insumos (atualizacao 57): cada um pede o material que
     precisa e acompanha os seus (Seu espaco > Pedir insumos). Atender os de
     todos e `gerenciar_insumos`, embaixo */
  { chave: 'ver_insumos', rotulo: 'Insumos', rota: '/app/insumos' },
  /* os treinamentos (atualizacao 67): cada um ve e assiste os seus (Seu
     espaco > Treinamentos). Cadastrar e acompanhar quem assistiu e
     `gerenciar_treinamentos`, embaixo. A 67 deu a todo setor */
  { chave: 'ver_treinamentos', rotulo: 'Treinamentos', rota: '/app/treinamentos' },
  { chave: 'ver_frotas', rotulo: 'Frotas', rota: '/app/frotas' },
  /* o Almoxarife (o antigo lwncontrol, atualizacao 38): a aba abre a tela
     dele, em /almoxarife. As abas de dentro dele sao as almox_* de baixo */
  { chave: 'ver_almoxarife', rotulo: 'Almoxarife', rota: '/app/almoxarife' },
  { chave: 'ver_comercial', rotulo: 'Comercial', rota: '/app/comercial' },
  /* a Area da qualidade (atualizacao 58): o acompanhamento dos documentos
     (protocolos, relatorios e gerais, em funil como o Comercial) e as
     solicitacoes de correio. Mexer nos documentos e atender os envios sao
     as alteracoes de baixo */
  { chave: 'ver_documentos', rotulo: 'Acompanhamento dos documentos', rota: '/app/qualidade/documentos' },
  { chave: 'ver_correio', rotulo: 'Solicitação de correio', rota: '/app/qualidade/correio' },
  { chave: 'ver_turnos', rotulo: 'Turnos', rota: '/app/turnos' },
  { chave: 'ver_avaliacoes', rotulo: 'Avaliações', rota: '/app/avaliacoes' },
  /* os notebooks e PCs da empresa, na Area da excelencia (atualizacao 59) */
  { chave: 'ver_equipamentos', rotulo: 'Inventário', rota: '/app/equipamentos' },
  /* a aba Usuarios: ver a equipe (os cards, o setor, o cargo, o contato).
     Cadastrar, editar e excluir continuam nas alteracoes de baixo */
  { chave: 'ver_usuarios', rotulo: 'Usuários', rota: '/app/usuarios' },
  { chave: 'ver_avisos', rotulo: 'Enviar avisos', rota: null },
]

/**
 * Toda permissao de alteracao.
 *
 * `dependeDe` e a permissao de visualizacao que ela exige. Sem
 * aquela marcada, esta fica travada na tela e cai fora na hora de
 * salvar — nao adianta o cargo poder editar obra se ele nem
 * consegue abrir a aba.
 */
export const ALTERACAO = [
  /* O Dashboard da pagina inicial: os numeros da empresa inteira (tempo
     de obra, prazo, despesas) e a exportacao para o Power BI. Nao e de
     todo mundo — por isso tem chave propria, embaixo de "Pagina inicial":
     sem ela, a pessoa ve a Grade e o Quadro, e a aba Dashboard some. */
  { chave: 'ver_dashboard', rotulo: 'Ver dashboard (gráficos)', dependeDe: 'ver_inicio' },
  /* o Historico embaixo da Grade (o que ja foi feito). Todo setor que ja
     via a pagina inicial ganhou esta junto (atualizacao 27); a tela da TV
     nao tem. */
  { chave: 'ver_historico', rotulo: 'Ver histórico', dependeDe: 'ver_inicio' },
  { chave: 'editar_usuario', rotulo: 'Adicionar / editar usuário', dependeDe: 'ver_usuarios' },
  { chave: 'editar_cargo', rotulo: 'Adicionar / editar setor', dependeDe: 'ver_usuarios' },
  { chave: 'editar_cargo_titulo', rotulo: 'Adicionar / editar cargo', dependeDe: 'ver_usuarios' },
  /* o CPF dos colegas: incluir, corrigir e tirar, no editar usuario. Antes
     era trava de setor (so a diretoria); o proprio CPF cada um mexe em
     Configuracoes */
  { chave: 'editar_cpf', rotulo: 'Incluir / editar / excluir CPF', dependeDe: 'ver_usuarios' },
  /* o "!" nos cards de Usuarios: quem ainda nao trocou a senha padrao */
  { chave: 'ver_senha_padrao', rotulo: 'Ver quem não alterou a senha padrão', dependeDe: 'ver_usuarios' },
  /* o ORGANOGRAMA (atualizacao 59): quem ve a equipe ve o organograma; esta
     muda a que setor cada um responde e quem lidera */
  { chave: 'editar_organograma', rotulo: 'Atualizar o organograma', dependeDe: 'ver_usuarios' },
  {
    chave: 'aviso_usuario_novo',
    rotulo: 'Receber no Teams: colaborador novo cadastrado',
    curto: 'Colaborador novo cadastrado',
    dependeDe: 'ver_usuarios',
    aviso: true,
  },
  /* o Ponto (`ver_ponto`): cada um ve e assina a propria folha. Com esta,
     aparece o seletor de pessoa (ver a folha de qualquer um, com CPF e PIS,
     como no espelho), o Importar do Calculo Diario e o Excel da empresa
     inteira. Assinar continua sendo so a propria folha (atualizacao 51; a
     API confere em server/routes/ponto.js). Mora embaixo do Ponto desde a
     atualizacao 55 */
  { chave: 'gerenciar_ponto', rotulo: 'Ver a folha de ponto de todos e importar', dependeDe: 'ver_ponto' },
  { chave: 'editar_avaliacoes', rotulo: 'Adicionar / editar avaliações e enviar formulários ao cliente', dependeDe: 'ver_avaliacoes' },
  /* as RESPOSTAS dos formularios do cliente (atualizacao 69): so quem tem
     esta ve o que o cliente respondeu e a nota (a Excelencia). Sem ela,
     Avaliacoes > Formularios mostra so em que pe esta cada envio */
  { chave: 'ver_respostas_cliente', rotulo: 'Ver as respostas dos formulários do cliente', dependeDe: 'ver_avaliacoes' },
  /* cadastrar os treinamentos (o video e quem deve assistir) e acompanhar
     quem nao iniciou, quem esta assistindo e quem terminou (atualizacao 67:
     a Excelencia e o acesso total) */
  {
    chave: 'gerenciar_treinamentos',
    rotulo: 'Cadastrar treinamentos e acompanhar quem assistiu',
    dependeDe: 'ver_treinamentos',
  },
  { chave: 'editar_equipamentos', rotulo: 'Adicionar / editar o inventário', dependeDe: 'ver_equipamentos' },
  /* a PLANTA do escritorio, dentro do Inventario (atualizacao 65): as salas,
     as mesas e cadeiras, os postos, quem senta em cada um e os itens que
     estao la. A 65 deu a primeira a quem ve o inventario e a segunda a quem
     edita */
  { chave: 'ver_planta', rotulo: 'Ver a planta do escritório', dependeDe: 'ver_equipamentos' },
  {
    chave: 'editar_planta',
    rotulo: 'Editar a planta (salas, mesas, cadeiras, postos e os itens deles)',
    dependeDe: 'ver_equipamentos',
  },
  { chave: 'editar_clientes', rotulo: 'Adicionar / editar clientes', dependeDe: 'ver_clientes' },
  /* a planilha do Excel com o cadastro inteiro (Clientes > Exportar) */
  { chave: 'exportar_clientes', rotulo: 'Exportar clientes (Excel)', dependeDe: 'ver_clientes' },
  /* criar a obra (o card em Obras) e permissao propria (atualizacao 37):
     so o Comercial e o acesso total criam. A `editar_obras` continua
     mexendo na obra que ja existe (anexos, etiquetas, concluir) */
  { chave: 'criar_obras', rotulo: 'Criar obra', dependeDe: 'ver_obras' },
  { chave: 'editar_obras', rotulo: 'Editar obras', dependeDe: 'ver_obras' },
  /* cancelar a obra aberta, com o motivo (atualizacao 59): ela fecha como
     a concluida, mas fica marcada como cancelada. A 59 deu a quem cria obra */
  { chave: 'cancelar_obras', rotulo: 'Cancelar obra (com o motivo)', dependeDe: 'ver_obras' },
  /* As NOTIFICACOES NO TEAMS (`aviso: true`): moram na aba "Notificações"
     da tela do setor, e nao na das permissoes. Sao aviso, e nao acesso:
     vale so o setor que tem a chave marcada — o acesso total nao entra
     sozinho. `curto` e o nome na aba das notificacoes, onde o "Receber no
     Teams" ja esta no titulo.

     As do prazo da EXECUCAO sao da atualizacao 59: a 59 deu a primeira ao
     Administrativo (quem revisa as despesas de todos) e a segunda ao
     Comercial (quem edita negocio). As outras nasceram vazias (04/12):
     quem administra marca o setor que deve receber. */
  { chave: 'aviso_obra_nova', rotulo: 'Receber no Teams: obra nova criada', curto: 'Obra nova criada', dependeDe: 'ver_obras', aviso: true },
  {
    chave: 'aviso_prazo_obra',
    rotulo: 'Receber no Teams: obra prolongada ou terminada antes do prazo (hospedagem)',
    curto: 'Obra prolongada ou terminada antes do prazo (hospedagem)',
    dependeDe: 'ver_obras',
    aviso: true,
  },
  {
    chave: 'aviso_aditivo_obra',
    rotulo: 'Receber no Teams: obra prolongada e o motivo (aditivo)',
    curto: 'Obra prolongada e o motivo (aditivo)',
    dependeDe: 'ver_obras',
    aviso: true,
  },
  {
    chave: 'aviso_obra_concluida',
    rotulo: 'Receber no Teams: obra concluída',
    curto: 'Obra concluída',
    dependeDe: 'ver_obras',
    aviso: true,
  },
  {
    chave: 'aviso_obra_cancelada',
    rotulo: 'Receber no Teams: obra cancelada e o motivo',
    curto: 'Obra cancelada e o motivo',
    dependeDe: 'ver_obras',
    aviso: true,
  },
  { chave: 'excluir_concluidas', rotulo: 'Excluir obra concluída', dependeDe: 'ver_concluidas' },
  /* marca os checks de qualquer setor e nao espera a etapa anterior fechar */
  { chave: 'check_todas_etapas', rotulo: 'Check em todas as etapas', dependeDe: 'ver_obras' },
  /* o check e de quem esta NA OBRA (Membros > Incluir membro; quem ja
     marcou check nela tambem conta). Com esta, o setor marca os checks
     dele em qualquer obra, sem ser incluido (atualizacao 37) */
  { chave: 'check_todas_obras', rotulo: 'Marcar check em obra sem ser membro', dependeDe: 'ver_obras' },
  /* concluir o check que PEDE informacao (a resposta Sim/Nao, o horario,
     os ensaios, o prazo da execucao, o documento da proposta, a reserva
     e a retirada do carro) sem preencher a informacao (atualizacao 36).
     Nao abre o check de outro setor: quem marca o que continua sendo a
     regra de sempre (podeEditarCheck). Vale tambem para os quatro checks
     da O.S., que fora daqui so o LWN Control marca */
  { chave: 'check_sem_informacao', rotulo: 'Concluir check sem preencher a informação', dependeDe: 'ver_obras' },
  { chave: 'editar_etapa', rotulo: 'Adicionar / alterar etapa', dependeDe: 'ver_obras' },
  { chave: 'editar_cards', rotulo: 'Adicionar / alterar cards', dependeDe: 'ver_obras' },
  { chave: 'editar_cargos_card', rotulo: 'Adicionar / alterar setores no card', dependeDe: 'ver_obras' },
  { chave: 'editar_checks', rotulo: 'Adicionar / alterar checks', dependeDe: 'ver_obras' },
  /* a data limite de um check (ou de uma etapa inteira) dentro de cada
     obra, e o prazo final da execucao. E ela que muda a cor do card do
     quadro quando o prazo aperta ou vence */
  { chave: 'definir_prazos', rotulo: 'Pode definir prazo para checks', dependeDe: 'ver_obras' },
  /* o catalogo de ensaios de onde o Planejamento de ensaios escolhe */
  { chave: 'gerenciar_ensaios', rotulo: 'Adicionar / editar ensaios', dependeDe: 'ver_obras' },
  /* membro parcial: quem foi a obra sem marcar check e foi incluido a
     mao (atualizacao 30). INCLUIR (o "Incluir membro" da tela de Membros)
     e a primeira — antes qualquer um que via Obras incluia; a atualizacao
     63 deu a todo setor que ve Obras. A pessoa incluida aceita ou recusa;
     TIRAR da obra depois e a segunda */
  { chave: 'incluir_membro_obra', rotulo: 'Incluir usuários na obra', dependeDe: 'ver_obras' },
  { chave: 'excluir_membro_parcial', rotulo: 'Excluir membro parcial da obra', dependeDe: 'ver_obras' },
  /* o aviso de pendencia dentro da obra (o sininho dos setores). O quadro
     de avisos e a agenda da pagina inicial sao da PESSOA (PESSOAIS) */
  { chave: 'enviar_avisos', rotulo: 'Enviar avisos de pendência nas obras', dependeDe: 'ver_avisos' },
  /* Despesas: ver a aba Reembolsos (`ver_despesas`) ja e ENVIAR as proprias
     despesas, refeicoes e bonus e ver os proprios envios, como o Meu ponto.
     A `alterar_despesas` (enviar) saiu em 02/12: setor que so tinha a aba
     via os envios e nao conseguia enviar. Abrir os envios dos OUTROS e
     `revisar_despesa_geral`; EXCLUIR um lancamento e a ultima — os proprios,
     ou os de qualquer um quando o setor tambem revisa. */
  { chave: 'revisar_despesa_geral', rotulo: 'Revisar despesa geral', dependeDe: 'ver_despesas' },
  { chave: 'excluir_despesas', rotulo: 'Excluir lançamento de despesa', dependeDe: 'ver_despesas' },
  /* os valores pre-definidos do reembolso (almoco, janta, bonus
     apartamento...) e quais tipos sao pre-definidos */
  { chave: 'definir_valores_reembolso', rotulo: 'Editar valores pré-definidos', dependeDe: 'ver_despesas' },
  {
    chave: 'aviso_reembolso_enviado',
    rotulo: 'Receber no Teams: reembolso enviado (despesa, refeição ou bônus)',
    curto: 'Reembolso enviado (despesa, refeição ou bônus)',
    dependeDe: 'ver_despesas',
    aviso: true,
  },
  /* a lista de TODOS os pedidos de insumos (Area admin > Insumos): aprovar,
     reprovar com o motivo, reabrir e excluir (atualizacao 57) */
  { chave: 'gerenciar_insumos', rotulo: 'Aprovar / reprovar pedidos de insumos', dependeDe: 'ver_insumos' },
  /* o pedido novo no Teams, com os itens pedidos (um envio pode ter varios) */
  {
    chave: 'aviso_insumo_pedido',
    rotulo: 'Receber no Teams: pedido de insumos, com os itens pedidos',
    curto: 'Pedido de insumos, com os itens pedidos',
    dependeDe: 'ver_insumos',
    aviso: true,
  },
  /* Frotas: ver a aba e os registros de todos os veiculos e
     `ver_frotas`; dar SAIDA e DEVOLUCAO e `registrar_frota`;
     cadastrar e editar os veiculos (e corrigir o KM atual de um
     deles) e `editar_veiculos`. */
  { chave: 'registrar_frota', rotulo: 'Registrar saída e devolução de veículo', dependeDe: 'ver_frotas' },
  { chave: 'editar_veiculos', rotulo: 'Adicionar / editar veículos', dependeDe: 'ver_frotas' },
  /* apagar uma saida, troca ou devolucao registrada (Saidas e devolucoes) */
  { chave: 'excluir_registro_frota', rotulo: 'Excluir saída e devolução', dependeDe: 'ver_frotas' },
  /* o carro RESERVADO para a obra so sai a partir do primeiro dia da
     execucao; quem tem esta concede o carro antes, liberando a retirada na
     vespera (atualizacao 54, o check "Reserva de carro") */
  { chave: 'conceder_carro', rotulo: 'Conceder o carro: liberar a retirada na véspera da obra', dependeDe: 'ver_frotas' },
  /* quem RECEBE no Teams o aviso da devolucao com o tanque abaixo da
     metade (atualizacao 39). E aviso, e nao acesso: vale so para o setor
     que tem a chave marcada — o acesso total nao entra sozinho */
  {
    chave: 'alerta_combustivel_frota',
    rotulo: 'Receber alerta no Teams: devolução com menos de 50% de combustível',
    curto: 'Devolução com menos de 50% de combustível',
    dependeDe: 'ver_frotas',
    aviso: true,
  },
  /* os PROBLEMAS e as MANUTENCOES do carro (atualizacao 59). Relatar um
     problema e de quem ve a Frota; resolver e lancar o custo da manutencao
     e desta. A de aviso e como a do combustivel: so a chave marcada conta
     (o Administrativo e a lideranca tecnica) */
  { chave: 'manutencao_frota', rotulo: 'Lançar manutenção (custo) e resolver problema do carro', dependeDe: 'ver_frotas' },
  {
    chave: 'aviso_problema_frota',
    rotulo: 'Receber no Teams: problema relatado no carro',
    curto: 'Problema relatado no carro',
    dependeDe: 'ver_frotas',
    aviso: true,
  },
  /* o carro chegando no KM da proxima troca, marcada na manutencao
     (atualizacao 68): a 1.000 km dela e quando passa — para programar a
     parada. Dada aos setores que ja tinham aviso_problema_frota */
  {
    chave: 'aviso_troca_frota',
    rotulo: 'Receber no Teams: carro chegando no km da próxima troca',
    curto: 'Carro chegando no km da próxima troca',
    dependeDe: 'ver_frotas',
    aviso: true,
  },
  {
    chave: 'aviso_reserva_carro',
    rotulo: 'Receber no Teams: carro reservado para uma obra',
    curto: 'Carro reservado para uma obra',
    dependeDe: 'ver_frotas',
    aviso: true,
  },
  {
    chave: 'aviso_saida_frota',
    rotulo: 'Receber no Teams: saída e devolução de veículo',
    curto: 'Saída e devolução de veículo',
    dependeDe: 'ver_frotas',
    aviso: true,
  },
  /* Almoxarife (atualizacao 38): as abas e os poderes de dentro dele, os
     mesmos do lwncontrol. A chave do lwncontrol e o que vem depois de
     "almox_" — e assim que a view almox.usuarios entrega para a tela
     dele (ALMOXARIFE, mais abaixo). "Usuarios", "Alterar cargo", "Criar
     cargos" e "Cadastrar facial" nao vieram: quem cuida disso e o main. */
  ...ALMOXARIFE_MODULOS.map(([chave, rotulo]) => ({ chave: `almox_${chave}`, rotulo, dependeDe: 'ver_almoxarife' })),
  /* Comercial: ver a aba e os funis e `ver_comercial`; criar, editar e
     mover negocio (e marcar ganho ou perdido) e `editar_negocios`;
     apagar de vez e `excluir_negocios`; mandar e-mail ao contato pela
     propria caixa do Outlook, sem sair do site, e `responder_emails`. */
  { chave: 'editar_negocios', rotulo: 'Adicionar / editar negócios', dependeDe: 'ver_comercial' },
  { chave: 'excluir_negocios', rotulo: 'Excluir negócio', dependeDe: 'ver_comercial' },
  { chave: 'responder_emails', rotulo: 'Responder e-mails pelo site', dependeDe: 'ver_comercial' },
  { chave: 'aviso_negocio_ganho', rotulo: 'Receber no Teams: negócio ganho', curto: 'Negócio ganho', dependeDe: 'ver_comercial', aviso: true },
  /* Qualidade (atualizacao 58): criar, editar, mover pelas etapas,
     concluir e excluir documento. Quem so ve tambem comenta */
  { chave: 'editar_documentos', rotulo: 'Adicionar / editar / mover documentos', dependeDe: 'ver_documentos' },
  {
    chave: 'aviso_documento_novo',
    rotulo: 'Receber no Teams: documento novo no acompanhamento',
    curto: 'Documento novo no acompanhamento',
    dependeDe: 'ver_documentos',
    aviso: true,
  },
  /* pedir um envio e de quem ve a aba; levar o pedido pelas colunas
     (etiqueta, postagem com o rastreio, entrega) e desta */
  { chave: 'gerenciar_correio', rotulo: 'Atender os envios (etiqueta, postagem e rastreio)', dependeDe: 'ver_correio' },
  {
    chave: 'aviso_correio_pedido',
    rotulo: 'Receber no Teams: nova solicitação de correio',
    curto: 'Nova solicitação de correio',
    dependeDe: 'ver_correio',
    aviso: true,
  },
  /* Turnos (atualizacao 31): ver a aba e `ver_turnos`; criar e mudar
     turnos, anotacoes do dia e cronogramas e `editar_turnos` */
  { chave: 'editar_turnos', rotulo: 'Adicionar / editar turnos e cronogramas', dependeDe: 'ver_turnos' },
  /* arrastar as pessoas para a ordem de cada cronograma (a alca de seis
     pontos ao lado da foto). Permissao propria (atualizacao 54) */
  { chave: 'ordenar_turnos', rotulo: 'Arrastar e ordenar as pessoas nos turnos', dependeDe: 'ver_turnos' },
]

/**
 * A tela de Setores mostra cada alteracao EMBAIXO da visualizacao de
 * que ela depende. Alguma que nao dependa de nenhuma iria num grupo
 * proprio, no fim (hoje nao ha: as de Usuarios ficaram embaixo de
 * "Usuários").
 */
export const GRUPOS = [
  ...VISUALIZACAO.map((v) => ({
    visualizacao: v,
    alteracoes: ALTERACAO.filter((a) => a.dependeDe === v.chave),
  })),
  { visualizacao: null, rotulo: 'Outras', alteracoes: ALTERACAO.filter((a) => !a.dependeDe) },
].filter((g) => g.visualizacao || g.alteracoes.length > 0)

/**
 * As ABAS de dentro do Almoxarife, para a tela do setor: cada uma com a
 * permissao que abre a aba (`chave`) e, embaixo dela, as que mexem ali
 * dentro (`alteracoes`). A ordem e a do menu do Almoxarife.
 *
 * E so a arrumacao da tela: no banco e no Almoxarife todas continuam
 * `almox_<modulo>`, dependendo so de "Almoxarife" — nenhuma trava a outra.
 * O grupo sem `chave` ("Geral") junta o que nao e de aba nenhuma.
 */
export const ALMOX_SUBABAS = [
  { chave: 'almox_dashboard', rotulo: 'Painel', alteracoes: ['almox_relatorios'] },
  { chave: 'almox_conferencia', rotulo: 'Retirada', alteracoes: ['almox_separar_tags'] },
  { chave: 'almox_devolutiva', rotulo: 'Devolutiva', alteracoes: ['almox_conferir_devolucao'] },
  { chave: 'almox_concluidos', rotulo: 'OS Concluídas', alteracoes: [] },
  { chave: 'almox_certificados', rotulo: 'Certificados', alteracoes: [] },
  { chave: 'almox_baias', rotulo: 'Localização', alteracoes: [] },
  { chave: 'almox_instrumentos', rotulo: 'Inventário', alteracoes: [] },
  { chave: 'almox_manutencao', rotulo: 'Manutenção', alteracoes: ['almox_manutencao_somente_leitura'] },
  { chave: 'almox_remanejamento', rotulo: 'Remanejamento', alteracoes: ['almox_aprovar_remanejamento'] },
  { chave: 'almox_calibracao', rotulo: 'Calibração', alteracoes: [] },
  {
    chave: 'almox_solicitacoes',
    rotulo: 'Solicitação de OS',
    alteracoes: ['almox_gerenciar_os', 'almox_aprovar_todas_os', 'almox_prorrogar_os', 'almox_aceitar_prorrogacao'],
  },
  { chave: null, rotulo: 'Geral', alteracoes: ['almox_responsavel_obra'] },
]

export const TODAS = [...VISUALIZACAO, ...ALTERACAO]

/** So as chaves, na ordem — e o que vai para o banco. */
export const CHAVES = TODAS.map((p) => p.chave)

/* ------------------------------------------------------------
   O QUADRO DE PERMISSOES POR AREA (tela do setor e Permissoes
   especificas)

   As permissoes aparecem como o MENU: uma aba por area (Atmosfera, Seu
   espaco, Admin, Almoxarife, Comercial...) e, dentro dela, uma sub-aba por
   tela do menu, cada uma com a caixa que abre a tela (`chave`) e as que
   mexem ali dentro (`alteracoes`). A area com `chave` (o Almoxarife) tem
   uma caixa propria, que abre o menu dela inteiro.

   E so a arrumacao da tela: a regra continua a de `dependeDe` (e uma tela
   cuja caixa e alteracao — o Ponto da equipe, que depende do Ponto — fica
   travada sem a aba dela, como sempre). Chave que nao estiver em tela
   nenhuma cai em "Outras", no fim, para nada sumir da tela.
   ------------------------------------------------------------ */

/** As alteracoes de uma aba, menos as que moram em outra tela do menu. */
const dentroDe = (aba, ...fora) =>
  ALTERACAO.filter((p) => p.dependeDe === aba && !fora.includes(p.chave)).map((p) => p.chave)

const AREAS_DO_MENU = [
  {
    id: 'atmosfera',
    rotulo: 'Atmosfera',
    telas: [
      { id: 'inicio', rotulo: 'Página inicial', chave: 'ver_inicio', alteracoes: dentroDe('ver_inicio', 'ver_dashboard') },
      { id: 'obras', rotulo: 'Obras', chave: 'ver_obras', alteracoes: dentroDe('ver_obras') },
      { id: 'concluidas', rotulo: 'Concluídas', chave: 'ver_concluidas', alteracoes: dentroDe('ver_concluidas') },
      { id: 'avisos', rotulo: 'Avisos nas obras', chave: 'ver_avisos', alteracoes: dentroDe('ver_avisos') },
      { id: 'turnos', rotulo: 'Turnos', chave: 'ver_turnos', alteracoes: dentroDe('ver_turnos') },
    ],
  },
  {
    id: 'espaco',
    rotulo: 'Seu espaço',
    telas: [
      { id: 'meu-ponto', rotulo: 'Meu ponto', chave: 'ver_ponto', alteracoes: dentroDe('ver_ponto', 'gerenciar_ponto') },
      {
        id: 'meus-reembolsos',
        rotulo: 'Reembolsos',
        chave: 'ver_despesas',
        alteracoes: dentroDe('ver_despesas', 'revisar_despesa_geral'),
      },
      { id: 'pedir-insumos', rotulo: 'Pedir insumos', chave: 'ver_insumos', alteracoes: dentroDe('ver_insumos', 'gerenciar_insumos') },
      { id: 'treinamentos', rotulo: 'Treinamentos', chave: 'ver_treinamentos', alteracoes: dentroDe('ver_treinamentos') },
    ],
  },
  {
    id: 'admin',
    rotulo: 'Admin',
    telas: [
      { id: 'ponto-equipe', rotulo: 'Ponto da equipe', chave: 'gerenciar_ponto', alteracoes: [] },
      { id: 'envios-gerais', rotulo: 'Dashboard de reembolso', chave: 'revisar_despesa_geral', alteracoes: [] },
      { id: 'insumos', rotulo: 'Insumos', chave: 'gerenciar_insumos', alteracoes: [] },
      {
        id: 'organograma',
        rotulo: 'Organograma',
        chave: null,
        alteracoes: ['editar_organograma'],
      },
    ],
  },
  {
    id: 'almoxarife',
    rotulo: 'Almoxarife',
    /* a caixa da area: sem ela, nenhuma aba do Almoxarife abre */
    chave: 'ver_almoxarife',
    telas: ALMOX_SUBABAS.map((sub) => ({
      id: sub.chave ?? 'almox-geral',
      rotulo: sub.rotulo,
      chave: sub.chave,
      alteracoes: sub.alteracoes,
    })),
  },
  {
    id: 'comercial',
    rotulo: 'Comercial',
    telas: [
      { id: 'comercial', rotulo: 'Comercial', chave: 'ver_comercial', alteracoes: dentroDe('ver_comercial') },
      { id: 'clientes', rotulo: 'Clientes', chave: 'ver_clientes', alteracoes: dentroDe('ver_clientes') },
    ],
  },
  {
    id: 'qualidade',
    rotulo: 'Qualidade',
    telas: [
      {
        id: 'documentos',
        rotulo: 'Acompanhamento dos documentos',
        chave: 'ver_documentos',
        alteracoes: dentroDe('ver_documentos'),
      },
      { id: 'correio', rotulo: 'Solicitação de correio', chave: 'ver_correio', alteracoes: dentroDe('ver_correio') },
    ],
  },
  {
    id: 'tecnica',
    rotulo: 'Técnica',
    telas: [
      { id: 'encontros', rotulo: 'Ponto de encontro', chave: 'ver_encontros', alteracoes: dentroDe('ver_encontros') },
      { id: 'frotas', rotulo: 'Frota', chave: 'ver_frotas', alteracoes: dentroDe('ver_frotas') },
    ],
  },
  {
    id: 'excelencia',
    rotulo: 'Excelência',
    telas: [
      { id: 'avaliacoes', rotulo: 'Avaliações', chave: 'ver_avaliacoes', alteracoes: dentroDe('ver_avaliacoes') },
      { id: 'usuarios', rotulo: 'Usuários', chave: 'ver_usuarios', alteracoes: dentroDe('ver_usuarios', 'editar_organograma') },
      {
        id: 'inventario',
        rotulo: 'Inventário',
        chave: 'ver_equipamentos',
        alteracoes: dentroDe('ver_equipamentos', 'ver_planta', 'editar_planta'),
      },
      { id: 'planta', rotulo: 'Planta do escritório', chave: 'ver_planta', alteracoes: ['editar_planta'] },
    ],
  },
  {
    id: 'diretoria',
    rotulo: 'Diretoria',
    telas: [{ id: 'dashboard', rotulo: 'Dashboard', chave: 'ver_dashboard', alteracoes: [] }],
  },
]

/** As areas do quadro, com "Outras" no fim quando sobra alguma chave. */
export const AREAS_PERMISSAO = (() => {
  const usadas = new Set(
    AREAS_DO_MENU.flatMap((a) => [a.chave, ...a.telas.flatMap((t) => [t.chave, ...t.alteracoes])]).filter(Boolean),
  )
  const soltas = CHAVES.filter((c) => !usadas.has(c))
  const areas = AREAS_DO_MENU.map((a) => ({
    ...a,
    /* todas as chaves da area, para a contagem da aba */
    chaves: [a.chave, ...a.telas.flatMap((t) => [t.chave, ...t.alteracoes])].filter(Boolean),
  }))
  if (soltas.length) {
    areas.push({
      id: 'outras',
      rotulo: 'Outras',
      chaves: soltas,
      telas: [{ id: 'outras', rotulo: 'Outras', chave: null, alteracoes: soltas }],
    })
  }
  return areas
})()

/* ------------------------------------------------------------
   As duas abas da tela do setor: PERMISSOES e NOTIFICACOES

   As notificacoes no Teams (`aviso: true`) saem do quadro das permissoes
   e vao para uma aba so delas, arrumada do mesmo jeito (por area e por
   tela). Na aba das notificacoes a tela vira so o titulo: a caixa que
   abre a tela continua na das permissoes, e e dela que o aviso depende.
   ------------------------------------------------------------ */

/** As chaves das notificacoes no Teams, na ordem de CHAVES. */
export const CHAVES_AVISO = ALTERACAO.filter((p) => p.aviso).map((p) => p.chave)

/** As outras: as permissoes de verdade (abrir a tela e mexer nela). */
export const CHAVES_PRINCIPAIS = CHAVES.filter((c) => !CHAVES_AVISO.includes(c))

/** O nome da chave na aba das notificacoes (sem o "Receber no Teams"). */
export const rotuloCurto = (chave) => {
  const p = TODAS.find((x) => x.chave === chave)
  return p?.curto ?? p?.rotulo ?? chave
}

/* ------------------------------------------------------------
   OS CANAIS DAS NOTIFICACOES (atualizacao 73)

   Cada notificacao pode sair por tres caminhos, e cada um tem a SUA
   lista no setor — um nao depende do outro:

     teams     a chave marcada em cargo.permissoes (como sempre foi);
     email     cargo.avisos_email;
     whatsapp  cargo.avisos_whatsapp (o telefone do cadastro da pessoa).

   A notificacao continua precisando da tela dela marcada nas Permissoes:
   com a tela desmarcada, a do e-mail e a do WhatsApp ficam guardadas (nao
   saem) e voltam a valer com a tela, como as do Teams.
   ------------------------------------------------------------ */

export const CANAIS_AVISO = [
  { id: 'teams', rotulo: 'Teams' },
  { id: 'email', rotulo: 'E-mail', campo: 'avisosEmail', coluna: 'avisos_email' },
  { id: 'whatsapp', rotulo: 'WhatsApp', campo: 'avisosWhatsapp', coluna: 'avisos_whatsapp' },
]

/** A lista de um canal limpa: so notificacao que existe, na ordem de CHAVES. */
export function normalizarCanal(lista) {
  const pedidas = new Set(Array.isArray(lista) ? lista : [])
  return CHAVES_AVISO.filter((c) => pedidas.has(c))
}

/** As do canal que valem agora: as que tem a tela marcada em `permissoes`. */
export function canalValendo(lista, permissoes) {
  const valem = new Set(permissoes ?? [])
  return normalizarCanal(lista).filter((c) => {
    const tela = DEPENDENCIA[c]
    return !tela || valem.has(tela)
  })
}

/**
 * As areas do quadro de uma aba: 'principais' (sem as notificacoes),
 * 'avisos' (so as notificacoes, e so as telas que tem alguma) ou 'todas'
 * (o quadro inteiro, como nas Permissoes especificas).
 */
export function areasDoQuadro(grupo = 'todas') {
  if (grupo !== 'principais' && grupo !== 'avisos') return AREAS_PERMISSAO
  const avisos = grupo === 'avisos'
  return AREAS_PERMISSAO.map((area) => {
    const telas = area.telas
      .map((t) => ({ ...t, alteracoes: t.alteracoes.filter((c) => CHAVES_AVISO.includes(c) === avisos) }))
      .filter((t) => !avisos || t.alteracoes.length > 0)
    const chaveDaArea = avisos ? null : area.chave
    return {
      ...area,
      chave: chaveDaArea,
      telas,
      chaves: [chaveDaArea, ...telas.flatMap((t) => [avisos ? null : t.chave, ...t.alteracoes])].filter(Boolean),
    }
  }).filter((a) => a.telas.length > 0)
}

/** Onde uma chave mora no quadro: { area, tela }, ou null. */
export function ondeNoQuadro(chave) {
  for (const area of AREAS_PERMISSAO) {
    if (area.chave === chave) return { area, tela: null }
    const tela = area.telas.find((t) => t.chave === chave || t.alteracoes.includes(chave))
    if (tela) return { area, tela }
  }
  return null
}

const PARA_ROTA = Object.fromEntries(
  VISUALIZACAO.filter((p) => p.rota).map((p) => [p.rota, p.chave]),
)

/** A permissao de visualizacao que uma rota exige, ou null se e livre. */
export function permissaoDaRota(rota) {
  return PARA_ROTA[rota] ?? null
}

const DEPENDENCIA = Object.fromEntries(
  ALTERACAO.filter((p) => p.dependeDe).map((p) => [p.chave, p.dependeDe]),
)

const USUARIOS_ANTES = ['editar_usuario', 'editar_cargo', 'editar_cargo_titulo']

/**
 * Limpa a lista antes de gravar: alteracao sem a visualizacao dela
 * nao entra, e chave desconhecida some. E o mesmo tratamento no
 * servidor, para nao depender do que a tela mandou.
 */
export function normalizar(lista) {
  const marcadas = new Set((lista ?? []).filter((c) => CHAVES.includes(c)))
  /* Antes de existir `ver_usuarios`, a aba Usuarios abria com qualquer
     uma destas tres. O setor gravado assim continua vendo a aba (e
     mexendo no que mexia) sem precisar de atualizacao no banco: na
     proxima vez que for salvo, a lista ja vai com a `ver_usuarios`. */
  if (!marcadas.has('ver_usuarios') && USUARIOS_ANTES.some((c) => marcadas.has(c))) marcadas.add('ver_usuarios')
  Object.entries(DEPENDENCIA).forEach(([alteracao, visualizacao]) => {
    if (!marcadas.has(visualizacao)) marcadas.delete(alteracao)
  })
  return CHAVES.filter((c) => marcadas.has(c))
}

/* ------------------------------------------------------------
   As GUARDADAS (atualizacao 45)

   Desmarcar a aba ("Obras") tira so a aba. As alteracoes de dentro
   que estavam marcadas nao valem mais — `normalizar` as tira da lista
   que vale —, mas ficam guardadas a parte (cargo.permissoes_guardadas)
   e voltam do jeito que estavam quando a aba for marcada de novo.
   Antes elas caiam junto, e reabrir a aba era marcar tudo outra vez.

   Na tela, a lista do setor e uma so (as `marcadas`: as que valem mais
   as guardadas); `separar` e que divide na hora de gravar.
   ------------------------------------------------------------ */

/** As alteracoes marcadas cuja aba esta desmarcada, na ordem de CHAVES. */
export function guardadas(marcadas) {
  const lista = new Set((marcadas ?? []).filter((c) => CHAVES.includes(c)))
  return ALTERACAO.filter((p) => p.dependeDe && lista.has(p.chave) && !lista.has(p.dependeDe)).map((p) => p.chave)
}

/**
 * As marcadas da tela, divididas no que vai para o banco: `permissoes`
 * (o que vale) e `guardadas`. As guardadas saem ANTES do `normalizar`:
 * senao a regra antiga de Usuarios (editar usuario sem `ver_usuarios`
 * devolve a aba) marcava "Usuários" de volta sozinha.
 */
export function separar(marcadas) {
  const fora = guardadas(marcadas)
  return {
    permissoes: normalizar((marcadas ?? []).filter((c) => !fora.includes(c))),
    guardadas: fora,
  }
}

/**
 * As guardadas que ainda fazem sentido diante da lista que vale: so
 * alteracao, so com a aba DESMARCADA e que nao esteja valendo. Guardada
 * cuja aba voltou por outro caminho (uma atualizacao do banco que marcou
 * a aba para todos) nao volta a valer sozinha: ela sai, e a tela mostra
 * a aba sem ela — o que vale e so o que esta em `permissoes`.
 */
export function limparGuardadas(lista, permissoes) {
  const valem = new Set(permissoes ?? [])
  const pedidas = new Set(lista ?? [])
  return ALTERACAO.filter(
    (p) => p.dependeDe && pedidas.has(p.chave) && !valem.has(p.dependeDe) && !valem.has(p.chave),
  ).map((p) => p.chave)
}

/** true quando a permissao de alteracao esta travada pela falta da visualizacao. */
export function travada(chave, lista) {
  const exigida = DEPENDENCIA[chave]
  return Boolean(exigida) && !(lista ?? []).includes(exigida)
}

/**
 * As alteracoes de uma visualizacao. Desmarcar a aba so as derruba
 * quando o banco ainda nao tem as guardadas (sem a atualizacao 45).
 */
export function dependentes(chaveVisualizacao) {
  return ALTERACAO.filter((p) => p.dependeDe === chaveVisualizacao).map((p) => p.chave)
}

/* ------------------------------------------------------------
   MEU PAINEL (atualizacao 53)

   Cada setor pode ter UM painel: a area com menu proprio que e dele (hoje,
   o Almoxarife). Quem esta no setor ve "Meu painel" no menu da foto, logo
   acima de Configuracoes, e ele abre o inicio desse painel. Quem escolhe e
   quem tem acesso total, na tela do setor (cargo.painel), e e opcional:
   setor sem painel nao ve o botao.

   `exclusivo` (cargo.painel_exclusivo): o painel so pode ser daquele
   setor. Nos outros ele aparece travado ate o setor principal mudar.

   O painel Administrativo saiu com a area (atualizacao 55): o Ponto, os
   Ponto de encontro e os Envios gerais voltaram ao menu e ao Reembolso.
   O Almoxarife continua com as permissoes dele (almox_*) e so pode ser o
   painel de um setor que ve a aba (`exige`).
   ------------------------------------------------------------ */
export const PAINEIS = [
  { chave: 'almoxarife', rotulo: 'Almoxarife', rota: '/app/almoxarife', exige: 'ver_almoxarife' },
]

export const CHAVES_PAINEL = PAINEIS.map((p) => p.chave)

/** O painel pela chave ('almoxarife'), ou null. */
export const painelPorChave = (chave) => PAINEIS.find((p) => p.chave === chave) ?? null

/* ------------------------------------------------------------
   As permissoes da PESSOA (atualizacao 53)

   Quase tudo e do setor. Estas sao de cada pessoa, marcadas no cadastro
   dela (Usuarios > editar) e so por quem tem acesso total: o quadro de
   avisos e a agenda da pagina inicial falam com a empresa inteira, e a
   lista de quem publica e curta e com nome. O acesso total tambem passa
   por elas: sem isso a diretoria ficava sem o "Enviar aviso" e o "Marcar
   evento" do botao + enquanto ninguem estava marcado.

   Banco sem a atualizacao 53 (`permissoesPessoais` null): vale a regra de
   antes, a `enviar_avisos` do setor.
   ------------------------------------------------------------ */
export const PESSOAIS = [
  { chave: 'publicar_avisos', rotulo: 'Colocar informações no quadro de avisos' },
  { chave: 'publicar_agenda', rotulo: 'Colocar informações na agenda da empresa' },
]

export const CHAVES_PESSOAIS = PESSOAIS.map((p) => p.chave)

/** So as chaves pessoais que existem, na ordem. */
export const normalizarPessoais = (lista) =>
  CHAVES_PESSOAIS.filter((c) => (Array.isArray(lista) ? lista : []).includes(c))

/* ------------------------------------------------------------
   As permissoes ESPECIFICAS (atualizacao 63)

   Uma permissao a mais para UM cargo (cargo_titulo.permissoes_extras)
   ou para UMA pessoa (usuario.permissoes_extras), sem mexer no setor.
   O que a pessoa pode e a soma — setor + cargo + pessoa —, com a mesma
   regra de sempre: a alteracao so vale com a aba (`normalizar`). Quem
   cuida e quem edita setor (Usuarios > Permissoes especificas).
   ------------------------------------------------------------ */

/** O que vale para a pessoa: o setor somado as especificas do cargo e dela. */
export function juntarPermissoes(setor, ...especificas) {
  return normalizar([...(setor ?? []), ...especificas.flatMap((l) => (Array.isArray(l) ? l : []))])
}

/**
 * Uma CAMADA por cima do que ja vale (atualizacao 74): as extras entram e
 * as negadas saem — e a negada leva junto o que mora dentro dela (tirar
 * "Obras" tira "Criar obra"). Serve para o cargo e para a pessoa.
 */
export function aplicarCamada(base, extras, negadas) {
  const lista = new Set(Array.isArray(base) ? base : [])
  ;(Array.isArray(extras) ? extras : []).forEach((c) => lista.add(c))
  ;(Array.isArray(negadas) ? negadas : []).forEach((c) => {
    lista.delete(c)
    dependentes(c).forEach((d) => lista.delete(d))
  })
  return normalizar([...lista])
}

/**
 * O que vale para a pessoa com as negadas (atualizacao 74), nesta ordem:
 * o setor, a camada do cargo e, por ultimo, a da pessoa — a pessoa decide.
 * Sem as colunas, as negadas chegam null e fica igual a `juntarPermissoes`.
 */
export function somarPermissoes(setor, { cargoExtras, cargoNegadas, pessoaExtras, pessoaNegadas } = {}) {
  const doCargo = aplicarCamada(normalizar(setor ?? []), cargoExtras, cargoNegadas)
  return aplicarCamada(doCargo, pessoaExtras, pessoaNegadas)
}

/**
 * A lista especifica limpa: so chave que existe, na ordem de CHAVES (e
 * assim que o servidor grava). Com `base` (o que a pessoa ja tem pelo
 * setor — a tela passa), cada alteracao leva a aba junto quando a aba nao
 * esta na base: senao a alteracao marcada nao valeria.
 */
export function normalizarEspecificas(lista, base = null) {
  const marcadas = new Set((Array.isArray(lista) ? lista : []).filter((c) => CHAVES.includes(c)))
  if (Array.isArray(base)) {
    const tem = new Set(base)
    ;[...marcadas].forEach((c) => {
      const aba = DEPENDENCIA[c]
      if (aba && !tem.has(aba)) marcadas.add(aba)
    })
  }
  return CHAVES.filter((c) => marcadas.has(c))
}

/* ------------------------------------------------------------
   Leitura no resto do sistema
   ------------------------------------------------------------ */

/**
 * O usuario pode?
 *
 * Setor com acesso total passa sempre — e a diretoria, e ela nao
 * fica travada por lista. Fora isso, vale o que esta marcado no
 * setor. Sem setor nenhum, nao pode nada.
 *
 * Duas excecoes: as chaves da PESSOA (PESSOAIS), que valem marcadas nela
 * (ou com o acesso total), e `painel:<chave>` ('painel:almoxarife'), que e
 * o painel do setor (o acesso total abre todos).
 */
export function podeFazer(usuario, chave) {
  if (!usuario) return false
  if (CHAVES_PESSOAIS.includes(chave)) {
    if (usuario.acessoTotal) return true
    if (!Array.isArray(usuario.permissoesPessoais)) return podeFazer(usuario, 'enviar_avisos')
    return usuario.permissoesPessoais.includes(chave)
  }
  if (String(chave).startsWith('painel:')) {
    return Boolean(usuario.acessoTotal) || (Boolean(usuario.painel) && usuario.painel === chave.slice(7))
  }
  if (usuario.acessoTotal) return true
  return (usuario.cargoPermissoes ?? usuario.permissoes ?? []).includes(chave)
}

/** As abas do menu que este usuario enxerga. */
export function abasVisiveis(usuario) {
  return VISUALIZACAO.filter((p) => p.rota && podeFazer(usuario, p.chave)).map((p) => p.rota)
}
