# Primeira instalação e homologação no posto

O posto já confirmou o primeiro login, a interface e uma leitura autenticada do resumo 3028. Para esse posto, siga **Atualize preservando a base API** e depois **Capture em uma sessão do MES**.

## Faça uma vez

1. Extraia o ZIP em pasta própria e execute **02_ABRIR_CONFIGURACAO_API.cmd**. O assistente abre no Edge dedicado. Enquanto estiver usando a Central API, mantenha aberta a janela de serviço do pacote ou habilite a agenda depois do piloto.
2. No Firebase Console, crie um projeto exclusivo para o piloto e registre um aplicativo Web. Em **Authentication**, habilite **E-mail/senha**, adicione uma conta de teste e copie o UID. Crie o **Firestore** no modo Produção. Cole no assistente o trecho de configuração Web, o e-mail e o UID. Clique em **Salvar e gerar regras**, copie as regras e publique na aba **Regras** do Firestore do projeto de teste. Abra a Central pelo link do assistente e entre com essa conta. O aplicativo cria o perfil administrativo do UID autorizado no primeiro login.
3. No mesmo Edge, abra `edge://extensions`. Carregue `dist/conector-api` como extensão sem compactação. Na extensão, importe o `api-catalog.json` privado da revisão fixada, autorize o endereço e entre no A-MES. Mantenha uma aba do MES na janela da Central API. A extensão pode ser fixada na barra do Edge para acesso rápido.

O assistente aceita a configuração Web padrão do Firebase. A senha é usada no Firebase e na tela de login da Central API. Nenhuma chave administrativa é necessária. O posto grava a configuração em `%LOCALAPPDATA%\Central-Trabalho-API\firebase.local.json` e rejeita a configuração da instalação operacional.

### Projeto CentralAPI já criado

Abra o assistente, use a configuração Web e o UID da conta administrativa que você já criou e clique em **Salvar e gerar regras**. Publique a versão gerada no Firestore do mesmo projeto e reabra a Central API. Se já houve um primeiro login no piloto, a Central cria a entrada da equipe a partir do perfil existente. As regras de laboratório foram verificadas em emulador. Confira o primeiro login e a desativação de uma conta de teste no seu projeto antes de liberar o acesso à equipe.

Para autorizar outra pessoa, crie a conta dela em **Authentication → Usuários** no mesmo projeto. Em **Perfil → Gestão de Usuários**, informe nome, e-mail e UID e clique em **Autorizar colaborador**. O colaborador entra normalmente com a conta Firebase dele. Promoção, desativação e reativação ficam na mesma tela. O e-mail privado não faz parte da lista de nomes da equipe e as conversas pessoais da CORA ficam vinculadas ao UID.

## Capture em uma sessão do MES

1. Em **3028**, escolha uma linha e uma janela encerrada que já tenha dados. Clique em **View**. Aguarde e, se for necessário na tela nativa para carregar o agrupamento ou detalhe, selecione o registro de resumo. Use **Salvar diagnóstico 3028** no conector quando as quatro grades tiverem sido exibidas.
2. Clique em **Registrar metadados HTTP por 3 minutos** no conector. Repita a consulta 3028, selecione o resumo e avance uma página do detalhe. Em **3012**, consulte o SN autorizado com reparo conhecido usando uma janela curta e aguarde o resultado.
3. Na mesma aba do MES, use **Salvar diagnóstico 3012** e **Salvar metadados HTTP**. Envie os três arquivos juntos no canal privado da equipe. O coletor de metadados observa as requisições nativas e registra nomes e tipos. Ele preserva a sessão e deixa de observar ao salvar ou após três minutos. [Contratos do MES](CONTRATOS.md)
4. Se o coletor HTTP não vir as requisições nativas desta versão do navegador, confira **Rede → Fetch/XHR** uma única vez. Os pontos ainda sem confirmação são codificação e filtros de classificação, agrupamento e detalhe, se a classificação e o agrupamento sem total são respostas completas, e o tipo de conteúdo da requisição 3012. Guarde os metadados no canal privado.

## Importe e compare

1. Receba o JSON assinado da equipe e confirme a impressão digital da chave por um canal separado na primeira importação. No conector, selecione **Pacote assinado** e clique em **Importar contratos**. A próxima revisão pode ser importada no mesmo posto. O guia de assinatura traz como desativar uma aprovação.
2. Na Central API, rode **Verificar API 3028** e faça uma coleta integral da mesma linha e janela. Compare as quatro grades e os totais com a tela nativa e a Central Python. Repita para as três linhas e inclua uma janela com mais de um produto. Use **Consulta por SN** com o SN já conferido e compare 3074/2114/3022 e a consulta 3012 com a tela fonte. Para histórico em lote, configure a data inicial 3012 e escolha **Horários antigos** em Rastreabilidade depois de executar Reuso.
3. Após validar a 3028 do posto, ative **Monitoramento** dentro da Central. Em **02_ABRIR_CONFIGURACAO_API.cmd**, escolha **Ativar coleta em segundo plano**. Feche as janelas da edição API e aguarde o próximo disparo do Windows, previsto a cada cinco minutos. O Windows reabre o perfil API minimizado com o coletor. Confira o job e a revisão salva na Central API. O Windows precisa estar ligado com o usuário da tarefa conectado. Login expirado exige entrar novamente no perfil API. O monitor e a agenda podem ser desativados separadamente.

## Atualize preservando a base API

1. Deixe o serviço API anterior aberto e conclua a coleta em andamento. Extraia o ZIP novo em outra pasta e rode **03_ATUALIZAR_CENTRAL_API.cmd**. Confira as duas revisões e digite **ATUALIZAR**.
2. O atualizador confere a porta, o usuário, o comando, o executável e o diretório. Ele encerra o serviço reconhecido e redireciona a agenda se ela já estiver habilitada. A configuração Firebase e o perfil dedicado permanecem no mesmo local. A porta 8876 e o painel Monitoramento mostram a revisão em execução.
3. Em `edge://extensions`, clique em **Recarregar** na extensão existente e recarregue as abas da Central e do MES. O atualizador troca os arquivos na pasta anterior conhecida do conector, preservando a identidade da extensão, o catálogo e os contratos. Se a extensão foi carregada de outro diretório, confira o caminho mostrado no Edge e atualize os arquivos nesse diretório antes de recarregar.

Se o atualizador recusar a identidade, a Central deixa o processo da porta ativo. Use o console da instalação API anterior para encerrá-la apenas quando a identificar com certeza. A edição Python usa sua instalação habitual.
