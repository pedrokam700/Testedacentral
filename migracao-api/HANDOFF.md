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

O pacote de colaboradores foi compilado do commit limpo `b7fc05e46c4d5a5c8ce9bdf17f889efa6bf6553a`, contém 237 arquivos e foi conferido byte a byte depois do download. A execução Windows 47150707450 validou o manifesto, o assistente, a recusa de trocar o projeto vinculado e o registro da tarefa. Passaram também 13 testes unitários e o ensaio de Chromium com retomada atômica 3028, registro A6900 de uma placa anterior e exportação XLSX da janela. Para a privacidade dos arquivos locais em um computador compartilhado, colaboradores usam contas Windows distintas. [Pacote Windows](https://raw.githubusercontent.com/pedrokam700/Testedacentral/8714d55fb7fb96a7ec114ef4861b43e0dfd41bf0/pacotes/Central-API-Windows-x64.zip) · [SHA-256](https://github.com/pedrokam700/Testedacentral/blob/8714d55fb7fb96a7ec114ef4861b43e0dfd41bf0/pacotes/SHA256SUMS.txt) · [CI Windows](https://github.com/pedrokam700/Testedacentral/actions/runs/47150707450)

## Retomada operacional depois de b7fc05e

O operador informou login no Firebase experimental, interface aprovada, perfil local reconhecido e resumo 3028 recebido do MES autenticado. O catálogo e o inventário anexados são idênticos à revisão privada já fixada. Entre os anexos desta rodada, o arquivo parcial tem conteúdo de utilitário Python. O JSON de diagnóstico da 3028 citado no pedido não veio como arquivo nesta rodada. Os relatos de tela foram usados para regressões e para orientar a coleta de metadados. Rotas, valores, credenciais e amostras do posto ficaram fora da publicação.

A 3028 suporta resposta única sem total para classificação e agrupamento mediante revisão explícita. O laboratório verificou contadores divergentes, Quantity menor que as ocorrências e nove páginas. A 3012 ignora proxies ExtJS incompatíveis, permite codificar o relógio compacto e guarda separadamente registros cujo período só é sustentado pela requisição. Captura nativa de nomes e tipos permite investigar 3028 e 3012 em uma sessão. Permanecem pendentes os contratos assinados, a prova de completude sem total e o Content-Type da requisição 3012.

A investigação SN passou a usar as sequências 2114 e vínculos reversos 3074 no fluxo principal e conserva a falha atual indeterminada quando existe apenas ordem histórica. O Excel ganhou proveniência das fontes e a fila offline usa transação para preservar divergências. A agenda aplica intervalo maior após falhas. Permanecem abertas prova da montagem da própria PCBA, revisão completa de V0.16 e sessões simultâneas no MES real.

O comando 03 verifica a instalação operante antes de substituí-la, tem confirmação explícita, preserva a configuração e atualiza os arquivos estáticos no diretório conhecido do conector. O usuário recarrega a extensão existente no Edge. A publicação MES continua desabilitada. [Atualização e operação](HOMOLOGACAO.md) · [Contratos](CONTRATOS.md) · [Matriz](EQUIVALENCIA.md)

### Pacote verificado

A revisão do ZIP é `2c2ebb4755ffb309cf12799f5be30154ff87afab` e o conector é 0.4.0. SHA-256 do ZIP interno `d91bcf7a6dbf324da35e0d41fa913db24077c879d4782f1493663d22542676ef`. O artefato tem 241 arquivos no ZIP interno e foi conferido após o download. A CI Windows trocou a instalação `b7fc05e`, preservou o Firebase local, atualizou os arquivos da extensão no diretório original e preservou um processo desconhecido na porta 8876. Foram aprovados 18 testes API, 43 regressões focadas do código original, 31 verificações no emulador Firestore e o ensaio Chromium das nove telas e do fluxo SN. [Pacote](https://github.com/pedrokam700/Testedacentral/actions/runs/47171421548/artifacts/15758231969) · [CI](https://github.com/pedrokam700/Testedacentral/actions/runs/47171421548)

## Continuidade operacional · conector 0.5.0

A base passou para o candidato qualificado da PR #98, com a consolidação nativa dos vínculos e a visualização operacional de reuso por PCBA e falha. O build API continua usando as telas e os fluxos da Central original. O novo diagnóstico do Monitoramento verifica conta e perfil autorizado, versão carregada, base local, catálogo e as cinco consultas. Gera um único JSON sem valores do MES ou identidade de colaborador. A validação física registrada anteriormente do resumo 3028 permanece válida para a revisão em que foi obtida.

O leitor JSON 3028 inclui a query `_dc`. A 3012 faz uma tentativa adicional para falhas transitórias e admite leitura sem SN apenas com autorização específica em contrato assinado. As janelas concluídas e seus reparos são gravados na mesma transação, com retomada de janelas pendentes. O contexto 3022 pode registrar passagem anterior e retorno com limites de ciclo e relógio comprovados. O horário produtivo e o autor do reparo conservam suas fontes e critérios próprios. A exportação inclui os contextos 3022 e a proveniência.

O atualizador identifica o diretório usado no perfil Edge dedicado. O candidato de extensão é verificado pelo manifesto e pela integridade dos arquivos. O painel verifica a versão carregada. A comparação e os testes físicos do Edge no posto permanecem abertos.

O pedido descreve duas capturas HTTP de seis e dezoito entradas. Os dois arquivos não estavam disponíveis como anexos no ambiente de execução. O código incorpora as estruturas relatadas e preserva os limites de prova da paginação. A equipe revisora precisa confrontar os arquivos já capturados, a completude nativa de classificação e agrupamento e os filtros efetivos antes de assinar a 3028 integral. A 3012 pode ser aprovada separadamente após a conferência do contrato privado e da evidência do posto. Mantenha a publicação A-MES desabilitada e a agenda sob ativação expressa.

## Evidências físicas recebidas em 4 de dezembro

Foram lidas as 24 entradas das duas capturas e comparadas as quatro cópias idênticas da configuração 3028 com o catálogo privado. Houve 23 respostas HTTP 200 e uma tentativa sem resposta HTTP. O MES não estava acessível pelo ambiente Cloud nesta sessão. O proxy encerrou a conexão antes de entregar a página.

O contrato privado assinado da 3012 cobre o POST JSON com e sem SN. O contrato 3028 cobre as quatro rotas, a coluna nativa de linha, os filtros e os envelopes capturados. Os leitores de classificação e agrupamento exigem uma página final vazia e releitura estável, pois ambas as grades omitiram o total. Uma página repetida ou omissão de escopo impede a gravação integral. Os metadados capturados são evidência física do protocolo. A completude pelo conector e a igualdade com a tela nativa permanecem pendentes.

A edição API preserva os vínculos de lote que a própria PCBA confirma na 3074. O mesmo material em mais de um lote ou com códigos ambíguos fica separado. Análises 2114 sem relógio continuam como sequências. As abas de indicadores, análise e registro de indicadores do Excel usam os seletores de reuso da Central. A equivalência integral do Excel V0.16 ainda depende de comparação de conteúdo, layout e navegação com o original.

### Pacote distribuído

A revisão do produto é `218c33f070ff4b99fe15b5eec9b7e4abf85bc162`, com conector 0.5.0. O ZIP interno contém 246 arquivos e tem SHA-256 `e4a8afdcd07c17fa227f781abe6935e87120d9e7fc55b29b80cc43ae4ed6c5e6`. O manifesto e os hashes foram verificados no arquivo baixado. O Windows aprovou as transições das versões anterior e operacional, incluindo conector registrado fora da pasta do runtime, configuração Firebase preservada e agenda desativada.

Passaram 22 testes da edição API, 69 regressões da base e 31 casos no emulador Firestore. O ensaio Chromium passou nas nove telas, na retomada, no backup, nos lotes 3074 e na exportação. O conector Manifest V3 instalou o contrato privado revisado em um perfil de laboratório com o catálogo já carregado. O contrato importado é um arquivo privado separado do ZIP público e de todos os commits. [Pacote Windows x64](https://github.com/pedrokam700/Testedacentral/actions/runs/47315363861/artifacts/15831295738) · [Testes Windows](https://github.com/pedrokam700/Testedacentral/actions/runs/47315363861)

No posto, use o atualizador do ZIP e importe o contrato privado uma vez. Em seguida, faça a primeira coleta por **Atualizar esta linha**, numa janela encerrada. Use **Homologar Central API** se precisar identificar uma divergência. A próxima evidência física necessária é a coleta integral 3028 e a consulta 3012 pela nova edição. Também seguem em aberto a comparação completa com o Excel V0.16 e a execução autenticada com o navegador fechado.


## MAPA DE RETOMADA DO POSTO — checkpoint de 04/12/2026, 07h58 (horário local)

Este bloco é o ponto de entrada para uma nova conversa de acompanhamento técnico. Leia primeiro o checkpoint mais recente, depois a matriz de equivalência e o guia. Preserve os registros anteriores; acrescente novos checkpoints datados após cada avanço significativo, distinguindo evidência de relato, teste sintético e confirmação física. O acompanhamento pelo ChatGPT orienta o operador e audita o GitHub; o Codex implementa, testa e distribui os candidatos. Não presuma que um chat futuro terá acesso ao histórico da conversa anterior.

### Mapa de referências

- [PR #1 — Central API](https://github.com/pedrokam700/Testedacentral/pull/1), branch `api/migracao-integral`, desenvolvimento separado da Central Python.
- [Matriz de equivalência](EQUIVALENCIA.md), [Guia do posto](HOMOLOGACAO.md), [Contratos](CONTRATOS.md), [README](README.md). Consultar também os handoffs históricos e a base qualificada da PR #98 da Central original, sem alterar essa instalação.
- [Revisão do produto 218c33f](https://github.com/pedrokam700/Testedacentral/commit/218c33f070ff4b99fe15b5eec9b7e4abf85bc162), conector esperado 0.5.0.
- [Artefato Windows 15831295738](https://github.com/pedrokam700/Testedacentral/actions/runs/47315363861/artifacts/15831295738) e [CI 47315363861](https://github.com/pedrokam700/Testedacentral/actions/runs/47315363861). SHA-256 do ZIP interno consta na seção anterior. O commit documental da PR e o commit de distribuição não são a revisão do produto.
- Catálogo privado MES-MULTIOPPO na revisão fixada já descrita neste handoff. Continuar usando essa referência, inventário, código original e evidências revisadas. Arquivos privados de captura e contrato são distribuídos apenas por canal autorizado, fora do Git público.

### Etapas e evidências acumuladas

| Etapa | Estado |
| --- | --- |
| Projeto Firebase exclusivo de teste, regras e primeiro login | Confirmados anteriormente no posto; não refazer. |
| Perfil Edge dedicado, catálogo e permissão MES | Configurados anteriormente. Na troca manual 0.3.0 para 0.4.0, o operador removeu a extensão, perdeu a configuração e precisou importar novamente o catálogo. Não repetir essa remoção. |
| Resumo 3028 autenticado | Confirmado em versão anterior no posto; não equivale à coleta integral. |
| Capturas 3028 e 3012 | Codex confirmou leitura dos dois arquivos de metadados, 24 requisições (23 HTTP 200, uma sem resposta válida) e configurações 3028 repetidas. Não pedir novamente as mesmas capturas. |
| Acesso ao MES por Cloud | Tentativa falhou com HTTP 503 do proxy; não há login disponível nesse ambiente. Não insistir nem contornar a rede corporativa. |
| Contratos 3028/3012 revisados | Codex entregou arquivo assinado privado, testado em laboratório; importação física ainda não confirmada. |
| Pacote 0.5.0 | ChatGPT conferiu PR, commit de produto, disponibilidade do artefato e três jobs Windows aprovados. Os 22 testes API, 69 regressões da base, 31 Firestore e Chromium são resultados relatados pelo Codex e documentados na entrega; não foram reexecutados pelo ChatGPT. Bytes do ZIP e assinatura privada não verificados independentemente pelo ChatGPT. |
| Atualizador 0.5.0 no posto | Print do terminal confirma revisão em execução anterior 2c2ebb4, nova 218c33f, confirmação ATUALIZAR, mensagem de pasta e ID do Edge preservados, início do serviço 218c33f na porta 8876. Mensagens CLIXML de progresso do PowerShell poluem a saída, mas não impediram o início. |
| Monitoramento da nova Central | Print seguinte confirma interface aberta, armazenamento API local verde, nove opções de navegação, nenhuma coleta exibida na linha selecionada. Dados atuais da equipe não confirmados. Ainda há texto herdado sobre SQLite no rodapé; é inconsistência de UI, não evidência de uso de SQLite. |
| Versão carregada do conector, catálogo preservado e contrato ativo | **Próxima verificação.** A mensagem do atualizador sobre pasta/ID não prova sozinha que a extensão 0.5.0 já foi carregada nem que o catálogo segue ativo. |
| Coleta integral 3028, 3012 e equivalência física de SN/reuso/AT | Pendentes de teste da edição API no posto. |

### Próxima ação exata (não voltar à instalação inicial)

1. Manter o serviço local aberto e o mesmo perfil Edge. Abrir `edge://extensions`, conferir conector 0.5.0. Se necessário, clicar em **Recarregar** na extensão instalada; nunca remover por rotina. Atualizar as abas MES e Central com F5.
2. Abrir o painel do conector na aba MES e conferir o estado do catálogo e a autorização. Não reimportar se preservados. Solicitar print dessa etapa, não novas capturas HTTP.
3. Importar uma única vez o arquivo privado `contratos-ames-assinados.json` entregue na conversa Codex. Conferir a impressão digital da chave revisora por canal independente autorizado, conforme CONTRATOS.md; não publicar a chave privada ou o arquivo de contrato. Confirmar a importação no painel.
4. Em Monitoramento, selecionar uma linha e uma janela encerrada previamente conhecida (dia produtivo 07h–07h). Usar **Atualizar esta linha**, não repetir diagnóstico manual. Comparar as quatro grades com MES nativo da mesma linha/janela; contadores de produção, defeitos, unidades, placas e ocorrências são distintos e podem divergir legitimamente. Valores do MES podem sofrer retificações.
5. Em caso de divergência, usar **Homologar Central API**, com SN autorizado conhecido se necessário. Compartilhar o diagnóstico sanitizado somente pelo canal privado. Não repetir capturas já disponíveis. Investigar e corrigir com evidências.
6. Após primeira coleta integral confirmada, testar as demais linhas, múltiplos produtos, 3012 por SN/período e investigação 3074/3022/2114, rastreabilidade, reuso da falha atual, comentários AT e exportações. Completar a matriz de equivalência com evidência física. A ausência de total em classificação/agrupamento exige prova de completude; não aceitar página repetida nem forçar igualdade entre indicadores.

### Restrições e continuidade

- Central Python e edição API devem coexistir; migração integral, não reescrita do zero. Preservar as nove telas, regras, histórico e demais funções da Central original.
- Não alterar main, não fazer merge, não alterar Firebase operacional, não habilitar publicação A-MES, não ativar coleta em segundo plano sem decisão expressa. MES somente leitura autorizada.
- Excel V0.16, equivalência física de montagens/reuso/AT, execução autenticada com Edge fechado, coexistência de sessões e reconciliação offline ampla permanecem pendentes. Não confundir implementação ou laboratório com homologação.
- Operador prefere instruções curtas por etapa, com print apenas quando necessário. Não repetir configurações ou diagnósticos, automatizar verificações sempre que possível. Se houver nova entrega, auditar PR, revisão, pacote e testes antes de orientar instalação.
- Ao concluir cada etapa relevante, atualizar este HANDOFF com data, resultado, fonte da evidência, pendência e próximo passo. Antes de nova alteração, ler HEAD atual para evitar sobrescrever documentação do Codex. Em caso de mudança de conversa, iniciar lendo este arquivo e o checkpoint mais recente.
- Este repositório é público. Registrar somente estado técnico sanitizado; não inserir prints do posto, endereços internos do MES, valores industriais, SNs, e-mails, UIDs, credenciais, configurações particulares, catálogos ou contratos privados. Guardar evidências sensíveis em canal corporativo autorizado.


### Checkpoint do posto — 04/12/2026, 08h05

Os prints do Edge confirmam conector 0.5.0 habilitado e ID preservado em relação à instalação 0.4.0. Não remover nem reinstalar. O painel abriu com os seletores de arquivo vazios e o botão Autorizar endereço desabilitado. Isso não comprova perda do catálogo: a revisão de `migracao-api/bridge/config.html` e `config.mjs` no commit de produto 218c33f mostra que o seletor de catálogo nasce vazio e o botão só é habilitado após seleção de arquivo; a inicialização do painel consulta `contractApproval`, mas não consulta `profile` para exibir o estado do catálogo existente. O perfil é persistido em chrome.storage.local na autorização. Pendência de UX: exibir estado real do catálogo, permissão, versão e contratos ao abrir o painel. Não confundir ausência de arquivo selecionado com ausência de perfil. Não foi demonstrada perda da configuração nesta atualização.

Próximo passo: conferir a impressão digital da chave revisora por canal independente autorizado e importar o contrato privado fornecido pelo Codex no campo de contratos, sem reimportar o catálogo preventivamente. Se a importação recusar por ausência de perfil, investigar o estado real; se aceitar, seguir para a coleta operacional 3028 em janela encerrada. Registrar a mensagem de resultado. Nenhuma nova captura HTTP solicitada.


### Checkpoint do posto — 04/12/2026, 08h14

A importação do contrato privado ainda não ocorreu. O operador abriu a entrega do contrato no aplicativo Codex; o visualizador apresentou alternância rápida de nomes e não permitiu concluir o download, segundo relato. O arquivo aparece no visualizador, mas sua disponibilidade no Windows não foi comprovada. Não regenerar o contrato/chave sem necessidade, não publicar no GitHub e não pedir novas capturas. Solicitar transferência privada pelo recurso de arquivos ou ZIP contendo o mesmo JSON, preservando assinatura e revisão. A fingerprint deve ser confirmada pelo canal independente autorizado.

O Codex da tarefa atual está em ambiente Nuvem, conforme prints anteriores, e o acesso ao MES falhou com HTTP 503. O navegador do posto acessa o MES. Priorizar, se permitido pela TI e disponível no aplicativo, uma tarefa Codex Local no Windows para concluir a homologação e instalação no perfil dedicado, utilizando o mesmo checkpoint e sem alterar a rede, proxy, firewall ou autenticação. Acesso local ainda não foi demonstrado nesta tarefa. Não presumir que mudar a permissão do agente resolve conectividade. Se o ambiente local não estiver disponível, continuar a preparação no Cloud e minimizar intervenções no posto. Objetivo do operador: delegar instalação, verificações e homologação ao agente tanto quanto possível; intervenção humana apenas onde indispensável, como login ou autorização explícita. Preservar Central Python, regras e dados; leitura MES exclusivamente autorizada. Não usar a nuvem para exportar dados industriais nem registrar dados sensíveis no repositório público.


### Complemento de rede — 04/12/2026

O operador esclareceu que a Central Python já possui preparação automática para coexistência da WLAN fabril e Ethernet. Auditoria da base original a07c5e2 confirmou no handoff PR98 a rota persistente específica ao MES e no atualizador `tools/ames-workstation/TROCAR_PARA_PR69_NOVA.ps1` a chamada de `08_PREPARAR_REDE_AMES.bat` antes da troca do agente. O pacote exige também `network/ensure_ames_route.ps1`. O módulo `ames/agent/network_watch.py` contém diagnóstico de WLAN, seleção de rota efetiva, conectividade e reparo conservador da rota de host /32 e reconexão ao perfil autorizado, sem alterar gateway padrão Ethernet, DNS ou proxy. Não presumir que o mecanismo já foi migrado para a edição API: o handoff anterior separa a preparação de rede/guardian da Central original. Revisar essas referências e reaproveitar o mecanismo autorizado, de preferência primeiro em diagnóstico somente leitura no Windows local. Não executar reparos de rede sem necessidade comprovada e autorização de TI. O Cloud remoto não herda as rotas do notebook; falha do proxy Cloud não comprova falha da rede local. Verificar acesso local antes de pedir intervenção ao operador. Não modificar a instalação original nem duplicar guardians concorrentes. Manter nomes, endereços e parâmetros privados fora do Git público.

### Checkpoint de implementação · 04/12/2026

A tarefa continuou no executor Cloud Linux; a ferramenta de navegador não conectou ao Windows do operador. Nenhuma nova tentativa de alcançar a rede interna pela nuvem foi feita. O anexo AMES (18) excedeu o limite de transferência do executor, e a base permaneceu no Git qualificado. O contrato original foi recuperado e empacotado privadamente. O JSON extraído coincide byte a byte com o original e mantém a revisão, a assinatura e a impressão digital existentes.

Código candidato inclui o painel de estado do conector, correções para IndexedDB e verificação somente leitura da rota integrada à Central. A preparação eventual reaproveita a seleção SSID/GUID, IPv4 e conexão TCP da Central original. Se a rota existente responder, ela é reaproveitada. Na coexistência, a edição original continua responsável pelo reparo. Em uma instalação isolada, a preparação é explícita e exige perfil Windows salvo e autorização administrativa para adicionar a rota persistente. A edição API não instala um segundo guardian.

Próxima etapa de laboratório: validar a nova interface com o perfil já configurado e o contrato previamente assinado. Executar CI Windows com diagnóstico de rede somente leitura e atualização de uma instalação 0.5.0. A autenticação, a importação no notebook e a coleta operacional ainda dependem de uma tarefa Codex Local com o projeto aberto no Windows.

### Pacote e continuação operacional · 04/12/2026

O pacote Windows x64 contém 253 arquivos e foi compilado da revisão `11769da363d996f3afc969490c662200252aefe6`, conector 0.6.0. SHA-256 do ZIP interno `44582d1961de06634b45ae842de368dd878b83c7cfe1f0f50cd721817b04333e`. O manifesto e o conteúdo baixado foram conferidos. [Pacote](https://github.com/pedrokam700/Testedacentral/actions/runs/47325976778/artifacts/15837329509) · [CI Windows](https://github.com/pedrokam700/Testedacentral/actions/runs/47325976778)

A CI verificou em laboratório a instalação Windows, o diagnóstico somente leitura, a seleção WLAN por GUID com dados sintéticos, a política de coexistência, a preservação do gateway padrão e as trocas a partir das versões legada e 0.5.0. Passaram os 22 testes API e o ensaio Chromium das nove telas. Uma extensão real Manifest V3 conservou o ID e o armazenamento ao trocar 0.5.0 por 0.6.0. O painel mostrou o catálogo salvo, a permissão e a revisão contratual. A simulação de permissão no Chromium não equivale à confirmação no Edge do posto.

O ZIP privado do contrato contém exatamente o JSON anteriormente revisado, sem nova chave ou assinatura. A edição API reaproveita uma rota acessível e não inicia guardian. O reparo de rede é uma operação separada e autorizada para instalação isolada. A execução da preparação em rede corporativa permanece sem teste físico.

Próxima ação única: abrir uma nova tarefa **Codex Local** no Windows e entregar o projeto da edição API ao agente. Use este handoff para localizar a instalação e o contrato privado e retomar a partir da verificação da rota existente, da importação única, se pendente, e de **Atualizar esta linha**. A primeira coleta integral 3028, as demais consultas no MES real, o uso desassistido e a paridade V0.16 continuam dependentes da evidência no posto.

### Checkpoint do posto Windows · 04/12/2026

A tarefa local confirmou a rota de host /32 já usada pela Central Python, abertura TCP na porta HTTP e resposta HTTP 302 do A-MES. A verificação usou somente leitura, sem modificar a rede. A instalação Python em execução declara a base qualificada `8c84dab96`. A sessão autenticada do Edge dedicado ainda precisa de confirmação. O controle de interface interrompeu a inspeção por não conseguir identificar a URL da aba com segurança.

A instalação API existente servia `218c33f`, com conector 0.5.0 registrado em uma pasta separada do runtime. O workspace de desenvolvimento foi separado da instalação. O artefato oficial do Actions para `11769da` foi transferido e verificado no Windows pelo SHA-256 do ZIP interno e pelos hashes dos 253 arquivos. A branch de distribuição ainda aponta para um pacote anterior. Os 22 testes API passaram localmente na revisão distribuída.

O contrato original foi localizado na entrega privada da tarefa anterior, com identificação do hash do JSON. A cópia dos bytes para o Windows ainda está pendente. O contrato continua separado do repositório público. A próxima evidência física é confirmar a versão carregada no Edge, a sessão A-MES e a aprovação do contrato no perfil já autorizado antes da coleta integral 3028 e da leitura 3012.


### Checkpoint — transição para Codex Local no Windows, 04/12/2026

O operador criou uma nova conversa Codex no ambiente "Este computador", projeto CentralAPI, separado da tarefa Cloud anterior. O Codex local relatou identificação do runtime 0.5.0 e diretório da extensão no Edge dedicado, conexão TCP ao MES e resposta HTTP 302 pela rota de host existente da Central Python. Isso confirma conectividade segundo relato, não autenticação. O controle de navegador interrompeu inspeção por não identificar com segurança a URL da aba; respeitar essa proteção. Não alterar rede já funcional.

A entrega Cloud 0.6.0 informa revisão 11769da363d996f3afc969490c662200252aefe6, painel de estado do conector, diagnóstico de rede somente leitura e correção de textos herdados. Codex local relatou validar o artefato oficial e hashes dos 253 arquivos e executar 22 testes API com sucesso no Windows. Compilação local apresentou divergência de hash de arquivo Firebase da base; causa pendente, investigar sem desabilitar verificação de integridade ou modificar configuração operacional. Uso do pacote oficial verificado planejado; atualização 0.6.0 ainda não confirmada no posto. Resultados acima são relatos do Codex, não reexecução independente pelo ChatGPT.

O contrato assinado original foi recuperado pela tarefa Cloud e disponibilizado também em ZIP privado, porém o Codex Local informou que os bytes ainda não chegaram ao Windows. Próxima intervenção: transferir o ZIP privado original via download autorizado à pasta Downloads, permitir que Codex Local verifique e importe após confirmação independente da fingerprint; não regenerar chave, não publicar contrato e não solicitar novas capturas. Codex Local deve assumir atualização, teste da sessão, homologação por fluxos normais e correções. Preservar Central Python, Firebase, perfil Edge, dados locais e restrições anteriores. Atualizar handoff após cada resultado físico relevante. Não incluir dados industriais nem configurações privadas no repositório público.

### Checkpoint do posto Windows · 04/12/2026 · atualização 0.6.0 concluída

O atualizador oficial trocou o serviço `218c33f` pelo pacote publicado da revisão `11769da`. A origem local respondeu HTTP 200 para a Central, o assistente e os metadados da compilação. O perfil dedicado manteve o diretório e o ID do conector. O manifesto no disco passou a 0.6.0. O arquivo de configuração Firebase experimental conservou o SHA-256, o mesmo processo da Central Python permaneceu ativo, e a aplicação informou agenda e publicação A-MES desativadas. A versão carregada na sessão do Edge ainda requer verificação.

O erro de compilação local vinha de `core.autocrlf` durante o arquivamento da base. A correção preserva os bytes das dependências. A compilação Windows e os 22 testes passaram depois da correção, com a verificação de integridade ativa.

No pacote instalado, o painel de rede retorna erro porque a política do posto impede scripts PowerShell. A correção de desenvolvimento manteve o diagnóstico existente e adicionou leitura do quadro de rotas nativo do Windows e teste TCP quando o script falha. A nova verificação, executada no notebook com a política vigente, confirmou acesso TCP e a rota de host ativa e persistente. Passaram 23 testes, incluindo o cenário de leitura da tabela sem depender do idioma do Windows. A correção está na branch da PR para o próximo pacote. O posto segue com o pacote oficial 0.6.0.

Os arquivos privados enviados correspondem ao catálogo, inventário, configurações e 24 registros de metadados já conhecidos. Nenhum arquivo recebido corresponde aos bytes do contrato original. A pendência é transferir o ZIP ou JSON assinado pelo canal privado e verificar a impressão digital por canal independente antes da primeira importação. Em seguida, confirmar versão carregada, catálogo e sessão no Edge, e executar a primeira coleta integral 3028 e a consulta 3012 na janela autorizada. Nenhuma consulta autenticada de homologação ocorreu neste checkpoint.


### Checkpoint — recuperação do contrato privado, 04/12/2026, 09h07

O download pelo visualizador Cloud continuou problemático. O Codex forneceu o ZIP original em Base64 com SHA-256 esperado; a tentativa manual em PowerShell falhou porque o bloco foi colado em ordem invertida, deixando variáveis de caminho nulas. O ChatGPT decodificou diretamente o Base64 fornecido, verificou igualdade do SHA-256 do ZIP, CRC, membro único JSON, estrutura do envelope e assinatura ECDSA P-256/SHA-256 sobre os bytes originais. A impressão digital SHA-256 da chave pública coincide com a informada na entrega. A confirmação da identidade da chave pelo canal independente autorizado ainda cabe à equipe. O JSON original foi disponibilizado diretamente ao operador, sem regenerar contrato ou chave e sem publicar conteúdo privado no GitHub. Próximo passo: entregar o JSON ao Codex Local por anexo ou Downloads, para importação autorizada e homologação. Não repetir comandos PowerShell de transferência. A importação física e a coleta integral ainda não estão comprovadas. Não incluir contrato ou Base64 no repositório público.

### Checkpoint do posto Windows · 04/12/2026 · contrato validado e candidato local

O ZIP privado chegou ao Windows. O membro JSON e as duas cópias avulsas têm o mesmo SHA-256 conhecido. O validador do conector 0.6.0 verificou a assinatura ECDSA P-256/SHA-256, a impressão digital informada, os protocolos de produção e reparos e a revisão 2026120401. O catálogo local coincide byte a byte com o blob da revisão privada fixada. A confirmação da identidade da chave por canal independente permanece pendente de retorno do operador. O conteúdo privado fica no posto.

O serviço oficial continuou em `11769da`. Na janela Edge dedicada, a Central ainda exibia a página anterior e o conector 0.5.0 antes de recarregar. Após o operador abrir o A-MES, a leitura da interface confirmou a página inicial Smart Factory nessa mesma janela. Uma ação de navegação foi interrompida pela proteção de verificação da URL do navegador. A página inicial está visível, e a comprovação da sessão por consulta autorizada, o recarregamento e a importação do contrato seguem pendentes. O operador recebeu a instrução mínima para verificar a identidade da chave e importar pelo painel existente.

O candidato local `eef6c81` reúne as correções de compilação, diagnóstico de rede e empacotamento nativo no Windows. O ZIP tem 253 arquivos e SHA-256 `3a607a4d200ebea6759058b890c6611ce3425f7a01c5125feae2f636cc7997cf`. Foram verificados CRC, manifesto, hashes, carregamento pelo verificador do atualizador e diagnóstico somente leitura executado a partir do ZIP extraído. Os 23 testes API passaram. O candidato permanece em pasta separada durante a homologação do pacote oficial.

A comparação estrutural encontrou as seis abas de referência no Excel gerado em laboratório. O Excel V0.16 completo usa tabelas nativas e células mescladas. A exportação API usa autofiltros de planilha e ainda precisa reproduzir esses elementos. A equivalência do conteúdo e da navegação exige uma exportação API da mesma janela e a conferência com o A-MES. A primeira coleta integral das quatro grades da 3028 e as consultas 3012, 3074, 3022 e 2114 continuam pendentes.


### Checkpoint do posto — 04/12/2026, 09h38

Print do painel novo do conector confirma catálogo configurado no perfil, permissão Edge concedida, sessão solicitando recarregamento da aba MES e contrato assinado pendente. O painel lista resumo 3028, 3074, 3022 e 2114 como consultas autorizadas. O operador questiona a complexidade da aprovação por fingerprint: esclarecer que se trata da identidade da chave pública de revisão criada na arquitetura da edição API, não biometria nem requisito de autenticação do MES. Não confundir verificação criptográfica já realizada com confirmação independente da identidade da chave. Priorizar simplificação da instalação futura mediante provisionamento confiável único da chave e do contrato privado, preservando as validações e evitando reimportações. Para o posto atual, concluir a importação pelo painel após a confirmação autorizada da chave, recarregar as abas e devolver o controle ao Codex Local. Nenhuma nova captura ou configuração de Firebase necessária. Coleta integral ainda pendente.


### Checkpoint do posto — 04/12/2026, 09h42

O print do painel do conector confirma a importação bem-sucedida do contrato: Ativo, revisão 2026120401; catálogo configurado no perfil; permissão Edge concedida; consultas autorizadas 3028 integral, 3074, 3022, 2114 e 3012. A sessão ainda apresenta instrução de recarregar a aba MES. Não confundir autorização contratual com consulta autenticada efetivamente executada. Próxima ação: fechar painel, recarregar abas MES e Central API e devolver a condução ao Codex Local, que deve verificar a sessão, testar a coleta integral 3028 e as demais consultas por fluxos operacionais, corrigir divergências e registrar evidências. Não repetir importação de contrato, catálogo, Firebase ou instalação inicial. Nenhuma coleta integral comprovada neste checkpoint. Manter restrições anteriores e não publicar imagens ou informações privadas do posto.

### Checkpoint do posto Windows · 04/12/2026 · contrato ativo

O operador confirmou a importação do contrato 2026120401 com catálogo configurado, permissão concedida e as cinco consultas autorizadas. A Central exibiu diretamente a revisão 11769da e o conector 0.6.0 carregado. O serviço local respondeu com publicação A-MES desativada.

Na retomada do Monitoramento, a interface mostrava a Linha 1 sem revisão concluída para a janela selecionada. A proteção de uso do navegador interrompeu a ação ao tentar selecionar o último dia produtivo porque não conseguiu verificar a URL. O disparo da 3028 integral e a gravação da revisão continuam sem comprovação. A limitação observada é da operação assistida do navegador. Ainda não há evidência para diagnosticar uma falha do coletor.

Próxima ação pelo controle nativo do posto: recarregar a aba MES se o conector continuar solicitando, selecionar a Linha 1 no último dia produtivo e usar **Atualizar esta linha** uma vez. Conferir o resultado antes de iniciar outra consulta. O catálogo e o contrato já estão ativos.


### Checkpoint do posto — 04/12/2026, 14h58

Operador relata que clicar em **Atualizar esta linha** no modo Hoje não produz resposta visível; no Último dia produtivo o botão fica desabilitado, confirmado pelos prints. Indicadores permanecem sem revisão exibida. Isso não comprova que nenhuma requisição foi enviada nem falha do transporte MES. Contrato 2026120401, catálogo, permissão, conector 0.6.0 e serviço 11769da já confirmados; não repetir configuração. A limitação de automação do navegador é separada.

Auditoria da base 8c84dab96 usada no pacote: `ames/console-legacy-parity.mjs` L78 desabilita os botões de coleta por linha/todas quando readingPeriod.mode != today; L81–82 encaminham apenas today e registram rejeições em store.updateAgent. A leitura histórica foi deliberadamente separada da coleta: `ames/automation-view.mjs` L55 possui **Atualizar dia anterior** (previous_day), e `ames/console-reading-period.mjs` L77 possui **Coletar período desta linha** no formulário Período. Não alterar a semântica de leitura passiva, não coletar ao simplesmente mudar de aba. O fluxo normal precisa permitir coleta explícita da linha/janela selecionada, sem silêncio em erro ou job pendente. Codex Local deve reproduzir clique Hoje, conferir fila, resposta do cliente /runs, capabilities, erros e sessão, verificar o escopo da coleta anterior/custom e corrigir a edição API com regressões de interface, mantendo histórico/retificações e segurança. Não forçar coleta nem desabilitar proteções. Próximo teste físico mínimo: usar coleta explícita no modo Período em janela encerrada ou ação Atualizar dia anterior, somente após confirmar que nenhum job está ativo; preferir condução pelo agente local. Não atribuir causa do clique Hoje antes de obter evidência. Não publicar dados do posto.

### Checkpoint do posto Windows · 04/12/2026 · correção do Monitoramento 3028

A revisão instalada 11769da herdava o bloqueio de **Atualizar esta linha** fora de Hoje. O caminho Hoje enviava a solicitação ao cliente sem feedback junto ao botão. Uma recusa definitiva de /runs também deixava a identidade da submissão anterior pendente no cliente. A regressão reproduziu uma recusa do conector e confirmou o novo comportamento. O motivo exato da tentativa anterior no posto permanece sem recibo.

A ação explícita usa as linhas e a janela selecionadas. Hoje, Último dia produtivo e Período passam por /runs, com validação da janela, capabilities e fila persistente. Selecionar ou atualizar a leitura do período só consulta a base local. O painel exibe admissão, fila, grade e página em leitura ou releitura, gravação, conclusão e erro. A 3028 aceita início e fim em horas inteiras conforme o contrato nativo. O histórico mantém a revisão exata. O resumo soma a quantidade quando as linhas representam produtos distintos e deixa o FPY consolidado sem valor quando faltam os dados para calculá-lo. O recibo conserva as contagens independentes e as páginas de cada grade.

Em laboratório no Windows passaram 23 testes unitários e a regressão da interface completa com transporte sintético, IndexedDB real, recusa de capabilities, sessão expirada, coleta de uma linha e todas, leitura passiva, paginação reversa, indicadores da janela e retomada da fila. A confirmação física da 3028 continua pendente. A instalação do candidato reaproveita o conector 0.6.0 e o contrato ativo.

### Evidência posterior do posto · 04/12/2026

Antes de instalar a correção, o painel da versão 11769da mostrou um job real encerrado em cerca de três segundos sem linhas salvas. O aviso geral era “Há linhas pendentes”. A guia do A-MES aparecia descartada no Edge. A ausência de revisão está confirmada; a causa específica deve ser lida do recibo persistido. O cliente atualizado recupera o erro por linha dos jobs antigos que não o traziam no campo principal. Essa leitura não dispara outra coleta.

### Checkpoint do posto Windows · 04/12/2026 · correção instalada e erro real recuperado

A revisão `031d86e` foi instalada na porta 8876 com a atualização portátil. O ZIP de 254 arquivos passou pelo CRC e pela verificação de todos os hashes do manifesto. SHA-256 `bfa69a6edc7c9c580a0c4f4993207de92c46ed2a6db90737a0676ec6619a47d3`. O conector 0.6.0 é byte a byte idêntico ao pacote anterior. A pasta e o ID registrados, a configuração Firebase e o processo da Central Python foram preservados. A agenda e a publicação A-MES estão desativadas.

A interface carregou a revisão nova e mostrou **Atualizar esta linha** habilitado após selecionar o último dia produtivo. O recibo persistido de uma coleta real de Hoje comprova admissão e execução sem gravação de linhas. Em duas linhas, a grade Classificação devolveu uma página repetida sem total; em outra, o Resumo apresentou um envelope inválido. As capturas antigas confirmam a forma das requisições e que Classificação omitia o total nos exemplos anteriores. Elas não comprovam que a primeira resposta represente toda a população. Mantém-se a prova de completude assinada, sem aceitar página repetida ou envelope inválido.

A guia Smart Factory estava descartada no Edge. A tentativa de reativá-la pelo controle assistido foi interrompida pela proteção de verificação de URL. O operador foi instruído a reabrir a guia e testar uma coleta explícita só da Linha 1 no último dia produtivo, já selecionado. Verificar o novo recibo antes de ampliar o teste. A falha anterior não homologa nenhuma das quatro grades. Nenhum dado industrial foi publicado.


### Checkpoint do posto — 04/12/2026, 16h29

Três prints após a instalação 031d86e mostram tentativa de coleta no último dia produtivo (03/12 07h a 04/12 07h). Linhas 2 e 3: falha no resumo, página 1, com mensagem de recarregar a aba autenticada do MES para ativar o conector. Linha 1: coleta não admitida, mensagem de verificação 3028 já em andamento. Não há revisão exibida. O feedback novo funciona. Não houve comprovação de coleta integral. Esses erros são distintos da página repetida de classificação e do envelope inválido anteriormente recuperados.

Auditoria do worker.mjs na branch: mesTabs exclui abas descartadas; read() usa um único busy em memória (L8, L72–73), compartilhado por operações de leitura/inspeção/gestão/tráfego, com finally para liberar (L154). A mensagem de recarregar decorre do catch de chrome.tabs.sendMessage (L150–153), não comprova expiração de login. Investigar recepção do content script, aba descartada/restaurada, sessão, identidade da operação concorrente e duração real; não concluir bloqueio órfão sem evidência nem limpar bloqueio à força. Codex Local deve conferir jobs/recibos e aguardar ou cancelar normalmente operação existente antes de repetir uma única coleta. Recarregar aba MES se necessário, sem remover extensão nem reimportar catálogo/contrato. Implementar recuperação conservadora do conector e feedback específico para indisponibilidade/concorrência, com testes de descarte/restauração e concorrência; preservar exclusão mútua e permissões. Depois investigar as falhas de protocolo 3028 anteriores. Nenhum print ou dado industrial publicado.


### Diretriz de condução — autonomia operacional contínua, 04/12/2026

O operador reiterou que o Codex Local deve assumir o ciclo investigar → corrigir → testar → compilar → atualizar a edição experimental → homologar → analisar → repetir, sem encerrar em relatórios intermediários enquanto houver trabalho possível. Usar as ferramentas locais autorizadas e a infraestrutura existente. Solicitar intervenção humana somente quando indispensável (autenticação, autorização, limitação comprovada de ferramenta), agrupando ações necessárias e avançando nas tarefas independentes. Não contornar proteções do navegador ou políticas corporativas. Não repetir instalação inicial, catálogo, contrato, Firebase ou capturas já entregues. Preservar Central Python, dados, rede e demais restrições; agenda e publicação A-MES seguem desativadas. Manter checkpoints sanitizados e separar laboratório de homologação real. Esta diretriz não comprova que o agente possa operar indefinidamente ou controlar toda a interface: limites de execução/cota e operações indisponíveis devem ser registrados. A primeira coleta integral permanece pendente conforme último resultado conhecido; investigar erros de comunicação/concorrência e os contratos de paginação/envelope sem aceitar dados incompletos.

### Checkpoint do posto Windows · 04/12/2026 · recuperação da sessão e fila

Na revisão 031d86e, a observação do posto confirmou a Linha 1 encerrada no Resumo, página 1, sem linhas salvas, com a mensagem antiga de recarregar a guia. Smart Factory aparecia suspensa no Edge. As tentativas anteriores das Linhas 2 e 3 tinham o mesmo sintoma. Isso não comprova expiração do login nem bloqueio órfão.

O conector 0.6.1 separa as leituras de capacidade da exclusão mútua do A-MES. A homologação usa a mesma trava de fila da coleta para evitar concorrência no mesmo perfil. O worker identifica uma única guia inicial na janela autorizada, tenta retomar a guia suspensa na operação explícita, verifica o receptor e recupera o script empacotado somente com a permissão existente. Login, guia duplicada, concorrência e perda de comunicação têm mensagens distintas. A resposta 3028 inválida agora identifica o tipo dos campos do envelope, sem expor valores. A regra de completude assinada permanece estrita.

Passaram 27 testes unitários, a regressão do Monitoramento e o ensaio Manifest V3 em perfil isolado, que verificou a recuperação do receptor após navegação e a recusa de login expirado. O caso de descarte está coberto no teste de componente. O Chromium de laboratório encerrou sua instância ao tentar induzir descarte pela API de teste, então a retomada física segue para o Edge do posto. A revisão ainda depende de atualização e homologação real.

### Checkpoint do posto Windows · 04/12/2026 · validação do atualizador

O primeiro pacote com o conector 0.6.1 passou pelos testes do coletor e teve a integridade do ZIP confirmada. O atualizador recusou esse pacote na validação inicial e o serviço do posto permaneceu em 031d86e. A regra do Windows só reconhecia versões do conector com o terceiro componente igual a zero.

A descoberta do conector, a validação do pacote e a atualização agora usam a mesma regra, com os limites numéricos do manifesto. O empacotador valida a extensão com a regra do atualizador antes de gerar o ZIP. O teste de atualização passou de 0.6.0 para 0.6.1 preservando o ID e o estado do perfil. A rejeição de manifesto com zeros à esquerda e de versões anteriores continua coberta. O próximo pacote será recompilado e validado antes da instalação no posto.

### Checkpoint do posto Windows · 04/12/2026 · conector 0.6.1 em execução

O ZIP experimental de 0e2b788 foi recompilado e conferido pelo empacotador e por validação independente de CRC, contagem e hashes dos 255 arquivos. SHA-256 `d320923b9747fcfb87a62c98d87b0968b8973f0ff5f84c6c4a335d0c7f480d36`. Passaram 27 testes unitários, a regressão do Monitoramento e o ensaio Manifest V3. Permissões do manifesto e código do validador de contratos são idênticos aos do pacote anterior.

O atualizador reconheceu 031d86e, preservou a pasta e o ID registrados e iniciou 0e2b788 na porta experimental 8876. O arquivo Firebase experimental manteve a impressão digital anterior, a Central Python continuou em execução e tanto a agenda quanto a publicação A-MES permaneceram desativadas. A extensão existente foi recarregada pelo Edge e a Central exibiu 0e2b788 e conector 0.6.1 carregado. A mudança passiva do período não iniciou coleta. A ação explícita **Atualizar todas** no último dia produtivo foi admitida na fila local para as três linhas. O painel mostrou a leitura de Resumo, página 1, da primeira linha. A confirmação de revisão integral depende do recibo final.

### Checkpoint do posto Windows · 04/12/2026 · timeout com guia suspensa

A coleta real das três linhas em 0e2b788 terminou sem salvar revisões. O cliente expirou esperando o conector no Resumo, página 1, da primeira linha. As duas linhas seguintes receberam a recusa de conector ocupado. A interface mostrava Smart Factory em suspensão. A evidência demonstra que a espera no conector sobreviveu à espera no cliente. Sozinha, ela não identifica qual chamada do navegador ficou pendente.

O conector 0.6.2 limita a espera pela instalação do receptor e pela resposta de uma consulta. Quando uma leitura explícita encontra uma guia silenciosa, tenta ativá-la mesmo sem os indicadores de descarte do Chromium. Se a recuperação funcionar, a guia fica ativa até a leitura terminar, e a Central volta à frente se o operador não tiver mudado de guia. A leitura automática conserva a proibição de ativar a guia. A extensão e o receptor impõem o prazo da mensagem. Uma mensagem atrasada não inicia consulta e o receptor recusa concorrência enquanto uma leitura ainda estiver terminando. Não há repetição automática da consulta que perdeu a resposta. Passaram as regressões de guia silenciosa, expiração e concorrência. A compilação e a confirmação no Edge do posto são as próximas etapas.

### Checkpoint do posto Windows · 04/12/2026 · sessão A-MES exige login

O Windows instalou 7cf99de, e o painel confirmou o carregamento do conector 0.6.2 pelo Edge. O ZIP de 255 arquivos passou por CRC e hashes, com SHA-256 `2ad849022db2edf18c49e79cc9a853e655b1a9abcd241c656a161bdd79878eb1`. Passaram 30 testes unitários, a regressão do Monitoramento e o ensaio Manifest V3. O teste de pacote comparou o manifesto e o validador com a instalação anterior. A Central Python continuou ativa, o Firebase experimental conservou o mesmo arquivo, a agenda e a publicação A-MES continuaram desativadas.

O lote real do último dia produtivo em 7cf99de foi admitido. Na Linha 1 o conector identificou a guia suspensa e devolveu a falha de retomada dentro do prazo. A guia deixou de aparecer suspensa no Edge e as Linhas 2 e 3 receberam confirmação de que o login do A-MES é necessário. Nenhuma linha foi salva. A verificação da URL pelo controle assistido interrompeu a aplicação inicial da página, e o operador concluiu apenas essa atualização. Agora a única ação solicitada é autenticar a guia Smart Factory e devolver o foco à Central. Após isso, repetir a coleta explícita e investigar os recibos de protocolo sem reimportar o contrato.

A inspeção sanitizada das capturas anteriores confirmou quatro exemplos do Resumo com lista e total numérico, e quatro exemplos da Classificação com `listTwo` e sem total. Ambas as grades enviavam chaves de paginação. Esses metadados continuam sem comprovar completude para páginas repetidas. Sem nova leitura autenticada, tampouco esclarecem o tipo do campo do envelope rejeitado no posto.

### Checkpoint do posto Windows · 07/12/2026 · retomada e falhas de protocolo

A janela de 03/12 07h a 04/12 07h foi novamente solicitada pelo Monitoramento em 7cf99de após renovar a sessão. As três linhas chegaram ao A-MES. Nas Linhas 1 e 3, a Classificação repetiu uma página sem total. Na Linha 2, o Resumo retornou total numérico e omitiu o campo de lista. O diagnóstico daquela revisão não distingue total zero de total positivo no recibo. Nenhuma revisão integral foi gravada. A tentativa de abrir a tela nativa AWIP3028 encontrou a proteção de verificação da URL do controle assistido. A equivalência com as grades nativas segue pendente.

O checkout local tinha três arquivos pendentes da homologação da 3012 por período e de sua regressão. Foram revisados e copiados para um patch de recuperação local, sem retirar nenhum arquivo do workspace. As alterações do conector, fila e atualizador estão no histórico da branch. O serviço experimental foi reiniciado a partir do pacote instalado 7cf99de após conferir o artefato. A Central Python continuou rodando e o arquivo Firebase conservou a impressão digital anterior. Agenda e publicação A-MES seguem desativadas.

A revisão técnica inicial distinguiu o que o coletor Python lê do que o servidor efetivamente promete. O Python usa o total que o reader do ExtJS informa, percorre páginas quando necessário e consulta Agrupamento e Detalhe por modelo. Também compara o agrupamento com o detalhe; a contagem de unidades defeituosas do Resumo é outra grandeza. A próxima verificação precisa distinguir total nativo transmitido de total inferido pelo reader, e comparar conteúdo e filtros com a mesma linha e período. O contrato ativo não foi alterado. A homologação da 3012 e as consultas por SN devem continuar independentes da 3028 integral.

### Checkpoint do posto Windows · 07/12/2026 · comparação nativa e consultas independentes

A comparação nativa usou o mesmo período de 03/12 07h a 04/12 07h. Para a Linha 2, a tela 3028 ficou sem registros aparentes após View. Isso sustenta a hipótese de janela vazia, mas o recibo anterior da API não informa se o total era zero. Para a Linha 1, View preencheu Resumo e Classificação. Agrupamento e Detalhamento só apareceram após selecionar a linha de modelo do Resumo. O Detalhamento exibiu duas páginas; Classificação e Agrupamento não mostraram paginador próprio na interface. O coletor Python também consulta Agrupamento e Detalhamento por modelo. O cliente API manda modelo vazio para as duas grades no contrato atual. A comparação da mesma janela precisa considerar essa diferença de escopo.

As 24 capturas anteriores têm quatro respostas com lista sem total na Classificação, quatro no Agrupamento, quatro com lista e total no Resumo, seis com lista e total no Detalhamento e seis registros de outro serviço, um deles com status 0. Os cinco recibos nativos configuram o campo total também nos readers das duas grades que o omitem no HTTP. Nenhum desses metadados antigos traz cardinalidade ou comprova que o servidor ignora a paginação e retorna tudo.

A consulta real 3012 por SN e janela curta encontrou o reparo da amostra e a tabela exibiu um registro na base local, com coluna de comentário. Duas consultas por SN encerraram e retornaram passagens 3022 com horário. Em ambas, a 3074 e a 2114 ficaram parciais. Esse estado não comprova reuso no ciclo da falha, cobertura integral da 2114 ou autoria de reparo. A próxima revisão exibe os avisos por fonte no resultado de SN e executa as verificações 3012, 3074, 3022 e 2114 antes da coleta integral no painel de homologação.

O candidato 0.6.3 acrescenta categoria do total ao erro do envelope e medidas de paginação à captura nativa explícita. Uma lista ausente continua sendo rejeitada mesmo com total zero. A captura registra chaves de página, cardinalidades e igualdade de população dentro do mesmo escopo, sem exportar valores dos filtros ou registros. O contrato ativo, o catálogo e a revisão da chave não mudam. O próximo ciclo compila, instala e usa esse diagnóstico no posto antes de propor alteração contratual.

### Checkpoint do posto Windows · 07/12/2026 · seletor de turnos da 2114

A documentação privada confirma o seletor de turnos com `list` e sem `total`. A Central API exigia total para esse seletor antes de extrair os códigos. Isso explica como uma consulta por SN podia concluir a 3022 e nem chegar à 2114. O ensaio de laboratório reproduziu a rejeição pela regra anterior. O conector 0.6.4 usa os códigos observados e distingue o seletor contado, a página final vazia e cobertura sem prova. Uma página repetida ou uma falha no probe preserva os turnos observados, mas o resultado da 2114 continua parcial. O histórico de jobs já armazenado segue legível. A classificação de material e reuso não ganha cobertura por causa dessa mudança.

O candidato 0.6.3 passou 32 testes unitários, o ensaio Manifest V3 e as regressões de Monitoramento e das nove telas. O ZIP de 255 arquivos teve CRC e hashes verificados. A primeira chamada do atualizador expirou na consulta de identidade do processo pelo PowerShell, antes da confirmação e antes de trocar a instalação. É preciso confirmar a instalação no posto após a nova tentativa.

O diagnóstico da mesma consulta de identidade separou 30,0 s para obter o listener, 1,6 s para obter o processo e 0,5 s para confirmar que pertence ao usuário atual. A porta, o executável e o comando observados correspondem à Central experimental. O atualizador agora aguarda até 55 s pela verificação e explica um timeout do Windows. A identidade do processo, do proprietário e do pacote continua obrigatória. A instalação física ainda deve confirmar o comportamento do novo prazo.

### Checkpoint do posto Windows · 07/12/2026 · 0.6.4 instalado e 2114 em leitura real

A revisão 92fac0b passou 33 testes unitários e as regressões do Manifest V3, Monitoramento e nove telas com dados sintéticos. O ZIP de 255 arquivos passou no CRC e na verificação dos hashes, com SHA-256 `e75a7b70b8cbdf7f59b202a9ca2813ffe7a6c516f28562169321fec122e79a36`. O novo prazo do atualizador permitiu verificar a instalação anterior e concluir a troca no posto. O Edge carregou 0.6.4 com o mesmo ID. A tela exibiu temporariamente a mensagem de inicialização indisponível e depois abriu com a conta ativa. A inicialização limpa em Chromium com configuração fictícia chegou ao login sem erro de importação. O Monitoramento exibiu um aviso de conector indisponível mesmo antes de uma consulta real bem-sucedida; a disponibilidade na inicialização ainda merece conferir os prazos do probe da interface. O arquivo Firebase, a Central Python e as restrições de agenda e publicação foram reconfirmados.

A mesma amostra de SN que estava apenas parcial em 2114 agora trouxe sequências reais de falha. A 3074 apresentou vínculos observados e a 3022 confirmou passagens com horário. Os avisos passaram a informar que a lista de turnos não comprovou cobertura integral e que a consulta por SN atingiu o limite local de materiais. A prova por fonte é parcial onde a interface assim indica. A 3012 já gravou a amostra com janela explícita. Falta vincular um evento de reparo a autoria AT e verificar reuso no ciclo da falha.

No exame nativo da Linha 1, o campo de modelo da linha selecionada do Resumo abrangia mais de um modelo e a soma da quantidade no Agrupamento coincidiu com o total paginado do Detalhamento naquele recorte. Nos relatórios anteriores, 12 recortes renderizaram uma linha de Classificação e cinco dos nove relatórios de Agrupamento tinham mais linhas do que o tamanho nominal de página. Esses fatos apoiam investigar uma lista inteira, sem provar que qualquer consulta nessas grades retorna tudo. O próximo passo é capturar metadados da resposta nativa e repetir o mesmo recorte na API, preservando o contrato ativo e sem persistir dados incompletos. A ferramenta interrompeu a edição assistida do período personalizado e reiniciou sua sessão. Ainda não há um novo recibo integral 3028.

### Checkpoint do posto Windows · 07/12/2026 · envelope real da Linha 2 confirmado

O Monitoramento da revisão 92fac0b coletou explicitamente as três linhas no mesmo recorte personalizado de 03/12 07h a 04/12 07h, após aplicar a leitura passiva. Linhas 1 e 3 voltaram a receber Classificação com página repetida sem total. A Linha 2 recebeu envelope de negócio bem-sucedido com total exatamente zero e campo de lista ausente. Para o mesmo escopo, a tela nativa havia exibido as grades sem dados. A combinação comprova o caso observado de ausência legítima de registros e separa esse caso de uma lista omitida com total positivo, sem demonstrar que toda omissão futura tem a mesma causa. A revisão permaneceu pendente e nenhuma linha foi gravada pelo contrato ativo.

A captura nativa aprimorada permaneceu pendente porque o controle assistido não conseguiu ler o menu do Edge ao abrir a lista de extensões, mesmo após recuperar a janela. A próxima revisão do contrato deve considerar explicitamente o envelope vazio do Resumo, a evidência de resposta inteira da Classificação e a associação de Agrupamento e Detalhamento com a linha de Resumo e o escopo da consulta. A regra vigente continua mantendo os dados parciais fora dos indicadores.

O Monitoramento realmente conseguiu consultar o MES depois de mostrar o alerta genérico de conector indisponível. O diagnóstico da versão agora consulta o manifesto estático e informa separadamente a resposta do conector e a leitura da revisão local. O painel de homologação mantém mensagens específicas para o Resumo com total zero e campo de lista ausente e para a página repetida das grades sem total. Nenhuma permissão ou contrato muda com esta revisão.


### Retomada após limite de cota — 07/12/2026, 08h39

O último relato do Codex Local informa interrupção com 17 arquivos editados (+310/-66), incluindo regressões de navegador, captura e transporte de produção. A PR foi consultada pelo ChatGPT antes deste registro e apontava para b5a2d675; não há acesso direto ao diff do notebook neste acompanhamento. Não presumir que os 17 arquivos estejam todos pendentes ou publicados: conferir git status, diff e histórico local antes de sincronizar, preservar trabalho não commitado e concluir os testes. Última instalação documentada: 92fac0b, conector 0.6.4. Não repetir instalação inicial.

Prioridades: revisar o caso observado de sucesso de negócio com total zero e lista ausente, corroborado pela tela nativa vazia, sem aceitar omissão com total positivo; provar cardinalidade e escopo de Classificação/Agrupamento sem total e avaliar modelo selecionado no Resumo para Agrupamento/Detalhamento, reaproveitando o coletor Python. Qualquer mudança contratual deve ser revisada e assinada pelo mecanismo autorizado, preservando a chave confiável e sem publicar conteúdo privado. Não equiparar página repetida a prova de completude. Continuar as verificações independentes: 3022 e 3012 já possuem leitura física observada, 3012 gravou uma amostra; 3074 e 2114 retornaram dados reais com cobertura parcial, respectivamente limite de materiais e turnos sem completude comprovada. Não declarar reuso/AT ou equivalência completa. Atualizar a matriz de equivalência, que ainda não reflete todos os avanços físicos dos checkpoints. Se menu Extensões estiver aberto, operador pode fechá-lo; manter tela nativa disponível. Codex Local assume restante, respeitando proteção da ferramenta e restrições anteriores. Nenhuma primeira coleta integral 3028 comprovada.

### Checkpoint do posto Windows · 07/12/2026 · envelope vazio, escopo por modelo e consulta por blocos

Na retomada, o workspace tinha 18 arquivos modificados, com 376 adições e 69 remoções, incluindo o HANDOFF local. O diff original foi arquivado fora do repositório. O conteúdo local das demais alterações coincidia com a branch remota, que continha sete linhas adicionais no HANDOFF. O pacote b5a2d67 da execução anterior havia passado pelo Monitoramento, pelo ensaio Manifest V3 e pela verificação do ZIP. O serviço físico ainda estava em 92fac0b.

O leitor passou a reconhecer o Resumo legitimamente vazio nas condições observadas no posto: sucesso explícito, total inteiro zero, primeira página e nenhuma lista alternativa. Continua rejeitando omissão com total positivo. A 3028 usa o escopo de modelo selecionado pelo Resumo no Agrupamento e no Detalhamento. Preserva cada seleção de múltiplos modelos, elimina seleções redundantes, recusa sobreposição parcial e exige que o Detalhamento pertença ao modelo da requisição. Uma resposta repetida das grades sem total continua insuficiente sob o contrato ativo. Os bytes do contrato e as verificações de assinatura continuam intactos.

A investigação por SN percorre reversões 3074 e PCBAs vinculadas em blocos sequenciais, com checkpoint por consulta e progresso por bloco. A 2114 preserva códigos distintos observados em páginas adicionais. Só confirma a cobertura do seletor por total consistente ou página final vazia sem repetições. A matriz de equivalência agora registra as leituras físicas de 3012, 3022, 3074 e 2114, bem como as pendências de cobertura, AT e reuso. A validação do pacote e as leituras físicas da revisão 0.6.5 ainda estão em andamento.

### Checkpoint do posto Windows · 07/12/2026 · 0.6.5 instalado

A revisão 4199968 passou 34 testes unitários e os ensaios de Monitoramento, nove telas e Manifest V3. A regressão sintética de Monitoramento passou a simular a resposta por modelo usado na chamada. O ZIP de 255 arquivos foi verificado por CRC e hashes, com SHA-256 `f77de0fd332044275240ef119581d5ddc772551fd58085728b3f258fb72e5c0a`. O serviço do posto já informa 4199968 e o manifesto registrado contém o conector 0.6.5. A atualização preservou a pasta e a identidade do conector. A Central Python, a impressão digital do arquivo Firebase e a agenda e publicação desativadas foram reconfirmadas. O Edge abriu a rota de login do A-MES, então foi solicitada uma renovação da sessão para confirmar o carregamento da extensão e testar as consultas reais.

A próxima revisão também percorre os alvos de rastreabilidade por blocos sequenciais, com checkpoints por consulta, intervalo entre leituras novas e os filtros de falha e número de PCBAs escolhidos pelo operador. O histórico 3012 dentro da investigação divide o período pelos mesmos limites da tela de reparos e grava registros válidos por janela. Uma nova solicitação de SN no mesmo escopo pode retomar os checkpoints recentes de uma execução interrompida. Essas mudanças ainda aguardam compilação e validação no posto.

Os cinco recibos antigos da Central Python confirmam que uma seleção pode incluir vários modelos no mesmo campo e que o Detalhamento chegou a mais de uma página. Em períodos diferentes houve concordância e divergência entre Agrupamento e Detalhamento. Por isso, uma igualdade de contagem em um único recorte não basta para aprovar todas as grades. O código de verificação da instância experimental permanece vinculado ao pacote assinado ativo, e nenhum material de assinatura privado foi publicado.
