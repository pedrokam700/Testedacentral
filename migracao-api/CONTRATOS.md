# Revisar e distribuir contratos de leitura do MES

A equipe responsável pela integração revisa as evidências da consulta nativa. O conector usa a revisão privada `f846e63482fff8ccbfb7c90dbe44074de56ab125` de MES-MULTIOPPO e exige a impressão digital do catálogo registrada em `bridge/contracts.mjs`. Revisão de contrato e versão da Central seguem ciclos separados.

## Evidência necessária

- **3028**. Um diagnóstico das quatro grades e uma consulta de leitura por grade. Confira método, codificação, filtros semânticos, parâmetros `page/start/limit`, envelope e prova de linha em resumo e detalhe. Reconfirme agrupamento e detalhe com a resposta da mesma linha e janela. Uma grade que não apresente dados suficientes deve permanecer pendente.
- **3012**. As evidências relatam relógio compacto e POST JSON. Confira os arquivos privados, a paginação e os campos de autoria, comentário e horários antes de assinar. A URL vem do catálogo. Um registro sem relógio de falha fica ligado ao escopo consultado e pode ser exibido como candidato por SN.
- Guarde metadados no canal privado. Os diagnósticos do conector têm nomes e tipos, sem valores. Se o proxy não expuser a configuração necessária, capture os mesmos metadados manualmente na aba Rede. Preserve a evidência nativa de linha, método e paginação antes de assinar.

## Conteúdo do JSON revisado

`format` tem valor `central-api-contracts-v1`. `catalogDigest` é o digest fixado no conector. `revision` é um inteiro crescente por posto e equipe. Uma instalação aceita `production`, `repairs` ou ambos. Uma revisão substitui o pacote ativo completo. Inclua novamente os contratos ainda válidos ao adicionar a segunda consulta.

`production` contém `summary`, `classification`, `grouped` e `detail`. Cada grade tem `path`, `method`, `encoding`, `root`, `total`, `pageParam`, `startParam`, `limitParam`, `limit` e `lineField`. O caminho deve ser o da grade nativa na origem da sessão. Resumo e classificação também são vinculados ao catálogo fixado. Os nomes e a codificação precisam coincidir com as evidências. `lineField` só recebe um campo de linha observado, `lineId` ou `lineIdNew`. Para grades que não o informam, use `null`. O coletor rejeita resumo ou detalhe com registros sem prova da linha solicitada.

Somente classificação e agrupamento aceitam `pagination: "single"` e `total: null`. A equipe só assina essa opção após confirmar que a resposta inclui a população inteira sem paginação. A ausência de total merece revisão e por si só mantém a grade pendente.

Para qualquer uma dessas duas grades, uma revisão assinada em modo `single` com recibo da configuração nativa pode declarar `emptyEnvelope: "omitted-list-v1"`. Use esse campo somente após observar a omissão da lista na própria grade, em uma consulta nativa que confirma o escopo vazio. O leitor exige primeira página, `statusvalue` igual à string `"0"` e um envelope que contenha somente campos de estado de negócio. Outra lista, um total, uma lista nula ou um campo desconhecido impedirão esse tratamento. O formato auditado anterior `native-http-v1` conserva seu conteúdo e digest originais.

`repairs` contém `method`, `encoding`, `root`, `total`, `pageParam`, `startParam`, `limitParam`, `limit` e `fields`. `fields` mapeia `sn`, `start_at` e `end_at`. Reenvie `line`, `model`, `defect_code`, `repair_code` e `defect_type` somente quando seus nomes e semântica estiverem revisados. As codificações aceitas nos dois contratos são `query` para GET e `json` ou `form` para POST. O pacote contém apenas metadados, sem valores ou credenciais.

Para o protocolo compacto observado da 3012, use `wire: "compact-factory-v1"` apenas com POST JSON revisado. O leitor converte os limites para o horário da fábrica e aplica os dois parâmetros fixos observados. Os nomes dos filtros vêm dos metadados privados revisados, sem incorporar os valores das consultas.

## Assinatura

Na máquina da equipe responsável, fora do diretório Git, crie uma chave de revisão com Node.js 24. Envie a impressão digital por um canal distinto do pacote. Preserve a chave privada no armazenamento da equipe. Os caminhos abaixo são exemplos locais de arquivos.

```text
node sign-contracts.mjs init chave-privada.json
node sign-contracts.mjs sign chave-privada.json contrato-revisado.json contratos-assinados.json
```

Ao atualizar um posto, passe a impressão digital já aprovada como último argumento de `sign`. O assinador confere essa identidade e verifica a assinatura com a chave pública antes de entregar o arquivo.

Envie apenas `contratos-assinados.json` ao posto. O conector confere assinatura, versão, catálogo, diagnóstico da tela e campos aceitos. **Desativar contratos** revoga a aprovação local imediatamente. A reinstalação exige uma revisão maior assinada pela mesma chave. Para trocar a chave por decisão da equipe, remova e instale novamente a extensão no perfil dedicado e confirme a nova impressão digital.

### Entrega junto da atualização Windows

A equipe pode passar um JSON privado como terceiro argumento do empacotador, depois do runtime e do caminho do ZIP. O JSON contém `bundle`, com o contrato assinado, e opcionalmente `native3028` e `native3012`, com os recibos sanitizados. Use apenas no ZIP privado. O HTTP local não serve a pasta da extensão.

No perfil já aprovado, o conector verifica a assinatura com a chave existente, confere o catálogo e os recibos e só aplica uma revisão crescente. A entrega automática conserva as rotas, filtros, limites e consultas já autorizados. Pode atualizar o modo de paginação e o envelope aprovados em cada grade. Uma rejeição mantém o contrato anterior ativo. A entrega comum respeita a desativação local e não estabelece uma chave nova. A primeira aprovação continua sob responsabilidade administrativa. [Custódia e recuperação](ADR-002.md)

## Revisão com as capturas HTTP

A equipe lê os metadados privados de todas as páginas e ignora status 0 como prova de formato ou completude. Cruzar o método, Content-Type, tipos do corpo e o envelope com os recibos nativos. O leitor JSON 3028 gera `_dc` na URL. Os campos opcionais de ocorrência e reparo continuam opcionais na importação. Os limites da produção, das falhas, das PCBAs e do detalhamento permanecem independentes.

Para aprovar `periodOnly: true` na 3012, confirme a consulta compacta JSON sem o filtro de SN e o campo de horário do defeito. A Central divide até 31 dias em blocos de, no máximo, sete dias. Fora do modo por SN, cada registro precisa trazer SN e relógio de defeito que comprovem a janela. O SN exato permite manter registros legítimos sem esse relógio como candidatos. O conector repete uma vez uma resposta de transporte ausente ou temporariamente indisponível. Uma segunda falha deixa a janela pendente para retomada.

Em 3028, o resumo e o detalhamento precisam de totais e releitura. Classificação e agrupamento podem usar uma única resposta apenas se o revisor tiver comprovação independente de que a leitura cobre a população inteira. Rever a presença dos filtros de linha e da janela nas requisições e a evidência de que os agregados correspondem à mesma consulta. A verificação local acusa a falta de contrato e continua pelas fontes já autorizadas.

## Contrato privado revisado

A revisão privada pode ser instalada no perfil existente em uma importação. O conector confere a assinatura e as impressões digitais do catálogo e dos protocolos revisados. Isso permite reutilizar os recibos da equipe sem reabrir as grades no posto para gerar novas cópias. Os parâmetros e caminhos internos ficam no arquivo privado separado.

A configuração revisada da 3028 usa prova por página vazia em classificação e agrupamento. O leitor exige páginas coerentes e confirma a sequência novamente em ordem inversa. Quando o servidor repetir a primeira página ou o contrato não puder demonstrar o fim, a coleta completa é recusada. A equipe só deve habilitar leitura de resposta única se comprovar que aquele modo entrega integralmente as grades nativas.

O painel de homologação tenta aperfeiçoar o diagnóstico das duas grades no mesmo ensaio. Após obter um Resumo contado e validar a linha, consulta Classificação e cada seleção de modelo do Agrupamento, mesmo se outra grade falhar. O painel mantém a coleta integral pendente se alguma grade falhar. O Monitoramento continua gravando somente revisões com as quatro grades comprovadas.

O recibo de captura nativa registra parâmetros de página, categoria do total, contagem de linhas por lista e se duas respostas comparáveis trouxeram a mesma população. A comparação exige os mesmos filtros na requisição e preserva a multiplicidade das linhas. A ausência dessa indicação pode significar que a captura excedeu o limite de comparação. O recibo não inclui os registros ou os valores dos filtros. Compare também o modo como a grade resolve o modelo a partir do Resumo. Uma resposta idêntica sob dois parâmetros de página indica repetição nesse escopo e precisa de outra evidência para afirmar completude.

No Resumo contado, o caso em que o A-MES omite o campo da lista foi observado com sucesso de negócio explícito e total numérico zero, corroborado no mesmo recorte pela grade nativa vazia. O leitor reconhece esse caso na primeira página quando o envelope não contém outra lista conhecida. Total positivo, retorno sem status de sucesso confirmado e omissão em páginas posteriores continuam inválidos. A aceitação do envelope do Resumo é apenas uma etapa da validação das quatro grades.

Como na tela nativa, o coletor aplica o campo de modelo do Resumo ao Agrupamento e ao Detalhamento. Uma seleção nativa com vários modelos permanece inteira. Seleções equivalentes ou incluídas em uma seleção maior são consultadas uma vez. Se seleções parcialmente sobrepostas não puderem ser separadas, o coletor devolve a falha de escopo. O Detalhamento precisa comprovar o modelo de cada ocorrência. Os filtros de linha e janela continuam obrigatórios.
