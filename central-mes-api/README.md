# Central de Trabalho · API

Versão alternativa da Central para consultar o A-MES pela sessão do navegador do posto. A interface é uma área de trabalho local no Edge ou Chrome. A série 0.1 migra os fluxos de consulta abaixo. Os relatórios, tarefas e demais módulos da Central original continuam disponíveis no aplicativo original.

## Instalação no posto

1. Baixe o [pacote Central-MES-API.zip](./Central-MES-API.zip) pelo botão **Download raw file** e extraia em uma pasta fixa.
2. Abra `edge://extensions` ou `chrome://extensions`. Ative **Modo de desenvolvedor**, use **Carregar sem compactação** e selecione a pasta extraída que contém `manifest.json`. A instalação precisa ser permitida pela política do navegador.
3. No menu **Extensões**, abra **Central de Trabalho · API**. Em **Conexão com o A-MES**, selecione o arquivo `api-catalog.json` do repositório privado compartilhado com a equipe e clique em **Conectar**. Autorize o acesso ao endereço exibido.
4. Use **Abrir A-MES** e entre com sua conta na mesma janela. Se o MES já estava aberto quando autorizou a conexão, recarregue a aba uma vez. Retorne à Central API pelo menu **Extensões** ou pela aba já aberta.

O catálogo informa o endereço e os caminhos utilizados. A extensão guarda a configuração no perfil do navegador e consulta o MES na aba autenticada. Os registros ficam na memória da página da Central API.

## Consultas

| Fluxo | Comportamento |
| --- | --- |
| Monitoramento 3028 | Resumo de produção, defeitos e FPY por linha e período. Consulta ao abrir e renova a cada minuto enquanto o painel está visível. |
| Processo 3022 | Passagens por SN do celular, com operação, estação e horário. |
| Debug 2114 | Carrega os turnos do MES e consulta as falhas pelo SN e turno selecionados. A resposta de debug identifica a sequência de ocorrência. |
| Materiais 3074 | Lista os materiais do celular e permite seguir o histórico da peça. A consulta reversa exige conferência do SN e do código do material. |

O escopo de produção cobre o resumo da 3028. Os demais detalhes da 3028, a 3012, as consultas por arquivo e as rotas catalogadas sem contrato confirmado permanecem pendentes.

## Build e testes

Use Node.js 22 ou posterior. Na pasta deste projeto, execute `node --test test/*.mjs` e `node build.mjs`. O build cria a pasta `dist` no formato de extensão. Os testes usam dados simulados. A resposta real por linha da 3028 e o uso com a sessão autenticada precisam ser conferidos no posto.

A versão oficial da Central usada como referência é `ames-v0.5.39-multipc-20261022`. A janela operacional padrão começa às 07h no fuso de São Paulo.
