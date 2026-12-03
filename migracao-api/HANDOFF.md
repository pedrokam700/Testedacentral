# Handoff · 03/12/2026

## Repositórios e base

- O desenvolvimento segue na PR de rascunho e na branch `api/migracao-integral` de `pedrokam700/Testedacentral`. A distribuição fica em `api/pacote-windows`. [PR #1](https://github.com/pedrokam700/Testedacentral/pull/1)
- A base completa da Central vem de `a07c5e260655c7c1a5fe070598cfb7d549b798c0`, com cinco gates sintéticos concluídos. O build recompõe o código e os módulos pelo Git e grava a base e o commit API em `dist/api-build.json`. O ZIP AMES (15) ultrapassou o limite de transferência de 32 MiB. O artefato 15645015233 apareceu na execução qualificada, mas o download retornou HTTP 403. A correspondência exata com o ZIP e o SHA instalado no posto seguem abertas. [Base qualificada em Windows](https://github.com/pedrokam700/Central-de-Controle-/actions/runs/46949379288)
- O catálogo privado MES-MULTIOPPO foi consultado no SHA `f846e63482fff8ccbfb7c90dbe44074de56ab125`. Ele reúne 124 entradas, com quatro testes HTTP autenticados e uma captura com requisição e resposta. Rotas, formatos internos, senhas e amostras operacionais ficam no canal privado.

## Mapa de responsabilidades

| Responsabilidade | Implementação anterior | Chegada na edição API |
| --- | --- | --- |
| Transporte, sessão, jobs e monitor | `ames/agent-client.mjs`, `ames/integration-session.mjs`, agente e scheduler Python | Extensão e sessão MES na mesma origem. O cliente nativo recebe respostas no contrato local. Fila, cancelamento, retomada, monitor com a Central aberta e intervalo mínimo de cinco minutos. |
| Coleta 3028 | `agent.py`, `comment_provenance_3028.py`, `ames/factory-engine/` | O coletor exercita quatro grades, releitura reversa, paginação, comparação de escopo e persistência por linha e janela. O ZIP público libera o resumo e o inventário. Classificação, agrupamento e detalhe precisam de contratos revisados. |
| SN, reuso e processo | Motor de rastreabilidade, `engine_bridge.py`, coletores e `process_r11` | Consulta por SN, histórico por código exato, checkpoints e cache de fontes, vínculos no relógio da falha e revisões de rastreabilidade. A 2114 mantém a sequência, sem usar o relógio da 3022 como evidência da hora da falha. |
| Reparos e técnicos | `ames_3012_live.py`, `repair_3012.py`, `trace_3012_enrichment.py` | Consulta isolada por SN e etapa histórica da PCBA atual e anteriores na revisão. O componente usa a autoria explícita quando disponível. O programa guarda candidatos de reparo locais, mantendo autoria da 3012 e operadores da 3022 com fontes distintas. O fluxo aguarda contrato físico para uso fora de laboratório. |
| Canônico, leituras locais e revisões | `canonical.py`, `store.py`, `history-source.mjs` | IndexedDB com identidade da conta, multiplicidade de ocorrências, retificação, desaparecimento, reaparecimento, histórico por linha e proveniência. O cliente nativo lê as revisões. |
| Busca, exportação, backup e restauração | `store.py`, `agent.py`, módulos Windows e geradores de planilhas | CORA busca evidência em várias fontes da linha escolhida. Tem XLSX de datasets canônicos, leitura offline da base e backup criptografado com restauração transacional. Paridade de planilhas, diagnóstico, importadores legados e escala real seguem abertos. |
| Interface, atividades, administração e publicação | `index.html`, `app.js`, módulos do Console, `sync.mjs`, módulos Firebase | Código completo preservado como base. Firebase exige projeto experimental. O serviço portátil mantém Edge, porta e diretório próprios. A publicação de registros A-MES permanece desabilitada durante o piloto. |

## Testes e evidência

- 11 testes unitários da migração passaram. As duas rodadas de regressão focada da base passaram com 106 e 71 testes, totalizando 177.
- O Chromium abriu nove telas, verificou a rejeição do Firebase operacional e testou IndexedDB, histórico offline, quatro grades sintéticas, retificação, reaparecimento, fila SN, reuso, processo, retomada após gravação canônica, histórico 3012 independente, CORA por linha e backup/restauração.
- O ZIP Windows x64 foi produzido a partir de `0a939cc66485198e3137ed2f97bf69867b34b4cf` com a cópia de trabalho limpa. Contém 224 arquivos. O runner Windows validou o SHA-256 do ZIP e dos arquivos no manifesto e iniciou o Node incluído na porta 8876. O download republicado foi comparado byte a byte com o build local. [Baixar ZIP](https://raw.githubusercontent.com/pedrokam700/Testedacentral/9f91f5b3bd4ae985fc43e3d2606253b5f2a55664/pacotes/Central-API-Windows-x64.zip) · [SHA-256](https://github.com/pedrokam700/Testedacentral/blob/9f91f5b3bd4ae985fc43e3d2606253b5f2a55664/pacotes/SHA256SUMS.txt) · [Execução Windows](https://github.com/pedrokam700/Testedacentral/actions/runs/47094895042)
- O piloto usa uma janela conhecida das três linhas, com autenticação legítima e Firebase de teste. A evidência física precisa confirmar os contratos das três grades restantes, o formato integral da 3012, a instalação corporativa, a coexistência, a paridade de reuso e comentários AT e a escala do histórico. [Procedimento consolidado](HOMOLOGACAO.md) · [Matriz atual](EQUIVALENCIA.md)

## Ponto de retomada

O trabalho após o checkpoint anterior `be1b977` acrescentou a execução local, o conector das fontes confirmadas e o runtime portátil. Próxima verificação externa é o piloto do procedimento acima. Para reproduzir a validação de laboratório, consulte os comandos no README. A rede do MES real e o ambiente Firebase de teste continuam indisponíveis nesta sessão. [Comandos](README.md) · [Decisão A](ADR-001.md)

## Preparação do posto e contratos locais

A revisão de uso adiciona o assistente Firebase na origem local. O usuário abre o projeto independente, ativa E-mail/senha, cria a conta de teste, informa configuração Web, e-mail e UID, publica as regras geradas e entra. A primeira escrita de perfil administrativo exige o UID e e-mail combinados. As regras do piloto mantêm a publicação A-MES desabilitada. O processo de laboratório valida a geração e a persistência local. Login no projeto de teste do posto ainda exige o projeto provisionado.

O conector recebe o catálogo privado fixado e o pacote de contratos com assinatura ECDSA P-256. É necessário conferir a impressão digital da chave da equipe por um canal distinto na primeira importação. A revisão cresce, os métodos e envelopes precisam passar pelos validadores, as grades precisam coincidir com o diagnóstico nativo e a rota 3012 vem do catálogo. A troca de contrato ocorre localmente sem compilação. A primeira sequência reúne diagnósticos da 3028 e 3012 na mesma sessão. [Procedimento no posto](HOMOLOGACAO.md) · [Procedimento da equipe revisora](CONTRATOS.md)

O agendador opcional registra uma tarefa Windows da edição API para o usuário interativo. O coletor reabre o Edge dedicado em janela minimizada e usa sessões válidas. O funcionamento com a Central fechada, reinício e dois perfis no posto ainda exige homologação. O histórico de reuso passou a recuperar a sequência 2114 de PCBAs anteriores vinculadas e o XLSX ganhou abas de FPY, base, PCBA, material, processo e reparos. A equivalência integral do reuso, das atribuições AT e do layout V0.16 permanece aberta. [Matriz](EQUIVALENCIA.md)

## Continuidade · colaboradores, AT e retomada de produção

O projeto Firebase independente **CentralAPI** está criado no Spark, com aplicativo Web, Authentication E-mail/senha, Firestore e a primeira conta administrativa, conforme informado pelo usuário. Publicação das regras geradas e primeiro login no posto ainda não foram observados nesta sessão. O assistente mantém o projeto já vinculado ao perfil. Para incluir colaboradores, a conta de Auth é criada no Console e seu UID é autorizado em Gestão de Usuários na Central API. A lista de equipe tem nome e papel sem e-mail. O histórico pessoal da CORA usa o UID no Firebase e no armazenamento local. O perfil privado do primeiro admin criado antes da atualização pode criar sua própria entrada sem refazer a conta. As permissões de laboratório foram avaliadas no Firestore Emulator com 31 casos.

A 3028 salva a revisão e o progresso da linha no mesmo commit IndexedDB. O coletor em segundo plano evita consumir jobs manuais e já gravados. A restauração confere as referências de produção pelas revisões indexadas e o backup lê somente as chaves da conta. O modo completo de rastreabilidade busca passagens 3022 de PCBAs anteriores que já possuam vínculo 3074 confirmado. A consulta exata e o Excel usam essas passagens para aplicar o seletor A6900 original e manter separado o autor do reparo 3012. O Excel vincula a passagem suplementar às revisões que a observaram.

A revisão do Windows 47103157759 confirmou o executável, os argumentos, o perfil interativo e o intervalo de cinco minutos da tarefa. A reabertura do Edge autenticado e sua coleta automática ainda precisam de evidência no posto. O procedimento único cobre o diagnóstico das quatro grades da 3028 e a 3012 por SN e período. Permanecem pendentes a prova da montagem da própria PCBA, a associação de reparos a sequências 2114 sem relógio e a paridade do layout V0.16. [Piloto](HOMOLOGACAO.md) · [Guia de revisão](CONTRATOS.md) · [Matriz](EQUIVALENCIA.md)
