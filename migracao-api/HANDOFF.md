# Handoff · 03/12/2026

## Base e procedência

- O primeiro checkpoint usou `c501ea5bed85c11c91e7beb615a307df17195beb`, SHA de produto do pacote qualificado em laboratório. As regressões e a instalação de laboratório estão na Issue #99. A homologação física está pendente. [PR #98](https://github.com/pedrokam700/Central-de-Controle-/pull/98) · [Issue #99](https://github.com/pedrokam700/Central-de-Controle-/issues/99)
- O anexo AMES (15).zip excede 32 MiB. O GitHub retornou metadados e digest do artefato 15635229974 e o download do artefato retornou HTTP 403. O build foi reconstruído do SHA Git com a receita canônica. A equivalência binária com o anexo e o SHA instalado no posto continuam abertos.
- O HEAD da PR #98 avançou durante o trabalho para `4da4e971`. O diff acrescenta 46 linhas em um teste de reprodução do Dashboard de reuso. O código do produto segue igual ao SHA qualificado.
- Base de trabalho atual `a07c5e260655c7c1a5fe070598cfb7d549b798c0`, com cinco gates sintéticos concluídos e artefato 15645015233 vinculado à execução Windows. Incorpora correções de nomes/duplicidade no Dashboard de reuso e preserva a resolução anterior nas demais telas. O SHA do anexo e a instalação do posto permanecem sem confirmação. [Qualificação Windows](https://github.com/pedrokam700/Central-de-Controle-/actions/runs/46949379288)
- A última release principal aponta para `b283b176`. O trabalho pós-release da PR #98 inclui histórico de componentes, paginação 3028 integral, recuperação de extrações, retomada por evidência, reuso, campos técnicos e projeção canônica v15.
- A migração integral está na [PR #1 do Testedacentral](https://github.com/pedrokam700/Testedacentral/pull/1). O primeiro checkpoint publicado foi `a21f42558fccccff6783aaa97ba1cc43b3f9abe0`. A coleta e persistência 3028 de laboratório entraram em `0fd02b458fbc6abcc98ccbb898a3b706d60ae950`. O manifesto `dist/api-build.json` registra o SHA da base, o commit API, a presença de alterações locais e a política de publicação.

## Fronteiras do agente

| Responsabilidade | Código na base | Estado da migração |
| --- | --- | --- |
| Transporte da interface e estados de jobs | `ames/agent-client.mjs`, `ames/data/agent-contract.mjs`, `ames/integration-session.mjs` | O cliente original recebe um transporte isolado para revisões e histórico. Jobs, comandos e agendamento aguardam o motor integral. |
| Coleta, sessão, paginação e recuperação | `ames/agent/agent.py`, `comment_provenance_3028.py`, `mes_scheduler.py`, adaptadores da pasta agent e `ames/factory-engine/` | Resumo 3028 consulta a sessão por API e grava recibo parcial. O coletor HTTP das quatro grades foi exercitado com contratos e respostas sintéticos, incluindo releitura reversa, cancelamento, filtros e paginação. |
| Identidade, multiplicidade, enriquecimento e cache | `ames/agent/canonical.py`, `store.py`, motor de rastreabilidade e enriquecimento | Suporte a revisões imutáveis e histórico pela interface existente. A projeção da 3028 e a persistência transacional foram testadas com multiplicidade, retificação, remoção e reaparecimento. A equivalência com dados nativos e os checkpoints/cache por componente aguardam as fontes completas. |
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
- Dez testes unitários da migração e 106 regressões focadas no SHA da base atual aprovados. O ensaio de navegador usa IndexedDB do Chromium e carrega todas as nove visualizações.
- A extensão corporativa, Firebase experimental autenticado, sessão real do A-MES, coexistência física, cache offline após reiniciar o posto e equivalência funcional ainda não foram homologados.

## Próximo trabalho

A primeira homologação usa uma janela já conhecida das três linhas. O botão **Salvar configuração das grades 3028** na extensão gera um recibo privado dos quatro proxies com método, paginação e campos do leitor, sem emitir consulta. Esse recibo inicia a verificação dos contratos faltantes de classificação, agrupamento e detalhe. Para aprovar os contratos, é preciso conferir uma requisição/resposta autorizada em cada grade. A evidência anterior do resumo permanece válida. O servidor MES interno recusou conexão deste ambiente. Com as rotas verificadas, ligar o leitor HTTP ao conector autenticado e usar `compare.mjs` com as três fontes na mesma observação para confrontar a projeção de laboratório com a v15 operacional. A instalação API deve ser exercitada com o perfil dedicado e com o app do laboratório, sem executar o atualizador Python.


## Checkpoint de execução da edição API

O trabalho publicado após `be1b977` migrou a Consulta por SN, a coleta rastreável de 3074/2114/3022, a projeção local 3012 sob contrato privado, a fila e o monitor. O IndexedDB conserva snapshots imutáveis, checkpoints, cache incremental, vínculos e nomes de operador comprovados. A interface nativa lê o histórico e as tabelas por um transporte JavaScript sem servidor Python. Há XLSX com revisões e backup criptografado com restauração transacional.

As URLs reais, as credenciais e os contratos privados continuam fora da publicação. O binário portátil usa Node Windows x64 verificado, a porta 8876 e perfil dedicado. A aplicação recusa o Firebase operacional. A 3028 integral e a 3012 só fazem chamadas com contratos de leitura revisados fornecidos em build privado. O pacote público começa com o resumo e o inventário das quatro grades. As APIs confirmadas de 3074, 2114 e 3022 são selecionadas a partir do catálogo privado fixado.

O ensaio Chromium percorreu o Console nativo, quatro grades com registros sintéticos, revisão e enriquecimento, histórico SN, cancelamento, leitura offline e backup. A fonte documental continua sendo o catálogo privado. A rede da fábrica e o SHA instalado não puderam ser verificados daqui. Veja [equivalência](EQUIVALENCIA.md) e [piloto único no posto](HOMOLOGACAO.md).
