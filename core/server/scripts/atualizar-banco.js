/**
 * Aplica no banco as ATUALIZACOES de db/atualizacoes.sql.txt (todas num
 * arquivo so, cada uma com o nome de quando era um arquivo), na ordem.
 *
 *   npm run db:atualizar
 *
 * Usa a mesma conexao da API (server/db.js, credenciais do .env), entao
 * nao precisa de psql no PATH nem de digitar senha.
 *
 * SO os arquivos de atualizacao entram aqui. Os de instalacao
 * (usuario.sql.txt, sistema.sql.txt, quadro.sql.txt) ficam de fora de
 * proposito: num banco que ja roda eles nao acrescentam nada, e o
 * sistema.sql.txt ainda desfaz o que o quadro.sql.txt fez — ele repoe
 * as views antigas, que olham a tabela obra_tarefa. Instalacao nova
 * continua sendo pelos arquivos, nesta ordem.
 *
 * Todos sao idempotentes: rodar de novo nao quebra nada, e e assim que
 * se descobre se falta algum.
 *
 * So alguns, pelo numero (o banco de producao, que ja tem os outros):
 *
 *   npm run db:atualizar -- 38 39
 *
 * A conferencia do fim continua olhando tudo.
 *
 * No NAS nao precisa: da 91 em diante, o servidor aplica sozinho as que
 * faltam quando liga (server/atualizacoes.js).
 */
import { numeroDe, sqlDe } from '../atualizacoes.js'
import { pool, query } from '../db.js'

const ARQUIVOS = [
  'db/atualizacao.sql.txt',
  'db/setores-e-chat.sql.txt',
  'db/atualizacao-2.sql.txt',
  'db/atualizacao-3.sql.txt',
  'db/atualizacao-4.sql.txt',
  'db/atualizacao-5.sql.txt',
  'db/atualizacao-6.sql.txt',
  'db/atualizacao-7.sql.txt',
  'db/atualizacao-8.sql.txt',
  'db/atualizacao-9.sql.txt',
  'db/atualizacao-10.sql.txt',
  'db/atualizacao-11.sql.txt',
  'db/atualizacao-12.sql.txt',
  'db/atualizacao-13.sql.txt',
  'db/atualizacao-14.sql.txt',
  'db/atualizacao-15.sql.txt',
  'db/atualizacao-16.sql.txt',
  'db/atualizacao-17.sql.txt',
  'db/atualizacao-18.sql.txt',
  'db/atualizacao-19.sql.txt',
  'db/atualizacao-20.sql.txt',
  'db/atualizacao-21.sql.txt',
  'db/atualizacao-22.sql.txt',
  'db/atualizacao-23.sql.txt',
  'db/atualizacao-24.sql.txt',
  'db/atualizacao-25.sql.txt',
  'db/atualizacao-26.sql.txt',
  'db/atualizacao-27.sql.txt',
  'db/atualizacao-28.sql.txt',
  'db/atualizacao-29.sql.txt',
  'db/atualizacao-30.sql.txt',
  'db/atualizacao-31.sql.txt',
  'db/atualizacao-32.sql.txt',
  'db/atualizacao-33.sql.txt',
  'db/atualizacao-34.sql.txt',
  'db/atualizacao-35.sql.txt',
  'db/atualizacao-36.sql.txt',
  'db/atualizacao-37.sql.txt',
  'db/atualizacao-38.sql.txt',
  'db/atualizacao-39.sql.txt',
  'db/atualizacao-40.sql.txt',
  'db/atualizacao-41.sql.txt',
  'db/atualizacao-42.sql.txt',
  'db/atualizacao-43.sql.txt',
  'db/atualizacao-44.sql.txt',
  'db/atualizacao-45.sql.txt',
  'db/atualizacao-46.sql.txt',
  'db/atualizacao-47.sql.txt',
  /* a 48 (as obras da 1a etapa viravam negocio no Comercial) saiu daqui:
     a 51 desligou essa ligacao, e rodar a 48 de novo transformaria em
     negocio as obras criadas depois. O arquivo ficou so como historico */
  'db/atualizacao-49.sql.txt',
  'db/atualizacao-50.sql.txt',
  /* a aba Ponto: as marcacoes importadas e as assinaturas da folha */
  'db/atualizacao-51.sql.txt',
  /* a permissao da area Administrativo, para quem ja usava o que foi para la */
  'db/atualizacao-52.sql.txt',
  /* Meu painel (o painel de cada setor), as permissoes da pessoa (quadro de
     avisos e agenda), o aviso do cadastro incompleto e o bonus apartamento */
  'db/atualizacao-53.sql.txt',
  /* o check Tipo de ensaio do Comercial, a retirada do carro na vespera e as
     permissoes ordenar_turnos e conceder_carro */
  'db/atualizacao-54.sql.txt',
  /* o Ponto e os Pontos de encontro no menu (ver_ponto, ver_encontros), o fim
     da area Administrativo e o Focal Point escolhido do setor */
  'db/atualizacao-55.sql.txt',
  /* o local do Ponto de encontro (na obra, na LWN ou em outro endereco) */
  'db/atualizacao-56.sql.txt',
  /* os pedidos de insumos do menu por area (ver_insumos, gerenciar_insumos) */
  'db/atualizacao-57.sql.txt',
  /* o Faturar espera o Administrativo, os tipos dos Turnos (ferias,
     atestado, folga, dia nao operacional) e a Area da qualidade */
  'db/atualizacao-58.sql.txt',
  /* os pedidos da supervisora de 18/11, uma parte por assunto (roda de novo
     sem problema quando uma parte nova entra) */
  'db/atualizacao-59.sql.txt',
  /* as notificacoes do site (o sino e o pop-up do primeiro login do dia)
     e os varios pontos de encontro na mesma data (o grupo) */
  'db/atualizacao-60.sql.txt',
  /* a refeicao automatica do turno na obra (despesa_envio.automatica) */
  'db/atualizacao-61.sql.txt',
  /* a linha e a ordem de cada pessoa no organograma (usuario.org_y/org_x) */
  'db/atualizacao-62.sql.txt',
  /* "Incluir usuarios na obra" (incluir_membro_obra) e as permissoes
     especificas de um cargo ou de uma pessoa (permissoes_extras) */
  'db/atualizacao-63.sql.txt',
  /* quem ve as pastas das obras no SharePoint: o que o sistema deu de
     acesso (sharepoint_item, sharepoint_acesso) */
  'db/atualizacao-64.sql.txt',
  /* a planta do escritorio (planta_sala, o posto de cada item, os tipos
     novos do inventario e ver_planta / editar_planta) */
  'db/atualizacao-65.sql.txt',
  /* quem usa o equipamento sem ter cadastro: o nome e o setor escritos a
     mao (equipamento_ti.quem_usa, quem_usa_setor) */
  'db/atualizacao-66.sql.txt',
  /* o contato do cliente, o que o site manda a ele (a apresentacao e os
     formularios), os checks Contato com o cliente e Pesquisa de satisfacao
     e os treinamentos do Seu espaco */
  'db/atualizacao-67.sql.txt',
  /* o proximo km de troca do carro (veiculo_manutencao.proximo_km) e o
     aviso aviso_troca_frota */
  'db/atualizacao-68.sql.txt',
  /* quem ve as respostas dos formularios do cliente (ver_respostas_cliente,
     dada a Excelencia) */
  'db/atualizacao-69.sql.txt',
  /* o aviso do chat da obra com a previa: a fila dos 5 minutos e o ultimo
     aviso de cada chat do Teams */
  'db/atualizacao-70.sql.txt',
  /* o check Hospedagem vira do sistema, e os periodos da hospedagem viram
     checks que travam so a conclusao da obra */
  'db/atualizacao-71.sql.txt',
  /* a thumbnail do treinamento */
  'db/atualizacao-72.sql.txt',
  /* as notificacoes do setor tambem por e-mail e pelo WhatsApp */
  'db/atualizacao-73.sql.txt',
  /* tirar uma permissao de uma pessoa ou de um cargo, sem mexer no setor */
  'db/atualizacao-74.sql.txt',
  /* o RG, a empresa e o regime no cadastro do colaborador, a planilha de
     colaboradores do Excel e os formularios para a equipe */
  'db/atualizacao-75.sql.txt',
  'db/atualizacao-76.sql.txt',
  /* o formulario do colaborador ligado a uma obra (formulario_envio.obra_id) */
  'db/atualizacao-77.sql.txt',
  /* as tarefas da Qualidade e quem cuida de cada cliente */
  'db/atualizacao-78.sql.txt',
  /* o canal "Site e celular" das notificacoes, as notificacoes que faltavam
     marcadas de fabrica e as Obras abertas a todos os setores */
  'db/atualizacao-79.sql.txt',
  /* a pessoa de contato na unidade do cliente, e os formularios montados no
     site para o cliente */
  'db/atualizacao-80.sql.txt',
  'db/atualizacao-81.sql.txt',
  /* a Central de Demandas e a permissao de cada aba principal da Excelencia */
  'db/atualizacao-82.sql.txt',
  /* de que lado veio cada mensagem da demanda (o chat) */
  'db/atualizacao-83.sql.txt',
  /* as caixas das abas Minhas tarefas e Obras canceladas */
  'db/atualizacao-84.sql.txt',
  /* os checks novos do modelo nas obras antigas: vazios, sem segurar etapa */
  'db/atualizacao-85.sql.txt',
  /* quem ve o historico inteiro de cada usuario (ver_historico_usuarios) */
  'db/atualizacao-86.sql.txt',
  /* os eventos e o LWN Cast da Excelencia (com as fotos e o "ja vi" do menu) */
  'db/atualizacao-87.sql.txt',
  /* os Projetos da Excelencia: os tipos, o % de avanco e o acompanhamento */
  'db/atualizacao-88.sql.txt',
  /* o historico de cada item do inventario (equipamento_historico, gravado
     pelo gatilho de equipamento_ti) */
  'db/atualizacao-89.sql.txt',
  /* a integracao dos novos colaboradores: a entrada automatica, as etapas
     do POP e o PDF do POP */
  'db/atualizacao-90.sql.txt',
  'db/atualizacao-91.sql.txt',
  /* o numero do processo de cada obra (a Jornada do Cliente) */
  'db/atualizacao-92.sql.txt',
  /* licencas, chamados, desenvolvimento, avaliacao de desempenho,
     desenvolvimento e cultura, e o desligamento com motivo */
  'db/atualizacao-93.sql.txt',
  /* as trilhas de aprendizagem, o questionario dos treinamentos e o
     estoque de insumos */
  'db/atualizacao-94.sql.txt',
  /* as telas que faltavam na Area da excelencia */
  'db/atualizacao-95.sql.txt',
  /* o backup do banco (Saude do Site) */
  'db/atualizacao-96.sql.txt',
  /* os erros do site */
  'db/atualizacao-97.sql.txt',
  /* o codigo em aparelho novo */
  'db/atualizacao-98.sql.txt',
  'db/atualizacao-99.sql.txt',
]

/**
 * O que cada arquivo tinha de deixar pronto.
 *
 * Serve para o script responder "deu certo?" sem a pessoa ter de ler
 * o SQL: se alguma linha vier FALTA, aquele arquivo nao passou.
 */
const CONFERENCIA = [
  ['etiqueta', "SELECT to_regclass('public.etiqueta') IS NOT NULL AS ok"],
  ['obra_anexo', "SELECT to_regclass('public.obra_anexo') IS NOT NULL AS ok"],
  ['obra_chat', "SELECT to_regclass('public.obra_chat') IS NOT NULL AS ok"],
  ['cargo.permissoes', col('cargo', 'permissoes')],
  ['setor_cliente', "SELECT to_regclass('public.setor_cliente') IS NOT NULL AS ok"],
  ['obra.proposta', col('obra', 'proposta')],
  ['obra.concluida_em', col('obra', 'concluida_em')],
  ['obra.concluida_por', col('obra', 'concluida_por')],
  ['obra.conclusao_obs', col('obra', 'conclusao_obs')],
  ['usuario.cargo_titulo', col('usuario', 'cargo_titulo')],
  ['obra.descricao aceita NULL', nulavel('obra', 'descricao')],
  ['usuario.email aceita NULL', nulavel('usuario', 'email')],
  ['gatilho obra_check_sai', "SELECT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='obra_check_sai_tg') AS ok"],
  ['configuracao', "SELECT to_regclass('public.configuracao') IS NOT NULL AS ok"],
  ['termo_etapa', "SELECT EXISTS (SELECT 1 FROM configuracao WHERE chave='termo_etapa') AS ok"],
  ['obra_chat.apagada_em', col('obra_chat', 'apagada_em')],
  ['obra_chat_oculta', "SELECT to_regclass('public.obra_chat_oculta') IS NOT NULL AS ok"],
  ['cargo_titulo', "SELECT to_regclass('public.cargo_titulo') IS NOT NULL AS ok"],
  ['usuario.cargo_titulo_id', col('usuario', 'cargo_titulo_id')],
  ['cliente.capa', col('cliente', 'capa')],
  ['cliente.logo_original', col('cliente', 'logo_original')],
  ['usuario.foto_original', col('usuario', 'foto_original')],
  ['usuario.data_nascimento aceita NULL', nulavel('usuario', 'data_nascimento')],
  ['etapa.descricao', col('etapa', 'descricao')],
  ['observacao_quadro.inicio_em', col('observacao_quadro', 'inicio_em')],
  ['observacao_quadro.fim_em', col('observacao_quadro', 'fim_em')],
  ['usuario.avisos_email', col('usuario', 'avisos_email')],
  ['chat_site.arquivo_conteudo', col('chat_site', 'arquivo_conteudo')],
  ['chat_site.responde_a', col('chat_site', 'responde_a')],
  ['chat_site.texto aceita NULL', nulavel('chat_site', 'texto')],
  ['chat_site_mencao', "SELECT to_regclass('public.chat_site_mencao') IS NOT NULL AS ok"],
  ['chat_site_oculta', "SELECT to_regclass('public.chat_site_oculta') IS NOT NULL AS ok"],
  ['etiqueta_card', "SELECT to_regclass('public.etiqueta_card') IS NOT NULL AS ok"],
  ['card_etiqueta', "SELECT to_regclass('public.card_etiqueta') IS NOT NULL AS ok"],
  ['despesa_envio', "SELECT to_regclass('public.despesa_envio') IS NOT NULL AS ok"],
  ['despesa_anexo', "SELECT to_regclass('public.despesa_anexo') IS NOT NULL AS ok"],
  ['atividade', "SELECT to_regclass('public.atividade') IS NOT NULL AS ok"],
  ['despesa_envio.cliente_id', col('despesa_envio', 'cliente_id')],
  ['ver_dashboard no acesso total', permissaoNoAcessoTotal('ver_dashboard')],
  ['excluir_despesas no acesso total', permissaoNoAcessoTotal('excluir_despesas')],
  ['usuario.cpf aceita NULL', nulavel('usuario', 'cpf')],
  ['etapa_check.sim_nao', col('etapa_check', 'sim_nao')],
  ['etapa_check.informacoes', col('etapa_check', 'informacoes')],
  ['etapa_card.informacoes', col('etapa_card', 'informacoes')],
  ['obra_check.resposta', col('obra_check', 'resposta')],
  ['obra_prazo_etapa', "SELECT to_regclass('public.obra_prazo_etapa') IS NOT NULL AS ok"],
  ['obra_prazo_check', "SELECT to_regclass('public.obra_prazo_check') IS NOT NULL AS ok"],
  ['definir_prazos no acesso total', permissaoNoAcessoTotal('definir_prazos')],
  ['etapa.fixa', col('etapa', 'fixa')],
  ['etapa.papel', col('etapa', 'papel')],
  ['etapa de execucao', "SELECT EXISTS (SELECT 1 FROM etapa WHERE papel = 'execucao') AS ok"],
  ['etapa_check.tipo', col('etapa_check', 'tipo')],
  ['check Planejamento de ensaios', "SELECT EXISTS (SELECT 1 FROM etapa_check WHERE tipo = 'planejamento_ensaios') AS ok"],
  ['check Execucao dos ensaios', "SELECT EXISTS (SELECT 1 FROM etapa_check WHERE tipo = 'execucao_ensaios') AS ok"],
  ['ensaio', "SELECT to_regclass('public.ensaio') IS NOT NULL AS ok"],
  ['obra_ensaio', "SELECT to_regclass('public.obra_ensaio') IS NOT NULL AS ok"],
  ['obra_ensaio_progresso', "SELECT to_regclass('public.obra_ensaio_progresso') IS NOT NULL AS ok"],
  ['obra.execucao_inicio', col('obra', 'execucao_inicio')],
  ['gerenciar_ensaios no acesso total', permissaoNoAcessoTotal('gerenciar_ensaios')],
  ['obra.execucao_prazo', col('obra', 'execucao_prazo')],
  [
    'etapas fixas com o nome automatico',
    "SELECT NOT EXISTS (SELECT 1 FROM etapa WHERE fixa AND vigente_ate IS NULL AND nome IN ('Comercial', 'Planejamento', 'Execução', 'Entrega', 'Encerramento')) AS ok",
  ],
  ['ensaio.classificacao', col('ensaio', 'classificacao')],
  ['etapa_check.obra_id', col('etapa_check', 'obra_id')],
  ['check prazo_execucao', "SELECT EXISTS (SELECT 1 FROM etapa_check WHERE tipo = 'prazo_execucao') AS ok"],
  ['obra.checks_proprios', col('obra', 'checks_proprios')],
  [
    'check Material de gases',
    "SELECT EXISTS (SELECT 1 FROM etapa_check WHERE tipo = 'material_gases' AND vigente_ate IS NULL) AS ok",
  ],
  ['obra.execucao_dias', col('obra', 'execucao_dias')],
  ['tentativa_acesso', "SELECT to_regclass('public.tentativa_acesso') IS NOT NULL AS ok"],
  ['sessao_revogada', "SELECT to_regclass('public.sessao_revogada') IS NOT NULL AS ok"],
  /* banco sem o check "Aprovacao dos protocolos" nao tem o que ligar */
  [
    'check Analise para liberar para faturamento',
    `SELECT EXISTS (SELECT 1 FROM etapa_check WHERE tipo = 'analise_faturamento')
         OR NOT EXISTS (SELECT 1 FROM etapa_check WHERE tipo = 'aprovacao_protocolos') AS ok`,
  ],
  ['veiculo', "SELECT to_regclass('public.veiculo') IS NOT NULL AS ok"],
  ['veiculo_registro', "SELECT to_regclass('public.veiculo_registro') IS NOT NULL AS ok"],
  ['veiculo_foto', "SELECT to_regclass('public.veiculo_foto') IS NOT NULL AS ok"],
  ['ver_frotas no acesso total', permissaoNoAcessoTotal('ver_frotas')],
  ['cliente.ordem_prioridade', col('cliente', 'ordem_prioridade')],
  ['check Reserva de carro', "SELECT EXISTS (SELECT 1 FROM etapa_check WHERE tipo = 'reserva_carro' AND vigente_ate IS NULL) AS ok"],
  ['check Retirada do carro', "SELECT EXISTS (SELECT 1 FROM etapa_check WHERE tipo = 'retirada_carro' AND vigente_ate IS NULL) AS ok"],
  ['obra_reserva_veiculo', "SELECT to_regclass('public.obra_reserva_veiculo') IS NOT NULL AS ok"],
  ['despesa_envio.cliente_texto', col('despesa_envio', 'cliente_texto')],
  ['despesa_envio.planilha_chave', col('despesa_envio', 'planilha_chave')],
  ['obra.servico', col('obra', 'servico')],
  ['obra_item', "SELECT to_regclass('public.obra_item') IS NOT NULL AS ok"],
  ['obra_item_ensaio', "SELECT to_regclass('public.obra_item_ensaio') IS NOT NULL AS ok"],
  ['push_inscricao', "SELECT to_regclass('public.push_inscricao') IS NOT NULL AS ok"],
  ['chat_site_leitura', "SELECT to_regclass('public.chat_site_leitura') IS NOT NULL AS ok"],
  ['cliente_pessoa', "SELECT to_regclass('public.cliente_pessoa') IS NOT NULL AS ok"],
  ['negocio', "SELECT to_regclass('public.negocio') IS NOT NULL AS ok"],
  ['negocio_email', "SELECT to_regclass('public.negocio_email') IS NOT NULL AS ok"],
  ['cliente.proprietario_id', col('cliente', 'proprietario_id')],
  ['cargo.painel_tv', col('cargo', 'painel_tv')],
  ['setor Painel TV', "SELECT EXISTS (SELECT 1 FROM cargo WHERE chave = 'painel_tv' AND painel_tv) AS ok"],
  ['ver_comercial no acesso total', permissaoNoAcessoTotal('ver_comercial')],
  ['presenca', "SELECT to_regclass('public.presenca') IS NOT NULL AS ok"],
  ['negocio.moeda', col('negocio', 'moeda')],
  ['negocio.probabilidade', col('negocio', 'probabilidade')],
  ['negocio.contato_tipo', col('negocio', 'contato_tipo')],
  ['cliente_pessoa.cliente_id aceita NULL', nulavel('cliente_pessoa', 'cliente_id')],
  ['negocio.obra_id', col('negocio', 'obra_id')],
  ['obra_membro_parcial', "SELECT to_regclass('public.obra_membro_parcial') IS NOT NULL AS ok"],
  ['excluir_membro_parcial no acesso total', permissaoNoAcessoTotal('excluir_membro_parcial')],
  ['etapa_check.horario', col('etapa_check', 'horario')],
  ['obra_horario', "SELECT to_regclass('public.obra_horario') IS NOT NULL AS ok"],
  ['cronograma', "SELECT to_regclass('public.cronograma') IS NOT NULL AS ok"],
  ['turno', "SELECT to_regclass('public.turno') IS NOT NULL AS ok"],
  ['ver_turnos no acesso total', permissaoNoAcessoTotal('ver_turnos')],
  ['turno.compartilhado', col('turno', 'compartilhado')],
  ['cliente.matriz_id', col('cliente', 'matriz_id')],
  ['cliente.servico', col('cliente', 'servico')],
  ['cliente.cidade aceita NULL', nulavel('cliente', 'cidade')],
  ['cliente.pais', col('cliente', 'pais')],
  ['obra_check.sem_informacao', col('obra_check', 'sem_informacao')],
  ['check_sem_informacao no acesso total', permissaoNoAcessoTotal('check_sem_informacao')],
  ['cargo.regras_check', col('cargo', 'regras_check')],
  ['negocio.proposta', col('negocio', 'proposta')],
  ['negocio.compartilhado_em', col('negocio', 'compartilhado_em')],
  ['criar_obras no acesso total', permissaoNoAcessoTotal('criar_obras')],
  ['schema almox', "SELECT to_regnamespace('almox') IS NOT NULL AS ok"],
  ['almox.solicitacoes', "SELECT to_regclass('almox.solicitacoes') IS NOT NULL AS ok"],
  ['almox.usuarios (view)', "SELECT to_regclass('almox.usuarios') IS NOT NULL AS ok"],
  ['almox.clientes (view)', "SELECT to_regclass('almox.clientes') IS NOT NULL AS ok"],
  ['cliente.abreviacao', col('cliente', 'abreviacao')],
  ['check Enviar OS', "SELECT EXISTS (SELECT 1 FROM etapa_check WHERE tipo = 'enviar_os' AND vigente_ate IS NULL) AS ok"],
  ['ver_almoxarife no acesso total', permissaoNoAcessoTotal('ver_almoxarife')],
  ['veiculo_registro.combustivel', col('veiculo_registro', 'combustivel')],
  ['cliente.oferece_alimentacao', col('cliente', 'oferece_alimentacao')],
  [
    'check Solicitar OS na 2a etapa (card do Material de gases)',
    `SELECT EXISTS (SELECT 1 FROM etapa_check k
                     JOIN etapa_check p ON p.card_id = k.card_id AND p.tipo = 'material_gases'
                                       AND p.vigente_ate IS NULL AND p.obra_id IS NULL
                    WHERE k.tipo = 'enviar_os' AND k.vigente_ate IS NULL AND k.titulo = 'Solicitar OS') AS ok`,
  ],
  [
    'checks Retirada e Devolucao das ferramentas na 3a etapa',
    `SELECT (SELECT count(DISTINCT k.tipo) FROM etapa_check k
               JOIN etapa_check ex ON ex.card_id = k.card_id AND ex.tipo = 'execucao_ensaios'
                                  AND ex.vigente_ate IS NULL AND ex.obra_id IS NULL
              WHERE k.tipo IN ('retirada_os', 'devolucao_os')
                AND k.vigente_ate IS NULL AND k.obra_id IS NULL) = 2 AS ok`,
  ],
  [
    'check Gestao dos instrumentos do sistema (separacao das TAGs)',
    `SELECT EXISTS (SELECT 1 FROM etapa_check
                    WHERE tipo = 'separar_os' AND vigente_ate IS NULL AND obra_id IS NULL) AS ok`,
  ],
  ['agenda_evento (agenda da empresa)', "SELECT to_regclass('public.agenda_evento') IS NOT NULL AS ok"],
  ['cargo.permissoes_guardadas', col('cargo', 'permissoes_guardadas')],
  ['aviso_geral (o Enviar aviso do botao +)', "SELECT to_regclass('public.aviso_geral') IS NOT NULL AS ok"],
  ['aviso_geral.setor_chave', col('aviso_geral', 'setor_chave')],
  ['aviso_geral.expira_em', col('aviso_geral', 'expira_em')],
  ['aviso_geral.encerrado_em', col('aviso_geral', 'encerrado_em')],
  ['ponto_dia (a aba Ponto)', "SELECT to_regclass('public.ponto_dia') IS NOT NULL AS ok"],
  ['ponto_assinatura (a aba Ponto)', "SELECT to_regclass('public.ponto_assinatura') IS NOT NULL AS ok"],
  ['ver_administrativo no acesso total', permissaoNoAcessoTotal('ver_administrativo')],
  ['cargo.painel (Meu painel)', col('cargo', 'painel')],
  ['cargo.painel_exclusivo', col('cargo', 'painel_exclusivo')],
  ['usuario.permissoes_pessoais', col('usuario', 'permissoes_pessoais')],
  ['usuario.aviso_cadastro_dispensado', col('usuario', 'aviso_cadastro_dispensado')],
  ['cliente.bonus_apartamento', col('cliente', 'bonus_apartamento')],
  ['obra.tipos_ensaio', col('obra', 'tipos_ensaio')],
  ['obra_reserva_veiculo.liberada_em', col('obra_reserva_veiculo', 'liberada_em')],
  ['check Tipo de ensaio (Comercial, 1a etapa)', "SELECT EXISTS (SELECT 1 FROM etapa_check WHERE tipo = 'tipo_ensaio' AND vigente_ate IS NULL AND obra_id IS NULL) AS ok"],
  ['ordenar_turnos no acesso total', permissaoNoAcessoTotal('ordenar_turnos')],
  ['conceder_carro no acesso total', permissaoNoAcessoTotal('conceder_carro')],
  ['ver_ponto no acesso total', permissaoNoAcessoTotal('ver_ponto')],
  ['ver_encontros no acesso total', permissaoNoAcessoTotal('ver_encontros')],
  ['obra_check.escolhido_id (Focal Point)', col('obra_check', 'escolhido_id')],
  ['obra_horario.local (Ponto de encontro)', col('obra_horario', 'local')],
  ['insumo_pedido (Insumos)', "SELECT to_regclass('public.insumo_pedido') IS NOT NULL AS ok"],
  ['ver_insumos no acesso total', permissaoNoAcessoTotal('ver_insumos')],
  ['gerenciar_insumos no acesso total', permissaoNoAcessoTotal('gerenciar_insumos')],
  ['turno.tipo (ferias, atestado, folga...)', col('turno', 'tipo')],
  ['qualidade_documento (Qualidade)', "SELECT to_regclass('public.qualidade_documento') IS NOT NULL AS ok"],
  ['correio_solicitacao (Qualidade)', "SELECT to_regclass('public.correio_solicitacao') IS NOT NULL AS ok"],
  ['ver_documentos no acesso total', permissaoNoAcessoTotal('ver_documentos')],
  ['gerenciar_correio no acesso total', permissaoNoAcessoTotal('gerenciar_correio')],
  ['cliente.hospedagem (hotel ou Airbnb)', col('cliente', 'hospedagem')],
  ['cliente.fatura_apos_documento', col('cliente', 'fatura_apos_documento')],
  ['obra.cancelamento_motivo (obra cancelada)', col('obra', 'cancelamento_motivo')],
  ['cancelar_obras no acesso total', permissaoNoAcessoTotal('cancelar_obras')],
  [
    'avisos do prazo da execucao distribuidos',
    "SELECT EXISTS (SELECT 1 FROM configuracao WHERE chave = 'marco_atualizacao_59_avisos') AS ok",
  ],
  ['veiculo_ocorrencia (problema do carro)', "SELECT to_regclass('public.veiculo_ocorrencia') IS NOT NULL AS ok"],
  ['veiculo_manutencao (custo da manutencao)', "SELECT to_regclass('public.veiculo_manutencao') IS NOT NULL AS ok"],
  ['manutencao_frota no acesso total', permissaoNoAcessoTotal('manutencao_frota')],
  ['equipamento_ti (inventario)', "SELECT to_regclass('public.equipamento_ti') IS NOT NULL AS ok"],
  ['ver_equipamentos no acesso total', permissaoNoAcessoTotal('ver_equipamentos')],
  ['cargo.lider_id (organograma)', col('cargo', 'lider_id')],
  ['editar_organograma no acesso total', permissaoNoAcessoTotal('editar_organograma')],
  ['agenda_evento.tipo (tipo do evento)', col('agenda_evento', 'tipo')],
  ['turno.teams_id (turnos do Teams)', col('turno', 'teams_id')],
  ['cronograma.teams_grupo_id (turnos do Teams)', col('cronograma', 'teams_grupo_id')],
  ['notificacao (sino do site)', "SELECT to_regclass('public.notificacao') IS NOT NULL AS ok"],
  ['usuario.notificacoes_vistas_em', col('usuario', 'notificacoes_vistas_em')],
  ['obra_horario.grupo (varios pontos no dia)', col('obra_horario', 'grupo')],
  ['despesa_envio.automatica (refeicao do turno)', col('despesa_envio', 'automatica')],
  ['usuario.org_x (ordem no organograma)', col('usuario', 'org_x')],
  ['usuario.org_y (linha no organograma)', col('usuario', 'org_y')],
  ['incluir_membro_obra no acesso total', permissaoNoAcessoTotal('incluir_membro_obra')],
  ['usuario.permissoes_extras (permissoes especificas)', col('usuario', 'permissoes_extras')],
  ['cargo_titulo.permissoes_extras (permissoes especificas)', col('cargo_titulo', 'permissoes_extras')],
  ['sharepoint_item (pastas das obras no SharePoint)', "SELECT to_regclass('public.sharepoint_item') IS NOT NULL AS ok"],
  ['sharepoint_acesso (acesso dado no SharePoint)', "SELECT to_regclass('public.sharepoint_acesso') IS NOT NULL AS ok"],
  ['planta_sala (planta do escritorio)', "SELECT to_regclass('public.planta_sala') IS NOT NULL AS ok"],
  ['equipamento_ti.planta_posto (posto do item)', col('equipamento_ti', 'planta_posto')],
  ['ver_planta no acesso total', permissaoNoAcessoTotal('ver_planta')],
  ['editar_planta no acesso total', permissaoNoAcessoTotal('editar_planta')],
  ['equipamento_ti.quem_usa (quem esta usando)', col('equipamento_ti', 'quem_usa')],
  ['equipamento_ti.quem_usa_setor (o setor de quem usa)', col('equipamento_ti', 'quem_usa_setor')],
  ['cliente_contato (o contato do cliente)', "SELECT to_regclass('public.cliente_contato') IS NOT NULL AS ok"],
  ['envio_cliente (mensagens e formularios ao cliente)', "SELECT to_regclass('public.envio_cliente') IS NOT NULL AS ok"],
  ['treinamento', "SELECT to_regclass('public.treinamento') IS NOT NULL AS ok"],
  ['treinamento_progresso', "SELECT to_regclass('public.treinamento_progresso') IS NOT NULL AS ok"],
  ['veiculo_manutencao.proximo_km (proximo km de troca)', col('veiculo_manutencao', 'proximo_km')],
  ['tabela chat_aviso_pendente (o aviso do chat espera 5 minutos)', "SELECT to_regclass('public.chat_aviso_pendente') IS NOT NULL AS ok"],
  ['tabela teams_ultimo_aviso (o aviso do chat editado)', "SELECT to_regclass('public.teams_ultimo_aviso') IS NOT NULL AS ok"],
  ['etapa_check.tipo aceita hospedagem', "SELECT coalesce((SELECT pg_get_constraintdef(oid) LIKE '%hospedagem%' FROM pg_constraint WHERE conname = 'etapa_check_tipo_valido'), false) AS ok"],
  ['tabela obra_hospedagem (os periodos da hospedagem)', "SELECT to_regclass('public.obra_hospedagem') IS NOT NULL AS ok"],
  ['treinamento.miniatura (a thumbnail do treinamento)', col('treinamento', 'miniatura')],
  ['cargo.avisos_site (notificacoes no site e no celular)', col('cargo', 'avisos_site')],
  ['cargo.avisos_email (notificacoes por e-mail)', col('cargo', 'avisos_email')],
  ['cargo.avisos_whatsapp (notificacoes pelo WhatsApp)', col('cargo', 'avisos_whatsapp')],
  ['usuario.permissoes_negadas (permissao tirada da pessoa)', col('usuario', 'permissoes_negadas')],
  ['cargo_titulo.permissoes_negadas (permissao tirada do cargo)', col('cargo_titulo', 'permissoes_negadas')],
  ['usuario.rg (o RG do colaborador)', col('usuario', 'rg')],
  ['usuario.empresa_id (a empresa do colaborador)', col('usuario', 'empresa_id')],
  ['usuario.regime (o regime de contrato)', col('usuario', 'regime')],
  ['usuario.planilha_campos (a planilha de colaboradores)', col('usuario', 'planilha_campos')],
  ['tabela empresa_colaborador', "SELECT to_regclass('public.empresa_colaborador') IS NOT NULL AS ok"],
  ['tabela formulario (os formularios para a equipe)', "SELECT to_regclass('public.formulario') IS NOT NULL AS ok"],
  ['tabela formulario_envio', "SELECT to_regclass('public.formulario_envio') IS NOT NULL AS ok"],
  ['tabela formulario_resposta', "SELECT to_regclass('public.formulario_resposta') IS NOT NULL AS ok"],
  ['tabela formulario_arquivo', "SELECT to_regclass('public.formulario_arquivo') IS NOT NULL AS ok"],
  ['equipamento_ti.kit_itens (o tipo Kit)', col('equipamento_ti', 'kit_itens')],
  ['formulario_envio.obra_id (a obra do formulário)', col('formulario_envio', 'obra_id')],
  ['tabela qualidade_responsavel (quem cuida de cada cliente)', "SELECT to_regclass('public.qualidade_responsavel') IS NOT NULL AS ok"],
  ['o funil tarefas da Qualidade', "SELECT pg_get_constraintdef(oid) LIKE '%tarefas%' AS ok FROM pg_constraint WHERE conname = 'qualidade_documento_funil_ok'"],
  ['cliente_pessoa.unidade_id (a pessoa de contato na unidade)', col('cliente_pessoa', 'unidade_id')],
  ['formulario.publico (equipe ou cliente)', col('formulario', 'publico')],
  ['envio_cliente.formulario_id (o formulário novo do cliente)', col('envio_cliente', 'formulario_id')],
  ['demanda_mensagem.de_quem_pediu (o lado de cada mensagem)', col('demanda_mensagem', 'de_quem_pediu')],
  ['ver_tarefas no acesso total', permissaoNoAcessoTotal('ver_tarefas')],
  ['etapa_check.nas_antigas', col('etapa_check', 'nas_antigas')],
  ['tabela integracao (a integracao dos novos colaboradores)', "SELECT to_regclass('public.integracao') IS NOT NULL AS ok"],
  ['tabela integracao_pop (o POP da integracao)', "SELECT to_regclass('public.integracao_pop') IS NOT NULL AS ok"],
  ['gatilho integracao_entra_tg (o usuario novo entra sozinho)', "SELECT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'integracao_entra_tg') AS ok"],
  ['ver_obras_canceladas no acesso total', permissaoNoAcessoTotal('ver_obras_canceladas')],
  ['tabela equipamento_historico (o historico de cada item do inventario)', "SELECT to_regclass('public.equipamento_historico') IS NOT NULL AS ok"],
  ['gatilho equipamento_ti_historico_tg', "SELECT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='equipamento_ti_historico_tg') AS ok"],
  ['ver_respostas_cliente na Excelencia', "SELECT EXISTS (SELECT 1 FROM cargo WHERE chave = 'excelencia' AND 'ver_respostas_cliente' = ANY (permissoes)) OR NOT EXISTS (SELECT 1 FROM cargo WHERE chave = 'excelencia') AS ok"],
  ['tabela evento (os eventos e o LWN Cast)', "SELECT to_regclass('public.evento') IS NOT NULL AS ok"],
  ['tabela evento_foto', "SELECT to_regclass('public.evento_foto') IS NOT NULL AS ok"],
  ['tabela evento_visto (o numero da aba Eventos)', "SELECT to_regclass('public.evento_visto') IS NOT NULL AS ok"],
  ['editar_eventos no acesso total', permissaoNoAcessoTotal('editar_eventos')],
  ['projeto_tipo (os tipos de projeto)', "SELECT to_regclass('public.projeto_tipo') IS NOT NULL AS ok"],
  ['demanda_projeto.avanco (o % do projeto)', col('demanda_projeto', 'avanco')],
  ['projeto_registro', "SELECT to_regclass('public.projeto_registro') IS NOT NULL AS ok"],
  ['projeto_anexo', "SELECT to_regclass('public.projeto_anexo') IS NOT NULL AS ok"],
  /* atualizacao 93 */
  ['licenca', "SELECT to_regclass('public.licenca') IS NOT NULL AS ok"],
  ['chamado', "SELECT to_regclass('public.chamado') IS NOT NULL AS ok"],
  ['chamado_mensagem', "SELECT to_regclass('public.chamado_mensagem') IS NOT NULL AS ok"],
  ['desenvolvimento_item', "SELECT to_regclass('public.desenvolvimento_item') IS NOT NULL AS ok"],
  ['avaliacao_prova', "SELECT to_regclass('public.avaliacao_prova') IS NOT NULL AS ok"],
  ['avaliacao_resposta', "SELECT to_regclass('public.avaliacao_resposta') IS NOT NULL AS ok"],
  ['pdi', "SELECT to_regclass('public.pdi') IS NOT NULL AS ok"],
  ['reconhecimento', "SELECT to_regclass('public.reconhecimento') IS NOT NULL AS ok"],
  ['desligamento', "SELECT to_regclass('public.desligamento') IS NOT NULL AS ok"],
  /* atualizacao 94 */
  ['treinamento_trilha', "SELECT to_regclass('public.treinamento_trilha') IS NOT NULL AS ok"],
  ['treinamento_trilha_conclusao', "SELECT to_regclass('public.treinamento_trilha_conclusao') IS NOT NULL AS ok"],
  ['treinamento.perguntas (o questionario)', col('treinamento', 'perguntas')],
  ['insumo_item', "SELECT to_regclass('public.insumo_item') IS NOT NULL AS ok"],
  ['insumo_movimento', "SELECT to_regclass('public.insumo_movimento') IS NOT NULL AS ok"],
  ['insumo_pedido.entregue_em', col('insumo_pedido', 'entregue_em')],
  /* atualizacao 95 */
  ['exc_registro', "SELECT to_regclass('public.exc_registro') IS NOT NULL AS ok"],
  ['exc_valor', "SELECT to_regclass('public.exc_valor') IS NOT NULL AS ok"],
  ['exc_resposta', "SELECT to_regclass('public.exc_resposta') IS NOT NULL AS ok"],
  ['exc_nota', "SELECT to_regclass('public.exc_nota') IS NOT NULL AS ok"],
  ['exc_arquivo', "SELECT to_regclass('public.exc_arquivo') IS NOT NULL AS ok"],
]

function col(tabela, coluna) {
  return `SELECT EXISTS (SELECT 1 FROM information_schema.columns
            WHERE table_schema='public' AND table_name='${tabela}' AND column_name='${coluna}') AS ok`
}

/* ok quando nenhum setor de acesso total ficou sem a chave */
function permissaoNoAcessoTotal(chave) {
  return `SELECT NOT EXISTS (SELECT 1 FROM cargo
            WHERE acesso_total AND NOT ('${chave}' = ANY (permissoes))) AS ok`
}

function nulavel(tabela, coluna) {
  return `SELECT coalesce((SELECT is_nullable='YES' FROM information_schema.columns
            WHERE table_schema='public' AND table_name='${tabela}' AND column_name='${coluna}'), false) AS ok`
}

/* os numeros pedidos na linha de comando (nenhum = todos) */
const PEDIDOS = process.argv.slice(2).filter((a) => /^\d+$/.test(a))
const AQUI = PEDIDOS.length ? ARQUIVOS.filter((a) => PEDIDOS.includes(numeroDe(a))) : ARQUIVOS
if (AQUI.length < PEDIDOS.length) {
  const faltam = PEDIDOS.filter((n) => !AQUI.some((a) => numeroDe(a) === n))
  console.error(`\nNao achei na lista a atualizacao ${faltam.join(', ')}.\n`)
  process.exit(1)
}

let falhou = false

try {
  const { rows } = await query('SELECT current_database() AS banco')
  console.log(`\nBanco: ${rows[0].banco}\n`)

  for (const arquivo of AQUI) {
    const sql = sqlDe(arquivo)
    if (sql === null) {
      console.log(`  pulado  ${arquivo} (nao esta em db/atualizacoes.sql.txt nem em arquivo separado)`)
      continue
    }
    try {
      await query(sql)
      console.log(`  ok      ${arquivo}`)
    } catch (erro) {
      falhou = true
      console.log(`  ERRO    ${arquivo}`)
      console.log(`          ${erro.message}`)
    }
  }

  console.log('\nConferindo o que ficou no banco:\n')
  for (const [rotulo, consulta] of CONFERENCIA) {
    try {
      const { rows: r } = await query(consulta)
      const ok = r[0]?.ok === true
      if (!ok) falhou = true
      console.log(`  ${ok ? 'ok     ' : 'FALTA  '} ${rotulo}`)
    } catch (erro) {
      falhou = true
      console.log(`  ERRO    ${rotulo}: ${erro.message}`)
    }
  }
} catch (erro) {
  falhou = true
  console.error('\nNao foi possivel falar com o banco:', erro.message)
  console.error('Confira DB_HOST, DB_PORT, DB_USER, DB_PASSWORD e DB_NAME no .env.')
} finally {
  await pool.end().catch(() => {})
}

console.log(
  falhou
    ? '\nAlgo nao passou. Nada foi perdido: os arquivos so acrescentam, e da para rodar de novo.\n'
    : '\nBanco atualizado. Suba a API de novo (npm run api) para ela enxergar as colunas novas.\n',
)
process.exit(falhou ? 1 : 0)
