# Atmosfera no NAS da empresa — passo a passo

Como fica depois da virada:

| O quê | Onde roda | Endereço |
|---|---|---|
| Vitrine (o site da empresa) | Vercel, como hoje | https://www.lwnengenharia.com.br |
| Atmosfera, Almoxarife e a API | NAS da empresa (Container Station) | https://atmosfera.lwnengenharia.com.br |
| Banco de dados | NAS da empresa (o Postgres que já existe) | só dentro da rede da empresa |

O banco **não fica aberto para a internet**. Quem chega da rua é o túnel da
Cloudflare, que só entrega o site do Atmosfera. Se a internet ou a energia do
escritório cair, o Atmosfera fica fora do ar; a vitrine, não.

São cinco partes. As partes 1 a 4 podem ser feitas com calma, sem afetar ninguém:
o Atmosfera de hoje (Vercel + Neon) continua funcionando até a parte 5.

---

## Parte 1 — Cloudflare: o domínio (uma vez só, ~30 min)

O túnel da Cloudflare só funciona com o DNS do domínio na Cloudflare. Hoje ele
está no provedor de hospedagem (`mysecurecloudhost`). A conta e o plano são gratuitos.

1. Crie uma conta em https://dash.cloudflare.com/sign-up (de preferência com um
   e-mail da empresa).
2. **Add a domain** → `lwnengenharia.com.br` → plano **Free**.
3. A Cloudflare lê os registros que existem hoje e mostra a lista. Confira se
   estão todos lá, comparando com o painel do provedor atual:
   - o do site: `A` `lwnengenharia.com.br` → `216.198.79.1` e o `www`;
   - os do **e-mail (Microsoft 365)**: o `MX` (`...mail.protection.outlook.com`),
     o `TXT` do SPF (`v=spf1 include:spf.protection.outlook.com ...`), o
     `autodiscover` e os `selector1._domainkey` / `selector2._domainkey`. A
     lista certa fica no Microsoft 365: **Centro de administração → Configurações
     → Domínios → lwnengenharia.com.br → Registros DNS**.
   - Se algum faltar, adicione à mão antes de seguir. **Sem eles o e-mail para de chegar.**
4. Nos registros do site (`A` da raiz e `www`), deixe a nuvem **cinza (DNS only)**.
   A Vercel pede que o domínio dela não passe pelo proxy da Cloudflare.
5. A Cloudflare mostra dois servidores de nome (algo como `xxx.ns.cloudflare.com`).
   No **registro.br** → `lwnengenharia.com.br` → **Alterar servidores DNS**, troque
   os quatro `mysecurecloudhost` por esses dois.
6. Espere o e-mail da Cloudflare dizendo que o domínio está ativo (minutos a
   algumas horas). Depois, confira se o site e o e-mail continuam normais.

> **Plano B, sem mudar o DNS:** abrir as portas 80/443 do roteador para o NAS e
> criar no provedor atual um registro `atmosfera` apontando para o IP da
> empresa. Só funciona se a internet tiver IP público fixo (muitos planos da
> Vivo não têm), e aí o caminho muda: me avise antes de ir por ele.

## Parte 2 — Cloudflare: o túnel (~10 min)

(Telas de 2026: o túnel saiu do "Zero Trust" e o antigo "Public Hostname"
agora se chama **Published application**, na aba **Routes** do túnel.)

1. Abra https://dash.cloudflare.com/?to=/:account/tunnels (vai direto aos túneis;
   no menu é **Networking** → **Tunnels**, ou no Zero Trust **Networks** → **Connectors**)
   → **Create a tunnel** → nome `atmosfera-nas` → **Create Tunnel**.
2. Em sistema, escolha **Docker**. A tela mostra um comando
   `docker run cloudflare/cloudflared:latest tunnel --no-autoupdate run --token eyJ...`.
   Copie **só o token** (tudo depois de `--token `, começa com `eyJ`) e cole no
   `tunel.env` do NAS, logo depois de `TUNNEL_TOKEN=` (parte 3).
3. A tela fica esperando o túnel conectar — e ele só conecta quando o container
   subir (parte 3). Pode fechar; a rota se põe depois.
4. Com o container no ar: **Networking** → **Tunnels** → `atmosfera-nas` (já
   "Healthy") → aba **Routes** → **Add route** → **Published application**:
   - Subdomain: `atmosfera`
   - Domain: `lwnengenharia.com.br` (se não aparecer na lista, o domínio ainda
     está "pendente": na página dele, **Check nameservers now**)
   - Path: vazio
   - Service URL: `http://localhost:8095`
   - **Add route**. A Cloudflare cria sozinha o registro `atmosfera` no DNS.

## Parte 3 — NAS: os arquivos e o container (~15 min, da rede da empresa)

0. **Endereço fixo do NAS.** O roteador dá endereço novo ao NAS de tempos em
   tempos (em 10/12/2026 ele saiu de `.52` para `.57`, e o banco "sumiu" para
   o notebook e o pgAdmin). No app do roteador (Deco), reserve o endereço
   `192.168.68.57` para o NAS — o aparelho QNAP, endereço físico
   `24:5E:BE:9A:CA:B9`. É esse endereço que o `atmosfera.env` usa.

**O banco** é o aplicativo **`banco`** do Container Station, com o texto de
`nas/banco.yml`. Os dados moram no volume do Docker **`lwn-postgres-data`**
(Container Station → Volumes), não na pasta `lwn-postgres` do compartilhamento.
Apagar o aplicativo ou o container não apaga o banco: criar de novo com o mesmo
texto traz tudo de volta (aconteceu em 10/12/2026). Ao remover um aplicativo,
**nunca marque** "Automatically remove custom-defined volumes", e nunca apague o
volume `lwn-postgres-data`.

1. No Windows Explorer, abra `\\192.168.68.57\Container` (a pasta compartilhada
   que o Container Station usa) e crie a pasta **`atmosfera`**.
2. Dentro dela, crie dois arquivos de texto (no Bloco de Notas, "Salvar como",
   tipo "Todos os arquivos"):
   - **`tunel.env`** com uma linha só:
     `TUNNEL_TOKEN=` seguido do token da parte 2;
   - **`atmosfera.env`**: copie o modelo `nas/atmosfera.env.exemplo` deste
     projeto e preencha. Os valores saem do `.env` do seu notebook (a pasta do
     projeto). A senha do banco é a do pgAdmin "LWN PostgreSQL NAS".
     Deixe `TAREFAS_DIARIAS=nao` por enquanto.
3. No **Container Station** → **Aplicativos** (Applications) → **Criar** →
   nome `atmosfera` → cole todo o conteúdo de `nas/docker-compose.yml` → **Criar**.
4. Na primeira vez ele baixa o Node, o código do GitHub, instala e monta as
   telas: **5 a 10 minutos**. Acompanhe pelo log do container `atmosfera`. Está
   pronto quando aparece `Atmosfera ouvindo na porta 8095`.
5. Teste de dentro da empresa: http://192.168.68.57:8095/api/health deve
   mostrar `{"ok":true}` (o servidor está de pé e falando com o banco). O
   Atmosfera em si só funciona pelo endereço com **https**: pelo `http` da porta
   8095 a página quebra e o login não guarda a sessão, de propósito, por segurança.
6. Teste de qualquer lugar: https://atmosfera.lwnengenharia.com.br (o túnel na
   Cloudflare passa para "Healthy").

> Até a virada, o banco do NAS é uma **cópia** do Neon. O que for gravado nele
> agora some na parte 5. Dá para entrar e navegar, mas evite cadastrar ou
> enviar coisas, porque e-mails e notificações saem de verdade.

## Parte 4 — Microsoft: o login com Outlook no endereço novo (~5 min)

No portal **Entra ID** (portal.azure.com) → **Registros de aplicativo** → o app
do login com Outlook → **Autenticação** → adicione o URI de redirecionamento:

```
https://atmosfera.lwnengenharia.com.br/core/outlook
```

(Deixe o antigo também, até a virada terminar.)

## Parte 5 — A virada (à noite ou no fim de semana, ~20 min)

Faça na ordem, com o notebook **na rede da empresa**:

1. **Me avise** que eu preparo a mudança na Vercel: o `/core` (e o `/almoxarife`)
   de lá passa a levar para `atmosfera.lwnengenharia.com.br`, o `/api` de lá
   passa a ser entregue ao NAS (os avisos do Teams e os links já mandados
   continuam chegando) e as tarefas do dia saem do `vercel.json` — elas moram
   em `nas/tarefas.json`. Você faz o deploy, como sempre, e leva o `main`.
2. Copie o Neon para o NAS pela última vez (o `--substituir` troca a cópia de
   teste pelos dados de agora):
   ```powershell
   npm run db:copiar-neon -- --substituir
   ```
3. No `atmosfera.env` do NAS, troque para `TAREFAS_DIARIAS=sim` e reinicie o
   container `atmosfera` no Container Station.
4. Avise a equipe: o endereço novo é **atmosfera.lwnengenharia.com.br** (o antigo
   leva para lá sozinho). Cada um entra de novo e, se pedir, liga as
   notificações outra vez.

---

## Depois da virada

- **Versão nova:** igual a hoje. O que entra no ramo `main` do GitHub aparece no
  NAS em até 5 minutos, sozinho. O site fica uns 30 segundos fora do ar nessa
  hora. Se a versão nova não montar, ele volta sozinho para a anterior. Para
  forçar na hora, reinicie o container `atmosfera`.
- **Atualização de banco** (`core/db/atualizacao-N`): rode do notebook, na rede
  da empresa (o `.env` já aponta para o NAS):
  ```powershell
  npm run db:atualizar
  ```
- **Logs:** Container Station → container `atmosfera` → Logs. As tarefas do dia
  aparecem como `[tarefas]`.
- **Backup do banco:** configure no NAS um backup da pasta do Postgres (HBS 3
  ou snapshots), ou peça um backup diário automático do banco.
- **Se o repositório virar privado:** troque `REPOSITORIO` no compose por
  `https://x-access-token:TOKEN@github.com/LWN-Team-Analise/main.git`, usando um
  token do GitHub só de leitura desse repositório. Como o clone já existe no
  volume `codigo`, apague esse volume para ele clonar de novo.
