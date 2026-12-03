# Primeira instalação e homologação no posto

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
2. Em **3012**, consulte um SN autorizado com reparo conhecido usando uma janela curta. Aguarde o resultado e use **Salvar diagnóstico 3012** no conector. Envie ambos os arquivos juntos pelo canal privado da equipe responsável. Eles registram rotas e nomes de campos, sem cookies, senhas ou valores de registros.
3. A equipe confronta os diagnósticos com o catálogo e o tráfego de leitura. Se faltarem nomes ou tipos, use a aba **Rede → Fetch/XHR** nesta mesma sessão para conferir apenas método, codificação, nomes dos campos e chaves da resposta. O diagnóstico de proxy identifica como a tela foi configurada. A captura da consulta confirma o comportamento do servidor. Os passos da equipe estão em [Contratos do MES](CONTRATOS.md).

## Importe e compare

1. Receba o JSON assinado da equipe e confirme a impressão digital da chave por um canal separado na primeira importação. No conector, selecione **Pacote assinado** e clique em **Importar contratos**. A próxima revisão pode ser importada no mesmo posto. O guia de assinatura traz como desativar uma aprovação.
2. Na Central API, rode **Verificar API 3028** e faça uma coleta integral da mesma linha e janela. Compare as quatro grades e os totais com a tela nativa e a Central Python. Repita para as três linhas e inclua uma janela com mais de um produto. Use **Consulta por SN** com o SN já conferido e compare 3074/2114/3022 e a consulta 3012 com a tela fonte. Para histórico em lote, configure a data inicial 3012 e escolha **Horários antigos** em Rastreabilidade depois de executar Reuso.
3. Após validar a 3028 do posto, ative **Monitoramento** dentro da Central. Em **02_ABRIR_CONFIGURACAO_API.cmd**, escolha **Ativar coleta em segundo plano**. Feche as janelas da edição API e aguarde o próximo disparo do Windows, previsto a cada cinco minutos. O Windows reabre o perfil API minimizado com o coletor. Confira o job e a revisão salva na Central API. O Windows precisa estar ligado com o usuário da tarefa conectado. Login expirado exige entrar novamente no perfil API. O monitor e a agenda podem ser desativados separadamente.

## Atualize preservando a base API

Desative a agenda anterior e feche somente o serviço e o Edge dedicados à Central API. Extraia a versão nova em outra pasta e inicie pelo novo `01_ABRIR_CENTRAL_API.cmd`. Atualize a extensão. Se o Edge instalar a extensão com uma identidade diferente, reimporte o catálogo e o pacote assinado e salve os diagnósticos novamente. Depois, reative a agenda para apontar à versão nova. A Central reutiliza a configuração e o IndexedDB do perfil API.
