import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parseFirebaseSetup,pilotRules} from '../firebase-setup.mjs';
import {catalogDigest,encode,fingerprint,verifyContracts} from '../bridge/contracts.mjs';
import {decodeProtocolRelease,resolveProtocol} from '../bridge/protocol-release.mjs';
import {requirePublishedManifest} from '../release-verification.mjs';

const config={apiKey:'AIza'+'test_key__'.repeat(4),projectId:'example-api-testing',
  authDomain:'example-api-testing.firebaseapp.com',appId:'1:1234567890:web:0123456789abcdef',
  messagingSenderId:'1234567890'};
test('setup accepts Firebase web snippets and confines the bootstrap profile to an explicit UID',()=>{
  const webConfig='const firebaseConfig = {'+Object.entries(config).map(([key,value])=>
    key+': "'+value+'"').join(',')+'};';
  const input={webConfig,adminEmail:'Test@Example.com',bootstrapUid:'user-only'};
  assert.deepEqual(parseFirebaseSetup(input,'unrelated'),{
    firebase:config,adminEmail:'test@example.com',bootstrapUid:'user-only'
  });
  assert.throws(()=>parseFirebaseSetup(input,createHash('sha256').update(config.apiKey).digest('hex')),/experimental/);
  assert.throws(()=>parseFirebaseSetup({...input,bootstrapUid:'user/path'},''),/UID/);
  assert.throws(()=>parseFirebaseSetup({...input,webConfig:JSON.stringify({...config,authDomain:'other.firebaseapp.com'})},''),/experimental/);
  assert.equal(pilotRules('request.auth.uid == BOOTSTRAP_UID && email == BOOTSTRAP_EMAIL',{
    bootstrapUid:'user-only',adminEmail:'test@example.com'
  }),'request.auth.uid == "user-only" && email == "test@example.com"');
});

test('the private Windows update requires an official manifest of the exact revision',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'central-release-proof-'));
  const manifest='{"edition":"API"}';
  const revision='a'.repeat(40);
  const manifestSha256=createHash('sha256').update(manifest).digest('hex');
  try{
    await writeFile(join(directory,'MANIFEST.json'),manifest);
    await requirePublishedManifest(directory,revision,async (url,options)=>{
      assert.match(url,new RegExp('/pedrokam700/Testedacentral/.*/'+revision+'\\.json$'));
      assert.equal(options.redirect,'error');
      return Response.json({revision,manifestSha256});
    });
    await assert.rejects(requirePublishedManifest(directory,revision,async()=>Response.json({revision,
      manifestSha256:'0'.repeat(64)})),/não corresponde/);
    await assert.rejects(requirePublishedManifest(directory,revision,async()=>new Response(null,{status:404})),/canal oficial/);
    await assert.rejects(requirePublishedManifest(directory,'other'),/Revisão/);
  }finally{await rm(directory,{recursive:true,force:true});}
});

test('only a signed catalog-bound profile that matches the native proxies is enabled',async()=>{
  const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const key=encode(new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey)));
  const trusted=await fingerprint(key);
  async function signed(data){
    const bytes=new TextEncoder().encode(JSON.stringify(data));
    const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,bytes);
    return {key,data:encode(bytes),signature:encode(new Uint8Array(signature))};
  }
  const common={method:'POST',encoding:'json',root:'list',total:'total',
    pageParam:'page',startParam:'start',limitParam:'limit',limit:10};
  const grades=['summary','classification','grouped','detail'];
  const production=Object.fromEntries(grades.map(grade=>[grade,{
    ...common,path:'/asymes/service/'+grade+'.json',lineField:'lineId'
  }]));
  const native={schema:'central-api-3028-grid-config-v1',grids:Object.fromEntries(grades.map(grade=>[grade,{
    ...production[grade],pageSize:10,paramsAsJson:true
  }]))};
  const repairReceipt={schema:'central-api-3012-grid-config-v1',grids:{repairs:{
    ...common,path:'/asymes/service/repairWatch.json',pageSize:10,paramsAsJson:true
  }}};
  const repairs={...common,fields:{sn:'lotId',start_at:'fixtureStart',end_at:'fixtureEnd'}};
  const profile={catalogDigest,paths:{production:'/service/summary.json',classification:'/service/classification.json',
    repairs:'/service/repairWatch.json'}};
  const data={format:'central-api-contracts-v1',catalogDigest,revision:7,production,repairs};
  const options={trusted,profile,receipt:native,repairReceipt};
  const bundle=await signed(data);
  assert.equal((await verifyContracts(bundle,options)).production.routes.detail.path,production.detail.path);
  await assert.rejects(verifyContracts(bundle,{...options,trusted:'0'.repeat(64)}),/chave diferente/);
  await assert.rejects(verifyContracts(bundle,{...options,repairReceipt:null}),/3012/);
  await assert.rejects(verifyContracts({...bundle,data:(await signed({...data,revision:8})).data},options),/alterado/);
  const divergent=await signed({...data,production:{...production,detail:{...production.detail,path:'/asymes/service/other.json'}}});
  await assert.rejects(verifyContracts(divergent,options),/diverge/);
  const collision=await signed({...data,production:{...production,detail:{...production.detail,pageParam:'lineId'}}});
  await assert.rejects(verifyContracts(collision,options),/incompatível/);
  await assert.rejects(verifyContracts(await signed({...data,repairs:{...repairs,path:'/asymes/service/other.json'}}),options),/3012/);
  const emptyClassification={...production.classification,total:null,pagination:'single',emptyEnvelope:'omitted-list-v1'};
  const reviewed={...data,production:{...production,classification:emptyClassification}};
  const revised=await signed(reviewed);
  assert.equal((await verifyContracts(revised,options)).production.routes.classification.emptyEnvelope,'omitted-list-v1');
  await assert.rejects(verifyContracts(revised,{...options,receipt:null}),/consulta nativa/);
  await assert.rejects(verifyContracts(await signed({...reviewed,review:'native-http-v1'}),options),/incompatível/);
  const probe={...reviewed,production:{...production,classification:{...emptyClassification,pagination:'probe'}}};
  await assert.rejects(verifyContracts(await signed(probe),options),/incompatível/);

  const existing={profile,native3028:native,native3012:repairReceipt,contractApproval:{bundle:revised,revision:7,trusted}};
  const bytes=Buffer.from(JSON.stringify({protocol:{...reviewed,revision:8},native3028:native,native3012:repairReceipt}));
  const pin={revision:8,sha256:createHash('sha256').update(bytes).digest('hex')};
  const release=await decodeProtocolRelease(bytes,pin);
  assert.equal((await resolveProtocol(null,existing)).approval.revision,7);
  assert.deepEqual((await resolveProtocol(release,existing)).state,{revision:8,disabled:false});
  assert.equal((await resolveProtocol(release,{profile,protocolState:{revision:8}})).approval.revision,8);
  assert.equal((await resolveProtocol(release,{profile})).approval.revision,8);
  assert.equal(await resolveProtocol(release,{profile,protocolState:{revision:8,disabled:true}}),null);
  assert.equal(await resolveProtocol(release,{...existing,contractApproval:{trusted,bundle:null}}),null);
  assert.equal((await resolveProtocol(release,{profile,protocolState:{revision:8,disabled:true}},{enable:true})).state.disabled,false);
  assert.equal(await resolveProtocol(null,{...existing,protocolState:{revision:8}}),null);
  assert.equal(await resolveProtocol(release,{profile:{...profile,catalogDigest:'unexpected'}}),null);
  await assert.rejects(decodeProtocolRelease(Buffer.concat([bytes,Buffer.from(' ')]),pin),/divergem/);
  await assert.rejects(resolveProtocol(release,{...existing,protocolState:{revision:9}}),/anterior/);
  await assert.rejects(resolveProtocol({...release,protocol:{...reviewed,revision:8,repairs:undefined}},existing),/escopo/);
});
