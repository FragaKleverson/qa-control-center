# Homologação manual de imagens GHCR

O workflow `.github/workflows/ghcr-images.yml` recebe apenas `workflow_dispatch` no
repositório `FragaKleverson/qa-control-center`. A branch padrão continua elegível
sem aprovação adicional. Para uma correção, o administrador autoriza uma única
combinação de branch e commit por vez.

1. Revise o commit completo, incluindo workflow, scripts CI, receitas, dependências
   e código executado no build. Confirme o SHA de 40 caracteres na branch remota.
2. Em **Settings → Secrets and variables → Actions → Variables**, defina a variável
   de repositório `GHCR_APPROVED_FIX` com o valor literal
   `refs/heads/fix/bug-e2e-001-logout-jwt-revocation@<SHA_COMPLETO>`.
   Substitua o marcador pelo SHA revisado em minúsculas. Não inclua credenciais.
   Reserve esse nome ao repositório, sem variável herdada da organização.
3. Com permissão de escrita e autorização para publicar, selecione a branch em
   **Actions → QA Control Center images → Run workflow**. O nome após `fix/` deve
   começar por letra ou dígito e conter apenas letras ASCII, dígitos, hífen ou
   sublinhado. O workflow precisa existir na branch padrão.
4. Confira o SHA do run e o resultado de `authorize`. Um novo commit requer uma
   nova aprovação. Remova a variável após o uso. A aprovação vale para repetições
   do mesmo par enquanto estiver configurada. Removê-la não cancela runs iniciados.
5. Baixe o artefato `qa-images-<SHA>-<RUN_ID>-<TENTATIVA>`. Use o checkout desse
   SHA e o manifesto original no runner E2E. Verifique as três imagens, os digests,
   a origem, os labels e a igualdade de `appSha` e `recipeRevision` com o checkout.

## Limites de confiança

O job de autorização roda sem checkout e sem permissões de repositório. A comparação
literal em Node evita a comparação de strings sem distinção de caixa do Actions.
O job seguinte usa o SHA do evento, sem aceitar repositório ou revisão por input.
Ele executa código da revisão aprovada com permissão de publicação no job.

O GitHub carrega o próprio workflow da referência selecionada. Uma revisão que
reescreva o workflow pode remover a checagem. Restrinja no GitHub quem pode alterar
workflows e variáveis, gravar nas branches elegíveis e publicar pacotes. Não dispare
revisões de terceiros sem revisão integral. A checagem local não comprova essas
proteções do repositório, a disponibilidade de minutos gratuitos ou o orçamento.

Para validar a política sem publicar, execute `node --test ci/ghcr.test.mjs`.
