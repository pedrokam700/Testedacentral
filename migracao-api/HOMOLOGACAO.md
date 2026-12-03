# Homologação consolidada no posto

## Preparar uma vez

1. Extraia o pacote em pasta própria. Abra **02_ABRIR_CONFIGURACAO_API.cmd** e coloque o `firebase.local.json` experimental nessa pasta, usando `firebase.exemplo.json` como modelo. Use projeto e conta de teste.
2. Abra **01_ABRIR_CENTRAL_API.cmd**. Mantenha essa janela aberta. O lançador usa o perfil Edge dedicado e a porta 8876.
3. No Edge dedicado, em `edge://extensions`, carregue `dist/conector-api` como extensão sem compactação se o navegador permitir. No botão da extensão, importe o catálogo privado revisado da equipe e autorize o endereço. Abra uma única aba do MES nessa janela e faça login.

## Fazer um único piloto

1. Confirme que a Central Python continua acessível na sessão e pasta atuais. Abra as duas Centrais simultaneamente e confirme que o Edge dedicado mantém uma sessão autorizada do MES.
2. Abra a 3028 nativa. Na extensão, salve a configuração das quatro grades. Na Central API, em **Monitoramento**, faça **Verificar API 3028** para uma linha. Preserve o recibo no posto.
3. Faça uma consulta por SN já autorizada e um Histórico de componente. Confira vínculos por SN e código, sequências 2114, relógios 3022 e operadores comparando com a interface nativa. Consulte o histórico local depois de fechar e reabrir a Central API. Valide o backup criptografado em perfil API de teste.
4. Guarde no canal privado o método, os nomes de campos, a paginação e a estrutura das respostas de classificação, agrupamento e detalhe 3028, além da consulta exata por SN e período na 3012. Evite enviar credenciais, cookies e dados de produção.
5. Com o perfil privado de quatro grades revisado, use uma janela encerrada das três linhas, com pelo menos dois produtos. Compare Python, API e MES com a ferramenta de comparação. Confira conflitos, registros duplicados, diferenças de FPY, retificação e uma interrupção retomada. Registre a evidência de leitura antes de habilitar monitoramento automático no posto.
6. Com o perfil privado da 3012 revisado, defina a data inicial de histórico e rode **Histórico 3012** na mesma revisão já rastreada. Compare os registros atuais e anteriores com a tela nativa. Confira os limites do período, o autor e o comentário publicados na 3012 e a distinção entre o autor do reparo e o operador da 3022.

## Atualização

Pare somente a Central API. Extraia o novo ZIP em outra pasta e inicie o novo pacote. Mantenha o perfil **Central-Trabalho-API** para reutilizar a configuração e o IndexedDB. Atualize o conector da própria edição API para a pasta do pacote novo. Guarde um backup criptografado antes de atualizar. O pacote experimental não executa o atualizador da Central Python.
