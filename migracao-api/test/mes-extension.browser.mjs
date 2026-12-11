import assert from 'node:assert/strict';
import {cp,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {catalogDigest,encode,fingerprint} from '../bridge/contracts.mjs';
import {protocolFile,reviewedProtocol} from '../bridge/protocol-release.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
let queries=0;
const server=createServer((request,response)=>{
  const path=new URL(request.url,'http://localhost').pathname;
  if(path==='/asymes/service/test.json'&&request.method==='POST'){
    queries++;
    return response.writeHead(200,{'Content-Type':'application/json'})
      .end(JSON.stringify({success:true,msgcode:'CMN-0000',list:[{sn:'LAB-SN'}],total:1}));
  }
  if(path==='/asymes/login')return response.writeHead(200,{'Content-Type':'text/html'}).end('<input type="password">');
  response.writeHead(200,{'Content-Type':'text/html'}).end('<main>Laboratório local</main>');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const scratch=await mkdtemp(join(tmpdir(),'central-mes-extension-'));
const extension=join(scratch,'extension');
let context;
try{
  await cp(fileURLToPath(new URL('../dist/conector-api',import.meta.url)),extension,{recursive:true});
  const manifestPath=join(extension,'manifest.json');
  const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
  manifest.host_permissions=['http://127.0.0.1/*'];
  await writeFile(manifestPath,JSON.stringify(manifest));
  for(const name of ['worker.mjs','central-tab.js']){
    const file=join(extension,name);
    const source=await readFile(file,'utf8');
    await writeFile(file,source.replaceAll('http://127.0.0.1:8876',origin));
  }
  const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const key=encode(new Uint8Array(await crypto.subtle.exportKey('raw',keys.publicKey)));
  const trusted=await fingerprint(key);
  const repairs={method:'POST',encoding:'json',root:'list',total:'total',pageParam:'page',startParam:'start',limitParam:'limit',
    limit:10,fields:{sn:'lotId',start_at:'from',end_at:'to'}};
  const repairReceipt={schema:'central-api-3012-grid-config-v1',grids:{repairs:{...repairs,pageSize:10,
    paramsAsJson:true,path:'/asymes/service/test.json'}}};
  async function signed(revision){
    const data=new TextEncoder().encode(JSON.stringify({format:'central-api-contracts-v1',catalogDigest,revision,repairs}));
    const signature=new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,data));
    return {key,data:encode(data),signature:encode(signature)};
  }
  const protocol=JSON.stringify({protocol:{format:'central-api-contracts-v1',catalogDigest,revision:2,repairs},
    native3012:repairReceipt});
  await writeFile(join(extension,protocolFile),protocol);
  const releaseModule=join(extension,'protocol-release.mjs');
  const releaseSource=await readFile(releaseModule,'utf8');
  await writeFile(releaseModule,releaseSource.replace('revision:'+reviewedProtocol.revision,'revision:2')
    .replace(reviewedProtocol.sha256,createHash('sha256').update(protocol).digest('hex')));
  context=await chromium.launchPersistentContext(join(scratch,'profile'),{channel:'chromium',headless:true,
    args:['--disable-extensions-except='+extension,'--load-extension='+extension]});
  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');
  await worker.evaluate(state=>chrome.storage.local.set(state),{
    profile:{origin,catalogDigest,paths:{materials:'/service/test.json',repairs:'/service/test.json'}},
    native3012:repairReceipt,contractApproval:{bundle:await signed(1),trusted,revision:1}
  });
  const central=context.pages()[0]||await context.newPage();
  await central.goto(origin+'/Central-de-Controle-/');
  const mes=await context.newPage();
  await mes.goto(origin+'/asymes/home');
  const send=(operation='materials')=>central.evaluate(operation=>new Promise((resolve,reject)=>{
    const id=crypto.randomUUID();
    const timer=setTimeout(()=>{removeEventListener('message',receive);reject(Error('Sem resposta do conector de laboratório.'));},20000);
    function receive(event){
      if(event.origin!==location.origin||event.source!==window||event.data?.channel!=='central-api-result'||event.data.id!==id)return;
      clearTimeout(timer);
      removeEventListener('message',receive);
      resolve(event.data.result);
    }
    addEventListener('message',receive);
    postMessage({channel:'central-api-read',id,operation,filters:operation==='materials'?{sn:'LAB-SN'}:{}},location.origin);
  }),operation);
  const capabilities=await send('capabilities');
  assert.equal(capabilities.contractRevision,2);
  assert.equal(capabilities.repairs,true);
  assert.deepEqual(await send(),{rows:[{sn:'LAB-SN'}]});
  assert.deepEqual(await worker.evaluate(async()=>{
    const {contractApproval,protocolState}=await chrome.storage.local.get(['contractApproval','protocolState']);
    return [contractApproval.revision,protocolState.revision];
  }),[1,2]);

  await mes.reload();
  assert.deepEqual(await send(),{rows:[{sn:'LAB-SN'}]});
  assert.equal(queries,2);

  await mes.goto(origin+'/asymes/login');
  assert.equal((await send()).code,'mes-login');
  assert.equal(queries,2);
  console.log('Manifest V3: definições distribuídas migradas no perfil, receptor recuperado e login expirado recusado.');
}finally{
  await context?.close();
  await new Promise(resolve=>server.close(resolve));
  await rm(scratch,{recursive:true,force:true,maxRetries:8,retryDelay:100})
    .catch(error=>console.warn('O Chromium ainda manteve um arquivo temporário aberto:',error.code));
}
