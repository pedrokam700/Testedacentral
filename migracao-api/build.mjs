import {cp, mkdtemp, readFile, rm, writeFile, mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const baseline = JSON.parse(await readFile(join(here, 'BASE.json')));
const source = resolve(process.argv[2] || join(here, '.base'));
const output = join(here, 'dist');
const input = await mkdtemp(join(tmpdir(), 'central-baseline-'));
const git = args => execFileSync('git', args, {encoding: 'utf8'}).trim();

try {
  if (!process.argv[2]) {
    try { await mkdir(source); git(['init', source]); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    git(['-C', source, 'fetch', '--no-tags', '--depth=1', baseline.repository, baseline.sha]);
  }
  if (git(['-C', source, 'rev-parse', baseline.sha]) !== baseline.sha) throw Error('SHA da Central incompatível.');
  const archive = join(input, 'central.tar');
  // The browser dependency manifest verifies the original line endings on Windows too.
  git(['-c', 'core.autocrlf=false', '-C', source, 'archive', '--output=' + archive, baseline.sha]);
  execFileSync('tar', ['-xf', archive, '-C', input]);
  await rm(output, {recursive: true, force: true});
  execFileSync(process.execPath, ['scripts/build-static.mjs'], {
    cwd: input, env: {...process.env, CENTRAL_STATIC_OUT: output, COMMIT: baseline.sha}, stdio: 'inherit'
  });
  const app = join(output, 'Central-de-Controle-');
  await cp(join(here, 'overlay'), join(app, 'ames', 'api-migration'), {recursive: true});
  const originalBootstrap = await readFile(join(input,'offline-bootstrap.mjs'),'utf8');
  const originalKey = /apiKey:\s*"([^"]+)"/.exec(originalBootstrap)?.[1];
  if (!originalKey) throw Error('Configuração Firebase da base não identificada.');
  const deniedKey = createHash('sha256').update(originalKey).digest('hex');
  await writeFile(join(app,'ames','api-migration','firebase-deny.mjs'), 'export default '+JSON.stringify(deniedKey)+';\n');
  const rules=await readFile(join(input,'firestore.rules'),'utf8');
  const rulesStart=rules.indexOf('    match /users/{userId}');
  const rulesEnd=rules.indexOf('    // Dados de trabalho',rulesStart);
  const publicationStart=rules.indexOf('    // MES v2:');
  const publicationEnd=rules.indexOf('    match /workShifts/',publicationStart);
  if([rulesStart,rulesEnd,publicationStart,publicationEnd].some(value=>value<0))
    throw Error('Estrutura das regras Firebase da base mudou.');
  const pilotProfiles=await readFile(join(here,'setup','firebase-profiles.rules'),'utf8');
  const pilotRules=rules.slice(0,rulesStart).replace('userProfile().data.disabled != true',
      'userProfile().data.disabled == false\n        && userProfile().data.email == request.auth.token.email')
    +pilotProfiles+'\n'+rules.slice(rulesEnd,publicationStart).replace(/^\s*match \/aiConversations\/\{documentId\}.*$/m,'')
    +rules.slice(publicationEnd);
  await mkdir(join(output,'configurar'));
  await cp(join(here,'setup'),join(output,'configurar'),{recursive:true});
  await rm(join(output,'configurar','firebase-profiles.rules'));
  await cp(join(here,'coleta-api.html'),join(app,'coleta-api.html'));
  await writeFile(join(output,'configurar','firebase-rules.txt'),pilotRules);
  const replace = async (name, pattern, replacement) => {
    const path = join(app, name);
    const source = await readFile(path, 'utf8');
    if (!pattern.test(source)) throw Error('Ponto de integração mudou em ' + name);
    await writeFile(path, source.replace(pattern, replacement));
  };
  for (const name of ['app.js', 'offline-bootstrap.mjs']) {
    await replace(name, /const firebaseConfig\s*=\s*\{[\s\S]+?\n\s*\};/,
      "const firebaseConfig = (await import('/Central-de-Controle-/ames/api-migration/experimental-firebase.mjs')).firebaseConfig;");
  }
  await replace('app.js', /import \{createMesIntegration\} from '\.\/ames\/integration-session\.mjs';/,
    "import {createMesIntegration} from './ames/api-migration/integration.mjs';");
  await replace('app.js', /import \{firestoreTransport\} from '\.\/ames\/firebase-sync\.mjs';/, '');
  await replace('app.js', /createMesIntegration\(state\.ames,firestoreTransport\(\{[^}]+\}\),/, 'createMesIntegration(state.ames,null,');
  await replace('app.js', /createMesIntegration\(state\.ames,null,\{changed/,
    'createMesIntegration(state.ames,null,{checkAccount:uid=>verifyApiAccount(db,currentAuthUser,uid),changed');
  await replace('app.js', /const ADMIN_EMAIL = '[^']+';/,
    "const {bootstrapUid,adminEmail}=await import('./ames/api-migration/experimental-firebase.mjs');");
  await replace('app.js', /import \{sanitizeLegacyUserMetadata,findLegacyUserMetadata\}/,
    "import {ensureApiProfile,renderCollaborators,verifyApiAccount} from './ames/api-migration/collaborators.mjs';\n    import {sanitizeLegacyUserMetadata,findLegacyUserMetadata}");
  await replace('app.js', /import \{ensureApiProfile,renderCollaborators,verifyApiAccount\}/,
    "import {replayOfflineCreation} from './ames/api-migration/offline-write.mjs';\n    import {ensureApiProfile,renderCollaborators,verifyApiAccount}");
  await replace('app.js', /const request=setDoc\(doc\(db,item\.collection,item\.documentId\),item\.payload\);/,
    "const ref=doc(db,item.collection,item.documentId);\n        const request=runTransaction(db,tx=>replayOfflineCreation(tx,ref,item.payload,sessionIsCurrent));");
  await replace('app.js', /\.then\(result=>\{\n        window\.__centralOfflineLegacyPending=result\.legacy_quarantined;/,
    ".then(async result=>{\n        window.__centralOfflineLegacyPending=result.legacy_quarantined;\n        if(result.failed&&sessionIsCurrent()){const [pending]=await offlineOutbox.pending(uid);if(pending?.lastError)showSaveToast(pending.lastError,'error');}");
  await replace('app.js', /async function ensureUserProfile[\s\S]+?(?=\n    async function migrateLegacyDataOnce)/,
    `async function ensureUserProfile(firebaseUser, legacy=null) {
      return withTimeout(ensureApiProfile(db,firebaseUser,{bootstrapUid,adminEmail},legacy?.name),12000,'Perfil autorizado');
    }
`);
  await replace('app.js', /subscribeToSession\(collection\(db, 'users'\), async snapshot => \{[\s\S]+?\}, error => console\.error\('Falha ao sincronizar usuários:', error\)\)\);/,
    `subscribeToSession(collection(db,'apiDirectory'), snapshot=>{
        users=snapshot.docs.map(item=>({docId:item.id,...item.data()}));
        updateOwnerDropdowns();
        renderProfile();
        renderAccount();
      },error=>console.error('Equipe API indisponível:',error)));
      unsubscribeData.push(subscribeToSession(doc(db,'users',sessionUid), async snapshot=>{
        if(!snapshot.exists()||snapshot.data().disabled!==false||snapshot.data().email!==currentAuthUser.email?.toLowerCase()){
          await signOut(auth);
          return;
        }
        if(currentAccount){
          const {name,role}=snapshot.data();
          currentAccount={...currentAccount,name,role};
          renderProfile();
          renderAccount();
        }
      },error=>console.error('Perfil API indisponível:',error)));`);
  await replace('app.js', /document\.querySelector\('#registerForm'\)\.addEventListener\('submit',[\s\S]+?(?=\n    document\.querySelector\('#forgotForm'\))/,
    "document.querySelector('#registerForm').addEventListener('submit', event=>{event.preventDefault();showAuthScreen('login');});\n");
  await replace('app.js', /window\.toggleUserRole = async function[\s\S]+?(?=\n    function renderTree\()/,'');
  await replace('app.js', /if \(isAdmin\) \{\n        document\.querySelector\('#adminUserRows'\)\.innerHTML = users\.map[\s\S]+?\.join\(''\);\n      \}/,
    "if(isAdmin)renderCollaborators(adminSection,db,users,currentAccount,bootstrapUid);");
  await replace('app.js', /subscribeToSession\(collection\(db, 'aiConversations'\)/,
    "subscribeToSession(collection(db,'apiPersonal',sessionUid,'conversations')");
  await replace('app.js', /const AI_LOCAL_HISTORY_KEY='[^']+';/,
    "const aiHistoryKey=()=>currentAuthUser?'centralAPI.conversations.'+firebaseConfig.projectId+'.'+currentAuthUser.uid:null;");
  await replace('app.js', /localStorage\.getItem\(AI_LOCAL_HISTORY_KEY\)/,
    '(aiHistoryKey() && localStorage.getItem(aiHistoryKey()))');
  await replace('app.js', /localStorage\.setItem\(AI_LOCAL_HISTORY_KEY,/,
    'aiHistoryKey() && localStorage.setItem(aiHistoryKey(),');
  await replace('app.js', /async function aiSaveConversation\(\)\{/,
    'async function aiSaveConversation(){\n      const uid=currentAuthUser?.uid;if(!uid)return;');
  await replace('app.js', /addDoc\(collection\(db,'aiConversations'\)/,
    "addDoc(collection(db,'apiPersonal',uid,'conversations')");
  await replace('app.js', /doc\(db,'aiConversations',aiPilot\.conversationId\)/,
    "doc(db,'apiPersonal',uid,'conversations',aiPilot.conversationId)");
  await replace('app.js', /doc\(db,'aiConversations',item\.docId\)/g,
    "doc(db,'apiPersonal',currentAuthUser.uid,'conversations',item.docId)");
  await replace('app.js', /aiPilot\.conversationId=ref\.id;\n          const next=/,
    "if(currentAuthUser?.uid!==uid)return;\n          aiPilot.conversationId=ref.id;\n          const next=");
  await replace('app.js', /users = \[\];\n        mesIntegration\?\.stop\(\);/,
    'users = [];\n        aiPilot.conversation=[];aiPilot.conversationId=null;aiPilot.context="";aiPilot.lastResult=null;\n        mesIntegration?.stop();');
  await replace('ames/agent-client.mjs', /if\(!response\.ok\)throw new Error\(`Agente: HTTP \$\{response\.status\}\x60\);/,
    "if(!response.ok){const problem=await response.json().catch(()=>null);throw Object.assign(Error(problem?.error||'Central API · HTTP '+response.status),{httpStatus:response.status});}");
  await replace('ames/agent-client.mjs', /\{preset:type,lines:scope\.lines,performance:scope\.performance\}/,
    '{preset:type,lines:scope.lines,performance:scope.performance,start_at:value.start_at,end_at:value.end_at}');
  await replace('ames/agent-client.mjs', /if\(type==='deep'\)publish\(\{submitting:true,error:''\}\);\n      let job;try\{job=await request\(path,body\);if\(!job\?\.id\)throw Error\('O agente não retornou um job\.'\);\}finally\{if\(type==='deep'\)publish\(\{submitting:false\}\);\}/,
    `const production=path==='/runs';
      if(type==='deep')publish({submitting:true,error:''});
      if(production)publish({collectionSubmission:true});
      let job;
      try{job=await request(path,body);if(!job?.id)throw Error('O agente não retornou um job.');}
      catch(error){if(error.httpStatus>=400&&error.httpStatus<500)pendingSubmission=null;throw error;}
      finally{
        if(type==='deep')publish({submitting:false});
        if(production)publish({collectionSubmission:false});
      }`);
  await replace('ames/agent-client.mjs', /scope:\{trace_mode:value\.trace_mode,include_3012:type==='deep'\?body\.include_3012:undefined,/,
    "progress:job.progress,scope:{...job.scope,trace_mode:value.trace_mode,include_3012:type==='deep'?body.include_3012:undefined,");
  await replace('ames/agent-client.mjs', /error:raw\.error,collection_receipt,/,
    "error:raw.error||(raw.kind==='analysis'&&raw.status==='error'?LINE_IDS.map(line=>raw.result?.line_errors?.[line]).filter(value=>typeof value==='string').map(value=>value.slice(0,450)).join(' · '):''),collection_receipt,");
  await replace('ames/agent-client.mjs', /await refresh\(\);\n    \},options\),\n    refresh:/,
    `await refresh();
      const collections=(await request('/jobs')).jobs.filter(job=>job.kind==='analysis');
      const lastCollection=collections.find(job=>['queued','running','cancelling'].includes(job.status))||collections[0];
      if(lastCollection){
        publish({job:lastCollection});
        unschedule(timer);
        const token=generation;
        timer=schedule(()=>poll(lastCollection.id,token),850);
      }
    },options),
    refresh:`);
  await replace('ames/collection-status.mjs', /  if\(state\.submitting\)/,
    "  if(state.collectionSubmission)return error+'<p role=\"status\">Coleta 3028 iniciada · verificando o conector e enviando para a fila.</p>';\n  if(state.submitting)");
  await replace('ames/collection-status.mjs', /esc\(job\.message\|\|job\.error\|\|t\('Falha sem diagnóstico disponível'/,
    "esc(job.error||job.message||t('Falha sem diagnóstico disponível'");
  await replace('ames/console-legacy-parity.mjs', /^import /,
    "import {createMonitorCollection,paintMonitorCollection} from './api-migration/monitor-collection.mjs';\nimport ");
  await replace('ames/console-legacy-parity.mjs', /let line=store\.preferredLine\?\.\(\)\|\|LINE_IDS\[0\],last='',latestPreview=null;/,
    "$&\n  const paintCollection=()=>paintMonitorCollection(root,store.agent());\n  const collectProduction=createMonitorCollection(store,client,paintCollection);");
  await replace('ames/console-legacy-parity.mjs', /if\(key===last\)\{latestPreview\?\.render\(\);return;\}/,
    'if(key===last){latestPreview?.render();paintCollection();return;}');
  await replace('ames/console-legacy-parity.mjs', /Atualizar esta linha<\/button><\/div><\/section>/,
    'Atualizar esta linha</button></div><p class="mes-context" data-api-3028-feedback role="status" aria-live="polite"></p><progress aria-label="Progresso das etapas 3028" max="100" data-api-3028-progress hidden></progress></section>');
  await replace('ames/console-legacy-parity.mjs', /        await client\.collect\('custom',customPeriodCaptureScope\([\s\S]+?await periodController\.select\('custom',\{start,end\}\);/,
    "        await collectProduction([line],{mode:'custom',start,end},()=>periodController.select('custom',{start,end}));");
  await replace('ames/console-legacy-parity.mjs', /    if\(store\.readingPeriod\?\.\(\)\?\.mode!=='today'\)for\(const b of root\.querySelectorAll\('\[data-line-one\],\[data-line-all\]'\)\)b\.disabled=true;/,
    `    if(read.snapshot?.canonical?.api_3028?.grids?.summary?.length>1&&metric(model,'fpy')===null){
      const reason=document.createElement('small');
      reason.textContent=en?'Consolidated FPY unavailable without a verified numerator and denominator.':'FPY consolidado sem numerador e denominador comprovados.';
      root.querySelector('[data-monitor-provenance]')?.after(reason);
    }
    paintCollection();`);
  await replace('ames/console-legacy-parity.mjs', /    root\.querySelector\('\[data-line-one\]'\)[^\n]+\n    root\.querySelector\('\[data-line-all\]'\)[^\n]+/,
    "    root.querySelector('[data-line-one]')?.addEventListener('click',()=>void collectProduction([line]));\n    root.querySelector('[data-line-all]')?.addEventListener('click',()=>void collectProduction([...LINE_IDS]));");
  await replace('ames/console-sn-offline-fastlane.mjs', /^import /,
    "import {localRequest} from './api-migration/local-client.mjs';\nimport ");
  await replace('ames/console-sn-offline-fastlane.mjs', /await fetch\(AGENT_URL/,
    'await localRequest(AGENT_URL');
  await replace('ames/console-sn-offline-fastlane.mjs', /const TOKEN_KEY='[^']+';/,
    "const TOKEN_KEY='central.api.no-workstation-token';");
  await replace('ames/console-sn-offline-fastlane.mjs', /LOCAL_SQLITE/g,'LOCAL_API');
  await replace('ames/data/sn-forensics.mjs', /const current=currentCycleUnfailed\?null:lastKnown;/,
    "const sequenceOnly=trace2114?.sequence_only===true;\n  const current=currentCycleUnfailed||sequenceOnly?null:lastKnown;");
  await replace('ames/data/sn-forensics.mjs', /\.\.\.\(currentCycleUnfailed&&lastKnown\?\[lastKnown\]:\[\]\)/,
    '...((currentCycleUnfailed||sequenceOnly)&&lastKnown?[lastKnown]:[])');
  await replace('ames/data/sn-forensics.mjs', /if\(currentCycleUnfailed&&lastKnown\)\{/,
    'if(currentCycleUnfailed&&!sequenceOnly&&lastKnown){');
  await replace('ames/console-3012-fastlane.mjs', /O SQLite funciona como cache e somente lacunas temporais voltam ao MES\./, 'A Central API registra os blocos concluídos na base local.');
  await replace('ames/console-3012-fastlane.mjs', /SQLite is used as cache and only temporal gaps return to MES\./, 'Central API stores completed windows locally.');
  await replace('ames/console-3012-fastlane.mjs', /Sem SN, períodos grandes são divididos automaticamente em blocos com checkpoint\./, 'Consulte por SN ou, com contrato aprovado, use até 31 dias sem SN.');
  await replace('ames/console-3012-fastlane.mjs', /Without an SN, large periods are automatically split into checkpointed chunks\./, 'Query by serial or, with an approved contract, use a window of up to 31 days without a serial.');
  await replace('ames/console-3012-fastlane.mjs', /^import /,
    "import {localRequest} from './api-migration/local-client.mjs';\nimport ");
  await replace('ames/console-3012-fastlane.mjs', /await fetch\(AGENT_URL/,
    'await localRequest(AGENT_URL');
  await replace('ames/console-3012-fastlane.mjs', /const TOKEN_KEY='[^']+';/,
    "const TOKEN_KEY='central.api.no-workstation-token';");
  await replace('ames/agent-client.mjs', /const workstationToken=bootstrapAgentToken\(agentToken\);/,
    'const workstationToken=agentToken;');
  await replace('ames/agent-client.mjs', /const agentBase=\[[\s\S]+?:AGENT_URL;/,
    "const agentBase=location.origin+'/ames-api';");
  await replace('ames/agent-client.mjs', /const canOpenOfficial=.*;\n  const canPairFromOfficial=.*;/,
    'const canOpenOfficial=()=>false;\n  const canPairFromOfficial=()=>false;');
  await replace('ames/agent-client.mjs', /excel:\(\)=>action\(async\(\)=>\{check\(\);const blob=await request\('\/export\/excel\/download\?team=1',undefined,true\)/,
    "excel:(scope)=>action(async()=>{check();const query=scope?new URLSearchParams(scope):'team=1';const blob=await request('/export/excel/download?'+query,undefined,true)");
  await replace('ames/console-reading-period.mjs', /^import /,
    "import {mountHistoricalExcel} from './api-migration/historical-excel.mjs';\nimport ");
  await replace('ames/console-reading-period.mjs', /if\(kind==='base'&&client\)\{/,
    "if(kind==='base'&&client){\n      if(read.source==='local')mountHistoricalExcel(root.querySelector('[data-stored-captures]'),client,p);");
  await replace('ames/console-reading-period.mjs', /const completeness=fiveSourceEvidence\(p\);/,
    "const completeness=fiveSourceEvidence(p).map(s=>s.view==='3028'&&s.sourceComplete&&s.transportComplete&&s.scope==='native_line_period_grids'\n      ? {...s,status:'complete',count:p.source_coverage[3028].stored_rows} : s);");
  await replace('ames/console-reading-period.mjs', /s\.status==='unknown'\?t\('não comprovado'/,
    "s.status==='complete'?t('integral comprovada','verified complete'):s.status==='unknown'?t('não comprovado'");
  // Keep the existing offline shell and notifications on the separate origin.
  const workerFiles = ['agent-fetch','edition','experimental-firebase','integration','proof','qualification','network-state','network-view','storage','production-proof','process-context','production-capture','project-production','production-http','connector','jobs','monitor-collection','sn-investigation','mounting-3074','sn-evidence','local-reads','historical-excel','backup','backup-controls','local-client','trace','repairs','background','collaborators','offline-write'];
  const cacheVersion = createHash('sha256').update(baseline.sha).update(await readFile(new URL(import.meta.url)));
  for (const file of workerFiles) cacheVersion.update(await readFile(join(here,'overlay',file+'.mjs')));
  await replace('sw.js', /^const CACHE_REVISION=[^;]+;/m,
    "const CACHE_REVISION='api-"+cacheVersion.digest('hex').slice(0,16)+"';");
  await replace('sw.js', /const FIREBASE_SDK=/,
    "ASSETS.push(..."+JSON.stringify([...workerFiles,'firebase-deny'].map(file=>'/Central-de-Controle-/ames/api-migration/'+file+'.mjs'))+");\nconst FIREBASE_SDK=");
  await replace('ames/data/agent-contract.mjs', /export const AGENT_URL = '[^']+';/,
    "export const AGENT_URL = new URL('/ames-api',location.origin).href;");
  await replace('ames/agent-client.mjs', /window\.location\.assign\('http:\/\/127\.0\.0\.1:8765\/workstation\/parear'\);/,
    "window.location.assign('/Central-de-Controle-/');");
  await replace('ames/console-at-admin.mjs', /http:\/\/127\.0\.0\.1:8765/g,
    'http://127.0.0.1:8876');
  await replace('offline-bootstrap.mjs', /await import\('\.\/core\/central-roundtrip\.mjs'\);\s*void import\('\.\/ames\/release-login-link\.mjs'\);/,
    "await import('./ames/api-migration/edition.mjs');");
  await replace('index.html', /<title>[^<]+<\/title>/, '<title>Central de Trabalho · edição API</title>');
  await replace('index.html', /class="link" id="btnGoRegister"/,'class="link hidden" id="btnGoRegister"');
  await replace('index.html', /<th>Nome<\/th><th>E-mail<\/th><th>Nível de Acesso<\/th><th>Ações<\/th>/,
    '<th>Nome</th><th>UID</th><th>Nível de Acesso</th><th>Ações</th>');
  const retiredHost = JSON.parse(await readFile(join(input,'ames','agent','config.example.json'))).ames_host;
  if (typeof retiredHost!=='string' || !/^\d+(?:\.\d+){3}$/.test(retiredHost))throw Error('Endereço da base não identificado.');
  for (const name of ['ames/advanced-view.mjs','ames/console-i18n-extra.mjs','ames/console-network-fastlane.mjs']) {
    const file=join(app,name);
    const source=await readFile(file,'utf8');
    await writeFile(file,source.replaceAll(retiredHost,'host MES configurado'));
  }
  await replace('ames/console-view.mjs', /from '\.\/console-network-fastlane\.mjs'/, "from './api-migration/network-view.mjs'");
  await replace('ames/console-view.mjs', /const LOCAL_CENTRAL_HREF = .*;/, "const LOCAL_CENTRAL_HREF = './';");
  await replace('ames/console-view.mjs', /preparation=createPreparationView\([^;]+;preparation.render\(\);/,
    "preparation=null;root.querySelector('[data-console-setup]')?.remove();");
  await replace('ames/console-view.mjs', /A-MES · motor local/, 'A-MES · edição API');
  await replace('ames/console-view.mjs', /MES e banco ficam no notebook\. O Console usa o mesmo agente local, SQLite e estado da Central\./,
    'O conector usa a sessão do A-MES no Edge. O histórico desta edição fica no IndexedDB do posto.');
  await replace('ames/console-view.mjs', /Coleta local disponível; envio para a equipe ainda não confirmado\. Confira a sincronização abaixo\./,
    'Coleta disponível na base local desta edição.');
  await replace('ames/console-view.mjs', /O histórico pode estar somente no SQLite deste computador ou na base compartilhada\./,
    'O histórico desta edição é consultado na base local do posto.');
  for(const name of ['console-base-view','console-reading-period','console-saved-sn-history','console-data-health','console-monitor-runtime',
    'console-i18n','console-i18n-extra','console-sn-offline-fastlane','console-sn-repair-evidence','evidence-view','automation-view',
    'console-base-catalog','console-knowledge-architecture','console-source-capture-history','reading-period-controller','onboarding-view']){
    const file=join(app,'ames',name+'.mjs');
    const text=await readFile(file,'utf8');
    await writeFile(file,text.replaceAll('SQLite','IndexedDB'));
  }
  await replace('ames/console-monitor-runtime.mjs', /O navegador é apenas a interface\./, 'O Edge executa o conector e mantém a base local.');
  await replace('ames/console-monitor-runtime.mjs', /Chrome A-MES/, 'Edge A-MES');
  await replace('ames/console-monitor-runtime.mjs', /\['Motor A-MES',.*\n    \['Chrome \/ CDP',.*\n    \['Rede A-MES',.*\n/, '');
  await replace('ames/console-monitor-runtime.mjs', /core\.slice\(0,7\).every/, "core.filter(([label])=>label!=='3022 em lote').every");
  await replace('ames/console-monitor-runtime.mjs', /<span>Rede A-MES<\/span>.*?<span>Snapshots<\/span>/, '<span>Snapshots</span>');
  await replace('ames/console-monitor-runtime.mjs', /<span>Motor<\/span>.*?<span>3022 automático<\/span>/, '<span>3022 automático</span>');
  await replace('ames/console-data-health.mjs', /    \['engine',.*\n    \['python',.*\n/, "    ['sqlite','IndexedDB'],['process','3022']\n");

  await replace('ames/console-base-view.mjs', /paginação do agente/, 'paginação local');
  await replace('ames/console-base-view.mjs', /agent-side paging/, 'local pagination');
  await replace('ames/console-view.mjs', /Agente local conectado\$\{a\.agent_build/,
    'Armazenamento API local ${a.agent_build');
  await replace('ames/console-view.mjs', /import \{withHistoricalTrends\}/, "import {mountProof} from './api-migration/proof.mjs';\nimport {renderApiSnEvidence} from './api-migration/sn-evidence.mjs';\nimport {withHistoricalTrends}");
  await replace('ames/console-view.mjs', /ensure\(active\)\?\.render\(\);/, "ensure(active)?.render(); if(active==='monitor')mountProof(root.querySelector('[data-api-proof]'),store); if(active==='sn')renderApiSnEvidence(root.querySelector('[data-api-sn-evidence]'),store);");
  await replace('ames/console-view.mjs', /<section data-sn-live><\/section>/,
    '<section data-sn-live></section><section data-api-sn-evidence></section>');
  await replace('ames/console-view.mjs', /<section data-monitor-lines><\/section>/,
    '<section data-monitor-lines></section><section class="mes-context-panel" data-api-proof></section>');
  await cp(join(here, 'bridge'), join(output, 'conector-api'), {recursive: true});
  const prototype = join(here, '..', 'central-mes-api');
  await cp(join(prototype, 'profile.mjs'), join(output, 'conector-api', 'profile.mjs'));
  const client = await readFile(join(prototype, 'mes-client.mjs'), 'utf8');
  const mesClient=client.replace(/^export /gm, '')
    .replace('signal: AbortSignal.timeout(20000)', 'signal: AbortSignal.any([AbortSignal.timeout(20000), deadline])')
    .replace('async function page(path, format, payload)', 'const deadline = AbortSignal.timeout(25000);\n  async function page(path, format, payload)');
  const grid = await readFile(join(here,'overlay','production-http.mjs'),'utf8');
  const gridClient=grid.replace(/^export /gm,'');
  const repairClient=await readFile(join(here,'bridge','repair-client.js'),'utf8');
  const receiver=await readFile(join(here,'bridge','mes-tab.js'),'utf8');
  // Older profiles may still have the separate helpers in their dynamic registration.
  await writeFile(join(output,'conector-api','mes-client.js'),mesClient);
  await writeFile(join(output,'conector-api','grid-client.js'),gridClient);
  await writeFile(join(output,'conector-api','mes-tab.js'),`(()=>{
    if(location.pathname!=='/asymes/home')return;
    const installed=globalThis.__centralAmesReceiver;
    if(installed&&chrome.runtime.onMessage.hasListener(installed))return;
    ${mesClient}\n${gridClient}\n${repairClient}\n${receiver}
    globalThis.__centralAmesReceiver=onMesMessage;
  })();\n`);
  const apiRevision = git(['-C', here, 'rev-parse', 'HEAD']);
  const extensionVersion=JSON.parse(await readFile(join(output,'conector-api','manifest.json'),'utf8')).version;
  const workingChanges = git(['-C', here, 'status', '--porcelain', '--', '.', '../central-mes-api']);
  await writeFile(join(output, 'api-build.json'), JSON.stringify({
    baseline:baseline.sha,apiRevision,extensionVersion,workingCopyModified:Boolean(workingChanges),edition:'API',mesPublication:false
  },null,2)+'\n');
} finally {
  await rm(input, {recursive: true, force: true});
}
