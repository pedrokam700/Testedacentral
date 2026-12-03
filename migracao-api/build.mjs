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
  git(['-C', source, 'archive', '--output=' + archive, baseline.sha]);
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
  const rulesStart=rules.indexOf('      allow create: if signedIn()');
  const rulesEnd=rules.indexOf('      allow update: if isAdmin()',rulesStart);
  const publicationStart=rules.indexOf('    // MES v2:');
  const publicationEnd=rules.indexOf('    match /workShifts/',publicationStart);
  if([rulesStart,rulesEnd,publicationStart,publicationEnd].some(value=>value<0))
    throw Error('Estrutura das regras Firebase da base mudou.');
  const pilotRules=rules.slice(0,rulesStart)+
    "      allow create: if isAdmin() || (signedIn() && request.auth.uid == userId\n"+
    "        && request.auth.uid == BOOTSTRAP_UID && request.auth.token.email == BOOTSTRAP_EMAIL\n"+
    "        && request.resource.data.email == request.auth.token.email\n"+
    "        && request.resource.data.disabled == false && request.resource.data.role == 'admin');\n"+
    rules.slice(rulesEnd,publicationStart)+rules.slice(publicationEnd);
  await mkdir(join(output,'configurar'));
  await cp(join(here,'setup'),join(output,'configurar'),{recursive:true});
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
  await replace('app.js', /const ADMIN_EMAIL = '[^']+';/,
    "const ADMIN_EMAIL = (await import('./ames/api-migration/experimental-firebase.mjs')).adminEmail;");
  await replace('ames/agent-client.mjs', /if\(!response\.ok\)throw new Error\(`Agente: HTTP \$\{response\.status\}\x60\);/,
    "if(!response.ok){const problem=await response.json().catch(()=>null);throw Error(problem?.error||'Central API · HTTP '+response.status);}");
  await replace('ames/console-sn-offline-fastlane.mjs', /^import /,
    "import {localRequest} from './api-migration/local-client.mjs';\nimport ");
  await replace('ames/console-sn-offline-fastlane.mjs', /await fetch\(AGENT_URL/,
    'await localRequest(AGENT_URL');
  await replace('ames/console-sn-offline-fastlane.mjs', /const TOKEN_KEY='[^']+';/,
    "const TOKEN_KEY='central.api.no-workstation-token';");
  await replace('ames/console-sn-offline-fastlane.mjs', /LOCAL_SQLITE/g,'LOCAL_API');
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
  // Keep the existing offline shell and notifications on the separate origin.
  const workerFiles = ['agent-fetch','edition','experimental-firebase','integration','proof','storage','production-proof','production-capture','project-production','production-http','connector','jobs','sn-investigation','sn-evidence','local-reads','backup','backup-controls','local-client','trace','repairs','background'];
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
  const retiredHost = JSON.parse(await readFile(join(input,'ames','agent','config.example.json'))).ames_host;
  if (typeof retiredHost!=='string' || !/^\d+(?:\.\d+){3}$/.test(retiredHost))throw Error('Endereço da base não identificado.');
  for (const name of ['ames/advanced-view.mjs','ames/console-i18n-extra.mjs','ames/console-network-fastlane.mjs']) {
    const file=join(app,name);
    const source=await readFile(file,'utf8');
    await writeFile(file,source.replaceAll(retiredHost,'host MES configurado'));
  }
  await replace('ames/console-view.mjs', /const LOCAL_CENTRAL_HREF = .*;/, "const LOCAL_CENTRAL_HREF = './';");
  await replace('ames/console-view.mjs', /preparation=createPreparationView\([^;]+;preparation.render\(\);/,
    "preparation=null;root.querySelector('[data-console-setup]')?.remove();");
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
  await writeFile(join(output, 'conector-api', 'mes-client.js'), client.replace(/^export /gm, '')
    .replace('signal: AbortSignal.timeout(20000)', 'signal: AbortSignal.any([AbortSignal.timeout(20000), deadline])')
    .replace('async function page(path, format, payload)', 'const deadline = AbortSignal.timeout(25000);\n  async function page(path, format, payload)'));
  const grid = await readFile(join(here,'overlay','production-http.mjs'),'utf8');
  await writeFile(join(output,'conector-api','grid-client.js'), grid.replace(/^export /gm,''));
  await cp(join(here, 'bridge','mes-tab.js'), join(output, 'conector-api', 'mes-tab.js'));
  const apiRevision = git(['-C', here, 'rev-parse', 'HEAD']);
  const workingChanges = git(['-C', here, 'status', '--porcelain', '--', '.', '../central-mes-api']);
  await writeFile(join(output, 'api-build.json'), JSON.stringify({
    baseline:baseline.sha,apiRevision,workingCopyModified:Boolean(workingChanges),edition:'API',mesPublication:false
  },null,2)+'\n');
} finally {
  await rm(input, {recursive: true, force: true});
}
