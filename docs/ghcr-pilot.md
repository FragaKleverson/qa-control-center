# Piloto GHCR para backend, migrator e frontend E2E

O modo de build e execução local permanece disponível. O piloto não inicia PostgreSQL nem publica imagens automaticamente.

## Controle de custo e acesso

- Em **Settings → Billing and licensing → Budgets and alerts**, confirme
  a franquia do proprietário e configure orçamento de gastos adicionais
  de USD 0 para Actions e, se disponível, Packages. Habilite **Stop usage
  when budget limit is reached**. Um alerta sozinho não impede cobrança.
  Se a conta não fornecer bloqueio de excedente aplicável, mantenha o
  piloto sem execuções até confirmar uma condição que assegure custo zero.
- Pela documentação atual, GitHub Free inclui US$ 12 por mês de compute
  elegível de Actions e 500 MB de armazenamento de artefatos. Runners padrão
  em repositórios públicos têm uso gratuito. Imagens GHCR têm armazenamento
  e tráfego gratuitos na política atual. Confirme o plano, a franquia
  remanescente, o tipo de repositório e a vigência antes de disparar.
  O piloto usa Ubuntu padrão, limita cada execução a 20 minutos e retém
  apenas o manifesto como artefato de workflow por sete dias.
- Preserve visibilidade privada dos três pacotes. O job manual usa
  GITHUB_TOKEN com contents:read e packages:write. Em **Manage Actions
  access**, conceda leitura ao repositório E2E se houver um consumidor CI.
  Para uso local, use PAT clássico com read:packages, acesso ao pacote
  e SSO se requerido. Use docker login ghcr.io --username USUARIO
  --password-stdin, fornecendo o token por pipe direto de um gerenciador
  de segredos e usando o credential helper. Evite argumentos, histórico
  do shell, .env, manifesto ou arquivos do projeto para armazenar o token.
- Preserve as versões em uso e os digests de rollback aprovados.
  Revise candidatos sem promoção manualmente antes de excluir versões.
  A expiração do artefato não apaga a imagem. Preserve o manifesto junto ao
  registro de release antes de sua expiração. Sem limpeza automatizada.

Fontes oficiais:

- https://docs.github.com/en/billing/reference/product-usage-included
- https://docs.github.com/en/billing/how-tos/set-up-budgets
- https://docs.github.com/en/billing/concepts/product-billing/github-packages
- https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry

## Primeira publicação

1. A guarda verifica a árvore do SHA escolhido e recusa arquivos de
   ambiente reais e caminhos reservados a credenciais. A cópia local de
   .env.test permanece ignorada. O histórico alcançável conserva a
   credencial anterior; trate-a como potencialmente exposta e confirme
   seu escopo antes da primeira publicação. O SHA anterior continua
   bloqueado até um novo commit com o saneamento.
2. Após aprovação, revisão e integração do código na branch padrão, confirme
   permissões, pacotes privados e orçamento. O workflow manual **QA Control
   Center images** só aceita a branch padrão. Não publique a partir de
   forks ou referências não revisadas.
3. O job usa contexto extraído do SHA exato, bases fixadas por digest no
   início do run e receitas do mesmo checkout. Inspeciona plataforma e
   labels, roda uma verificação sem rede e sem banco e publica os três
   resultados sequencialmente após validar o conjunto. O backend usa
   seu target production. O migrator leva Prisma CLI e os arquivos já
   versionados; o job não aplica migrations.
4. Consulte o artefato qa-images-<SHA>-<run>-<attempt> do run aprovado.
   Ele contém manifest.json com source, appSha, recipeRevision, plataforma,
   run ID, tentativa, workflow, refs por digest e bases. As tags são
   sha-<SHA completo>-<run>-<attempt>, sem dependência de latest. Variações
   de digest entre runs são possíveis, inclusive se a referência da base
   mudou. Os consumidores executam o digest exato registrado nesse run.
5. Use o manifesto proveniente do run aprovado. Uma label sozinha não
   demonstra origem. Nesta etapa não há assinatura/atestação. Um push
   parcialmente bem-sucedido pode deixar uma imagem no registro, mas o
   manifesto só é produzido após os três pushes confirmados.

## Contrato de distribuição E2E

O manifesto v2 contém backend, migrate e frontend do mesmo SHA. O terceiro pacote,
qa-control-center-frontend, usa infra/e2e-frontend.Dockerfile e as bases Node e
Nginx por digest. O script ci/ghcr.mjs define o argumento público
VITE_API_BASE_URL=http://127.0.0.1:13001, grava o valor em
images.frontend.buildArgs.VITE_API_BASE_URL e na label qa.delivery.api-url.
O job verifica a configuração do Nginx e a presença do valor no JavaScript compilado.
Esta imagem serve exclusivamente ao navegador E2E no host. A URL não muda em
runtime. Não usar como imagem genérica de produção. O consumidor aceita o
manifesto v1 de duas imagens apenas nos perfis que dispensam frontend e no
SHA original. Guarde o novo manifesto separadamente do anterior.

## Uso no E2E

No checkout irmão, configure E2E_IMAGE_MODE=registry, E2E_IMAGE_MANIFEST
com o caminho do manifesto confiável e E2E_GHCR_REPOSITORY com owner/repo
conforme registrado em source. A aplicação local deve estar no appSha do
manifesto. Depois de autenticar o Docker, execute e2e:preflight para
registration e siga os comandos documentados no README E2E somente após
aprovação. O perfil não inicia frontend. As guardas do banco,
autenticação, RBAC e descarte continuam na automação E2E. O modo local
permanece o padrão.
