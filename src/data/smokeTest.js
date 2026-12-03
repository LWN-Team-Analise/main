// Content of the internal /smoke-test page — same shape as ../gases.js.

export const smokeTestPage = {
  eyebrow: 'Smoke Test e Smoke Study',
  title: 'Smoke Test — Ensaio de Visualização do Fluxo de Ar',
  lead: [
    'A LWN Engenharia realiza ensaios de visualização do fluxo de ar com fumaça, conhecidos como Smoke Test ou Smoke Study, em salas limpas, áreas de processo asséptico e equipamentos de ar limpo. Avaliamos como o ar se desloca nas regiões críticas e registramos evidências para a qualificação de áreas e equipamentos.',
    'O estudo dá suporte a qualificações, investigações e auditorias, com documentação técnica que comprova o comportamento do ar nas condições ensaiadas.',
  ],
  areas: ['Salas limpas', 'Áreas de processo asséptico', 'Linhas de envase asséptico', 'Módulos de fluxo unidirecional', 'Cabines de segurança biológica', 'Isoladores', 'Laboratórios', 'Instalações hospitalares'],
  norms: ['ISO 14644-3'],
  why: {
    title: 'O que o Smoke Test revela sobre o fluxo de ar?',
    paragraphs: [
      'Com a fumaça, tornamos visível o que os instrumentos só medem indiretamente: a trajetória real do ar dentro da sala, do equipamento ou do isolador.',
      'Durante o ensaio identificamos desvios que podem comprometer a proteção das regiões críticas e orientamos as adequações necessárias:',
    ],
    goals: [
      'Direção e padrão de escoamento — turbulências, refluxos, recirculações e zonas de estagnação',
      'Influência da operação — efeito de operadores, abastecimento de materiais e intervenções na linha',
      'Primeiro Ar (First Air) — o ar filtrado chega direto aos pontos de exposição do produto?',
    ],
    closing:
      'Em zonas com fluxo unidirecional, verificamos se o ar filtrado chega diretamente aos pontos de exposição do produto e às superfícies críticas.',
  },
  analyses: [
    {
      title: 'Como realizamos a avaliação',
      text: 'Definimos com o cliente os pontos críticos, as condições de ensaio e as intervenções a avaliar, conforme o protocolo e o roteiro previstos para o projeto.',
    },
    {
      title: 'Condição estática (em repouso)',
      text: 'Observamos o escoamento com a área preparada e desocupada, com a climatização e os equipamentos na configuração definida para o ensaio.',
    },
    {
      title: 'Condição dinâmica (em operação)',
      text: 'Registramos o comportamento do ar durante a simulação de rotinas e intervenções representativas, como abastecimento de componentes, movimentação de materiais e ajustes na linha. Após adequações, a configuração final é avaliada na condição "Como Certificado".',
    },
    {
      title: 'Registros e entregáveis',
      text: 'Conforme o escopo, os entregáveis podem incluir gravações brutas, vídeos editados com identificação dos cenários e das intervenções, protocolos executados e relatório técnico com evidências, observações e conclusões — suporte a qualificações, investigações e auditorias.',
    },
    {
      title: 'Estudo preliminar e ajustes',
      text: 'Para investigar desvios ou avaliar ajustes, o escopo pode incluir um Pré-Smoke na condição "Como Encontrado (As Found)", com placas de polionda e barreiras físicas provisórias (mockups) para avaliar alternativas de encabinamento. A LWN pode projetar, fornecer e instalar o fechamento definitivo, como o de policarbonato.',
    },
    {
      title: 'Referências técnicas',
      items: [
        'ISO 14644-3 — ensaio de direção e visualização do fluxo de ar',
        'Anexo 1 do Guia de Boas Práticas de Fabricação do PIC/S (quando aplicável)',
      ],
    },
  ],
  sectors: {
    title: 'Onde o Smoke Test faz a diferença',
    lead:
      'O estudo pode ser aplicado em salas limpas, áreas de manipulação e filtração, linhas de envase asséptico, módulos de fluxo unidirecional, cabines de segurança biológica e isoladores — para indústria farmacêutica, biotecnologia, laboratórios e instalações hospitalares com ambientes controlados.',
    list: [
      { title: 'Salas limpas', text: 'Visualização do escoamento geral e identificação de zonas de baixa renovação ou recirculação.' },
      { title: 'Áreas de manipulação e filtração', text: 'Avaliação da proteção das zonas críticas durante a operação e as intervenções.' },
      { title: 'Linhas de envase asséptico', text: 'Verificação do Primeiro Ar e da trajetória do ar sobre os pontos de exposição do produto.' },
      { title: 'Módulos de fluxo unidirecional', text: 'Confirmação de que o ar filtrado chega diretamente às superfícies críticas, sem turbulência.' },
      { title: 'Cabines de segurança biológica', text: 'Ensaio do padrão de escoamento e da contenção durante a simulação de rotinas.' },
      { title: 'Isoladores', text: 'Validação do fluxo unidirecional interno e das barreiras de contenção do processo.' },
    ],
  },
  differentials: {
    title: 'Diferenciais LWN',
    paragraphs: [
      'Com mais de 30 anos de experiência, a LWN Engenharia se consolidou como referência na execução de ensaios, qualificações e certificações em ambientes controlados.',
      'Atendemos atualmente mais de 100 clientes ativos, contando com uma estrutura robusta de instrumentos calibrados e uma equipe de colaboradores altamente treinados e qualificados.',
      'Nosso compromisso é oferecer agenda personalizada, adaptada às necessidades de cada cliente, garantindo agilidade, confiabilidade e segurança em todas as etapas.',
    ],
  },
  cta: {
    title: 'Pronto para qualificar o fluxo de ar das suas áreas críticas?',
    text: 'Informe as áreas, os equipamentos e as condições que precisam ser avaliados. Se houver protocolo, lista de intervenções ou croqui da configuração atual, encaminhe esse material para que nossa equipe dimensione o estudo.',
  },
};
