/**
 * O QUE O SISTEMA SABE SOBRE SI MESMO.
 *
 * Esta lista é o manual do LWN Bot. Ela não decide mais nada sozinha:
 * `server/routes/bot.js` a transforma em texto corrido e entrega ao
 * modelo como material de consulta, e quem escreve a resposta é o
 * modelo.
 *
 * Por que continuar existindo, então? Porque é a parte que um modelo
 * não tem como saber: quem pode marcar um check aqui dentro, por que a
 * etapa não abre, o que vai para o histórico das observações. Sem isto
 * o bot responderia sobre "um sistema de obras em geral" — plausível e
 * errado. Com isto ele responde sobre ESTE.
 *
 * ---------------- Como acrescentar um assunto ----------------
 *
 * Escreva a `resposta` como você explicaria para alguém que sentou ao
 * seu lado. O modelo reescreve no tom da conversa, então não precisa
 * ficar redonda — precisa estar CERTA.
 *
 * Os campos `gatilhos` e `peso` sobraram do casador de palavras que
 * existia antes e continuam servindo: entram no material como pistas do
 * vocabulário que as pessoas usam para cada assunto.
 */

export const ASSUNTOS = [
  {
    id: 'trocar-senha',
    titulo: 'Trocar a minha senha',
    gatilhos: ['trocar', 'mudar', 'alterar', 'senha', 'nova'],
    resposta:
      'Em Configurações, no bloco "Senha": informe a senha atual, a nova e repita. ' +
      'A nova precisa ter mais de 6 caracteres e, no mínimo, uma letra maiúscula, uma minúscula, ' +
      'um número e um caractere especial (! @ # $ % & *). ' +
      'Ao salvar, o aviso de senha padrão some sozinho.',
  },
  {
    id: 'senha-padrao',
    titulo: 'Por que aparece "Troque a sua senha"',
    peso: 1.4,
    gatilhos: ['padrao', 'temporaria', 'aviso', 'ilha', 'topo', 'senha', 'obrigatorio', 'insiste'],
    resposta:
      'Porque a sua senha ainda é a que outra pessoa definiu quando criou o seu acesso — e senha que outra ' +
      'pessoa escolheu é senha que outra pessoa sabe. O aviso não tem como ser dispensado: "Agora não" só ' +
      'recolhe. Ele sai quando você troca a senha em Configurações.',
  },
  {
    id: 'esqueci-senha',
    titulo: 'Esqueci a minha senha',
    peso: 1.3,
    gatilhos: ['esqueci', 'perdi', 'recuperar', 'codigo', 'entrar', 'login', 'acesso', 'bloqueado'],
    resposta:
      'Na tela de entrada, clique em "Esqueci minha senha": chega um código de 6 dígitos no e-mail ' +
      'cadastrado, que vale 3 minutos. Com ele você cria a senha nova sem precisar da antiga.',
  },
  {
    id: 'etapas',
    titulo: 'Etapa, card e check',
    gatilhos: ['etapa', 'roteiro', 'card', 'check', 'tarefa', 'passo', 'fase'],
    resposta:
      'A obra anda por ETAPAS. Cada etapa tem CARDS (um por setor, mais ou menos), e cada card tem os ' +
      'CHECKS — as tarefas de verdade, que alguém marca. A etapa seguinte só abre quando a anterior fecha; ' +
      'é por isso que a sua vez às vezes depende de outro setor terminar o que é dele. A exceção é a 5ª etapa: ' +
      'com a "Análise para liberar para faturamento" marcada na 4ª, os cards do Comercial e do Administrativo ' +
      'já abrem, e só o da Excelência espera a 4ª fechar. Check que entrou no modelo depois que a obra começou ' +
      'aparece vazio nela: não segura nenhuma etapa, mas precisa ser marcado para a obra ser concluída.',
  },
  {
    id: 'nao-marco',
    titulo: 'Não consigo marcar um check',
    peso: 1.3,
    gatilhos: ['marcar', 'consigo', 'travado', 'cadeado', 'bloqueado', 'cinza', 'desabilitado', 'permissao'],
    resposta:
      'Três motivos possíveis: o check é de outro setor; a etapa dele ainda não abriu (a anterior não ' +
      'fechou); ou o seu cargo não tem a permissão. Na tela da obra, o check com cadeado é justamente o ' +
      'de outro setor — ele aparece para você saber quem está segurando a fila. Quem tem ' +
      'a permissão "Check em todas as etapas" não espera a etapa anterior fechar.',
  },
  {
    id: 'check-sem-informacao',
    titulo: 'Concluir um check sem preencher a informação',
    peso: 1.2,
    gatilhos: ['informacao', 'sem', 'preencher', 'pular', 'concluir', 'resposta', 'horario', 'ensaios', 'reserva', 'obrigatorio'],
    resposta:
      'Alguns checks pedem uma informação antes de fechar: a resposta Sim ou Não, o horário das datas, os ensaios, ' +
      'o prazo da execução, o documento da proposta técnica, a reserva ou a retirada do carro. O setor que tem a ' +
      'permissão "Concluir check sem preencher a informação" (na tela do setor, aba Usuários, embaixo de Obras) ' +
      'conclui esses checks sem a informação: ao clicar no check aparece a escolha entre "Preencher agora" e ' +
      '"Concluir sem informação". O check fica com o selo "sem informação" até alguém preencher pelo caminho de ' +
      'sempre; para desfazer, é só clicar nele e escolher "Desmarcar". A permissão não libera check de outro setor.',
  },
  {
    id: 'colunas',
    titulo: 'As colunas da página inicial',
    gatilhos: ['coluna', 'quadro', 'andamento', 'iniciado', 'concluida', 'grade', 'aba'],
    resposta:
      '"Em andamento" são as etapas ABERTAS — o que dá para tocar hoje. "Não iniciado" são as futuras, ' +
      'travadas esperando outro cargo fechar a parte dele. "Concluída" é o que já foi marcado, agrupado ' +
      'por card e do mais recente para o mais antigo.',
  },
  {
    id: 'prioridade',
    titulo: 'Prioridade da obra',
    gatilhos: ['prioridade', 'urgente', 'alta', 'baixa', 'ordem', 'vermelho'],
    resposta:
      'A prioridade é da OBRA, não da tarefa, e é ela que ordena a grade. Obra de emergência entra sempre ' +
      'com prioridade alta e com todas as etapas liberadas de saída.',
  },
  {
    id: 'prazo',
    titulo: 'Prazo e data de conclusão',
    gatilhos: ['prazo', 'data', 'vencido', 'atraso', 'conclusao', 'entrega'],
    resposta:
      'O prazo que aparece na grade é a data de conclusão da OBRA. Ele fica amarelo quando é hoje e ' +
      'vermelho quando já passou. Na obra de emergência a data é obrigatória: é o prazo que a cobrança usa.',
  },
  {
    id: 'observacoes',
    titulo: 'Observações do quadro',
    gatilhos: ['observacao', 'recado', 'mural', 'duracao', 'historico', 'vencida'],
    resposta:
      'São os recados que valem para as obras em geral, no painel à direita do quadro de Obras. Marcando ' +
      '"Adicionar duração", a observação sai do painel sozinha na data final e vai para a aba Histórico — ' +
      'que você abre pelo relógio no topo do painel. Observação sem duração fica até alguém apagar.',
  },
  {
    id: 'avisos',
    titulo: 'Avisar um setor / o sininho',
    gatilhos: ['aviso', 'avisar', 'sino', 'sininho', 'notificacao', 'cobrar', 'email'],
    resposta:
      'Na coluna "Enviar aviso" do quadro, clicar no card cobra o setor que está devendo: acende o sininho ' +
      'dele e sai um e-mail. Precisa da permissão "Enviar avisos de pendência nas obras" — sem ela o botão nem ' +
      'aparece. O quadro de avisos e a agenda da página inicial são de quem foi liberado, pessoa por pessoa, ' +
      'em Usuários (só quem tem acesso total libera), e de quem tem acesso total.',
  },
  {
    id: 'meu-painel',
    titulo: 'O menu por área e o Meu painel',
    gatilhos: ['meu painel', 'painel', 'hamburguer', 'menu completo', 'menu', 'mais', 'solicitar', 'area', 'seu espaco'],
    resposta:
      'O menu é por área. No alto ficam Página inicial, Obras e Turnos; depois vem "Seu espaço" (Meu ponto, ' +
      'Reembolsos e Pedir insumos) e as áreas: admin, almoxarife, comercial, da qualidade, técnica, da excelência e da ' +
      'diretoria. Cada área só aparece se você tem ao menos uma tela dela: a área organiza, quem decide o que ' +
      'você vê continua sendo a permissão do seu setor. No computador, clicar na área abre as telas dela ao ' +
      'lado; com o "Mais" no alto do menu, elas aparecem embaixo do nome da área, que abre e fecha. No ' +
      'celular, o Menu da barra de baixo mostra uma seção por área. O "Solicitar instrumento" da Área técnica ' +
      'abre direto a solicitação de OS do Almoxarife. Se o seu setor tem o painel do Almoxarife, ele aparece ' +
      'como "Meu painel" no menu da sua foto, logo acima de Configurações.',
  },
  {
    id: 'trilhas',
    titulo: 'Treinamentos e trilhas',
    gatilhos: ['treinamento', 'treinamentos', 'trilha', 'trilhas', 'curso', 'video', 'certificado', 'questionario', 'bloqueado'],
    resposta:
      'Em Seu espaço > Treinamentos ficam os seus vídeos. A trilha junta vários na ordem: "Bloqueado" abre depois que ' +
      'você conclui o anterior, e a barra mostra quanto da trilha já foi. O site guarda sozinho até onde você ' +
      'assistiu. Se o treinamento tem questionário, ele abre no fim do vídeo e a nota mínima é o que conclui; dá ' +
      'para tentar de novo. No fim da trilha aparece o botão "Certificado". Quem tem a permissão de cadastrar ' +
      'treinamentos monta as trilhas em Acompanhamento > Trilhas: os treinamentos, a ordem, quem faz (a equipe, ' +
      'setores, pessoas ou quem entrar na empresa) e o prazo, e vê o andamento de cada pessoa.',
  },
  {
    id: 'insumos',
    titulo: 'Insumos e estoque',
    gatilhos: ['insumo', 'insumos', 'material', 'pedido', 'pedir', 'escritorio', 'limpeza', 'estoque', 'reposicao', 'repor', 'consumo'],
    resposta:
      'Em Seu espaço > Pedir insumos, use "Novo pedido": diga o que você precisa, a quantidade e, se quiser, a ' +
      'obra e uma observação. A situação aparece no canto de cada pedido: pendente, aprovado ou reprovado e, ' +
      'depois, entregue. Quem tem a permissão "Aprovar pedidos de insumos e cuidar do estoque" responde em Área ' +
      'admin > Insumos e, quando entrega o material, usa "Confirmar entrega": é aí que o estoque baixa. Em ' +
      'Estoque ficam o saldo, o mínimo, o consumo médio e a data em que cada item deve acabar; em "Registrar ' +
      'movimento" entram as compras, perdas, descartes e ajustes. Movimentações guarda o histórico, e Consumo ' +
      'mostra o que saiu por item, setor, pessoa e obra. Os três exportam para o Excel.',
  },
  {
    id: 'solicitacoes',
    titulo: 'Solicitações à Excelência',
    gatilhos: ['solicitacao', 'solicitacoes', 'excelencia', 'chamado', 'demanda', 'pedir', 'ditar', 'microfone', 'voz'],
    resposta:
      'Em Seu espaço > Solicitações à Excelência, use "Nova solicitação": escolha a categoria, diga o assunto e ' +
      'descreva, escrevendo ou ditando pelo microfone (no Chrome ou no Edge). Dá para anexar fotos, prints e ' +
      'documentos. Em "Minhas solicitações" ficam o número, o status, o prazo e a resposta de cada uma. Se a ' +
      'Excelência pedir uma informação, responda dentro da solicitação; quando ela for concluída, dê a sua nota. O ' +
      'número vermelho no menu mostra quantas estão em aberto.',
  },
  {
    id: 'central-demandas',
    titulo: 'Central de Demandas',
    gatilhos: ['central', 'demanda', 'demandas', 'aprovar', 'rejeitar', 'prioridade', 'horas', 'cronometro', 'indicadores', 'excelencia'],
    resposta:
      'Em Área da excelência > Gestão da Excelência > Central de Demandas fica tudo o que pedem à Excelência. A ' +
      'supervisão abre a demanda e usa Aprovar (com a prioridade e o prazo), Rejeitar ou Solicitar informações. ' +
      'Quem aprova fica como responsável; se outra pessoa for continuar, ela abre a demanda e clica em "Assumir". ' +
      'O responsável usa "Iniciar atendimento", que já liga o cronômetro, e "Concluir", com a resposta ' +
      'para quem pediu. As horas também entram à mão. Em Configurações ficam as categorias, as regras de ' +
      'prioridade e os prazos. Cada parte tem a sua permissão.',
  },
  {
    id: 'excelencia-qualidade',
    titulo: 'Auditorias, ocorrências e planos de ação',
    gatilhos: ['auditoria', 'auditorias', 'ocorrencia', 'ocorrencias', 'plano', 'acao', 'melhoria', 'melhorias', 'ideia', 'reclamacao', 'risco'],
    resposta:
      'Na Área da excelência, uma coisa puxa a outra. Em Auditorias você monta a lista de verificação e marca cada ' +
      'item; o que der "Não conforme" vira ocorrência pelo botão "Abrir ocorrência". Dentro da ocorrência, da ' +
      'reclamação, do risco ou da ideia, "Criar plano de ação" abre o plano já ligado a ela. Quem é responsável ' +
      'muda a situação e marca as ações, mesmo sem poder editar a tela, e vê o que é seu na aba Atualizações da ' +
      'página inicial.',
  },
  {
    id: 'excelencia-decisoes',
    titulo: 'Decisões, procedimentos e comunicados',
    gatilhos: ['decisao', 'decisoes', 'aprovar', 'aprovacao', 'procedimento', 'procedimentos', 'pop', 'comunicado', 'comunicacao', 'leitura'],
    resposta:
      'Em Decisões e Aprovações, escolha quem aprova: cada pessoa recebe um aviso no sino e responde ali mesmo. ' +
      'Todos precisam aprovar, e um "não" rejeita. Em Procedimentos ficam os documentos vigentes; quem vê a tela usa ' +
      '"Li e estou ciente", e uma versão nova pede a leitura de novo. Em Comunicação o comunicado fica como rascunho ' +
      'até alguém com a permissão de publicar avisos usar "Publicar": ele aparece no Quadro de avisos da página inicial.',
  },
  {
    id: 'excelencia-numeros',
    titulo: 'Indicadores, metas e orçamento da Excelência',
    gatilhos: ['indicador', 'indicadores', 'meta', 'metas', 'orcamento', 'planejamento', 'relatorio', 'relatorios', 'medicao', 'gasto'],
    resposta:
      'Em Indicadores, cadastre o número com a meta do mês e use "Registrar medição" todo mês: a cor mostra se está ' +
      'dentro ou fora da meta. Em Metas, cada medição move a barra, e o risquinho mostra onde ela deveria estar hoje. ' +
      'Em Orçamento, cada item tem o previsto do ano e os gastos lançados. Em Relatórios você escolhe a tela e o ' +
      'período e baixa em Excel. O Painel da Excelência junta tudo, e só mostra as telas que você pode ver.',
  },
  {
    id: 'qualidade-documentos',
    titulo: 'Acompanhamento dos documentos',
    gatilhos: ['documento', 'documentos', 'protocolo', 'relatorio', 'certificado', 'laudo', 'revisao', 'qualidade'],
    resposta:
      'Em Área da qualidade > Acompanhamento dos documentos, cada documento é um cartão que anda pelas etapas, ' +
      'como no Comercial. São três funis: Protocolos, Relatórios e Documentos gerais. Arraste o cartão para ' +
      'mudar a etapa, ou abra o documento: lá ficam os dados (tipo, código, revisão, obra, responsável, prazo e ' +
      'prioridade), o histórico e os comentários, e os botões Concluir, Nova revisão e Cancelar. O prazo fica ' +
      'vermelho quando passa. Criar e mover pede a permissão "Adicionar / editar / mover documentos"; quem só ' +
      'vê também comenta. O funil Tarefas é o das tarefas que o focal point distribui.',
  },
  {
    id: 'qualidade-tarefas',
    titulo: 'Tarefas da Qualidade',
    gatilhos: ['tarefa', 'tarefas', 'distribuir', 'distribuicao', 'focal', 'planilha', 'responsavel'],
    resposta:
      'O focal point da Qualidade (o botão ao lado do título, em Acompanhamento dos documentos) usa "Cadastrar ' +
      'tarefas": uma planilha com cliente, tarefa, prazo e responsável, que aceita colar do Excel. O responsável ' +
      'entra sozinho quando o cliente já tem um em "Responsáveis por cliente". Em "Distribuir", cada tarefa ' +
      'aparece no funil Tarefas e em Seu espaço > Minhas tarefas de quem recebeu, que é avisado no sino e no ' +
      'Teams. Ali a pessoa muda o andamento, comenta e conclui.',
  },
  {
    id: 'qualidade-correio',
    titulo: 'Solicitação de correio',
    gatilhos: ['correio', 'correios', 'envio', 'enviar', 'sedex', 'pac', 'rastreio', 'etiqueta', 'pasta fisica'],
    resposta:
      'Em Área da qualidade > Solicitação de correio, use "Solicitar envio": o que vai, para quem e o endereço ' +
      '(o CEP preenche o resto; escolher a obra traz o endereço do cliente), o serviço e até quando precisa sair. ' +
      'Quem tem "Atender os envios" leva o pedido pelas colunas — Etiqueta gerada, Postada (com o código de ' +
      'rastreio) e Entregue. Enquanto ninguém pegou, quem pediu ainda edita ou cancela.',
  },
  {
    id: 'faturar',
    titulo: 'O Faturar e o Liberado para faturamento',
    gatilhos: ['faturar', 'faturamento', 'liberado', 'fatura', 'nota fiscal', 'analise'],
    resposta:
      'Na 4ª etapa, a Qualidade marca "Aprovação dos protocolos" e libera a "Análise para liberar para ' +
      'faturamento" do Comercial. Marcada a análise, os cards do Comercial e do Administrativo na 5ª etapa já ' +
      'abrem, sem esperar o resto da 4ª; o da Excelência abre quando a 4ª fechar. Na 5ª, o "Faturar" do ' +
      'Administrativo fica com o cadeado ("após a liberação") até o Comercial marcar "Liberado para faturamento". ' +
      'Depois que o Faturar foi marcado, a liberação só se desmarca com o Faturar desmarcado antes.',
  },
  {
    id: 'turnos-ausencias',
    titulo: 'Férias, atestado, folga e dia não operacional nos Turnos',
    gatilhos: ['ferias', 'atestado', 'folga', 'nao operacional', 'ausencia', 'cor do turno', 'hex', 'rgb'],
    resposta:
      'No turno novo, escolha o Tipo: Turno, Férias (de uma data a outra), Atestado médico, Folga solicitada ou ' +
      'Dia não operacional. Os quatro últimos valem o dia inteiro, sem obra, e já vêm com título e cor (dá para ' +
      'mudar). O dia não operacional sem pessoa vale para o cronograma inteiro: a coluna fica hachurada. A cor ' +
      'tem 20 amostras e, em "Outra cor", o quadro de cor, o HEX e o RGB. A tarefa da obra só aparece para quem ' +
      'é do Time Técnico.',
  },
  {
    id: 'emergencia',
    titulo: 'Obra de emergência',
    gatilhos: ['emergencia', 'urgencia', 'vermelha', 'corrida'],
    resposta:
      'Entra no quadro em vermelho, com prioridade alta e todas as etapas liberadas desde o início — ' +
      'ninguém fica esperando a vez. A data de conclusão é obrigatória nela.',
  },
  {
    id: 'chats',
    titulo: 'Chat da equipe e chat da obra',
    gatilhos: ['chat', 'conversa', 'mensagem', 'falar', 'equipe'],
    resposta:
      'São dois, de propósito. O da EQUIPE é o do dia a dia, no botão "+" de qualquer tela. O da OBRA vive ' +
      'dentro dela e morre com ela, virando histórico daquela obra. Por isso o botão do chat da equipe ' +
      'some quando você entra numa obra.',
  },
  {
    id: 'anexos',
    titulo: 'Anexos e fotos',
    gatilhos: ['anexo', 'foto', 'arquivo', 'documento', 'imagem', 'pdf', 'upload', 'link', 'drive', 'onedrive'],
    resposta:
      'Dentro da obra, na aba de anexos. O Anexar aceita um arquivo do computador (até 4 MB) ou um link ' +
      'do Google Drive / OneDrive — o link não ocupa espaço no sistema. No chat também dá para mandar ' +
      'arquivo e foto pela câmera.',
  },
  {
    id: 'outlook',
    titulo: 'Entrar com o Outlook',
    gatilhos: ['outlook', 'microsoft', 'corporativa', 'vincular', 'conta'],
    resposta:
      'Em Configurações, bloco "Conta Microsoft": vincule a conta da empresa e passe a entrar pelo botão ' +
      'do Outlook, sem digitar senha. Vincular também puxa a sua foto de perfil.',
  },
  {
    id: 'permissoes',
    titulo: 'Não vejo uma aba / um botão',
    gatilhos: ['nao', 'vejo', 'sumiu', 'aparece', 'escondido', 'menu', 'cargo', 'setor'],
    resposta:
      'O menu e os botões seguem as permissões do seu CARGO: o que você não pode fazer não aparece, em vez ' +
      'de aparecer e recusar. Se precisa de um acesso que não tem, fale com quem cuida de Usuários — ou me ' +
      'mande como sugestão, que ela chega na Excelência sem o seu nome.',
  },
  {
    id: 'avaliacoes',
    titulo: 'Avaliações',
    gatilhos: ['avaliacao', 'nota', 'estrela', 'desempenho'],
    resposta:
      'A aba Avaliações reúne as notas por pessoa e por obra. Quem vê e quem lança depende da permissão do ' +
      'cargo.',
  },
  {
    id: 'despesas',
    titulo: 'Despesas, refeições e bônus',
    gatilhos: ['despesa', 'reembolso', 'gasto', 'recibo', 'comprovante', 'refeicao', 'almoco', 'janta', 'bonus', 'vale'],
    resposta:
      'Em Seu espaço > Reembolsos, escolha Enviar despesa, Enviar refeição ou Enviar bônus. O cliente é obrigatório. ' +
      'Combustível e outros precisam do comprovante (imagem, PDF, ZIP ou documento); a refeição e o bônus ' +
      'apartamento têm valor pré-definido. A refeição vai para o cliente que não oferece alimentação, e o ' +
      'bônus, para o cliente em que o colaborador tem direito ao bônus apartamento. O que você enviou fica em ' +
      '"Meus envios", por mês (dia a dia) ou por ano (mês a mês), com os totais e o filtro por tipo. Quem ' +
      'tem a permissão "Revisar despesa geral" vê, no Dashboard de reembolso da Área admin (ou no botão ' +
      'Envios gerais do Reembolso), quanto cada pessoa enviou, com o filtro por tipo e por período.',
  },
  {
    id: 'frotas',
    titulo: 'Frotas: saída e devolução de veículos',
    gatilhos: ['frota', 'veiculo', 'carro', 'saida', 'devolucao', 'condutor', 'motorista', 'km', 'quilometragem', 'placa', 'reserva', 'calendario', 'localizacao'],
    resposta:
      'Na aba Frotas, use Saída para sair com um veículo e Devolução para devolvê-lo na garagem. Tudo é ' +
      'obrigatório: condutor, carro, KM, data, horário, observação e cinco fotos (os quatro lados e o painel ' +
      'com o KM). Na saída escolhe-se a obra de destino, só entre as obras ativas; na devolução respondem-se ' +
      'as verificações (pneus, óleo, água do para-brisa, combustível, Sem Parar, limpeza e faróis). O KM ' +
      'nunca pode ser menor que o último registrado do veículo. Saída de um carro que já está em uso vira ' +
      'troca de condutor. Em "Saídas e devoluções" ficam todos os registros, e o "não" das verificações ' +
      'aparece em vermelho. Em "Últimas atualizações" ficam os carros em uso e os que voltaram pedindo ' +
      'atenção, e a "Localização" mostra, dia a dia, onde está cada carro: em uso (com o condutor e o ' +
      'destino), reservado para uma obra ou na empresa; nos dias que já passaram, quem usou cada um. Cadastrar e editar veículos pede a permissão "Adicionar / editar veículos".',
  },
  {
    id: 'concluidas',
    titulo: 'Obras concluídas',
    gatilhos: ['concluida', 'terminada', 'encerrada', 'finalizada', 'arquivo', 'passado'],
    resposta:
      'Vão para a tela Concluídas, que abre pelo botão "Concluídas" em Obras (ao lado do Editar), e ' +
      'continuam abrindo — só que travadas. Obra encerrada é registro: dá para ver tudo, não dá para mexer em nada.',
  },
  {
    id: 'focal-point',
    titulo: 'Focal point e Solicitar OS',
    gatilhos: ['focal', 'focal point', 'responsavel', 'solicitar os', 'ordem de servico', 'os'],
    resposta:
      'O check "Determinar Focal Point" da 2a etapa abre a lista das pessoas do setor dono do check (o ' +
      'Almoxarife escolhe alguém do Almoxarife, o Time Técnico alguém do Time Técnico): escolhida a pessoa, o ' +
      'check fica marcado com o nome dela, e dá para trocar ou desmarcar. O check "Solicitar OS" abre a ' +
      'solicitação de OS do Almoxarife num pop-up, sem sair da obra; ele é marcado quando o supervisor ' +
      'aprovar a OS. O "Solicitar instrumento" da Área técnica abre o mesmo pop-up, sem sair da tela em que você está.',
  },
  {
    id: 'ponto-de-encontro',
    titulo: 'Ponto de encontro',
    gatilhos: ['encontro', 'ponto de encontro', 'horario', 'local', 'onde', 'endereco', 'desmarcar', 'prazo da execucao'],
    resposta:
      'O check "Ponto de encontro" da obra abre as datas da execução: em cada uma, o horário e quem vai. Em ' +
      'cima, escolha o local: no local da obra (o endereço do cliente), na empresa (LWN) ou em outro lugar, ' +
      'com o endereço escrito. "Salvar e marcar" grava e marca o check. Para desmarcar o Ponto de encontro ou ' +
      'o "Prazo da execução" (pelo período de execução), as etapas seguintes não podem ter check marcado. A ' +
      'tela Ponto de encontro (nas áreas técnica e admin) mostra os próximos e, depois de uma linha, os que já aconteceram.',
  },
  {
    id: 'ponto',
    titulo: 'Folha de ponto',
    gatilhos: ['ponto', 'folha de ponto', 'espelho', 'marcacao', 'marcacoes', 'hora extra', 'assinar folha', 'assinatura'],
    resposta:
      'Em Seu espaço > Meu ponto, cada um vê a própria folha de ponto, do mês ou de datas escolhidas, no desenho ' +
      'do espelho do sistema de ponto. Para assinar a conferência, clique na área acima de "Assinatura ' +
      'Funcionário", marque as duas confirmações e assine: o seu nome completo fica impresso ali. O Exportar ' +
      'baixa a folha em PDF e em Excel. Quem tem a permissão "Ver a folha de ponto de todos e importar" abre o ' +
      'Ponto da equipe, na Área admin: escolhe a pessoa e importa o Cálculo Diário (.csv), mas não assina a ' +
      'folha de outra pessoa. Em Assinaturas vê quem assinou e quem falta, e o "Enviar aviso" manda no Teams o ' +
      'pedido para a pessoa assinar.',
  },
]
