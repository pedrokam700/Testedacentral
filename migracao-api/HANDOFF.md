# Handoff · 02/12/2026

## Base e procedência

- Base de trabalho `c501ea5bed85c11c91e7beb615a307df17195beb`, SHA de produto do pacote qualificado em laboratório. As regressões e a instalação de laboratório estão na Issue #99. A homologação física está pendente. [PR #98](https://github.com/pedrokam700/Central-de-Controle-/pull/98) · [Issue #99](https://github.com/pedrokam700/Central-de-Controle-/issues/99)
- O anexo AMES (15).zip excede 32 MiB. O GitHub retornou metadados e digest do artefato 15635229974 e o download do artefato retornou HTTP 403. O build foi reconstruído do SHA Git com a receita canônica. A equivalência binária com o anexo e o SHA instalado no posto continuam abertos.
- O HEAD da PR #98 avançou durante o trabalho para `4da4e971`. O diff acrescenta 46 linhas em um teste de reprodução do Dashboard de reuso. O código do produto segue igual ao SHA qualificado.
- A última release principal aponta para `b283b176`. O trabalho pós-release da PR #98 inclui histórico de componentes, paginação 3028 integral, recuperação de extrações, retomada por evidência, reuso, campos técnicos e projeção canônica v15.
- A referência do código API é o commit deste diretório. Use `git log -1 -- migracao-api` no Testedacentral para recuperar o SHA. O build gera `dist/api-build.json` com a base Python, a edição e a política de publicação.

## Fronteiras do agente

| Responsabilidade | Código na base | Estado da migração |
| --- | --- | --- |
| Transporte da interface e estados de jobs | `ames/agent-client.mjs`, `ames/data/agent-contract.mjs`, `ames/integration-session.mjs` | O cliente original recebe um transporte isolado para revisões e histórico. Jobs, comandos e agendamento aguardam o motor integral. |
| Coleta, sessão, paginação e recuperação | `ames/agent/agent.py`, `comment_provenance_3028.py`, `mes_scheduler.py`, adaptadores da pasta agent e `ames/factory-engine/` | Resumo 3028 consulta a sessão por API e grava recibo parcial. As verificações de escopo e releitura das quatro grades têm testes sintéticos. |
| Identidade, multiplicidade, enriquecimento e cache | `ames/agent/canonical.py`, `store.py`, motor de rastreabilidade e enriquecimento | Suporte a revisões imutáveis e histórico pela interface existente. A geração de identidades equivalentes, projeção do detalhe, checkpoints e cache por componente aguardam as fontes completas. |
| Regras de negócio e apresentação | `ames/data/`, `console-*`, controladores de período, módulos de reuso/processo/CORA | Reutilizados do mesmo SHA. Preservam a comparação de falha relativa à ocorrência atual. Validar a equivalência quando alimentados com a nova coleta. |
| Publicação e histórico compartilhado | `ames/sync.mjs`, `firebase-sync.mjs`, `history-source.mjs` | A-MES local apenas durante o piloto. O histórico nativo recebe revisões do armazenamento API. |
| Serviços locais, exportações, diagnóstico, backup e rede | `agent.py`, `agent_entry.py`, `engine_bridge.py`, módulos Windows e scripts de distribuição | O servidor estático e a origem API são independentes. Exportação dos dados API, recuperação, integridade em volume e backups precisam de implementação. Não há uso do guardian ou do banco Python. |
| Central do Dia, administração, atividades e CORA | `index.html`, `app.js`, `core/`, SDKs vendorizados | Código completo reaproveitado. A configuração exige Firebase experimental. Os módulos autenticados e o mobile aguardam regressão integrada com o projeto de teste. |

## Evidência de API

O catálogo privado conferido mantém 124 rotas, com 4 testes HTTP autenticados, 1 captura de requisição/resposta, 118 endereços e 1 formulário. A revisão é `f846e634`. O resumo da 3028 tem evidência adicional de tráfego obtida no posto para as três linhas consolidadas. A classificação tem URL observada. Agrupamento e detalhe são selecionados pelos componentes ExtJS no coletor atual. Seus contratos HTTP e o comportamento por linha ainda precisam de evidência. O validador de quatro grades exige releitura estável e preserva unidades defeituosas, agrupamento, ocorrências e PCBAs como contadores separados.

Os contratos individuais de 3074, 2114 e 3022 já confirmados estão na prova de conceito. A integração deles ao processamento canônico e a 3012 continuam pendentes. A 3006 só deve entrar após prova de equivalência e limites.

## Critérios verificados

- Build completo do SHA fixado e cliente nativo com nove telas montadas no Chromium.
- Reabertura do IndexedDB, identidade separada por conta, revisões imutáveis, histórico nativo e recibo de resumo sintético.
- Bloqueio da inicialização autenticada sem ambiente de teste.
- Cinco testes unitários novos e 102 regressões focadas da base aprovados.
- A extensão corporativa, Firebase experimental autenticado, sessão real do A-MES, coexistência física, cache offline após reiniciar o posto e equivalência funcional ainda não foram homologados.

## Próximo trabalho

A primeira homologação usa uma janela já conhecida das três linhas. Precisa de um recibo minimizado com método, campos, paginação e envelope das grades de classificação, agrupamento e detalhe na 3028. A evidência anterior do resumo permanece válida. Depois de qualificar as quatro grades, adaptar a projeção de ocorrências com a mesma semântica v15 e executar `compare.mjs` com registros das três fontes na mesma observação. A instalação API deve ser exercitada com o perfil dedicado e com o app do laboratório, sem executar o atualizador Python.
