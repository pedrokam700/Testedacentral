import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname} from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright');
import assert from 'node:assert/strict';

const dist=new URL('../dist/',import.meta.url);
const build=JSON.parse(await readFile(new URL('api-build.json',dist),'utf8'));
const mount='/Central-de-Controle-/';
const types={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.json':'application/json',
  '.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=createServer(async(request,response)=>{
  const path=new URL(request.url,'http://localhost').pathname;
  const json=value=>response.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(value));
  if(path==='/central-api-settings.json')return json(null);
  if(path==='/api-build.json')return json(build);
  if(!path.startsWith(mount)||!/^[\w./-]+$/.test(path)||path.includes('..'))return response.writeHead(404).end();
  const file=path===mount?path+'index.html':path;
  const bytes=await readFile(new URL(file.slice(1),dist)).catch(()=>null);
  if(!bytes)return response.writeHead(404).end();
  return response.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'}).end(bytes);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const root=origin+mount;
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined});
  const context=await browser.newContext({serviceWorkers:'block'});
  const page=await context.newPage();
  const external=[];
  await context.route('**/*',route=>{
    if (route.request().url().startsWith(origin+'/')) return route.continue();
    external.push(new URL(route.request().url()).origin);
    return route.abort();
  });
  await page.goto(root);
  await page.waitForFunction(()=>Boolean(window.__centralAppImportError ||
    document.querySelector('#authLoginStatus')?.textContent.includes('Firebase de teste')));
  assert.equal(await page.evaluate(()=>Boolean(window.__centralLoginModuleReady)),false);
  const install=()=>{
    document.body.innerHTML='<div id="candidate"></div>';
    return (async()=>{
      const {createConsoleView,CANONICAL_VIEWS}=await import('./ames/console-view.mjs');
      const {createAmesStore}=await import('./ames/data/store.mjs');
      const {createMesIntegration}=await import('./ames/api-migration/integration.mjs');
      const {openStorage}=await import('./ames/api-migration/storage.mjs');
      const {createMesHistorySource}=await import('./ames/history-source.mjs');
      const {DATASETS}=await import('./ames/data/canonical.mjs');
      const store=createAmesStore();
      const uid='synthetic-lab-user';
      const db=await openStorage(uid);
      const identity=db.sourceId;
      const assertOwner=owner=>{if(owner!==uid)throw Error('Wrong synthetic account');};
      let view;
      const integration=createMesIntegration(store,{setDoc(){throw Error('must never publish');}},{changed:()=>view?.render(),checkAccount:async owner=>assertOwner(owner)});
      integration.start(uid);
      const history=createMesHistorySource(integration.sync,integration.client,store);
      view=createConsoleView(document.querySelector('#candidate'),store,{agentClient:integration.client,history,locale:()=> 'pt-BR'});
      view.render();
      const base={schema:'central-ames-v2',schema_version:2,source_id:identity,snapshot_id:'1',snapshot_revision:1,
        content_hash:'a'.repeat(64),line_id:'TAN10101',collected_at:'2024-01-02T12:00:00Z',
        summary:{period:{start_at:'2024-01-01T07:00',end_at:'2024-01-02T07:00',mode:'previous_day'},quantity:500},
        datasets:Object.fromEntries(DATASETS.map(dataset=>[dataset,[]])),
        coverage:Object.fromEntries(DATASETS.map(dataset=>[dataset,{stored_total:0,transport_complete:true}]))};
      const created=await db.saveRevision(base);
      const repeated=await db.saveRevision(base);
      let collision=false, otherOwner=false;
      try { await db.saveRevision({...base,summary:{...base.summary,quantity:501}}); } catch { collision=true; }
      const other=await openStorage('another-user');
      otherOwner=(await other.list('TAN10101')).length===0 && other.sourceId!==identity;
      other.close();
      db.close();
      const reopened=await openStorage(uid);
      const persisted=(await reopened.list('TAN10101'))[0]?.summary.quantity;
      const sameIdentity=reopened.sourceId===identity;
      reopened.close();
      window.caseData={store,integration,history,views:CANONICAL_VIEWS.map(row=>row[0])};
      return {created,repeated,collision,otherOwner,persisted,sameIdentity};
    })();
  };
  const checks=await page.evaluate(install);
  assert.deepEqual(checks,{created:true,repeated:false,collision:true,otherOwner:true,persisted:500,sameIdentity:true});
  await page.waitForFunction(()=>window.caseData?.store.agent().status==='connected');
  assert.equal(await page.evaluate(async()=>{
    const {history}=window.caseData;
    const rows=await history.list('TAN10101');
    return (await history.open(rows[0])).summary.quantity;
  }),500);
  const projected=await page.evaluate(async()=>{
    const {createProductionCollector}=await import('./ames/api-migration/production-capture.mjs');
    const {openStorage}=await import('./ames/api-migration/storage.mjs');
    const grades=['summary','classification','grouped','detail'];
    const schema=Object.fromEntries(grades.map(x=>[x,{approved:true,limit:1,lineField:'lineId'}]));
    const period={line:'TAN10102',start:'2024-01-01T07:00',end:'2024-01-02T07:00',mode:'custom'};
    const row={lineId:period.line,lotId:'TEST-PCBA',productModel:'TEST-MODEL',defectCode:'TEST-F01',
      defectOper:'LAB-TEST',defectTime:'2024-01-01T12:00:00-03:00',timeZone:12,repairComment:'primeira evidência'};
    const source={summary:[{lineId:period.line,qty:'10',totalDefectQty:1,fpy:'90%',checkFpy:'91%'}],
      classification:[{lineId:period.line,qty:10}],grouped:[{defectCode:'TEST-F01',qty:2}],
      detail:[row,{...row,repairComment:'outra evidência'}]};
    const read=async(grade,request)=>({request,total:source[grade].length,
      rows:structuredClone(source[grade].slice(request.start,request.start+request.limit))});
    const collect=createProductionCollector(read,schema);
    const database=await openStorage('synthetic-lab-user');
    try {
      const initial=await collect(period);
      const [one,repeat]=await Promise.all([database.saveProduction(initial,period),database.saveProduction(initial,period)]);
      source.detail[0]={...row,repairComment:'retificação'};
      const amended=await database.saveProduction(await collect(period),period);
      source.detail.shift();
      const removed=await database.saveProduction(await collect(period),period);
      source.detail.unshift({...row,repairComment:'retificação'});
      const reappeared=await database.saveProduction(await collect(period),period);
      const ids=payload=>payload.datasets.defects.map(item=>item.occurrence_id).sort();
      const same=(a,b)=>JSON.stringify(ids(a))===JSON.stringify(ids(b));
      const untouched=await database.list(period.line);
      const history=await window.caseData.history.list(period.line);
      const opened=await window.caseData.history.open(history.find(item=>item.snapshot_revision===1));
      const {readLocal}=await import('./ames/api-migration/local-reads.mjs');
      const selection=new URLSearchParams({line:period.line,snapshot_id:opened.snapshot_id,
        snapshot_revision:opened.snapshot_revision,source_id:opened.source_id});
      const exported=await readLocal(database,'/export/excel/download',selection);
      const workbook=globalThis.XLSX.read(await exported.arrayBuffer());
      const original=globalThis.XLSX.utils.sheet_to_json(workbook.Sheets.defects).map(item=>item.repair_comment).sort();
      if(JSON.stringify(original)!==JSON.stringify(['outra evidência','primeira evidência']))
        throw Error('A exportação não preservou os dados da revisão inicial.');
      if(globalThis.XLSX.utils.sheet_to_json(workbook.Sheets['Revisões'])[0].revisao!==1)
        throw Error('A exportação abriu uma revisão diferente.');
      selection.set('source_id','fixture-wrong-station');
      if((await readLocal(database,'/export/excel/download',selection)).status!==404)
        throw Error('A exportação aceitou uma origem diferente.');
      return {identityIndependent:one.payload.source_id.startsWith('api-'),sameContent:repeat.created===false,
        survivingIdentity:same(one.payload,amended.payload),removed:removed.payload.datasets.defects.length,
        reappeared:same(amended.payload,reappeared.payload),oldSame:same(one.payload,opened),
        initialComments:opened.datasets.defects.map(x=>x.repair_comment).sort(),revisions:untouched.length,
        counts:reappeared.payload.api_3028.counts};
    } finally {database.close();}
  });
  assert.deepEqual(projected,{identityIndependent:true,sameContent:true,survivingIdentity:true,removed:1,
    reappeared:true,oldSame:true,initialComments:['outra evidência','primeira evidência'],revisions:4,
    counts:{summaryDefectiveUnits:1,nativeGroupedTotal:2,nativeOccurrences:2,uniquePcbas:1}});
  const processCheck=await page.evaluate(async()=>{
    const {processContexts}=await import('./ames/api-migration/process-context.mjs');
    const {repairWindows,projectRepairs}=await import('./ames/api-migration/repairs.mjs');
    const scope={start_at:'2026-12-01T07:00:00',end_at:'2026-12-09T07:00:00'};
    const windows=repairWindows(scope);
    const rows=await projectRepairs([{lotId:'CASE-A',defectEntryTime:'20261201080000',defectCode:'LAB'}],windows[0]);
    let unclockedRejected=false;
    try{await projectRepairs([{lotId:'CASE-A',defectCode:'LAB'}],windows[0]);}catch{unclockedRejected=true;}
    const {openStorage}=await import('./ames/api-migration/storage.mjs');
    const db=await openStorage('local test for 3012');
    let receipt,repeat,persisted;
    try{
      await db.localPut('job','retry-job',{status:'running',checkpoints:{}});
      receipt=await db.saveRepairChunk('retry-job','first',rows);
      repeat=await db.saveRepairChunk('retry-job','first',[]);
      persisted=(await db.localList('repairs')).length;
    }finally{db.close();}
    const line='TAN10101';
    const base={pcba_sn:'CASE-A',line,operation_name:'Montagem',operation_code:'A5101',hist_seq:'0',operator_id:'LAB-A'};
    const event=(hour,transaction,extra={})=>({...base,event_time:'2026-12-01T'+hour+':00:00-03:00',transaction,...extra});
    const source=[
      event('07','END LOT'),event('08','END LOT',{operator_id:'BRM-LAB'}),event('10','REPAIR',{operation_code:'A6900',repair_action:'Main board repair'}),
      event('11','END LOT'),event('12','CHANGE CMF'),event('13','END LOT'),
      {...event('09','END LOT'),line:'TAN10102'}
    ];
    const defect={pcba_sn:'CASE-A',defect_key:'case-1',defect_code:'LAB',defect_time:'2026-12-01T09:00:00-03:00'};
    const [context]=processContexts([defect],source,line);
    const [unbounded]=processContexts([defect],source.filter(row=>row.transaction!=='CHANGE CMF'),line);
    const [unclassified]=processContexts([defect],source.map(row=>({...row,repair_action:null})),line);
    return {windows,receipt,repeat,persisted,unclockedRejected,previous:context.previous_event_time,
      returned:context.return_event_time,claimedGeneration:context.production_event_time??null,
      unbounded:unbounded.return_event_time??null,unclassified:unclassified.return_event_time??null};
  });
  assert.equal(processCheck.windows.length,2);
  assert.equal(processCheck.windows[0].end_at,'2026-12-08T06:59:59');
  assert.equal(processCheck.windows[1].start_at,'2026-12-08T07:00:00');
  assert.deepEqual([processCheck.receipt,processCheck.repeat,processCheck.persisted],[1,1,1]);
  assert.equal(processCheck.unclockedRejected,true);
  assert.equal(processCheck.previous,'2026-12-01T07:00:00-03:00');
  assert.equal(processCheck.returned,'2026-12-01T11:00:00-03:00');
  assert.equal(processCheck.claimedGeneration,null);
  assert.equal(processCheck.unbounded,null);
  assert.equal(processCheck.unclassified,null);
  const mountingCheck=await page.evaluate(async()=>{
    const {boardMountings}=await import('./ames/api-migration/mounting-3074.mjs');
    const sn='TEST-OWN-BOARD';
    const old={sn,snName:'PCBA',snBatchId:'LAB-OLD',createTime:'20261201080000',bindStatus:'N'};
    const newer={...old,snBatchId:'LAB-NEW',createTime:'20261202080000'};
    const active={...newer,bindStatus:'Y'};
    const component={sn:'TEST-NEW-LCD',snName:'Screen',matId:'MODEL-TEST',autCmf2:sn,snBatchId:'LAB-NEW',
      createTime:'20261202080100',updateTime:'20261202120100',bindStatus:'N'};
    const unrelated={...component,sn:'TEST-ANOTHER',autCmf2:'ANOTHER-BOARD'};
    const history=boardMountings([old,newer,newer,component,unrelated],sn);
    const current=boardMountings([old,active,{...component,bindStatus:'Y'}],sn);
    const ambiguous=boardMountings([old,newer,{...newer,snBatchId:'LAB-OTHER'},component],sn);
    const noBoard=boardMountings([component],sn);
    const conflict=boardMountings([old,active,{...component,bindStatus:'Y'},
      {...component,bindStatus:'Y',matId:'OTHER-CODE'}],sn);
    return {observed:history.cycles.length,last:history.last_recorded.components[0].item_sn,
      latestKnown:history.last_recorded.failure_mounting_proven,
      active:current.current.current_mounting_proven,
      ambiguous:ambiguous.last_recorded.batch_id,noBoard:noBoard.last_recorded.status,
      conflicts:conflict.current.status};
  });
  assert.deepEqual(mountingCheck,{observed:2,last:'TEST-NEW-LCD',latestKnown:false,active:true,
    ambiguous:null,noBoard:'unverified',conflicts:'unverified'});
  const expected=await page.evaluate(()=>window.caseData.views);
  assert.equal(expected.length,9);
  for (const id of expected) {
    await page.locator('[data-console-view="'+id+'"]').evaluate(item=>item.click());
    assert.equal(await page.locator('[data-console-pane="'+id+'"]').getAttribute('hidden'),null);
  }
  await page.locator('[data-console-view="monitor"]').evaluate(item=>item.click());
  const runtime={revision:build.apiRevision,extensionVersion:build.extensionVersion};
  await page.evaluate((extensionVersion)=>{
    addEventListener('message',event=>{
      if(event.data?.channel!=='central-api-read')return;
      const {id,operation,filters}=event.data;
      const result=operation==='capabilities'?{configured:true,permission:true,connectorVersion:extensionVersion}:
        operation==='production'?{rows:[{lineId:filters.line,qty:'100',fpy:'95%',totalDefectQty:5}]}:
        operation==='native-summary'?{production:true,repairs:true}:null;
      if(result)window.postMessage({channel:'central-api-result',id,result},location.origin);
    });
    document.querySelector('[data-api-proof] form button').click();
  },runtime.extensionVersion);
  const diagnostic=page.getByRole('button',{name:'Baixar diagnóstico'});
  await diagnostic.waitFor({state:'visible'});
  const downloaded=page.waitForEvent('download');
  await diagnostic.click();
  const file=await downloaded;
  const report=JSON.parse(await readFile(await file.path(),'utf8'));
  assert.equal(report.revision,runtime.revision);
  assert.equal(report.checks.runtime.state,'verified');
  assert.equal(report.checks.firebase.state,'verified');
  assert.equal(report.checks.storage.state,'verified');
  assert.equal(report.checks.native.state,'pending');
  assert.equal(report.checks.summary.state,'verified');
  assert.equal(report.checks.production.state,'blocked');
  assert.equal(report.checks.repairs.state,'untested');
  assert.doesNotMatch(JSON.stringify(report),/TAN10101|synthetic-lab-user|"rows"|95%/);
  const periodRepairs=await page.evaluate(async()=>{
    const {qualifyPost}=await import('./ames/api-migration/qualification.mjs');
    const period={line:'TAN10101',start:'2026-12-01T07:00',end:'2026-12-09T07:00'};
    const result=async repairPeriod=>{
      const calls=[];
      const order=[];
      const report=await qualifyPost({period,sn:'',storage:async()=>{},firebase:async()=>{},
        runtime:async()=>({revision:'a'.repeat(40),extensionVersion:'0.6.2'}),
        query:async(operation,filters)=>{
          order.push(operation);
          if(operation==='capabilities')return {configured:true,permission:true,repairs:true,repairPeriod,connectorVersion:'0.6.2'};
          if(operation==='repairs')calls.push(filters);
          return {rows:[]};
        }});
      return {state:report.checks.repairs.state,calls,materials:report.checks.materials.state,
        repairBeforeProduction:order.includes('repairs')&&order.indexOf('repairs')<order.indexOf('production')};
    };
    return {allowed:await result(true),denied:await result(false)};
  });
  assert.deepEqual(periodRepairs,{allowed:{state:'empty',materials:'untested',repairBeforeProduction:true,calls:[
    {start_at:'2026-12-01T07:00:00',end_at:'2026-12-08T06:59:59'},
    {start_at:'2026-12-08T07:00:00',end_at:'2026-12-09T07:00:00'}
  ]},denied:{state:'untested',materials:'untested',repairBeforeProduction:false,calls:[]}});
  const observedDebug=await page.evaluate(async()=>{
    const {createSnInvestigator}=await import('./ames/api-migration/sn-investigation.mjs');
    const sn='TEST-BOARD';
    const read=createSnInvestigator(async(operation,filters)=>{
      if(operation==='shifts')return {rows:[{key1:'KNOWN'}],complete:false};
      if(operation==='debug'&&filters.shift==='KNOWN')return {rows:[{lotId:sn,defectHistSeq:4,defectCode:'F-TEST'}]};
      return {rows:[]};
    });
    const result=await read({sn},{signal:new AbortController().signal,checkpoint:(_key,load)=>load()});
    return {status:result.trace_2114.status,sequence:result.api_evidence.debug[0].hist_seq,
      complete:result.api_evidence.debug_complete,warning:result.warnings.some(item=>item.includes('cobertura integral'))};
  });
  assert.deepEqual(observedDebug,{status:'partial',sequence:'4',complete:false,warning:true});
  const materialBlocks=await page.evaluate(async()=>{
    const {createSnInvestigator}=await import('./ames/api-migration/sn-investigation.mjs');
    const sn='TEST-BOARD';
    const materials=Array.from({length:5},(_,index)=>({sn:'LAB-PART-'+index,matId:'CODE-'+index,autCmf2:sn}));
    const calls=[],validated=[],checkpoints=new Map();
    const read=createSnInvestigator(async(operation,filters)=>{
      calls.push([operation,filters.sn]);
      if(operation==='materials'&&filters.sn===sn)return {rows:materials};
      if(operation==='shifts')return {rows:[{key1:'KNOWN'}],complete:true};
      return {rows:[]};
    },{partBlock:2});
    const options={signal:new AbortController().signal,checkpoint:async(key,load)=>{
      if(!checkpoints.has(key))checkpoints.set(key,await load());
      return checkpoints.get(key);
    },progress:async update=>{validated.push(update.completed);}};
    await read({sn},options);
    const firstCalls=calls.length;
    await read({sn},options);
    return {scanned:calls.filter(([op,value])=>op==='materials'&&value!==sn).length,
      progress:validated.slice(0,3),reusedCheckpoints:calls.length===firstCalls};
  });
  assert.deepEqual(materialBlocks,{scanned:5,progress:[0,2,4],reusedCheckpoints:true});
  const traceBlocks=await page.evaluate(async()=>{
    const {createTraceReader}=await import('./ames/api-migration/trace.mjs');
    const defects=[1,2,3].map(index=>({pcba_sn:'LAB-BOARD-'+index,product:'LAB-MODEL'}));
    const stages=[],calls=[];
    const trace=createTraceReader(async(operation,{sn})=>{
      calls.push([operation,sn]);
      return {rows:[{lotId:sn,histSeq:1,workingOperCode:'A6900',tranTime:'20261203083000'}]};
    },{boardBlock:2});
    const result=await trace({line_id:'TAN10101',datasets:{defects}},'process_only',{
      checkpoint:(_key,load)=>load(),signal:new AbortController().signal,progress:async step=>stages.push(step.completed)
    });
    return {scanned:calls.length,passages:result.rows.process_timeline.length,checkpoints:stages};
  });
  assert.deepEqual(traceBlocks,{scanned:3,passages:3,checkpoints:[0,2]});
  await page.evaluate(()=>{
    addEventListener('message',event=>{
      if(event.data?.channel!=='central-api-read'||['production','capabilities'].includes(event.data.operation))return;
      const {id,operation,filters}=event.data;
      const fixtures={
        materials:[
          {sn:'TEST-PART',autCmf2:'TEST-BOARD',matId:'TEST-CODE',bindStatus:'Y',createTime:'20240101140000'},
          ...(filters?.sn==='TEST-PART'?[{sn:'TEST-PART',autCmf2:'TEST-PREVIOUS',matId:'TEST-CODE',bindStatus:'N',
            createTime:'20240101100000',updateTime:'20240101130000'},
            {sn:'TEST-PART',autCmf2:'OTHER-CODE',matId:'DIFFERENT',bindStatus:'N',createTime:'20240101100000',updateTime:'20240101130000'}]:[])
        ],
        shifts:[{key1:'TEST-SHIFT'}],
        debug:[{lotId:filters?.sn,defectHistSeq:3,defectCode:'TEST-2114',defectDescription:'Teste debug'}],
        process:[{lotId:filters?.sn,histSeq:4,workingOperCode:'LAB',tranTime:'20240101150203',tranUserId:'LAB-1',tranUser:'Operador Teste'}]
      };
      window.postMessage({channel:'central-api-result',id,result:{rows:fixtures[operation]||[]}},location.origin);
    });
    document.querySelector('[data-console-view="sn"]').click();
    document.querySelector('[data-sn-form] input[name="sn"]').value='TEST-BOARD';
    document.querySelector('[data-sn-run]').click();
  });
  await page.waitForFunction(()=>window.caseData.store.agent().job?.status==='done');
  await page.waitForFunction(()=>document.querySelector('[data-api-sn-evidence]')?.textContent.includes('TEST-2114'));
  const jobs=await page.evaluate(async()=>{
    const {integration}=window.caseData;
    const client=integration.client;
    const page=await client.savedSnHistory({sn:'TEST-BOARD'});
    const entry=await client.openSavedSnHistory(page.items[0]);
    const names=await client.cachedReuseTechnicianNames({source_id:window.caseData.store.agent().capabilities.source_id,
      users:['LAB-1']});
    const cached=await client.cached3022Operators({sn:'TEST-BOARD'});
    const {buildLiveSnForensics}=await import('./ames/data/sn-forensics.mjs');
    const native=buildLiveSnForensics(entry.result);
    return {history:page.items.length,code:entry.result.api_evidence.debug[0].defect_code,
      unknownClock:entry.result.api_evidence.debug[0].defect_time===null,
      name:names[0]?.operator_name,cachedCount:cached.length,currentUnknown:native.current===null,
      prior:entry.result.trace_3074.reused_components[0].previous_pcbas};
  });
  assert.deepEqual(jobs,{history:1,code:'TEST-2114',unknownClock:true,name:'Operador Teste',cachedCount:1,
    currentUnknown:true,prior:['TEST-PREVIOUS']});
  const operation=await page.evaluate(async()=>{
    const {createJobEngine}=await import('./ames/api-migration/jobs.mjs');
    const {openStorage}=await import('./ames/api-migration/storage.mjs');
    const {readLocal}=await import('./ames/api-migration/local-reads.mjs');
    const db=await openStorage('portable-job-lab');
    const scopes=[];
    const readOps=[];
    const grades=['summary','classification','grouped','detail'];
    const schema=Object.fromEntries(grades.map(grade=>[grade,{approved:true,limit:10,lineField:'lineId'}]));
    const reads=async(op,filters)=>{
      readOps.push(op);
      if(op==='capabilities')return {configured:true,production:schema,repairs:true};
      if(op==='grid-3028'){
        const {grade,params}=filters;
        scopes.push([grade,params.lineId,params.prodModel??null]);
        const row={lineId:params.lineId,lotId:'TRACE-PCBA',productModel:'TRACE-MODEL',defectCode:'F-1',
          defectTime:'2024-01-01T10:00:00-03:00',timeZone:10};
        const evidence={summary:[{...row,qty:'10',fpy:'90%',totalDefectQty:1}],classification:[{...row,qty:10}],
          grouped:[{...row,qty:1}],detail:[row]}[grade];
        return {total:evidence.length,rows:evidence,request:params};
      }
      if(op==='materials'){
        const current={sn:'TRACE-MATERIAL',autCmf2:'TRACE-PCBA',matId:'TRACE-CODE',bindStatus:'Y',createTime:'20240101090000'};
        const prior={...current,autCmf2:'TRACE-OLD-BOARD',bindStatus:'N',createTime:'20231231220000',updateTime:'20240101080000'};
        const own={sn:'TRACE-PCBA',snName:'PCBA',snBatchId:'LAB-NEW',createTime:'20240101090000',lineId:'TAN10103',bindStatus:'Y'};
        return {rows:filters.sn==='TRACE-PCBA'?[current,own,
          {...own,snBatchId:'LAB-OLD',createTime:'20231231090000',bindStatus:'N'}]:
          [current,prior,{...prior,matId:'DIFFERENT-PART',autCmf2:'NO-MATCH'}]};
      }
      if(op==='repairs'){
        const defectAt='2024-01-01T10:00';
        const inWindow=filters.start_at.slice(0,16)<=defectAt&&filters.end_at.slice(0,16)>=defectAt;
        return {rows:inWindow?[{lotId:filters.sn,defectEntryTime:defectAt+':00-03:00',lineId:'TAN10103',
          defectCode:'F-REPAIR',repairUser:'USER-TRACE',repairComment:'Comentário sintético',repairTime:'2024-01-01T11:00:00-03:00'}]:[]};
      }
      if(op==='shifts')return {rows:[{key1:'SHIFT'}]};
      if(op==='debug')return {rows:[{lotId:filters.sn,defectHistSeq:8,defectCode:'F-OLD'}]};
      if(op==='process')return {rows:[filters.sn==='TRACE-OLD-BOARD'
        ? {lotId:filters.sn,histSeq:2,workingOperCode:'A6900',station:'OTHER-STATION',tranTime:'20240101101500',
          tranUserId:'USER-AT',tranUserName:'Analista Exemplo'}
        : {lotId:filters.sn,histSeq:1,workingOperCode:'TST',tranTime:'20240101090200'}]};
      throw Error('Fixture inesperada');
    };
    const engine=createJobEngine(db,reads);
    try {
      const body={preset:'custom',lines:['TAN10103'],start_at:'2024-01-01T07:00',end_at:'2024-01-02T07:00',request_id:'production'};
      await engine.production(body);
      await engine.production(body);
      await engine.runAvailable();
      const [base]=await db.list('TAN10103');
      await engine.trace({request_id:'trace',trace_mode:'full',snapshot_targets:{
        TAN10103:{source_id:db.sourceId,snapshot_id:base.snapshot_id,snapshot_revision:base.snapshot_revision,content_hash:base.content_hash}
      }});
      await engine.runAvailable();
      const [future,prior]=await db.list('TAN10103');
      await engine.production({...body,request_id:'repeat'});
      await engine.runAvailable();
      const originalTrace=await engine.lookup('trace');
      const callsBeforeResume=readOps.length;
      await db.localUpdate('job','trace',old=>({...old,status:'running',result:undefined}));
      await engine.runAvailable();
      const resumedWithoutReads=readOps.length===callsBeforeResume && (await engine.lookup('trace')).status==='done';
      await engine.repairs({sn:'TRACE-PCBA',start_at:'2024-01-01T07:00',end_at:'2024-01-02T07:00',request_id:'repair'});
      await engine.runAvailable();
      await db.localPut('setting','config',{ames_start_date:'2023-12-01'});
      readOps.length=0;
      await engine.trace({request_id:'history-3012',trace_mode:'history_only',snapshot_targets:{
        TAN10103:{source_id:db.sourceId,snapshot_id:future.snapshot_id,snapshot_revision:future.snapshot_revision,content_hash:future.content_hash}
      }});
      await engine.runAvailable();
      const repairReport=(await engine.lookup('history-3012')).result.deep_trace.TAN10103['3012'];
      const independentRepair=readOps.every(op=>op==='capabilities'||op==='repairs');
      const search=async(line,q)=>(await readLocal(db,'/cora/search',new URLSearchParams({line,q}))).results;
      const componentKnowledge=(await search('TAN10103','TRACE-MATERIAL TRACE-CODE'))[0];
      const otherLineKnowledge=await search('TAN10102','TRACE-MATERIAL');
      const repairKnowledge=(await search('TAN10103','F-REPAIR Comentário'))[0];
      const local=await readLocal(db,'/local/sn',new URLSearchParams({sn:'TRACE-OLD-BOARD'}));
      const excel=await readLocal(db,'/export/excel/download',new URLSearchParams({line:'TAN10103',snapshot_id:future.snapshot_id}));
      const workbook=globalThis.XLSX.read(await excel.arrayBuffer());
      const atBoundary=await readLocal(db,'/3012/history',new URLSearchParams({
        sn:'TRACE-OLD-BOARD',start_at:'2024-01-01',end_at:'2024-01-01T13:00Z'
      }));
      const {projectRepairs}=await import('./ames/api-migration/repairs.mjs');
      let rejectedScope=false;try{
        await projectRepairs([{lotId:'OTHER-SN',defectTime:'2024-01-01T10:00:00-03:00'}],
          {sn:'TRACE-PCBA',start_at:'2024-01-01T07:00',end_at:'2024-01-02T07:00'});
      }catch{rejectedScope=true;}
      const repairs=await db.localList('repairs');
      const olderBoards=Array.from({length:42},(_,index)=>'REPAIR-OLD-'+index);
      const extended={...future,datasets:{...future.datasets,material_reuse:future.datasets.material_reuse.map(row=>
        ({...row,previous_pcbas:olderBoards}))}};
      const completedBoards=new Set();
      const extendedRepairs=createJobEngine({...db,list:async()=>[extended]},async(op,filters)=>{
        if(op==='capabilities')return {repairs:true};
        if(op!=='repairs')throw Error('Consulta inesperada no histórico 3012');
        completedBoards.add(filters.sn);
        return {rows:[]};
      },{clock:()=>new Date('2024-01-02T15:00:00Z')});
      try{
        await extendedRepairs.trace({request_id:'history-3012-many-boards',trace_mode:'history_only',snapshot_targets:{
          TAN10103:{source_id:db.sourceId,snapshot_id:future.snapshot_id,snapshot_revision:future.snapshot_revision,content_hash:future.content_hash}
        }});
        await extendedRepairs.runAvailable();
      }finally{extendedRepairs.stop();}
      const extendedReport=(await engine.lookup('history-3012-many-boards')).result.deep_trace.TAN10103['3012'];
      if(completedBoards.size!==43 || extendedReport.completed!==43 || extendedReport.omitted!==0)
        throw Error('A consulta 3012 omitiu placas elegíveis.');
      await engine.sn({sn:'RESUME-TEST',request_id:'queued'});
      await engine.cancel('queued');
      await engine.runAvailable();
      const gradesBeforeMonitor=scopes.length;
      const foregroundCount=(await db.list('TAN10103')).length;
      const atomic=await engine.production({...body,request_id:'atomic'});
      await db.localUpdate('job','atomic',old=>({...old,status:'running'}));
      const {createProductionCollector}=await import('./ames/api-migration/production-capture.mjs');
      const recoverablePeriod={...atomic.scope,line:'TAN10103'};
      const captured=await createProductionCollector((grade,params)=>reads('grid-3028',{grade,params}),schema)(recoverablePeriod);
      await db.saveProduction(captured,recoverablePeriod,{jobId:'atomic'});
      const beforeResume=readOps.length;
      await engine.runAvailable();
      const atomicRecovered=readOps.length===beforeResume&&(await engine.lookup('atomic')).status==='done';
      let monitorStepped=false;
      let clockMs=Date.parse('2024-01-01T12:00:00-03:00');
      const monitorRead=(op,filters,options)=>op==='grid-3028'
        ? Promise.resolve({rows:[],total:0,request:filters.params}) : reads(op,filters,options);
      const monitor=createJobEngine(db,monitorRead,{background:true,scheduledOnly:true,clock:()=>new Date(clockMs),
        updated:()=>{monitorStepped=true;},interval:30});
      Object.defineProperty(document,'hidden',{value:true,configurable:true});
      try{
        await engine.sn({sn:'PENDING-MANUAL-SN',request_id:'manual-pending'});
        await monitor.monitor(true,{lines:['TAN10103'],interval_minutes:5});
        clockMs+=300000;
        monitor.start();
        for(let i=0;i<100&&!monitorStepped;i++)await new Promise(resolve=>setTimeout(resolve,40));
        const scheduled=(await monitor.list()).find(job=>job.scope.scheduled);
        monitorStepped=scheduled?.status==='done' && (await engine.lookup('manual-pending')).status==='queued';
      }finally{
        monitor.stop();
        delete document.hidden;
      }
      for(const sheet of ['INDICADORES','ANALISE','DETALHES_INDICADORES','CONTEXTOS_3022']){
        if(!workbook.Sheets[sheet])throw Error('Aba ausente '+sheet);
      }
      const repairSheet=globalThis.XLSX.utils.sheet_to_json(workbook.Sheets.REPAROS_3012);
      const analyses=globalThis.XLSX.utils.sheet_to_json(workbook.Sheets.ANALISE);
      return {grades:gradesBeforeMonitor,saved:foregroundCount,monitorStepped,atomicRecovered,
        stableId:prior.datasets.defects[0].occurrence_id===future.datasets.defects[0].occurrence_id,
        matches:future.datasets.material_reuse[0]?.previous_pcbas,
        historicalTime:future.datasets.pcba_history[0]?.defect_time,
        process:future.datasets.process_timeline[0]?.event_time,
        status:originalTrace.status,cancelled:(await engine.lookup('queued')).status,
        rejectedScope,repairComment:repairs[0]?.repair_comment,repairAuthor:repairs[0]?.repair_user,
        repairName:repairs[0]?.repair_user_name,
        independentRepair,resumedWithoutReads,repairBoards:repairReport.completed,repairCoverage:repairReport.status,
        componentKnowledge:componentKnowledge?.source,otherLineKnowledge:otherLineKnowledge.length,
        repairKnowledge:repairKnowledge?.source,localRepairs:local.repair_3012.length,excludedBoundary:atBoundary.rows.length,
        previousDebug:future.datasets.history_contexts[0]?.historical_pcba,previousClock:future.datasets.history_contexts[0]?.defect_time,
        exportTop:!!workbook.Sheets.TOP3_FPY,exportMaterial:!!workbook.Sheets.HIST_MATERIAL,
        exportMountings:analyses[0]?.['Montagens conhecidas'],
        exportRepair:repairSheet.length,atExport:repairSheet.find(row=>row.PCBA==='TRACE-OLD-BOARD')?.['A6900 na janela 3022'],
        atRole:local.process_events[0]?.station};
    } finally {engine.stop();db.close();}
  });
  assert.deepEqual(operation,{grades:16,saved:2,monitorStepped:true,atomicRecovered:true,stableId:true,matches:['TRACE-OLD-BOARD'],
    historicalTime:null,process:'2024-01-01T09:02:00',status:'done',cancelled:'cancelled',
    rejectedScope:true,repairComment:'Comentário sintético',repairAuthor:'USER-TRACE',repairName:null,
    independentRepair:true,resumedWithoutReads:true,repairBoards:2,repairCoverage:'partial',componentKnowledge:'3074 · vínculo',
    otherLineKnowledge:0,repairKnowledge:'3012 · registro de reparo',localRepairs:1,excludedBoundary:0,
    previousDebug:'TRACE-OLD-BOARD',previousClock:null,exportTop:true,exportMaterial:true,exportMountings:2,exportRepair:2,
    atExport:'Analista Exemplo',atRole:'A6900'});
  await context.setOffline(true);
  assert.equal(await page.evaluate(async()=>{
    const r=await window.caseData.integration.client.savedSnHistory({sn:'TEST-BOARD'});
    return r.items.length;
  }),1);
  await context.setOffline(false);
  const backup=await page.evaluate(async()=>{
    const {openStorage}=await import('./ames/api-migration/storage.mjs');
    const {encryptBackup,decryptBackup}=await import('./ames/api-migration/backup.mjs');
    const db=await openStorage('synthetic-lab-user');
    try {
      const original=await db.exportBackup();
      const encrypted=await encryptBackup(original,'fixture passphrase long enough');
      const archive=await decryptBackup(encrypted,'fixture passphrase long enough');
      let rejected=false;try {await decryptBackup(encrypted,'incorrect test phrase');}catch{rejected=true;}
      const {count:restored}=await db.restoreBackup(archive);
      return {rejected,restored,containsNoSerial:!JSON.stringify(encrypted).includes('TEST-BOARD')};
    } finally {db.close();}
  });
  assert.deepEqual(backup,{rejected:true,restored:5,containsNoSerial:true});
  assert.ok(!external.some(origin=>origin.includes(':8765') || /googleapis|firebaseio|firebaseapp/.test(origin)),external.join(', '));
  console.log('Chromium: proteção Firebase, nove telas, histórico canônico, quatro grades 3028, retificação e reaparecimento sintéticos, fila SN e histórico, backup criptografado, isolamento por conta e reabertura IndexedDB.');
} finally {
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
