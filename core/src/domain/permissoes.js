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

   Sao tres degraus de permissao:

     AREAS        — as areas do menu (Excelência, Técnica...). A da
                    Excelência tem ainda as abas principais (GRUPOS),
                    entre a area e as telas;
     VISUALIZACAO — que abas o setor enxerga dentro delas;
     ALTERACAO    — o que ele pode mexer dentro de cada aba.

   A regra que amarra os tres: cada degrau SEMPRE depende do de
   cima. Sem a area, as abas dela nao abrem (e ela sai do menu);
   se o setor nao ve Obras, ele nao edita obra, nem etapa, nem
   card, nem check — a tela trava sozinha (`exigidas`) e o
   servidor recusa igual. O que estava marcado dentro do que foi
   desmarcado fica GUARDADO (sem valer) e volta com ele — ver
   `separar`, mais abaixo.

   Setor novo nasce so com as Obras (todo mundo abre a obra, a
   proposta tecnica e os anexos, atualizacao 79) e com as
   notificacoes de fabrica (`avisosDeFabrica`): o resto quem
   administra marca. A unica excecao e o setor com `acessoTotal`
   (diretoria), que passa por tudo sem depender da lista.
   ============================================================ */

import { GRUPOS_EXCELENCIA, TELAS_DA_AREA, TELAS_EXCELENCIA } from './excelencia.js'
import { MODULOS, permissaoDeEditar, permissaoDeVer } from './registrosExcelencia.js'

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

/**
 * As AREAS do menu (15/12): a caixa de cada uma abre a area inteira. Com
 * ela desmarcada, nenhuma aba de dentro vale e a area some do menu. O
 * Almoxarife nao esta aqui porque a caixa dele ja existia (`ver_almoxarife`).
 *
 * A lista gravada antes de existirem as areas nao tem nenhuma `area_*`:
 * `normalizar` da a ela as areas das abas que ja tinha, entao ninguem
 * perde nada e nao foi preciso mexer no banco (ver `comAsAreas`).
 */
export const AREAS = [
  { chave: 'area_atmosfera', rotulo: 'Atmosfera' },
  { chave: 'area_espaco', rotulo: 'Seu espaço' },
  { chave: 'area_admin', rotulo: 'Área admin' },
  { chave: 'area_comercial', rotulo: 'Área comercial' },
  { chave: 'area_qualidade', rotulo: 'Área da qualidade' },
  { chave: 'area_tecnica', rotulo: 'Área técnica' },
  { chave: 'area_excelencia', rotulo: 'Área da excelência' },
  { chave: 'area_diretoria', rotulo: 'Área da diretoria' },
]
const CHAVES_AREA = AREAS.map((a) => a.chave)

/**
 * As ABAS PRINCIPAIS da Excelência (Experiência do Cliente, Processos e
 * Governança...), atualizacao 82. Cada uma fica entre a area e as telas
 * dela: desmarcada, nada de dentro vale e a aba some do menu.
 */
export const GRUPOS = GRUPOS_EXCELENCIA.map((g) => ({ chave: g.permissao, rotulo: g.rotulo }))
const CHAVES_GRUPO = GRUPOS.map((g) => g.chave)

/**
 * Uma NOTIFICACAO QUE TEM DONO (atualizacao 79): o acontecimento escolhe a
 * pessoa (os membros da obra, quem pediu, o responsavel) e o setor dela
 * decide por onde ela recebe. Nas outras (`aviso_obra_nova`...), quem
 * recebe e todo mundo do setor marcado.
 *
 * `padrao`: os canais (CANAIS_AVISO) em que ela ja nasce marcada — os que
 * o site usava antes de existir a caixa. Vale na atualizacao 79, no setor
 * novo e no banco que ainda nao tem a 79. `soEm`: so nesses setores.
 */
const notificacao = (chave, curto, dependeDe, padrao, extra = {}) => ({
  chave,
  rotulo: `Notificação: ${curto}`,
  curto,
  ...(dependeDe ? { dependeDe } : {}),
  aviso: true,
  padrao,
  ...extra,
})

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
  /* pedir algo a Excelencia e acompanhar os proprios pedidos (Seu espaco >
     Solicitações à Excelência). A 82 deu a todo setor. Atender e na Central
     de Demandas, `ver_exc_demandas`, embaixo */
  { chave: 'ver_solicitacoes', rotulo: 'Solicitações à Excelência', rota: '/app/solicitacoes' },
  /* as tarefas que a Qualidade da a qualquer pessoa (Seu espaco > Minhas
     tarefas). A 84 deu a todo setor, e a aba so aparece no menu de quem tem
     alguma tarefa ou ve os documentos */
  { chave: 'ver_tarefas', rotulo: 'Minhas tarefas', rota: '/app/tarefas' },
  /* o que cada um abre e responde (atualizacao 93); quem atende os chamados e
     monta as avaliacoes usa as telas da Excelencia, embaixo */
  { chave: 'ver_suporte', rotulo: 'Suporte de TI', rota: '/app/suporte' },
  { chave: 'ver_minhas_avaliacoes', rotulo: 'Minhas avaliações', rota: '/app/minhas-avaliacoes' },
  { chave: 'ver_frotas', rotulo: 'Frotas', rota: '/app/frotas' },
  /* o Almoxarife (o antigo lwncontrol, atualizacao 38): a aba abre a tela
     dele, em /almoxarife. As abas de dentro dele sao as almox_* de baixo */
  { chave: 'ver_almoxarife', rotulo: 'Almoxarife', rota: '/app/almoxarife' },
  /* as obras que o Comercial cancelou, na area do Almoxarife (caixa propria
     desde a atualizacao 84) */
  { chave: 'ver_obras_canceladas', rotulo: 'Obras canceladas', rota: '/app/obras-canceladas' },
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
  /* o organograma, na Area admin. Antes ele abria com `ver_usuarios` e nao
     tinha caixa propria; a lista de antes das areas ganha esta junto com
     aquela (`comAsAreas`) */
  { chave: 'ver_organograma', rotulo: 'Organograma', rota: '/app/organograma' },
  { chave: 'ver_avisos', rotulo: 'Enviar avisos', rota: null },
  /* a Central de Demandas (atualizacao 82): com a aba, a pessoa ve as
     demandas dela; o resto sao as alteracoes de baixo */
  { chave: 'ver_exc_demandas', rotulo: 'Central de Demandas', rota: '/app/excelencia/demandas' },
  /* os eventos e o LWN Cast (atualizacao 87): a caixa de quando a tela era
     em branco; criar, editar e excluir e `editar_eventos`, embaixo */
  { chave: 'ver_exc_eventos_e_lwn_cast', rotulo: 'Eventos e LWN Cast', rota: '/app/excelencia/eventos-e-lwn-cast' },
  /* os Projetos (atualizacao 88): com a aba, a pessoa ve os projetos e
     escreve observacoes; mexer neles e `projetos_editar`, embaixo. A chave
     e a mesma de quando a tela era em branco */
  { chave: 'ver_exc_projetos', rotulo: 'Projetos', rota: '/app/excelencia/projetos' },
  /* o historico de cada item do inventario e as manutencoes (atualizacao
     89). Mandar para a manutencao e marcar a volta e `editar_equipamentos` */
  { chave: 'ver_exc_movimentacoes', rotulo: 'Movimentações', rota: '/app/excelencia/movimentacoes' },
  { chave: 'ver_exc_manutencoes', rotulo: 'Manutenções', rota: '/app/excelencia/manutencoes' },
  /* a Jornada do Cliente (atualizacao 92): a jornada de cada obra, como num
     rastreio. A chave e a mesma de quando a tela era em branco */
  { chave: 'ver_exc_jornada_do_cliente', rotulo: 'Jornada do Cliente', rota: '/app/excelencia/jornada-do-cliente' },
  /* a integracao dos novos colaboradores (atualizacao 90): com a aba, a
     pessoa ve as etapas de cada um, abre o POP e ve quem saiu. Mudar a
     etapa e trocar o POP sao as alteracoes de baixo */
  {
    chave: 'ver_exc_integracao_e_desligamento',
    rotulo: 'Integração e Desligamento',
    rota: '/app/excelencia/integracao-e-desligamento',
  },
  /* Tecnologia e Seguranca, Avaliacao de Desempenho e Desenvolvimento e
     Cultura (atualizacao 93) */
  { chave: 'ver_exc_chamados', rotulo: 'Chamados', rota: '/app/excelencia/chamados' },
  { chave: 'ver_exc_desenvolvimento', rotulo: 'Desenvolvimento', rota: '/app/excelencia/desenvolvimento' },
  { chave: 'ver_exc_licencas', rotulo: 'Licenças', rota: '/app/excelencia/licencas' },
  { chave: 'ver_exc_seguranca_digital', rotulo: 'Segurança Digital', rota: '/app/excelencia/seguranca-digital' },
  { chave: 'ver_exc_saude_do_site', rotulo: 'Saúde do Site', rota: '/app/excelencia/saude-do-site' },
  { chave: 'ver_exc_avaliacao_de_desempenho', rotulo: 'Avaliação de Desempenho', rota: '/app/excelencia/avaliacao-de-desempenho' },
  { chave: 'ver_exc_desenvolvimento_e_cultura', rotulo: 'Desenvolvimento e Cultura', rota: '/app/excelencia/desenvolvimento-e-cultura' },
  /* as outras telas da Area da excelencia (atualizacao 95), uma caixa para cada */
  ...TELAS_DA_AREA.map((t) => ({ chave: t.permissao, rotulo: t.rotulo, rota: t.rota })),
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
  /* as notificacoes que nao sao de uma aba so: os chats e as tarefas que a
     Qualidade da a qualquer pessoa (Seu espaco > Minhas tarefas) */
  notificacao('aviso_chat_equipe', 'Mensagem nova no chat da equipe', null, ['site']),
  notificacao('aviso_mencao', 'Menção com @ no chat (da equipe ou da obra)', null, ['site']),
  notificacao('aviso_tarefa_qualidade', 'Tarefa nova da Qualidade (para o responsável)', null, ['site', 'teams']),
  notificacao('aviso_tarefa_concluida', 'Tarefa da Qualidade concluída (para quem distribui)', null, ['site']),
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
  /* o botao Historico no card aberto: tudo o que a pessoa fez no site,
     inclusive o que fez sem internet no app (atualizacao 86) */
  { chave: 'ver_historico_usuarios', rotulo: 'Ver o histórico de cada usuário', dependeDe: 'ver_usuarios' },
  /* o ORGANOGRAMA (atualizacao 59): muda a que setor cada um responde e quem
     lidera */
  { chave: 'editar_organograma', rotulo: 'Atualizar o organograma', dependeDe: 'ver_organograma' },
  {
    chave: 'aviso_usuario_novo',
    rotulo: 'Notificação: colaborador novo cadastrado',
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
  notificacao('aviso_avaliacao_pendente', 'Obra concluída esperando avaliação (para quem avalia)', 'ver_avaliacoes', ['teams']),
  notificacao('aviso_cliente_respondeu', 'Cliente respondeu o formulário (para quem vê as respostas)', 'ver_avaliacoes', ['site']),
  notificacao(
    'aviso_formulario_respondido',
    'Colaborador respondeu o formulário (para quem criou e quem enviou)',
    'ver_avaliacoes',
    ['site'],
  ),
  { chave: 'editar_avaliacoes', rotulo: 'Adicionar / editar avaliações e enviar formulários ao cliente', dependeDe: 'ver_avaliacoes' },
  /* as RESPOSTAS dos formularios do cliente (atualizacao 69): so quem tem
     esta ve o que o cliente respondeu e a nota (a Excelencia). Sem ela,
     Avaliacoes > Formularios mostra so em que pe esta cada envio */
  { chave: 'ver_respostas_cliente', rotulo: 'Ver as respostas dos formulários do cliente', dependeDe: 'ver_avaliacoes' },
  /* os formularios montados no site e enviados aos COLABORADORES
     (atualizacao 75): criar, editar, enviar e ver o que responderam. Quem so
     recebe um formulario responde sem permissao nenhuma, pelo link */
  {
    chave: 'formularios_equipe',
    rotulo: 'Criar formulários, enviar aos colaboradores e ver as respostas',
    dependeDe: 'ver_avaliacoes',
  },
  /* cadastrar os treinamentos (o video e quem deve assistir) e acompanhar
     quem nao iniciou, quem esta assistindo e quem terminou (atualizacao 67:
     a Excelencia e o acesso total) */
  {
    chave: 'gerenciar_treinamentos',
    rotulo: 'Cadastrar treinamentos e trilhas, e acompanhar quem assistiu',
    dependeDe: 'ver_treinamentos',
  },
  notificacao('aviso_treinamento_novo', 'Treinamento ou trilha nova, e o prazo chegando (para quem deve assistir)', 'ver_treinamentos', ['site', 'teams']),
  /* os eventos e o LWN Cast (atualizacao 87: a Excelencia e o acesso total) */
  { chave: 'editar_eventos', rotulo: 'Criar, editar e excluir eventos', dependeDe: 'ver_exc_eventos_e_lwn_cast' },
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
  /* As NOTIFICACOES (`aviso: true`): moram na aba "Notificações" de
     Gerenciar permissoes, e nao na das permissoes. Sao aviso, e nao acesso:
     vale so o setor que tem a chave marcada — o acesso total nao entra
     sozinho. `curto` e o nome na aba das notificacoes. As que tem dono
     (`notificacao(...)`) vem primeiro.

     As do prazo da EXECUCAO sao da atualizacao 59: a 59 deu a primeira ao
     Administrativo (quem revisa as despesas de todos) e a segunda ao
     Comercial (quem edita negocio). As outras nasceram vazias (04/12):
     quem administra marca o setor que deve receber. */
  notificacao('aviso_chat_obra', 'Mensagem nova no chat da obra (para os membros)', 'ver_obras', ['site', 'teams']),
  notificacao('aviso_inclusao_obra', 'Inclusão em uma obra (para quem foi incluído)', 'ver_obras', ['site', 'teams']),
  notificacao('aviso_inclusao_resposta', 'Inclusão aceita ou recusada (para quem incluiu)', 'ver_obras', ['site']),
  notificacao('aviso_etapa_obra', 'Etapa concluída e as próximas tarefas (para os membros)', 'ver_obras', ['teams']),
  notificacao('aviso_obra_participou', 'Parabéns pela obra concluída (para os membros)', 'ver_obras', ['teams']),
  notificacao('aviso_obra_avaliada', 'Obra avaliada: a nota dela e a da pessoa (para os membros)', 'ver_obras', ['teams']),
  notificacao('aviso_pendencia_obra', 'Aviso de pendência enviado ao setor', 'ver_obras', ['site', 'email']),
  notificacao('aviso_ponto_encontro', 'Ponto de encontro marcado ou alterado (para quem vai)', 'ver_obras', ['site', 'teams']),
  notificacao(
    'aviso_envio_cliente',
    'Formulário do cliente esperando contato ou cadastro (para quem resolve)',
    'ver_obras',
    ['site', 'teams'],
  ),
  notificacao(
    'aviso_protocolos_aprovados',
    'Protocolos aprovados: análise para o faturamento',
    'ver_obras',
    ['site', 'teams', 'email'],
    { soEm: ['comercial'] },
  ),
  { chave: 'aviso_obra_nova', rotulo: 'Notificação: obra nova criada', curto: 'Obra nova criada', dependeDe: 'ver_obras', aviso: true },
  {
    chave: 'aviso_prazo_obra',
    rotulo: 'Notificação: obra prolongada ou terminada antes do prazo (hospedagem)',
    curto: 'Obra prolongada ou terminada antes do prazo (hospedagem)',
    dependeDe: 'ver_obras',
    aviso: true,
  },
  {
    chave: 'aviso_aditivo_obra',
    rotulo: 'Notificação: obra prolongada e o motivo (aditivo)',
    curto: 'Obra prolongada e o motivo (aditivo)',
    dependeDe: 'ver_obras',
    aviso: true,
  },
  {
    chave: 'aviso_obra_concluida',
    rotulo: 'Notificação: obra concluída',
    curto: 'Obra concluída',
    dependeDe: 'ver_obras',
    aviso: true,
  },
  {
    chave: 'aviso_obra_cancelada',
    rotulo: 'Notificação: obra cancelada e o motivo',
    curto: 'Obra cancelada e o motivo',
    dependeDe: 'ver_obras',
    aviso: true,
  },
  { chave: 'excluir_concluidas', rotulo: 'Excluir obra concluída', dependeDe: 'ver_concluidas' },
  /* marca os checks de qualquer setor e nao espera a etapa anterior fechar */
  { chave: 'check_todas_etapas', rotulo: 'Check em todas as etapas', dependeDe: 'ver_obras' },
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
    rotulo: 'Notificação: reembolso enviado (despesa, refeição ou bônus)',
    curto: 'Reembolso enviado (despesa, refeição ou bônus)',
    dependeDe: 'ver_despesas',
    aviso: true,
  },
  /* a lista de TODOS os pedidos de insumos (Area admin > Insumos): aprovar,
     reprovar com o motivo, reabrir e excluir (atualizacao 57) */
  { chave: 'gerenciar_insumos', rotulo: 'Aprovar pedidos de insumos e cuidar do estoque', dependeDe: 'ver_insumos' },
  notificacao('aviso_insumo_decidir', 'Pedido de insumo esperando decisão (para quem aprova)', 'ver_insumos', ['site']),
  notificacao('aviso_insumo_resposta', 'Pedido de insumo respondido (para quem pediu)', 'ver_insumos', ['site']),
  /* o item que chegou perto do minimo, no minimo ou acabou (atualizacao 94) */
  notificacao('aviso_insumo_estoque', 'Insumo para repor no estoque (para quem aprova os pedidos)', 'ver_insumos', ['site']),
  /* o pedido novo, com os itens pedidos (um envio pode ter varios) */
  {
    chave: 'aviso_insumo_pedido',
    rotulo: 'Notificação: pedido de insumos, com os itens pedidos',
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
  /* quem RECEBE o aviso da devolucao com o tanque abaixo da
     metade (atualizacao 39). E aviso, e nao acesso: vale so para o setor
     que tem a chave marcada — o acesso total nao entra sozinho */
  {
    chave: 'alerta_combustivel_frota',
    rotulo: 'Notificação: devolução com menos de 50% de combustível',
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
    rotulo: 'Notificação: problema relatado no carro',
    curto: 'Problema relatado no carro',
    dependeDe: 'ver_frotas',
    aviso: true,
  },
  /* o carro chegando no KM da proxima troca, marcada na manutencao
     (atualizacao 68): a 1.000 km dela e quando passa — para programar a
     parada. Dada aos setores que ja tinham aviso_problema_frota */
  {
    chave: 'aviso_troca_frota',
    rotulo: 'Notificação: carro chegando no km da próxima troca',
    curto: 'Carro chegando no km da próxima troca',
    dependeDe: 'ver_frotas',
    aviso: true,
  },
  {
    chave: 'aviso_reserva_carro',
    rotulo: 'Notificação: carro reservado para uma obra',
    curto: 'Carro reservado para uma obra',
    dependeDe: 'ver_frotas',
    aviso: true,
  },
  {
    chave: 'aviso_saida_frota',
    rotulo: 'Notificação: saída e devolução de veículo',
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
  /* as notificacoes do Almoxarife (server/almoxarife/push.js e email.js).
     As tres ultimas vao para o setor marcado; as outras tem dono: quem
     aprova, quem separa, o responsavel da obra, quem pediu */
  notificacao('aviso_almox_aprovar', 'OS esperando aprovação (para quem aprova)', 'ver_almoxarife', ['site', 'email']),
  notificacao(
    'aviso_almox_retirada',
    'OS para separar e ferramentas liberadas para retirada (para quem separa e o responsável)',
    'ver_almoxarife',
    ['site'],
  ),
  notificacao('aviso_almox_devolucao', 'Devolução de ferramentas pendente (para o responsável)', 'ver_almoxarife', ['site']),
  notificacao('aviso_almox_os', 'OS concluída ou reprovada (para quem pediu e o responsável)', 'ver_almoxarife', ['site']),
  notificacao(
    'aviso_almox_prorrogacao',
    'Prorrogação pedida e a resposta (para quem decide e quem pediu)',
    'ver_almoxarife',
    ['site'],
  ),
  notificacao(
    'aviso_almox_remanejamento',
    'Remanejamento para aprovar ou receber (para quem aprova e quem recebe)',
    'ver_almoxarife',
    ['site', 'email'],
  ),
  notificacao('aviso_almox_avaria', 'Ferramenta devolvida com avaria', 'ver_almoxarife', []),
  notificacao('aviso_almox_status', 'Mudança de status da OS', 'ver_almoxarife', []),
  notificacao('aviso_almox_certificado', 'Certificado vencendo, vencido ou atualizado', 'ver_almoxarife', []),
  /* Comercial: ver a aba e os funis e `ver_comercial`; criar, editar e
     mover negocio (e marcar ganho ou perdido) e `editar_negocios`;
     apagar de vez e `excluir_negocios`; mandar e-mail ao contato pela
     propria caixa do Outlook, sem sair do site, e `responder_emails`. */
  { chave: 'editar_negocios', rotulo: 'Adicionar / editar negócios', dependeDe: 'ver_comercial' },
  { chave: 'excluir_negocios', rotulo: 'Excluir negócio', dependeDe: 'ver_comercial' },
  { chave: 'responder_emails', rotulo: 'Responder e-mails pelo site', dependeDe: 'ver_comercial' },
  { chave: 'aviso_negocio_ganho', rotulo: 'Notificação: negócio ganho', curto: 'Negócio ganho', dependeDe: 'ver_comercial', aviso: true },
  /* Qualidade (atualizacao 58): criar, editar, mover pelas etapas,
     concluir e excluir documento. Quem so ve tambem comenta */
  { chave: 'editar_documentos', rotulo: 'Adicionar / editar / mover documentos', dependeDe: 'ver_documentos' },
  {
    chave: 'aviso_documento_novo',
    rotulo: 'Notificação: documento novo no acompanhamento',
    curto: 'Documento novo no acompanhamento',
    dependeDe: 'ver_documentos',
    aviso: true,
  },
  /* pedir um envio e de quem ve a aba; levar o pedido pelas colunas
     (etiqueta, postagem com o rastreio, entrega) e desta */
  { chave: 'gerenciar_correio', rotulo: 'Atender os envios (etiqueta, postagem e rastreio)', dependeDe: 'ver_correio' },
  {
    chave: 'aviso_correio_pedido',
    rotulo: 'Notificação: nova solicitação de correio',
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
  /* a CENTRAL DE DEMANDAS (atualizacao 82), uma caixa para cada aba e para
     cada poder. So com a tela, a pessoa ve "Minhas demandas": as dadas a
     ela, que ela executa, registra as horas e conclui */
  { chave: 'demandas_todas', rotulo: 'Ver o Painel e Todas as demandas', dependeDe: 'ver_exc_demandas' },
  { chave: 'demandas_indicadores', rotulo: 'Ver os Indicadores', dependeDe: 'ver_exc_demandas' },
  {
    chave: 'demandas_gerenciar',
    rotulo: 'Aprovar, rejeitar, distribuir e mudar prioridade e prazo',
    dependeDe: 'ver_exc_demandas',
  },
  { chave: 'demandas_conversar', rotulo: 'Conversar direto com quem pediu', dependeDe: 'ver_exc_demandas' },
  { chave: 'demandas_configurar', rotulo: 'Configurar categorias, regras e prazos', dependeDe: 'ver_exc_demandas' },
  notificacao('aviso_demanda_nova', 'Solicitação nova à Excelência', 'ver_exc_demandas', ['site', 'teams'], {
    soEm: ['excelencia'],
  }),
  notificacao('aviso_demanda_responsavel', 'Demanda dada à pessoa e respostas de quem pediu', 'ver_exc_demandas', [
    'site',
    'teams',
  ]),
  notificacao('aviso_solicitacao', 'Andamento da própria solicitação, e demanda que aguarda a pessoa', 'ver_solicitacoes', [
    'site',
    'teams',
  ]),
  /* os PROJETOS (atualizacao 88): quem so ve a aba acompanha e escreve
     observacoes; esta cadastra os tipos e os projetos, muda o % e anexa */
  {
    chave: 'projetos_editar',
    rotulo: 'Cadastrar tipos e projetos, mudar o % de avanço e anexar arquivos',
    dependeDe: 'ver_exc_projetos',
  },
  /* a INTEGRACAO (atualizacao 90): a 90 deu as duas a Excelencia e a diretoria */
  {
    chave: 'integracao_etapas',
    rotulo: 'Mudar a etapa de cada pessoa e o primeiro dia, e tirar da lista',
    dependeDe: 'ver_exc_integracao_e_desligamento',
  },
  { chave: 'integracao_pop', rotulo: 'Excluir e enviar o POP da integração', dependeDe: 'ver_exc_integracao_e_desligamento' },
  /* a atualizacao 93 deu estas a Excelencia e a diretoria, menos a das senhas:
     essa so vale para quem for marcado (e para o acesso total) */
  { chave: 'chamados_atender', rotulo: 'Atender os chamados de TI', dependeDe: 'ver_exc_chamados' },
  { chave: 'desenvolvimento_editar', rotulo: 'Criar, mover e excluir itens do quadro', dependeDe: 'ver_exc_desenvolvimento' },
  { chave: 'licencas_editar', rotulo: 'Cadastrar, editar e excluir licenças', dependeDe: 'ver_exc_licencas' },
  { chave: 'licencas_senhas', rotulo: 'Ver as senhas guardadas nas licenças', dependeDe: 'ver_exc_licencas' },
  /* o BACKUP (atualizacao 96): a chave abre a copia inteira do banco, entao a
     96 nao a deu a setor nenhum — vale para quem for marcado e para o acesso total */
  { chave: 'backup_fazer', rotulo: 'Fazer backup do site na hora', dependeDe: 'ver_exc_saude_do_site' },
  { chave: 'backup_chave', rotulo: 'Ver a chave que abre os backups', dependeDe: 'ver_exc_saude_do_site' },
  { chave: 'login_codigo_ligar', rotulo: 'Ligar e desligar o código em aparelho novo', dependeDe: 'ver_exc_seguranca_digital' },
  { chave: 'erros_resolver', rotulo: 'Marcar um erro do site como resolvido', dependeDe: 'ver_exc_saude_do_site' },
  notificacao('aviso_erro_site', 'Erro no site ou versão que não foi ao ar', 'ver_exc_saude_do_site', ['site'], {
    soEm: ['excelencia'],
  }),
  notificacao('aviso_saude_do_site', 'Backup que falhou ou que precisa de atenção', 'ver_exc_saude_do_site', ['site'], {
    soEm: ['excelencia'],
  }),
  {
    chave: 'desempenho_editar',
    rotulo: 'Montar e publicar avaliações, e ver o gabarito e as notas',
    dependeDe: 'ver_exc_avaliacao_de_desempenho',
  },
  { chave: 'cultura_editar', rotulo: 'Criar e editar os planos de desenvolvimento', dependeDe: 'ver_exc_desenvolvimento_e_cultura' },
  /* as telas de registros da Excelencia (atualizacao 95): quem so ve comenta,
     vota quando e chamado e cuida do que e dele; esta cadastra, edita e exclui */
  ...MODULOS.map((m) => ({ chave: permissaoDeEditar(m.id), rotulo: 'Cadastrar, editar e excluir', dependeDe: permissaoDeVer(m.id) })),
]

/**
 * As ABAS de dentro do Almoxarife, para a tela do setor: cada uma com a
 * permissao que abre a aba (`chave`) e, embaixo dela, as que mexem ali
 * dentro (`alteracoes`). A ordem e a do menu do Almoxarife.
 *
 * No banco e no Almoxarife todas continuam `almox_<modulo>`. Desde 15/12 a
 * de dentro depende tambem da aba dela (sem "Retirada", "Separar TAGs" nao
 * vale), como no resto do site. A ultima nao e aba: e a marca de quem pode
 * ser escolhido como responsavel da obra.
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
  { chave: 'almox_responsavel_obra', rotulo: 'Pode ser responsável por obra (OS e remanejamento)', alteracoes: [] },
]

export const TODAS = [...AREAS, ...GRUPOS, ...VISUALIZACAO, ...ALTERACAO]

/** So as chaves, na ordem — e o que vai para o banco. */
export const CHAVES = TODAS.map((p) => p.chave)

/* ------------------------------------------------------------
   O QUADRO DE PERMISSOES POR AREA (tela do setor e Permissoes
   especificas)

   As permissoes aparecem como o MENU: uma aba por area (Atmosfera, Seu
   espaco, Admin, Almoxarife, Comercial...) e, dentro dela, uma sub-aba por
   tela do menu, cada uma com a caixa que abre a tela (`chave`) e as que
   mexem ali dentro (`alteracoes`). A `chave` da area e a caixa que abre ela
   inteira no menu.

   O quadro tambem diz o que depende do que (`EXIGE`, mais abaixo): a tela
   depende da area em que esta (ou da aba principal, o `grupo`, que depende
   da area), e o que mexe nela depende dela. A tela cuja
   caixa e alteracao (o Ponto da equipe, que depende do Ponto) precisa das
   duas: da aba de que sempre dependeu e da area onde aparece.

   `atalho`: a tela que e de outra area e aparece aqui tambem (o "Solicitar
   instrumento" da Técnica e a Solicitação de OS do Almoxarife). Ela nao
   passa a depender desta area: sem a area, some so o atalho.

   Chave que nao estiver em tela nenhuma cai em "Outras", no fim, para nada
   sumir da tela.

   A tela sem `chave` (os Chats, que todos tem, e as notificacoes do
   Almoxarife, que dependem da caixa da area) so aparece na aba
   Notificações: nao ha caixa que a abra. Toda aba do menu tem a dela.
   ------------------------------------------------------------ */

/** As alteracoes de uma aba, menos as que moram em outra tela do menu. */
const dentroDe = (aba, ...fora) =>
  ALTERACAO.filter((p) => p.dependeDe === aba && !fora.includes(p.chave)).map((p) => p.chave)

/* as telas da Excelencia com rota propria: o que mora dentro de cada uma. As
   outras tem so a caixa que abre e a de editar */
const TELAS_PRONTAS_EXCELENCIA = {
  avaliacoes: [{ id: 'avaliacoes', rotulo: 'Avaliações e NPS', chave: 'ver_avaliacoes', alteracoes: dentroDe('ver_avaliacoes') }],
  usuarios: [{ id: 'usuarios', rotulo: 'Usuários', chave: 'ver_usuarios', alteracoes: dentroDe('ver_usuarios') }],
  'acompanhar-treinamentos': [
    {
      id: 'treinamentos-equipe',
      rotulo: 'Treinamentos (cadastrar e acompanhar quem assistiu)',
      chave: 'gerenciar_treinamentos',
      alteracoes: [],
    },
  ],
  equipamentos: [
    {
      id: 'inventario',
      rotulo: 'Equipamentos',
      chave: 'ver_equipamentos',
      alteracoes: dentroDe('ver_equipamentos', 'ver_planta', 'editar_planta'),
    },
    { id: 'planta', rotulo: 'Planta do escritório', chave: 'ver_planta', alteracoes: ['editar_planta'] },
  ],
  movimentacoes: [{ id: 'movimentacoes', rotulo: 'Movimentações', chave: 'ver_exc_movimentacoes', alteracoes: [] }],
  manutencoes: [{ id: 'manutencoes', rotulo: 'Manutenções', chave: 'ver_exc_manutencoes', alteracoes: [] }],
  demandas: [{ id: 'demandas', rotulo: 'Central de Demandas', chave: 'ver_exc_demandas', alteracoes: dentroDe('ver_exc_demandas') }],
  'eventos-e-lwn-cast': [
    {
      id: 'eventos-e-lwn-cast',
      rotulo: 'Eventos e LWN Cast',
      chave: 'ver_exc_eventos_e_lwn_cast',
      alteracoes: dentroDe('ver_exc_eventos_e_lwn_cast'),
    },
  ],
  projetos: [{ id: 'projetos', rotulo: 'Projetos', chave: 'ver_exc_projetos', alteracoes: dentroDe('ver_exc_projetos') }],
  'jornada-do-cliente': [
    { id: 'jornada-do-cliente', rotulo: 'Jornada do Cliente', chave: 'ver_exc_jornada_do_cliente', alteracoes: [] },
  ],
  'integracao-e-desligamento': [
    {
      id: 'integracao-e-desligamento',
      rotulo: 'Integração e Desligamento',
      chave: 'ver_exc_integracao_e_desligamento',
      alteracoes: dentroDe('ver_exc_integracao_e_desligamento'),
    },
  ],
  chamados: [
    { id: 'chamados', rotulo: 'Chamados', chave: 'ver_exc_chamados', alteracoes: dentroDe('ver_exc_chamados') },
  ],
  desenvolvimento: [
    { id: 'desenvolvimento', rotulo: 'Desenvolvimento', chave: 'ver_exc_desenvolvimento', alteracoes: dentroDe('ver_exc_desenvolvimento') },
  ],
  licencas: [
    { id: 'licencas', rotulo: 'Licenças', chave: 'ver_exc_licencas', alteracoes: dentroDe('ver_exc_licencas') },
  ],
  'seguranca-digital': [
    { id: 'seguranca-digital', rotulo: 'Segurança Digital', chave: 'ver_exc_seguranca_digital', alteracoes: dentroDe('ver_exc_seguranca_digital') },
  ],
  'saude-do-site': [
    { id: 'saude-do-site', rotulo: 'Saúde do Site', chave: 'ver_exc_saude_do_site', alteracoes: dentroDe('ver_exc_saude_do_site') },
  ],
  'avaliacao-de-desempenho': [
    { id: 'avaliacao-de-desempenho', rotulo: 'Avaliação de Desempenho', chave: 'ver_exc_avaliacao_de_desempenho', alteracoes: dentroDe('ver_exc_avaliacao_de_desempenho') },
  ],
  'desenvolvimento-e-cultura': [
    { id: 'desenvolvimento-e-cultura', rotulo: 'Desenvolvimento e Cultura', chave: 'ver_exc_desenvolvimento_e_cultura', alteracoes: dentroDe('ver_exc_desenvolvimento_e_cultura') },
  ],
}

const AREAS_DO_MENU = [
  {
    id: 'geral',
    rotulo: 'Chats (todos têm acesso)',
    chave: null,
    telas: [{ id: 'chats', rotulo: 'Chats (todos têm acesso)', chave: null, alteracoes: ['aviso_chat_equipe', 'aviso_mencao'] }],
  },
  {
    id: 'atmosfera',
    rotulo: 'Atmosfera',
    chave: 'area_atmosfera',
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
    chave: 'area_espaco',
    telas: [
      { id: 'meu-ponto', rotulo: 'Meu ponto', chave: 'ver_ponto', alteracoes: dentroDe('ver_ponto', 'gerenciar_ponto') },
      {
        id: 'meus-reembolsos',
        rotulo: 'Reembolsos',
        chave: 'ver_despesas',
        alteracoes: dentroDe('ver_despesas', 'revisar_despesa_geral'),
      },
      { id: 'pedir-insumos', rotulo: 'Pedir insumos', chave: 'ver_insumos', alteracoes: dentroDe('ver_insumos', 'gerenciar_insumos') },
      {
        id: 'treinamentos',
        rotulo: 'Treinamentos',
        chave: 'ver_treinamentos',
        alteracoes: dentroDe('ver_treinamentos', 'gerenciar_treinamentos'),
      },
      { id: 'solicitacoes', rotulo: 'Solicitações à Excelência', chave: 'ver_solicitacoes', alteracoes: dentroDe('ver_solicitacoes') },
      { id: 'suporte', rotulo: 'Suporte de TI', chave: 'ver_suporte', alteracoes: [] },
      { id: 'minhas-avaliacoes', rotulo: 'Minhas avaliações', chave: 'ver_minhas_avaliacoes', alteracoes: [] },
      {
        id: 'minhas-tarefas',
        rotulo: 'Minhas tarefas (aparece para quem tem tarefa da Qualidade)',
        chave: 'ver_tarefas',
        alteracoes: ['aviso_tarefa_qualidade', 'aviso_tarefa_concluida'],
      },
    ],
  },
  {
    id: 'admin',
    rotulo: 'Admin',
    chave: 'area_admin',
    telas: [
      { id: 'ponto-equipe', rotulo: 'Ponto da equipe', chave: 'gerenciar_ponto', alteracoes: [] },
      { id: 'envios-gerais', rotulo: 'Dashboard de reembolso', chave: 'revisar_despesa_geral', alteracoes: [] },
      { id: 'insumos', rotulo: 'Insumos', chave: 'gerenciar_insumos', alteracoes: [] },
      {
        id: 'organograma',
        rotulo: 'Organograma',
        chave: 'ver_organograma',
        alteracoes: dentroDe('ver_organograma'),
      },
    ],
  },
  {
    id: 'almoxarife',
    rotulo: 'Almoxarife',
    /* a caixa da area: sem ela, nenhuma aba do Almoxarife abre */
    chave: 'ver_almoxarife',
    telas: [
      ...ALMOX_SUBABAS.map((sub) => ({
        id: sub.chave,
        rotulo: sub.rotulo,
        chave: sub.chave,
        alteracoes: sub.alteracoes,
      })),
      { id: 'obras-canceladas', rotulo: 'Obras canceladas', chave: 'ver_obras_canceladas', alteracoes: [] },
      {
        id: 'almox-notificacoes',
        /* o nome da area: a caixa que abre estas e a dela, logo em cima */
        rotulo: 'Almoxarife',
        chave: null,
        alteracoes: ALTERACAO.filter((p) => p.aviso && p.dependeDe === 'ver_almoxarife').map((p) => p.chave),
      },
    ],
  },
  {
    id: 'comercial',
    rotulo: 'Comercial',
    chave: 'area_comercial',
    telas: [
      { id: 'comercial', rotulo: 'Comercial', chave: 'ver_comercial', alteracoes: dentroDe('ver_comercial') },
      { id: 'clientes', rotulo: 'Clientes', chave: 'ver_clientes', alteracoes: dentroDe('ver_clientes') },
    ],
  },
  {
    id: 'qualidade',
    rotulo: 'Qualidade',
    chave: 'area_qualidade',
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
    chave: 'area_tecnica',
    telas: [
      { id: 'encontros', rotulo: 'Ponto de encontro', chave: 'ver_encontros', alteracoes: dentroDe('ver_encontros') },
      { id: 'frotas', rotulo: 'Frota', chave: 'ver_frotas', alteracoes: dentroDe('ver_frotas') },
      { id: 'solicitar', rotulo: 'Solicitar instrumento (Solicitação de OS)', chave: 'almox_solicitacoes', alteracoes: [], atalho: true },
    ],
  },
  {
    id: 'excelencia',
    rotulo: 'Excelência',
    chave: 'area_excelencia',
    /* a ordem e os grupos sao os do menu (domain/excelencia.js); `grupo`
       ({ chave, rotulo }) e a aba principal, com a caixa dela */
    telas: TELAS_EXCELENCIA.flatMap((t) =>
      (TELAS_PRONTAS_EXCELENCIA[t.id] ?? [{ id: t.id, rotulo: t.rotulo, chave: t.permissao, alteracoes: dentroDe(t.permissao) }]).map((tela) => ({
        ...tela,
        grupo: t.grupo ? GRUPOS.find((g) => g.chave === t.grupo.permissao) : null,
      })),
    ),
  },
  {
    id: 'diretoria',
    rotulo: 'Diretoria',
    chave: 'area_diretoria',
    telas: [{ id: 'dashboard', rotulo: 'Dashboard', chave: 'ver_dashboard', alteracoes: [] }],
  },
]

/** As areas do quadro, com "Outras" no fim quando sobra alguma chave. */
export const AREAS_PERMISSAO = (() => {
  const usadas = new Set(
    AREAS_DO_MENU.flatMap((a) => [a.chave, ...a.telas.flatMap((t) => [t.grupo?.chave, t.chave, ...t.alteracoes])]).filter(Boolean),
  )
  const soltas = CHAVES.filter((c) => !usadas.has(c))
  const areas = AREAS_DO_MENU.map((a) => ({
    ...a,
    /* todas as chaves da area, para a contagem da aba */
    chaves: [
      ...new Set([a.chave, ...a.telas.filter((t) => !t.atalho).flatMap((t) => [t.grupo?.chave, t.chave, ...t.alteracoes])]),
    ].filter(Boolean),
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

   As notificacoes (`aviso: true`) saem do quadro das permissoes
   e vao para uma aba so delas, arrumada do mesmo jeito (por area e por
   tela). A area, a aba principal e a tela tem a caixa delas nas duas: e a
   mesma permissao, e e dela que o aviso depende.
   ------------------------------------------------------------ */

/** As chaves das notificacoes, na ordem de CHAVES. */
export const CHAVES_AVISO = ALTERACAO.filter((p) => p.aviso).map((p) => p.chave)

/** As outras: as permissoes de verdade (abrir a tela e mexer nela). */
export const CHAVES_PRINCIPAIS = CHAVES.filter((c) => !CHAVES_AVISO.includes(c))

/** O nome da chave na aba das notificacoes (sem o "Notificação:"). */
export const rotuloCurto = (chave) => {
  const p = TODAS.find((x) => x.chave === chave)
  return p?.curto ?? p?.rotulo ?? chave
}

/* ------------------------------------------------------------
   OS CANAIS DAS NOTIFICACOES (atualizacoes 73 e 79)

   Cada notificacao pode sair por quatro caminhos, e cada um tem a SUA
   lista no setor — um nao depende do outro:

     site      cargo.avisos_site: o sino do site e o celular de quem ligou
               as notificacoes nele;
     teams     a chave marcada em cargo.permissoes (como sempre foi);
     email     cargo.avisos_email;
     whatsapp  cargo.avisos_whatsapp (o telefone do cadastro da pessoa).

   A notificacao continua precisando da tela dela marcada nas Permissoes:
   com a tela desmarcada, as dos outros canais ficam guardadas (nao saem) e
   voltam a valer com a tela, como as do Teams.
   ------------------------------------------------------------ */

export const CANAIS_AVISO = [
  { id: 'site', rotulo: 'Site e celular', campo: 'avisosSite', coluna: 'avisos_site' },
  { id: 'teams', rotulo: 'Teams' },
  { id: 'email', rotulo: 'E-mail', campo: 'avisosEmail', coluna: 'avisos_email' },
  { id: 'whatsapp', rotulo: 'WhatsApp', campo: 'avisosWhatsapp', coluna: 'avisos_whatsapp' },
]

/** A lista de um canal limpa: so notificacao que existe, na ordem de CHAVES. */
export function normalizarCanal(lista) {
  const pedidas = new Set(Array.isArray(lista) ? lista : [])
  return CHAVES_AVISO.filter((c) => pedidas.has(c))
}

/** As que o setor `setor` (a chave dele) ja tem marcadas no canal ao nascer. */
export const avisosDeFabrica = (canal, setor = null) =>
  ALTERACAO.filter((p) => p.padrao?.includes(canal) && (!p.soEm || p.soEm.includes(setor))).map((p) => p.chave)

/** As do canal que valem agora: as que tem a tela marcada em `permissoes`. */
export function canalValendo(lista, permissoes) {
  const valem = new Set(permissoes ?? [])
  return normalizarCanal(lista).filter((c) => exigidas(c).every((e) => valem.has(e)))
}

/**
 * As areas do quadro de uma aba: 'principais' (sem as notificacoes),
 * 'avisos' (as notificacoes e as telas delas) ou 'todas' (o quadro inteiro, como nas
 * Permissoes especificas). So aparece a tela que tem alguma caixa.
 */
export function areasDoQuadro(grupo = 'todas') {
  if (grupo !== 'principais' && grupo !== 'avisos') return AREAS_PERMISSAO
  const avisos = grupo === 'avisos'
  return AREAS_PERMISSAO.map((area) => {
    const telas = area.telas
      .map((t) => ({ ...t, alteracoes: t.alteracoes.filter((c) => CHAVES_AVISO.includes(c) === avisos) }))
      .filter((t) => t.alteracoes.length > 0 || (!avisos && t.chave))
    return {
      ...area,
      telas,
      chaves: [...new Set([area.chave, ...telas.flatMap((t) => [t.grupo?.chave, t.chave, ...t.alteracoes])])].filter(Boolean),
    }
  }).filter((a) => a.telas.length > 0)
}

/** Onde uma chave mora no quadro: { area, tela }, ou null. */
export function ondeNoQuadro(chave) {
  for (const area of AREAS_PERMISSAO) {
    if (area.chave === chave) return { area, tela: null }
    const tela = area.telas.find((t) => !t.atalho && (t.chave === chave || t.alteracoes.includes(chave)))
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

/* ------------------------------------------------------------
   O QUE DEPENDE DO QUE

   EXIGE tem os degraus logo acima de cada chave: o `dependeDe` da
   alteracao e o lugar dela no quadro (a tela e a area). Quase toda chave
   tem um so; a que aparece como tela em outra area tem dois.
   ------------------------------------------------------------ */
const EXIGE = (() => {
  const mapa = new Map(CHAVES.map((c) => [c, new Set()]))
  ALTERACAO.forEach((p) => p.dependeDe && mapa.get(p.chave).add(p.dependeDe))
  AREAS_DO_MENU.forEach((area) =>
    area.telas
      .filter((tela) => !tela.atalho)
      .forEach((tela) => {
        /* a tela sem caixa propria: o que mora nela so depende do `dependeDe` */
        if (!tela.chave) return
        /* a aba principal entra no meio: tela -> grupo -> area */
        if (tela.grupo) {
          mapa.get(tela.chave).add(tela.grupo.chave)
          mapa.get(tela.grupo.chave).add(area.chave)
        } else if (area.chave) mapa.get(tela.chave).add(area.chave)
        tela.alteracoes.forEach((c) => mapa.get(c).add(tela.chave))
      }),
  )
  return mapa
})()

/* todas as de cima de cada chave, da mais perto (a aba) a mais longe (a area) */
const ACIMA = new Map(
  CHAVES.map((chave) => {
    const acima = []
    let degrau = [...EXIGE.get(chave)]
    while (degrau.length) {
      const novas = [...new Set(degrau)].filter((c) => !acima.includes(c))
      acima.push(...novas)
      degrau = novas.flatMap((c) => [...EXIGE.get(c)])
    }
    return [chave, acima]
  }),
)

/** Tudo o que precisa estar marcado para a `chave` valer: a aba, a aba da aba e a area. */
export const exigidas = (chave) => ACIMA.get(chave) ?? []

/** O que falta em `lista` para a `chave` valer, da area para a aba (a primeira e a que se marca antes). */
export function faltando(chave, lista) {
  const tem = lista instanceof Set ? lista : new Set(lista ?? [])
  return exigidas(chave)
    .filter((c) => !tem.has(c))
    .reverse()
}

/** So o que vale de verdade: cada chave com tudo o que ela exige, na ordem de CHAVES. */
function soAsQueValem(marcadas) {
  return CHAVES.filter((c) => marcadas.has(c) && exigidas(c).every((e) => marcadas.has(e)))
}

const USUARIOS_ANTES = ['editar_usuario', 'editar_cargo', 'editar_cargo_titulo']

/* as areas em que cada chave mora, para a lista de antes delas. O
   "Solicitar instrumento" da Técnica vale sem a area (a tela e do
   Almoxarife), mas quem ja o via no menu continua vendo */
const areasDe = (chave) => [...exigidas(chave), ...(chave === 'almox_solicitacoes' ? ['area_tecnica'] : [])].filter((c) =>
  CHAVES_AREA.includes(c),
)

/**
 * A lista gravada ANTES de existirem as areas ganha as das abas que ela ja
 * tinha, e o organograma de quem via Usuarios. Lista de antes e a que tem
 * aba de alguma area e nenhuma `area_*`: depois delas isso nao existe,
 * porque a aba sem a area dela vai para as guardadas. (O setor so com o
 * Almoxarife nao tem `area_*` nem precisa: nada a acrescentar.)
 */
function comAsAreas(marcadas) {
  if (CHAVES_AREA.some((c) => marcadas.has(c))) return marcadas
  const deArea = [...marcadas].some((c) => exigidas(c).some((e) => CHAVES_AREA.includes(e)))
  if (!deArea) return marcadas
  /* Antes de existir `ver_usuarios`, a aba Usuarios abria com qualquer
     uma destas tres: o setor gravado assim continua vendo a aba */
  if (USUARIOS_ANTES.some((c) => marcadas.has(c))) marcadas.add('ver_usuarios')
  if (marcadas.has('ver_usuarios')) marcadas.add('ver_organograma')
  ;[...marcadas].flatMap(areasDe).forEach((c) => marcadas.add(c))
  return marcadas
}

/**
 * A lista gravada antes das abas principais da Excelência (atualizacao 82)
 * ganha as das telas que ja tinha. Vale so para a que nao tem NENHUMA:
 * depois delas, a tela sem a aba dela vai para as guardadas.
 */
function comOsGrupos(marcadas) {
  if (CHAVES_GRUPO.some((c) => marcadas.has(c))) return marcadas
  ;[...marcadas].flatMap(exigidas).filter((c) => CHAVES_GRUPO.includes(c)).forEach((c) => marcadas.add(c))
  return marcadas
}

/**
 * Limpa a lista antes de gravar (e ao ler): a chave sem o que ela exige
 * nao entra, e chave desconhecida some. E o mesmo tratamento no
 * servidor, para nao depender do que a tela mandou.
 */
export function normalizar(lista) {
  return soAsQueValem(comOsGrupos(comAsAreas(new Set((lista ?? []).filter((c) => CHAVES.includes(c))))))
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

/** As marcadas a que falta alguma de cima (a aba ou a area), na ordem de CHAVES. */
export function guardadas(marcadas) {
  const lista = new Set((marcadas ?? []).filter((c) => CHAVES.includes(c)))
  return CHAVES.filter((c) => lista.has(c) && exigidas(c).some((e) => !lista.has(e)))
}

/**
 * As marcadas da tela, divididas no que vai para o banco: `permissoes`
 * (o que vale) e `guardadas`. Aqui nao ha lista de antes das areas: o que
 * esta marcado e o que a pessoa marcou (senao a aba com a area desmarcada
 * marcava a area de volta sozinha).
 */
export function separar(marcadas) {
  return {
    permissoes: soAsQueValem(new Set(marcadas ?? [])),
    guardadas: guardadas(marcadas),
  }
}

/**
 * As guardadas que ainda fazem sentido diante da lista que vale: so as que
 * continuam sem a de cima e que nao estejam valendo. Guardada cuja aba
 * voltou por outro caminho (uma atualizacao do banco que marcou a aba para
 * todos) nao volta a valer sozinha: ela sai, e a tela mostra a aba sem ela
 * — o que vale e so o que esta em `permissoes`.
 *
 * "Continua sem a de cima" conta as outras guardadas: com a Área da
 * excelência desmarcada, "Usuários" e o que mora nela ficam guardados
 * juntos e voltam juntos.
 */
export function limparGuardadas(lista, permissoes) {
  const valem = new Set(permissoes ?? [])
  const pedidas = new Set(lista ?? [])
  return CHAVES.filter((c) => pedidas.has(c) && !valem.has(c) && exigidas(c).some((e) => !valem.has(e)))
}

/** true quando a permissao esta travada pela falta da aba ou da area dela. */
export function travada(chave, lista) {
  return faltando(chave, lista).length > 0
}

/**
 * Tudo o que mora dentro de uma area ou de uma aba. Desmarcar a de cima so
 * derruba as de dentro quando o banco ainda nao tem as guardadas (sem a
 * atualizacao 45).
 */
export function dependentes(chaveDeCima) {
  return CHAVES.filter((c) => exigidas(c).includes(chaveDeCima))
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
   regra de sempre: cada uma so vale com a aba e a area dela. Quem cuida e
   quem edita setor (Usuarios > Gerenciar permissoes).
   ------------------------------------------------------------ */

/**
 * Uma CAMADA por cima do que ja vale (atualizacao 74): as extras entram e
 * as negadas saem — e a negada leva junto o que mora dentro dela (tirar
 * "Obras" tira "Criar obra"; tirar a Área da excelência tira tudo o que e
 * dela). A extra cuja aba nao vale fica sem valer. Serve para o cargo e
 * para a pessoa; a `base` ja vem de `normalizar`.
 */
export function aplicarCamada(base, extras, negadas) {
  const lista = new Set(Array.isArray(base) ? base : [])
  ;(Array.isArray(extras) ? extras : []).forEach((c) => lista.add(c))
  ;(Array.isArray(negadas) ? negadas : []).forEach((c) => lista.delete(c))
  return soAsQueValem(lista)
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

/** A lista especifica limpa: so chave que existe, na ordem de CHAVES (e assim que o servidor grava). */
export function normalizarEspecificas(lista) {
  const marcadas = new Set(Array.isArray(lista) ? lista : [])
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
