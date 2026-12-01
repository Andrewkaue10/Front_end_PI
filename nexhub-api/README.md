# Nexhub API

Backend acadêmico em Express + TypeScript, Prisma 7 e PostgreSQL no Supabase.

## Executar

1. `npm ci`
2. Preencha `.env` com base no `.env.example`, incluindo certificado e segredo JWT.
3. `npm run db:generate` e `npm run db:migrate`
4. `npm run db:seed` para criar dados fictícios.
5. `npm run db:check` e `npm run dev`

API: `http://localhost:3333/api`. Saúde: `http://localhost:3333/health`.
No frontend separado, use `VITE_API_URL=http://localhost:3333/api`.
Nunca coloque a conexão PostgreSQL ou JWT_SECRET no frontend.

O seed gera uma senha em `.env.demo`, ignorado pelo Git. Reexecutá-lo preserva
registros, senhas e edições existentes. Apagar esse arquivo não redefine as senhas.

## Verificação

`npm run build`, `npm test` e `npm run test:integration`.
Os testes integrados usam o banco configurado, criam contas temporárias com domínio
`integration.test` e removem exclusivamente essas contas ao finalizar. Use uma base
de desenvolvimento, não uma base real de produção.

## Endpoints de programas

A partir da implementação de 19/11/2026, a API oferece persistência de editais e
programas:

- `GET /api/programs?page=&limit=&q=&category=&stage=&region=&status=&sort=`
- `GET /api/programs/:id`
- `GET /api/my/programs`
- `PUT /api/programs/:id/save`
- `DELETE /api/programs/:id/save`
- `POST /api/programs/:id/applications`
- `PUT /api/programs/:id/alert`
- `DELETE /api/programs/:id/alert`
- `POST /api/admin/programs`
- `PATCH /api/admin/programs/:id`

Os modelos persistentes estão em
`prisma/migrations/202611190001_programs/migration.sql`. A criação e alteração
administrativa exige papel `ADMIN`; salvar, inscrever e configurar alerta exige
perfil de startup autenticado.

O catálogo não cria dados fictícios. Com o banco vazio, a API retorna uma lista
real vazia e o frontend mostra estado vazio.

## Conta, preferências e colaboração

Rotas autenticadas:

- `PATCH /api/account` atualiza nome, telefone e opcionalmente e-mail.
- `POST /api/account/password` altera senha usando senha atual e invalida tokens.
- `GET/PATCH /api/preferences/notifications` consulta e salva preferências.
- `GET/PATCH /api/preferences/ai` consulta e salva consentimentos/preferências.
- `POST/DELETE /api/account/deletion` solicita exclusão futura ou cancela pedido.
- `PATCH /api/notifications/read-all` marca notificações do usuário como lidas.
- `POST /api/connections/:id/read` registra leitura das mensagens da conexão.
- `GET/POST /api/connections/:id/proposals` consulta/cria propostas de reunião.
- `PATCH /api/meeting-proposals/:id` aceita ou cancela proposta.
- `GET /api/portfolio?page=&limit=` lista investimentos do profissional autenticado.

Rotas administrativas:

- `GET /api/admin/accounts` lista contas não demonstrativas por status, função e busca.
- `PATCH /api/admin/accounts/:id/approval` aprova ou reprova a conta e seu perfil juntos.
- `PATCH /api/admin/accounts/:id` edita dados e perfil, sem alterar função/permissões.
- `PATCH /api/admin/accounts/:id/access` suspende ou restaura acesso e invalida sessões.
- `GET /api/admin/deletions` lista pedidos pendentes; `PATCH /api/admin/deletions/:id`
  aprova exclusão definitiva ou recusa o pedido.
- `GET /api/admin/audit` lista o histórico de ações administrativas.
- `POST /api/admin/investments` cria/atualiza investimento real por investidor/startup.
- `POST /api/admin/investments/:id/updates` registra atualização de portfólio.

Novos cadastros aguardam aprovação da conta e do perfil; startup e investidor/mentor
devem enviar uma apresentação com no mínimo 50 caracteres. Para criar o primeiro
administrador, registre uma conta pelo fluxo normal e promova-a com acesso privado
ao banco: `npm run admin:promote -- usuario@exemplo.com`. O perfil anterior é
mantido, mas arquivado e removido das listagens públicas. Não existe promoção pública.
O painel administrativo fica em `/painel`. Todas as decisões de conta, edições,
suspensões, restaurações e decisões de exclusão exigem justificativa e são auditadas.
Antes de publicar o novo fluxo, aplique `202611300001_account_approval` com
`npm run db:migrate`; contas existentes recebem status aprovado para manter o acesso.

As rotas não habilitam automaticamente envio de e-mail, processamento A.L.I.A.,
execução de exclusão agendada, sessões por dispositivo, 2FA ou anexos.
Veja [a documentação consolidada](../docs/IMPLEMENTACOES_2026-11-19.md) para contratos,
restrições e dependências.

## Stripe Sandbox

O arquivo `.env.example` contém espaços para a chave secreta de teste
(`STRIPE_SECRET_KEY`), o segredo do webhook (`STRIPE_WEBHOOK_SECRET`) e o preço
recorrente (`STRIPE_PRICE_ID`). Preencha-os somente no `.env` local, que não deve
ser enviado ao Git; use exclusivamente a chave `sk_test_...` da área restrita.
Para obter o segredo local do webhook, execute
`stripe listen --forward-to localhost:3333/api/webhooks/stripe`.
O `whsec_...` impresso pelo Stripe CLI é somente para desenvolvimento local.
No Render, crie um destino de webhook em modo de teste apontando para a URL
pública da API e cadastre o segredo de assinatura desse destino nas variáveis do
serviço.

O endpoint `POST /api/webhooks/stripe` valida a assinatura com o corpo original,
rejeita eventos Live e sincroniza os eventos
`customer.subscription.created`, `customer.subscription.updated` e
`customer.subscription.deleted`. Configure somente esses eventos no Stripe.
Para associar a assinatura à conta, o objeto de assinatura precisa ter o UUID do
usuário em `metadata.userId`. O webhook não inicia cobranças sozinho; a sessão de
pagamento é criada pela rota de Checkout abaixo.

Com `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID` e `APP_URL` configurados, a rota
autenticada `POST /api/billing/checkout` cria uma sessão recorrente para o usuário
atual; o frontend a disponibiliza na página **Planos**.
`GET /api/billing/subscription` retorna o status sincronizado pelo webhook.
Após o Checkout, o retorno para Planos também confirma a sessão diretamente no
Stripe por `POST /api/billing/checkout/confirm`; o backend valida o pagamento e
seu vínculo com a conta antes de sincronizar a assinatura. O Checkout usa somente
o preço configurado no backend e grava o UUID do usuário nos metadados da sessão
e da assinatura. O acesso a `/api/alia/*` exige uma assinatura ativa ou em teste
do preço Pro configurado. Perfis e publicações expõem apenas o indicador `isPro`;
ele identifica a assinatura Pro, não uma verificação independente de identidade.

## Guia da equipe

Leia [o relatório e roteiro de demonstração](docs/integracao-2026-10-20.md).
Ele explica as regras, endpoints, contas fictícias, cronograma e pendências.

As tabelas estão no schema privado `nexhub` no Supabase. Selecione esse schema no
painel para vê-las. O frontend acessa a API Express, que verifica identidade, papel
e participação em cada operação; não exponha as tabelas pela Data API.
