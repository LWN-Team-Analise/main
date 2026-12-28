/* ============================================================
   SEGURANCA DIGITAL (atualizacao 93) — o que protege o site, contado para
   quem nao e da area. Cada item daqui existe no codigo: `onde` aponta o
   arquivo, para quem for mexer; ao mudar um, mude o texto. `logo` e o
   desenho (pages/Tecnologia/SegurancaDigital.jsx).

   `depende`: vale ou nao conforme o servidor, e a API diz se esta ligada
   agora (server/routes/seguranca.js). `desativada: true`: o site ja usou e
   trocou por outra. Nos dois casos `motivo` e o que o card desativado conta
   ao abrir: por que saiu e o que ficou no lugar.

   Nada de chave, senha ou endereco interno aqui: este arquivo vai para o
   navegador.
   ============================================================ */

/* do mais avancado ao mais basico */
export const NIVEIS_SEGURANCA = [
  {
    id: 'avancado',
    rotulo: 'Avançado',
    itens: [
      {
        id: 'bcrypt',
        logo: 'digital',
        nome: 'Senhas com bcrypt',
        fornecedor: 'bcrypt',
        faz: 'O banco não guarda a sua senha, e sim um resultado que não dá para desfazer. Mesmo quem copiasse o banco não leria as senhas.',
        onde: 'server/routes/auth.js',
      },
      {
        id: 'jwt',
        logo: 'jwt',
        nome: 'Sessão assinada (JWT)',
        fornecedor: 'JSON Web Token',
        faz: 'O comprovante de que você entrou leva a assinatura do servidor. Se alguém mudar uma letra, ele deixa de valer. Ao sair, ele é cancelado.',
        onde: 'server/sessao.js',
      },
      {
        id: 'cookie',
        logo: 'cookie',
        nome: 'Cookie protegido',
        fornecedor: 'Padrão da internet',
        faz: 'O login fica num lugar do navegador que os códigos da página não conseguem ler (HttpOnly) e que não é enviado a pedido de outros sites (SameSite).',
        onde: 'server/sessao.js',
      },
      {
        id: 'csrf',
        logo: 'escudo',
        nome: 'Bloqueio de pedidos de outros sites (CSRF)',
        fornecedor: 'Atmosfera',
        faz: 'Uma página mal-intencionada, aberta em outra aba, não consegue mandar comandos em seu nome.',
        onde: 'server/app.js',
      },
      {
        id: 'csp',
        logo: 'codigo',
        nome: 'Política de conteúdo (CSP)',
        fornecedor: 'Padrão da internet',
        faz: 'Uma lista diz de quais endereços o site pode carregar códigos. O que não está nela é barrado pelo navegador, e o site também não pode ser aberto dentro de uma página falsa.',
        onde: 'vercel.json',
      },
      {
        id: 'aes',
        logo: 'cifra',
        nome: 'Criptografia AES-256',
        fornecedor: 'Padrão internacional',
        faz: 'As senhas guardadas em Licenças e o acesso da conta do Teams ficam criptografados no banco. Só o servidor consegue abrir.',
        onde: 'server/cifra.js, server/teams.js',
      },
      {
        id: 'postgres',
        logo: 'postgres',
        nome: 'Consultas separadas dos dados',
        fornecedor: 'PostgreSQL',
        faz: 'O que a pessoa digita vai para o banco separado do comando. Assim, um texto digitado num campo não vira uma ordem para apagar ou mostrar dados (injeção de SQL).',
        onde: 'server/db.js',
      },
      {
        id: 'cloudflare',
        logo: 'cloudflare',
        nome: 'Túnel da Cloudflare',
        fornecedor: 'Cloudflare',
        faz: 'O site passa pela Cloudflare antes de chegar ao servidor da empresa, sem que o endereço do servidor precise ficar aberto na internet.',
        onde: 'server/limite.js',
        depende: 'cloudflare',
        motivo: 'O servidor não está configurado para receber os acessos pela Cloudflare.',
      },
      {
        id: 'banco_nuvem',
        logo: 'neon',
        nome: 'Conexão criptografada com o banco na nuvem',
        fornecedor: 'Neon',
        faz: 'Quando o banco de dados ficava na internet, tudo o que ia e vinha entre ele e o site viajava embaralhado.',
        onde: 'server/db.js',
        depende: 'bancoNuvem',
        motivo: 'O banco saiu do Neon em dezembro de 2026 e foi para o servidor da própria empresa. Os dados não passam mais pela internet para chegar até ele.',
      },
      {
        id: 'vercel',
        logo: 'vercel',
        nome: 'Hospedagem protegida da Vercel',
        fornecedor: 'Vercel',
        faz: 'A Vercel hospedava o Atmosfera e segurava os ataques que tentam derrubar um site com excesso de acessos.',
        onde: 'api/index.js',
        depende: 'vercel',
        motivo: 'O Atmosfera saiu da Vercel em dezembro de 2026 e passou a rodar no servidor da empresa. Quem recebe os acessos agora é o túnel da Cloudflare.',
      },
    ],
  },
  {
    id: 'intermediario',
    rotulo: 'Intermediário',
    itens: [
      {
        id: 'recaptcha',
        logo: 'google',
        nome: 'Google reCAPTCHA',
        fornecedor: 'Google',
        faz: 'É o "Não sou um robô" da entrada e do rastreio de obras. Impede que programas automáticos fiquem testando senhas ou números de processo.',
        onde: 'server/recaptcha.js',
        depende: 'recaptcha',
        motivo: 'A chave do Google não está configurada no servidor. Enquanto isso, a entrada é protegida pelo limite de tentativas, e o rastreio usa a confirmação própria do site.',
      },
      {
        id: 'limite',
        logo: 'bloqueio',
        nome: 'Limite de tentativas',
        fornecedor: 'Atmosfera',
        faz: 'Depois de 8 senhas erradas em 15 minutos, a entrada daquela conta para por um tempo. Muitas falhas vindas do mesmo endereço também são barradas.',
        onde: 'server/limite.js',
      },
      {
        id: 'permissoes',
        logo: 'permissoes',
        nome: 'Permissões por setor, cargo e pessoa',
        fornecedor: 'Atmosfera',
        faz: 'Cada pessoa só vê e muda o que foi liberado para ela. A conferência é feita no servidor: esconder um botão na tela não é a única proteção.',
        onde: 'src/domain/permissoes.js, server/sessao.js',
      },
      {
        id: 'historico',
        logo: 'historico',
        nome: 'Histórico de alterações',
        fornecedor: 'Atmosfera',
        faz: 'Registra quem mudou o quê e quando. Se algo aparecer errado, dá para descobrir de onde veio.',
        onde: 'server/atividade.js',
      },
      {
        id: 'arquivos',
        logo: 'arquivo',
        nome: 'Conferência de arquivos',
        fornecedor: 'Atmosfera',
        faz: 'As fotos só entram em formatos conhecidos, e os envios têm tamanho máximo. Isso evita que um arquivo disfarçado rode dentro do site.',
        onde: 'server/utils/imagem.js, server/app.js',
      },
      {
        id: 'sharepoint',
        logo: 'microsoft',
        nome: 'Arquivos no SharePoint',
        fornecedor: 'Microsoft',
        faz: 'Os documentos enviados pelo site ficam na conta Microsoft da empresa, com o controle de acesso dela.',
        onde: 'server/sharepoint.js',
        depende: 'sharepoint',
        motivo: 'O servidor não tem as credenciais da Microsoft. Enquanto isso, os arquivos ficam guardados no banco de dados do site.',
      },
      {
        id: 'confirmacao_propria',
        logo: 'robo',
        nome: 'Confirmação própria de "Não sou um robô"',
        fornecedor: 'Atmosfera',
        faz: 'No rastreio de obras, o navegador precisava resolver uma conta antes de consultar. Isso atrapalhava programas automáticos.',
        onde: 'server/routes/rastreio.js',
        depende: 'confirmacaoPropria',
        motivo: 'Foi trocada pelo Google reCAPTCHA em dezembro de 2026. Se a chave do Google for retirada, ela volta a funcionar sozinha.',
      },
    ],
  },
  {
    id: 'basico',
    rotulo: 'Básico',
    itens: [
      {
        id: 'senha',
        logo: 'senha',
        nome: 'Regra de senha forte',
        fornecedor: 'Atmosfera',
        faz: 'A senha nova precisa ter mais de 6 caracteres, com letra maiúscula, minúscula, número e um símbolo. Isso dificulta que alguém adivinhe.',
        onde: 'src/domain/senha.js',
      },
      {
        id: 'https',
        logo: 'https',
        nome: 'Conexão segura (HTTPS)',
        fornecedor: 'Padrão da internet',
        faz: 'É o cadeado do navegador. O que vai e volta entre o seu aparelho e o site viaja embaralhado, então quem está na mesma rede não consegue ler. O login só é guardado em conexão segura.',
        onde: 'server/sessao.js, vercel.json',
      },
      {
        id: 'microsoft',
        logo: 'microsoft',
        nome: 'Entrada com a conta Microsoft',
        fornecedor: 'Microsoft',
        faz: 'Quem entra pelo Outlook confirma quem é na própria Microsoft. O site não recebe nem guarda a senha do e-mail.',
        onde: 'server/outlook.js',
        depende: 'outlook',
        motivo: 'O servidor não tem as credenciais do aplicativo da Microsoft. Enquanto isso, a entrada é com e-mail ou CPF e a senha do site.',
      },
      {
        id: 'expira',
        logo: 'relogio',
        nome: 'Sessão com hora para acabar',
        fornecedor: 'Atmosfera',
        faz: 'O login vence sozinho depois de algumas horas. Trocar a senha derruba os acessos abertos em outros aparelhos.',
        onde: 'server/sessao.js',
      },
      {
        id: 'codigo',
        logo: 'email',
        nome: 'Código para trocar a senha',
        fornecedor: 'Atmosfera',
        faz: 'O "Esqueci minha senha" manda um código de 6 números para o e-mail. Ele vale 3 minutos e deixa de funcionar depois de 5 tentativas erradas.',
        onde: 'server/routes/auth.js',
        depende: 'email',
        motivo: 'O servidor não tem uma conta de e-mail configurada para enviar. Enquanto isso, o "Esqueci minha senha" não consegue mandar o código.',
      },
      {
        id: 'login_almoxarife',
        logo: 'porta',
        nome: 'Login separado do Almoxarife',
        fornecedor: 'LWN Control',
        faz: 'O Almoxarife era outro sistema, com usuário e senha só dele.',
        onde: 'server/almoxarife',
        desativada: true,
        motivo: 'Em novembro de 2026 o Almoxarife entrou no Atmosfera e passou a usar o mesmo login. Ficou uma senha só, com as regras e as permissões do site.',
      },
    ],
  },
]
