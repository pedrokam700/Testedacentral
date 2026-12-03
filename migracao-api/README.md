# Central de Trabalho API · migração integral

A edição API aplica uma sobreposição pequena sobre o código completo da Central. A prova de conceito 0.1.0 em `central-mes-api/` fornece o cliente HTTP e continua como registro do experimento.

- [Decisão arquitetural A](ADR-001.md)
- [Handoff e verificação de paridade](HANDOFF.md)

## Ambiente de laboratório

Com Git, tar e Node.js 24, execute `node build.mjs` e, depois, `node serve.mjs` nesta pasta. A compilação usa o SHA fixado em `BASE.json`. É possível passar o caminho de um clone que já contém esse SHA como primeiro argumento do build. Abra `http://127.0.0.1:8876/Central-de-Controle-/`.

A autenticação exige um projeto Firebase de teste com Email/Senha, regras e usuários de laboratório compatíveis com a Central. Crie `firebase.local.json` nesta pasta com a configuração web do projeto de teste em `firebase` e o e-mail administrativo de teste em `adminEmail`. O app rejeita o projeto e a chave web da edição operacional. Use contas de teste. O Console A-MES usa um transporte local sem publicação.

A verificação parcial da 3028 usa a pasta `dist/conector-api` como extensão de desenvolvimento em perfil separado. No menu da extensão, importe o catálogo da revisão `f846e63482fff8ccbfb7c90dbe44074de56ab125` que a equipe compartilhou em privado. A extensão pede acesso somente ao endereço indicado pelo catálogo conferido. Após autorização, recarregue a aba autenticada do MES. Na mesma janela, use **Console MES → Monitoramento → Verificar API 3028**. Use somente em ambiente de ensaio ou quando o piloto de leitura no MES estiver autorizado.

Com a tela nativa **3028** aberta, o botão **Salvar configuração das grades 3028** no conector registra os metadados locais dos quatro leitores. O arquivo contém nomes de parâmetros e caminhos, sem cookies, valores de filtros ou registros de produção. Trate-o como informação privada. A leitura dessa configuração não inicia consultas. A coleta integral permanece em laboratório até os contratos HTTP das quatro grades serem confirmados.

## Testes

- `node --test test/*.test.mjs` verifica as quatro grades e a comparação de populações.
- Com Playwright instalado e o servidor em execução, `node test/native-console.browser.mjs` verifica as nove telas, o armazenamento persistente e a verificação 3028 simulada. O teste usa uma sessão sintética e inicia sem configuração Firebase.
- `node compare.mjs python.local.json api.local.json mes.local.json` compara exportações normalizadas para o mesmo escopo. Cada arquivo deve conter `source`, `scope` com `line`, `start`, `end` e `observation`, e `records` com as seções comparáveis. Use a mesma observação somente após comprovação de que as leituras referem-se à mesma geração. A saída contém contagens, sem valores dos registros.

## Pacote portátil Windows

Use `01_ABRIR_CENTRAL_API.cmd` no ZIP de laboratório. O runtime acompanha o pacote. No Windows, `firebase.local.json` fica em `%LOCALAPPDATA%\Central-Trabalho-API`. O perfil Edge dedicado mantém o armazenamento da edição API entre versões. Veja [homologação e atualização](HOMOLOGACAO.md) e a [matriz de equivalência](EQUIVALENCIA.md).

O build público não inclui contratos privados. Um build interno de bancada pode incluir um perfil 3028 conferido em `3028.local.json` com `schema` e `routes` para as quatro grades, usando `node build.mjs /caminho/do/clone --private-3028`. O perfil exige aprovação explícita por grade. A ferramenta de pacote público recusa esse build. Metadados observados no navegador não equivalem a contrato confirmado.


O leitor interno da 3012 aceita `--private-3012` após revisão do contrato. O arquivo local fixa método, codificação, nomes de campos de SN e período, raiz, total e campos de paginação. O caminho é obtido do catálogo privado fixado. O pacote público recusa builds com esse contrato. Operadores da 3022 e autores da 3012 permanecem com suas funções e proveniências separadas.
