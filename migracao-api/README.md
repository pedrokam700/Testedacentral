# Central de Trabalho API · migração integral

A edição API aplica uma sobreposição pequena sobre o código completo da Central. A prova de conceito 0.1.0 em `central-mes-api/` fornece o cliente HTTP e continua como registro do experimento.

- [Decisão arquitetural A](ADR-001.md)
- [Handoff e verificação de paridade](https://github.com/pedrokam700/Testedacentral/blob/api/migracao-integral/migracao-api/HANDOFF.md)

## Ambiente de laboratório

Com Git, tar e Node.js 24, execute `node build.mjs` e, depois, `node serve.mjs` nesta pasta. A compilação usa o SHA fixado em `BASE.json`. É possível passar o caminho de um clone que já contém esse SHA como primeiro argumento do build. Abra `http://127.0.0.1:8876/Central-de-Controle-/`.

A autenticação usa um projeto Firebase de teste. Abra `/configurar/` no serviço local para cadastrar a configuração Web e gerar as regras específicas para o UID do primeiro administrador. O app rejeita o projeto e a chave web da edição operacional. O Console A-MES usa um transporte local com publicação de dados MES desabilitada no Firebase.

A verificação parcial da 3028 usa a pasta `dist/conector-api` como extensão de desenvolvimento em perfil separado. No menu da extensão, importe o catálogo da revisão `f846e63482fff8ccbfb7c90dbe44074de56ab125` que a equipe compartilhou em privado. A extensão pede acesso somente ao endereço indicado pelo catálogo conferido. Após autorização, recarregue a aba autenticada do MES. Na mesma janela, use **Console MES → Monitoramento → Verificar API 3028**. Use somente em ambiente de ensaio ou quando o piloto de leitura no MES estiver autorizado.

Os diagnósticos da extensão registram a configuração nativa da 3028 e da 3012. Depois da revisão, use **Importar contratos** para aplicar um pacote assinado diretamente no posto. Leia o [guia da equipe revisora](CONTRATOS.md).

## Testes

- `node --test test/*.test.mjs` verifica as quatro grades e a comparação de populações.
- Com Playwright instalado e o servidor em execução, `node test/native-console.browser.mjs` verifica as nove telas, o armazenamento persistente e a verificação 3028 simulada. O teste usa uma sessão sintética e inicia sem configuração Firebase.
- `node compare.mjs python.local.json api.local.json mes.local.json` compara exportações normalizadas para o mesmo escopo. Cada arquivo deve conter `source`, `scope` com `line`, `start`, `end` e `observation`, e `records` com as seções comparáveis. Use a mesma observação somente após comprovação de que as leituras referem-se à mesma geração. A saída contém contagens, sem valores dos registros.

## Pacote portátil Windows

Use `02_ABRIR_CONFIGURACAO_API.cmd` na primeira vez e `01_ABRIR_CENTRAL_API.cmd` no dia a dia. O runtime acompanha o pacote. A instalação guarda a configuração e o perfil Edge em `%LOCALAPPDATA%\Central-Trabalho-API`. A coleta em segundo plano é opcional, roda sob a conta conectada do Windows e usa as sessões existentes no perfil dedicado. Veja [instalação, homologação e atualização](HOMOLOGACAO.md) e a [matriz de equivalência](EQUIVALENCIA.md).

Para atualizar uma instalação existente e verificar a operação, siga a seção **Atualização operacional** em [HOMOLOGACAO.md](./HOMOLOGACAO.md).

O Monitoramento também verifica a rota Windows em modo somente leitura. Em caso de configuração de rede necessária em um posto novo, consulte a seção **Rede Windows da edição API** do [guia do posto](HOMOLOGACAO.md).
