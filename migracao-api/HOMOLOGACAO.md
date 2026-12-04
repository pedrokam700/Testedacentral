# Atualização, instalação e homologação no posto

## Atualização operacional com o conector 0.6.0

1. Extraia o ZIP da Central em uma nova pasta. Se houver coleta ativa, aguarde o término. Execute `03_ATUALIZAR_CENTRAL_API.cmd` e confirme `ATUALIZAR` quando solicitado.
2. No Monitoramento, confira a revisão e a versão do conector carregado. Se a Central solicitar, abra `edge://extensions` no perfil da Central API, use **Recarregar** na extensão instalada e atualize as abas da Central e do A-MES.
3. No conector, importe o **contrato assinado** recebido separadamente. Na primeira importação, confira a impressão digital com a equipe. Na Central, escolha a linha e o período e use **Atualizar esta linha**. Para verificar as fontes em conjunto, use **Homologar Central API**. Um SN conhecido da janela permite verificar também 3012, 3074, 3022 e 2114. Envie o diagnóstico único somente quando precisar registrar as pendências da execução.

O atualizador lê os registros da extensão no perfil dedicado, confere os arquivos do pacote e atualiza o diretório que o Edge registrou. O estado do catálogo, das permissões e dos contratos continua no perfil. O painel confirma a versão informada pela extensão após o Edge carregá-la.

A homologação verifica o acesso ao Firebase de teste, a base local e as consultas autorizadas. Ela pode aproveitar as configurações de grade já mantidas pelo conector ou reconhecê-las quando disponíveis na aba A-MES. Se houver uma coleta integral no período, verifica também a projeção das telas. A comparação dos registros com as grades nativas e a coleta desassistida permanecem etapas físicas distintas. A agenda só é habilitada pelo operador.

A conta, o catálogo e os contratos já instalados permanecem disponíveis no mesmo perfil. Use a importação assinada caso o painel indique um contrato pendente. Após a importação, **Atualizar esta linha** e os demais botões de coleta continuam sendo os fluxos operacionais.

## Faça uma vez

1. Extraia o ZIP em pasta própria e execute **02_ABRIR_CONFIGURACAO_API.cmd**. O assistente abre no Edge dedicado. Enquanto estiver usando a Central API, mantenha aberta a janela de serviço do pacote ou habilite a agenda depois do piloto.
2. No Firebase Console, crie um projeto exclusivo para o piloto e registre um aplicativo Web. Em **Authentication**, habilite **E-mail/senha**, adicione uma conta de teste e copie o UID. Crie o **Firestore** no modo Produção. Cole no assistente o trecho de configuração Web, o e-mail e o UID. Clique em **Salvar e gerar regras**, copie as regras e publique na aba **Regras** do Firestore do projeto de teste. Abra a Central pelo link do assistente e entre com essa conta. O aplicativo cria o perfil administrativo do UID autorizado no primeiro login.
3. No mesmo Edge, abra `edge://extensions`. Carregue `dist/conector-api` como extensão sem compactação. Na extensão, importe o `api-catalog.json` privado da revisão fixada, autorize o endereço e entre no A-MES. Mantenha uma aba do MES na janela da Central API. A extensão pode ser fixada na barra do Edge para acesso rápido.

O assistente aceita a configuração Web padrão do Firebase. A senha é usada no Firebase e na tela de login da Central API. Nenhuma chave administrativa é necessária. O posto grava a configuração em `%LOCALAPPDATA%\Central-Trabalho-API\firebase.local.json` e rejeita a configuração da instalação operacional.

### Colaboradores no projeto de teste

O posto já confirmou a configuração e o primeiro login. A atualização 0.6.0 utiliza as regras atuais do projeto de teste. Confira o primeiro login e a desativação de uma conta de teste antes de ampliar a equipe.

Para autorizar outra pessoa, crie a conta dela em **Authentication → Usuários** no mesmo projeto. Em **Perfil → Gestão de Usuários**, informe nome, e-mail e UID e clique em **Autorizar colaborador**. O colaborador entra normalmente com a conta Firebase dele. Promoção, desativação e reativação ficam na mesma tela. O e-mail privado não faz parte da lista de nomes da equipe e as conversas pessoais da CORA ficam vinculadas ao UID.

## Comparação física pendente

- A revisão privada usa as capturas já entregues. Importe o JSON assinado na extensão. Confirme a impressão digital por um canal independente na primeira importação. [Contratos do MES](CONTRATOS.md)
- Após instalar o contrato, use **Atualizar esta linha** uma vez na janela aprovada. Compare com as quatro grades nativas da mesma linha e período. Confirme quantidade, produtos, ocorrências e paginação separadamente. Confira as três linhas e inclua uma janela com mais de um produto. Um diagnóstico pendente identifica exatamente a fonte a conferir.
- Para testar a execução desassistida quando for desejado, habilite Monitoramento na Central e a agenda no assistente. Feche as janelas da edição API e aguarde o próximo disparo. Confira que o Edge reabriu, a sessão estava autenticada, o job foi concluído e a revisão foi gravada. A agenda fica desativada até essa escolha.

O recurso de captura nativa continua disponível no conector caso uma divergência precise de nova evidência. Compartilhe esses recibos somente no canal privado da equipe.

## Continuação no Windows do posto

No aplicativo para Windows, abra **Codex**, inicie uma tarefa nova com **Local** ou a opção de abrir uma pasta local e selecione a pasta do projeto da edição API. Indique a PR #1 e o checkpoint mais recente do handoff. O Codex Local deve primeiro confirmar acesso à instalação experimental e ao navegador do posto. A tarefa Cloud usa outro computador e suas próprias rotas. [Ajuda do Codex Desktop](https://help.openai.com/en/articles/20001275-chatgpt-work-and-codex)

Se o aplicativo mostrar o contrato dentro de um ZIP privado, extraia o JSON para uma pasta privada. A importação é única no perfil dedicado. Confira a impressão digital já recebida pelo canal independente da equipe.

## Rede Windows da edição API

Use **Verificar rota do Windows** no Monitoramento ou no assistente. A mesma verificação está no arquivo `04_DIAGNOSTICAR_REDE_AMES.cmd` e compõe o diagnóstico consolidado. Ela mostra alcance TCP, tipo de interface e presença da rota ativa e persistente quando identificável. A leitura autenticada do conector separadamente comprova a sessão MES.

Se o posto já alcançar o MES, use a rota existente. Quando a Central Python coordena a rede, a preparação permanece sob responsabilidade dela. Em uma instalação somente API, `05_PREPARAR_REDE_AMES.cmd` é uma intervenção eventual, mediante autorização de TI. Ele aceita o destino exato aprovado e o perfil WLAN já salvo, protege conexões WLAN diferentes, preserva rotas existentes e só tenta adicionar a rota de host com privilégio autorizado. A verificação e a preparação não alteram DNS, proxy ou gateway padrão. A aplicação não instala outro guardian.
