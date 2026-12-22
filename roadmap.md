# QA Control Center — Roadmap de Evolução

## Fonte oficial

Este arquivo é a fonte oficial de planejamento, prioridades e status. O detalhamento abaixo contém somente trabalho ainda pendente. Itens concluídos permanecem no índice para evitar reabertura indevida.

## Objetivo

Evoluir o QA Control Center para uma plataforma corporativa de gerenciamento de testes, com segurança, integridade de dados, escalabilidade, documentação e operação confiável.

## Concluído

Os itens abaixo foram concluídos e não possuem pendências de implementação neste roadmap.

- Fase 1 — Fundação: itens 1 a 4.
- Fase 2 — Segurança: itens 5 a 7, com exceção das lacunas listadas abaixo.
- Fase 3 — Modelagem e governança: itens 8 a 11, com exceção das lacunas listadas abaixo.
- Fase 4 — Escalabilidade: itens 12 a 15, com exceção das lacunas listadas abaixo.
- SEC-02 / BUG-E2E-001 — logout da interface com revogação real do JWT, homologado no candidato `6c1ecaa8f83338c1a7c4f3a37094326217582636`.

## Pendências prioritárias

### Fase 5 — Qualidade de software

#### Item 16 — Testes backend

- Executar o cenário de desempate e preservação de agregados em `backend/tests/relatorios-stats.test.js` em banco descartável autorizado.
- Medir e registrar a cobertura backend atual conforme os pisos configurados.
- Planejar e executar testes de carga e performance quando houver autorização, massa, ambiente e limites de aceite definidos.
- Validar a composição real de autenticação, autorização e rate limiting sem depender de `NODE_ENV=test`.

#### Item 17 — Testes frontend

- BUG-001 — tratar respostas fora de ordem ao trocar a suíte A pela suíte B, preservando somente o contexto vigente.
- BUG-002 — impedir callbacks obsoletos após a finalização de uma execução.
- BUG-003 — tratar resposta de requisito sem `id` sem exceção interna, sucesso indevido ou recarga indevida.
- BUG-004 — remover links temporários e revogar URLs Blob também quando o clique de download falhar.
- SEC-01 — revisar persistência de token e perfil em `localStorage`, expiração e identidade da sessão.
- SEC-03 — tratar JSON inválido armazenado para que o `AuthProvider` não falhe na inicialização.
- SEC-04 — definir e validar a URL da API no build de implantação sem fallback local indevido.
- PERF-01 — medir carga inicial e avaliar lazy loading ou divisão de código com critérios aprovados.
- PERF-02 — medir coleções auxiliares e resultados gerados, limitando ou paginando quando necessário.
- Validar segurança integrada, incluindo autenticação, autorização, respostas 401/403 e sessão.
- Definir e executar medição de performance em navegador, cobrindo renderização, interação, memória e rede.

#### Item 18 — Testes E2E

- Corrigir e homologar BUG-E2E-002, BUG-E2E-003 e BUG-E2E-004 em entregas separadas.
- Revalidar E2E-AUTH-005 e E2E-AUTH-006 nos próximos candidatos.
- BUG-E2E-005 — correlacionar `proxy-addr` com o lockfile, imagens e runtime, documentando resolução ou exceção aceita.
- Validar os quatro casos funcionais bloqueados de tokens válidos, expirados e consumidos e do plano legado.
- Resolver a portabilidade do fluxo de extração `tar` no Windows e Linux.
- Obter evidências separadas para CORS, cabeçalhos, ZAP passivo, imagens por digest e janela de 429.

### Segurança, governança e integridade ainda pendentes

- Confirmar revogação automática ou revalidação de tokens após alteração de papel e exclusão de usuário.
- Validar autoria e isolamento dos recursos por usuário, projeto e eventual tenant.
- Definir política para falhas de gravação do audit log e ampliar a cobertura dos eventos auditáveis.
- Uniformizar filtros de soft delete em relatórios, estatísticas, relacionamentos e resultados.
- Confirmar aderência entre migrations, schema efetivo, checksums históricos e recuperação.
- Registrar proprietários e grants efetivos do PostgreSQL e comprovar o menor privilégio do aplicativo e do migrador.
- Correlacionar os alertas de dependências, imagens e runtime, priorizando os advisories críticos e altos.

### Capacidade, resiliência e métricas

- Demonstrar cadência, vazão útil, distribuição de operações e escritas nos perfis de capacidade.
- Demonstrar patamar, intensidade de pico, recuperação e mix de operações nos perfis de resiliência.
- Registrar amostras, latências, percentis, descartes, contenção e séries de recuperação por operação.
- Validar dataset, contagem, ordenação, paginação e agregados com massa representativa.
- Repetir ciclos de retenção após coleta de lixo e demonstrar estabilização de heap e DOM.
- Validar desempenho do Dashboard, relatórios e geração DOCX por volume.

### Fase 6 — Experiência do usuário

- Item 19 — avaliar adoção de React Hook Form para validação centralizada.
- Item 20 — implementar loading global e feedback visual consistente.
- Item 21 — implementar Error Boundaries para evitar quebra total da aplicação.
- Item 22 — ampliar busca textual, filtros avançados e ordenação.

### Fase 7 — Melhorias avançadas

- Item 23 — avaliar gerenciamento de estado com Zustand ou React Query.
- Item 24 — implementar histórico, comparação e restauração de versões de casos de teste.
- Item 25 — completar importação e exportação em CSV, XLSX e JSON.
- Item 26 — implementar lazy loading, code splitting e memoização após medições.

### Fase 8 — Documentação e adoção

- Item 27 — concluir o guia de usuário.
- Item 28 — concluir o guia de instalação.
- Item 29 — concluir o guia de deploy, variáveis e backup.
- Item 30 — criar diagramas de arquitetura, banco e fluxos.

### Fase 9 — Corporativo

- Item 31 — validar responsividade mobile.
- Item 32 — validar acessibilidade.
- Item 33 — estruturar CI/CD.
- Item 34 — definir e aplicar quality gates.
- Item 35 — implementar observabilidade com logs centralizados, métricas e monitoramento.

## Critérios para uma release

- Reexecutar os cenários E2E aplicáveis sem falhas e tratar ou aceitar formalmente cada lacuna.
- Encerrar os impedimentos P0 e P1 ou registrar aceite formal de risco.
- Validar metas de operação, recursos, recuperação e frontend com carga representativa.
- Demonstrar migrations, recuperação, permissões, descarte seguro e evidências sem segredos.

## Regras operacionais

- Não usar bancos, volumes, manifestos ou evidências protegidos para ensaios destrutivos.
- Usar somente destinos descartáveis aprovados e runners protegidos.
- Não iniciar automaticamente carga ou performance adiada.
- Não considerar testes isolados como comprovação de segurança integrada.
- Preservar o repositório E2E separado da aplicação principal.\n