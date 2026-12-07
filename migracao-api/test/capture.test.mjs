import assert from 'node:assert/strict';
import test from 'node:test';
import {createProductionCollector} from '../overlay/production-capture.mjs';
import {inspect3028} from '../bridge/inspect-3028.mjs';

const grades=['summary','classification','grouped','detail'];
const period={line:'TAN10103',start:'2026-12-01T07:00',end:'2026-12-02T07:00',mode:'previous_day'};
const lineId=period.line;
const schema=Object.fromEntries(grades.map(grade=>[grade,{approved:true,limit:1,lineField:'lineId'}]));
const data={
  summary:[{lineId,qty:50,totalDefectQty:1}],
  classification:[{lineId,qty:50}],
  grouped:[{defectCode:'F1',qty:3}],
  detail:[{lineId,lotId:'TEST',productModel:'TEST-MODEL-A'},{lineId,lotId:'TEST',productModel:'TEST-MODEL-B'}]
};
const response=(grade,request)=>({request,total:data[grade].length,rows:data[grade].slice(request.start,request.start+request.limit)});

test('reads all four grids with reverse witnesses and one integral scope',async()=>{
  const sequence=[];
  const read=async(grade,params)=>{
    sequence.push(grade+params.page);
    assert.equal(params.lineId,lineId);
    assert.equal(params.dateFrom,'20261201');
    if (grade==='grouped'||grade==='detail') assert.equal(params.prodModel,'');
    else assert.ok(!Object.hasOwn(params,'prodModel'));
    return response(grade,params);
  };
  const collected=await createProductionCollector(read,schema)(period);
  assert.deepEqual(sequence,['summary1','classification1','grouped1','detail1','detail2',
    'detail2','detail1','grouped1','classification1','summary1']);
  assert.deepEqual(collected.counts,{summaryDefectiveUnits:1,nativeGroupedTotal:3,nativeOccurrences:2,uniquePcbas:1});
  assert.deepEqual(collected.grids.detail.map(r=>r.productModel),['TEST-MODEL-A','TEST-MODEL-B']);
});
test('requires reviewed contracts before transport and releases its local mutex after interruption',async()=>{
  let unlock,calls=0;
  const abort=new AbortController();
  const read=async(grade,params)=>{
    calls++;
    if (calls===1) await new Promise(resolve=>{unlock=resolve;});
    return response(grade,params);
  };
  await assert.rejects(createProductionCollector(read,{...schema,detail:{approved:false}})(period),/pendente/);
  assert.equal(calls,0);
  const collect=createProductionCollector(read,schema);
  const interrupted=collect(period,{signal:abort.signal});
  await assert.rejects(collect(period),/andamento/);
  abort.abort();
  unlock();
  await assert.rejects(interrupted,{name:'AbortError'});
  assert.equal((await collect(period)).counts.nativeOccurrences,2);
});
test('probe reads only private grid configuration, excluding records, query values and session data',()=>{
  const fake=Object.fromEntries(['grdListByConds','grdListByConds2','grdSum','grdListDetail'].map((itemId,i)=>[
    itemId,{itemId,isVisible:()=>true,columns:[{text:'Line Id',dataIndex:'lineId'}],
      getStore:()=>({pageSize:10,getRecords(){throw Error('do not read');},getProxy:()=>({
        url:'/asymes/service/Read'+i+'.json?token=secret',paramsAsJson:true,extraParams:{lineId:'secret'},
        actionMethods:{read:'POST'},reader:{root:'list',totalProperty:'total'}
      })})}
  ]));
  globalThis.window={Ext:{ComponentManager:{all:{items:Object.values(fake)}}}};
  globalThis.location=new URL('http://mes.example.test/asymes/home');
  try {
    const result=inspect3028();
    assert.equal(result.grids.detail.path,'/asymes/service/Read3.json');
    assert.deepEqual(result.grids.detail.filterNames,['lineId']);
    assert.equal(result.grids.detail.lineField,'lineId');
    assert.ok(!JSON.stringify(result).includes('secret'));
  } finally {delete globalThis.window;delete globalThis.location;}
});

test('each reviewed HTTP grade has an independent endpoint and response envelope',async()=>{
  const {createProductionReader}=await import('../overlay/production-http.mjs');
  const origin='http://mes.example.test';
  const approved=Object.fromEntries(grades.map(grade=>[grade,{approved:true,path:'/asymes/service/'+grade+'.json',
    method:'POST',encoding:grade==='detail'?'form':'json',root:'items',total:'count',
    pageParam:'page',startParam:'start',limitParam:'limit'}]));
  const read=createProductionReader(approved,{origin,fetcher:async(url,options)=>{
    assert.equal(url.origin,origin);
    assert.equal(options.redirect,'error');
    const grade=url.pathname.split('/').at(-1).replace('.json','');
    const request=grade==='detail'?Object.fromEntries(options.body):JSON.parse(options.body);
    const batch=response(grade,{start:Number(request.start),limit:Number(request.limit)});
    return new Response(JSON.stringify({success:true,msgcode:'CMN-0000',items:batch.rows,count:batch.total}),
      {headers:{'content-type':'text/plain'}});
  }});
  const received=await createProductionCollector(read,schema)(period);
  assert.equal(received.grids.detail.length,2);
  assert.throws(()=>createProductionReader({...approved,detail:{...approved.detail,path:'https://other.test/read.json'}},
    {origin}),/não aprovado/);
});

test('reviewed nonpaginated grades accept absent total and retain divergent legitimate counts',async()=>{
  const profile={...schema,classification:{...schema.classification,pagination:'single'},
    grouped:{...schema.grouped,pagination:'single'}};
  const detail=Array.from({length:175},(_,i)=>({lineId,lotId:'TEST-'+i,productModel:'MODEL-'+i%3}));
  const read=async(grade,params)=>{
    if(grade==='classification')return {request:params,total:null,rows:[{lineId,qty:16}]};
    if(grade==='grouped')return {request:params,total:null,rows:[{qty:64},{qty:122}]};
    if(grade==='detail')return {request:params,total:detail.length,rows:detail.slice(params.start,params.start+params.limit)};
    return {request:params,total:1,rows:[{lineId,qty:5,totalDefectQty:91}]};
  };
  const receipt=await createProductionCollector(read,{...profile,detail:{...schema.detail,limit:20}})(period);
  assert.equal(receipt.grids.summary[0].qty,5);
  assert.equal(receipt.counts.nativeOccurrences,175);
  assert.equal(receipt.counts.nativeGroupedTotal,186);
  assert.equal(receipt.counts.summaryDefectiveUnits,91);
  await assert.rejects(createProductionCollector(read,schema)(period),/resposta sem prova/);
});

test('3028 accepts only the observed summary envelope when the zero total omits the list',async()=>{
  const {createProductionReader}=await import('../overlay/production-http.mjs');
  const approved=Object.fromEntries(grades.map(grade=>[grade,{approved:true,path:'/asymes/service/'+grade+'.json',
    method:'POST',encoding:'json',root:'items',total:'count',pageParam:'page',startParam:'start',limitParam:'limit'}]));
  let payload={};
  const read=createProductionReader(approved,{origin:'http://mes.fixture.test',fetcher:async()=>
    Response.json({success:true,msgcode:'CMN-0000',...payload})});
  const request={lineId,dateFrom:'20260401',dateTo:'20260402',startTimeZone:'07',endTimeZone:'07',
    area:'TA',productionType:'LC',procstep:'1',page:1,start:0,limit:10};
  payload={count:0};
  await assert.rejects(read('summary',request),/lista ausente, total zero/);
  payload={count:0,statusvalue:'0'};
  assert.deepEqual((await read('summary',request)).rows,[]);
  await assert.rejects(read('summary',{...request,page:2,start:10}),/lista ausente/);
  const {area,productionType,...dependent}=request;
  await assert.rejects(read('detail',{...dependent,prodModel:'MODEL-A,MODEL-B',orderId:'',workShift:'ALL',procstep:1}),/lista ausente/);
  payload={count:0,statusvalue:'0',listTwo:[{qty:2}]};
  await assert.rejects(read('summary',request),/lista ausente/);
  payload={count:14,statusvalue:'0'};
  await assert.rejects(read('summary',request),/lista ausente, total inteiro positivo/);
  payload={count:0,items:[]};
  assert.deepEqual((await read('summary',request)).rows,[]);
  payload={count:0,items:null};
  assert.deepEqual((await read('summary',request)).rows,[]);
});

test('3028 follows disjoint native summary model scopes and keeps repeated occurrences',async()=>{
  const calls=[];
  const partition={...schema,summary:{...schema.summary,limit:10},grouped:{...schema.grouped,pagination:'single'}};
  const collect=createProductionCollector(async(grade,request)=>{
    calls.push([grade,request.prodModel]);
    const summary=[{lineId,prodModel:'MODEL-A'},{lineId,prodModel:'MODEL-B,MODEL-A'},
      {lineId,prodModel:'MODEL-A, MODEL-B'},{lineId,prodModel:'MODEL-C'}];
    const productModel=request.prodModel?.split(',')[0];
    const other=grade==='detail'?[{lineId,lotId:'LAB-SN',productModel}]:[];
    const rows=grade==='summary'?summary:other;
    return {request,total:grade==='grouped'?null:rows.length,rows};
  },partition);
  const result=await collect(period);
  assert.deepEqual(result.grids.detail.map(row=>row.productModel),['MODEL-B','MODEL-C']);
  assert.equal(result.grids.detail.length,2);
  assert.deepEqual(calls.filter(([grade])=>grade==='grouped').map(([,model])=>model),
    ['MODEL-B,MODEL-A','MODEL-C','MODEL-C','MODEL-B,MODEL-A']);
  const invalid=createProductionCollector(async(grade,request)=>{
    const rows=grade==='summary'?[{lineId,prodModel:'MODEL-A,MODEL-B'},{lineId,prodModel:'MODEL-B,MODEL-C'}]:[];
    return {request,total:rows.length,rows};
  },partition);
  await assert.rejects(invalid(period),/modelos? sobrepostos/);
});

test('3028 validates grouping by detail models when the summary is empty',async()=>{
  const calls=[];
  const profile={...schema,grouped:{...schema.grouped,lineField:null,pagination:'single'}};
  const grouped=[{defectCode:'F1',qty:7},{defectCode:'F2',qty:3}];
  const models={'TEST-MODEL-A':[{defectCode:'F1',qty:3},{defectCode:'F2',qty:3}],
    'TEST-MODEL-B':[{defectCode:'F1',qty:4}]};
  let change,wrongLine;
  const collect=createProductionCollector(async(grade,request)=>{
    if(grade==='detail'){
      const receipt=response(grade,request);
      if(wrongLine)receipt.rows=receipt.rows.map(row=>({...row,lineId:'TAN10101'}));
      return receipt;
    }
    if(grade!=='grouped')return {request,total:0,rows:[]};
    calls.push(request.prodModel);
    const rows=request.prodModel?models[request.prodModel]:grouped;
    return {request,total:null,rows:request.prodModel==='TEST-MODEL-B' && change
      ? [{defectCode:'F1',qty:5}] : rows};
  },profile);
  const result=await collect(period);
  assert.deepEqual(calls,['','','TEST-MODEL-A','TEST-MODEL-A','TEST-MODEL-B','TEST-MODEL-B']);
  assert.deepEqual(result.grids.grouped,grouped);
  assert.equal(result.counts.nativeGroupedTotal,10);
  assert.equal(result.counts.nativeOccurrences,2);
  change=true;
  await assert.rejects(collect(period),/população sem modelo diverge/);
  wrongLine=true;
  calls.length=0;
  await assert.rejects(collect(period),/linha da resposta/);
  assert.deepEqual(calls,['','']);
});

test('3028 retries a settled HTTP timeout once without retrying an uncertain dispatch',async()=>{
  let attempts=0,code='mes-http-timeout',continueRead=true;
  const progress=[];
  const collect=createProductionCollector(async(grade,request)=>{
    if(grade==='grouped' && (++attempts===1 || !continueRead))
      throw Object.assign(Error('Tempo excedido.'),{code});
    return response(grade,request);
  },schema);
  await collect(period,{progress:value=>progress.push(value.phase)});
  assert.equal(attempts,3); // first read, retry and reverse witness
  assert.equal(progress.filter(phase=>phase==='retrying').length,1);
  attempts=0;
  continueRead=false;
  await assert.rejects(collect(period),/Tempo excedido/);
  assert.equal(attempts,2);
  attempts=0;
  code='mes-query-timeout';
  await assert.rejects(collect(period),/Tempo excedido/);
  assert.equal(attempts,1);
});


test('2114 uses observed shifts without declaring a repeated or unconfirmed selector complete',async()=>{
  const {createMesClient}=await import('../../central-mes-api/mes-client.mjs');
  const profile={paths:{shifts:'/service/ShiftFixture.json'}};
  const first={list:[{key1:'FIXTURE_A'},{key1:'FIXTURE_B'}]};
  const calls=[];
  let pages=[];
  const client=createMesClient({profile,fetcher:async(_url,{body})=>{
    const params=JSON.parse(body);
    calls.push(params);
    const data=pages[params.page-1];
    if(data instanceof Error)throw data;
    return Response.json({success:true,msgcode:'CMN-0000',...data});
  }});
  pages=[first,first];
  assert.deepEqual(await client.shiftCatalog(),{rows:first.list,complete:false});
  assert.deepEqual(calls,[{page:1,start:0,limit:100},{page:2,start:100,limit:100}]);
  pages=[first,{list:[]}];
  assert.equal((await client.shiftCatalog()).complete,true);
  pages=[first,{list:[{key1:'FIXTURE_C'}]},{list:[]}];
  assert.deepEqual(await client.shiftCatalog(),{rows:[...first.list,{key1:'FIXTURE_C'}],complete:true});
  pages=[first,Error('transport unavailable')];
  assert.deepEqual(await client.shiftCatalog(),{rows:first.list,complete:false});
  pages=[{list:first.list,total:2}];
  assert.deepEqual(await client.shiftCatalog(),{rows:first.list,complete:true});
  pages=[{list:first.list,total:1}];
  await assert.rejects(client.shiftCatalog(),/total de turnos inconsistente/);
});

test('3012 diagnosis skips throwing ExtJS proxies, resolves only the unique visible match',()=>{
  const path='/asymes/service/RepairFixture.json';
  const target={isVisible:()=>true,isXType:name=>name==='gridpanel',getStore:()=>({pageSize:100,proxy:{url:path,
    actionMethods:{read:'POST'},reader:{root:'list',totalProperty:'total'}}})};
  const incompatible={isVisible:()=>true,getStore:()=>({proxy:{getUrl(){throw Error('fixture');}}})};
  const paging={...target,isXType:name=>name==='pagingtoolbar'};
  const view={...target,isXType:name=>name==='gridview'};
  globalThis.window={Ext:{ComponentManager:{all:{items:[incompatible,target,paging,view]}}}};
  globalThis.location=new URL('http://mes.example.test/asymes/home');
  try{
    const receipt=inspect3028(path);
    assert.equal(receipt.grids.repairs.path,path);
    assert.equal(receipt.grids.repairs.pageSize,100);
    window.Ext.ComponentManager.all.items.push({...target});
    assert.throws(()=>inspect3028(path),/Mais de uma grade/);
  }finally{delete globalThis.window;delete globalThis.location;}
});

test('3028 proves total-free grades with a final empty page and requires stable rereads',async()=>{
  const withProbe={...schema,classification:{approved:true,limit:2,lineField:null,pagination:'probe'},
    grouped:{approved:true,limit:2,lineField:null,pagination:'probe'}};
  const requests=[];
  const rows={classification:[{qty:20},{qty:31},{qty:42}],grouped:[{qty:10},{qty:15}]};
  const reader=async(grade,request)=>{
    requests.push(grade+request.page);
    if(rows[grade])return {request,total:null,rows:rows[grade].slice(request.start,request.start+request.limit)};
    return response(grade,request);
  };
  const collected=await createProductionCollector(reader,withProbe)(period);
  assert.equal(collected.grids.classification.length,3);
  assert.equal(collected.counts.nativeGroupedTotal,25);
  assert.equal(requests.filter(name=>name==='classification3').length,2);
  assert.equal(requests.filter(name=>name==='grouped2').length,2);
  let repeated=0;
  await assert.rejects(createProductionCollector(async(grade,request)=>{
    if(grade==='classification'){
      repeated++;
      return {request,total:null,rows:rows.classification.slice(0,2)};
    }
    return reader(grade,request);
  },withProbe)(period),/repetiu uma página/);
  assert.equal(repeated,2);
});

test('3028 diagnoses both total-free grades in the selected model scope without returning partial data',async()=>{
  const order=[];
  const active={...schema,classification:{...schema.classification,pagination:'probe'},
    grouped:{...schema.grouped,pagination:'probe'}};
  const read=async(grade,request)=>{
    order.push([grade,request.page,request.prodModel]);
    if(grade==='classification')return {request,total:null,rows:[{qty:50}]};
    if(grade==='grouped')throw Error('grouped · envelope inválido (lista com 24 linhas para limite 10).');
    if(grade==='summary')return {request,total:1,rows:[{lineId,prodModel:'MODEL-A,MODEL-B'}]};
    return {request,total:0,rows:[]};
  };
  const collect=createProductionCollector(read,active);
  await assert.rejects(collect(period),/classific.*repetiu/);
  assert.deepEqual(order.map(([grade])=>grade),['summary','classification','classification']);
  order.length=0;
  const sightings={};
  await assert.rejects(collect(period,{observe:(grade,result)=>{sightings[grade]=result;}}),error=>{
    assert.match(error.cause.failures.classification,/repetiu/);
    assert.match(error.cause.failures.grouped,/24 linhas para limite 10/);
    return true;
  });
  assert.deepEqual(order.slice(-4),[['grouped',1,'MODEL-A,MODEL-B'],['detail',1,'MODEL-A,MODEL-B'],
    ['detail',1,'MODEL-A,MODEL-B'],['summary',1,undefined]]);
  assert.deepEqual(sightings.detail,{rows:0,pages:1,distinctDefectCodes:0,distinctModels:0,modelSelected:true});
});

test('3028 only accepts a business-only aggregate envelope with explicit per-grade single-response approval',async()=>{
  const {createProductionReader}=await import('../overlay/production-http.mjs');
  const shared={approved:true,method:'POST',encoding:'json',pageParam:'page',startParam:'start',limitParam:'limit'};
  const routes=Object.fromEntries(grades.map(grade=>[grade,{
    ...shared,path:'/asymes/service/'+grade+'.json',root:grade==='classification'?'listTwo':'list',total:'total'
  }]));
  const first={lineId,dateFrom:'20261203',dateTo:'20261204',startTimeZone:'07',endTimeZone:'07',page:1,start:0,limit:10};
  const params={classification:{...first,area:'TA',productionType:'LC',procstep:'1'},
    grouped:{...first,prodModel:'MODEL-A,MODEL-B',orderId:'',workShift:'ALL',procstep:1}};
  const context={origin:'http://mes.fixture.test',fetcher:async()=>Response.json(payload)};
  const empty={success:true,statusvalue:'0',msgcode:'CMN-0000',msg:'',msgcate:''};
  let payload;
  for(const grade of Object.keys(params)){
    const route={...routes[grade],pagination:'single',total:null};
    const approved=createProductionReader({...routes,[grade]:{...route,emptyEnvelope:'omitted-list-v1'}},context);
    const original=createProductionReader({...routes,[grade]:{...route,pagination:'probe'}},context);
    payload=empty;
    assert.deepEqual((await approved(grade,params[grade])).rows,[]);
    await assert.rejects(original(grade,params[grade]),/lista ausente/);
    await assert.rejects(approved(grade,{...params[grade],page:2,start:10}),/lista ausente/);
    for(const unexpected of [{total:1},{statusvalue:0},{otherRows:[]}, {[route.root]:null}]){
      payload={...empty,...unexpected};
      await assert.rejects(approved(grade,params[grade]),/envelope inválido/);
    }
    payload={...empty,success:false};
    await assert.rejects(approved(grade,params[grade]),/sem sucesso/);
    payload={...empty,[route.root]:Array.from({length:24},(_,index)=>({qty:index}))};
    assert.equal((await approved(grade,params[grade])).rows.length,24);
    await assert.rejects(original(grade,params[grade]),/24 linhas para limite 10/);
  }
});

test('3028 reports grouped rows outside the page bound as counts without claiming the line is proved',async()=>{
  const {createProductionReader}=await import('../overlay/production-http.mjs');
  const routes=Object.fromEntries(grades.map(grade=>[grade,{approved:true,path:'/asymes/service/'+grade+'.json',
    method:'POST',encoding:'json',root:'list',total:'total',pageParam:'page',startParam:'start',limitParam:'limit'}]));
  routes.grouped={...routes.grouped,total:null,pagination:'probe'};
  const read=createProductionReader(routes,{origin:'http://mes.fixture.test',fetcher:async()=>Response.json({
    success:true,msgcode:'CMN-0000',statusvalue:'0',list:[{qty:5,defectCode:'PRIVATE',repairComment:'PRIVATE'},
      {qty:2,defectCode:'PRIVATE',lineId},{qty:1,defectCode:'PRIVATE-2',lineIdNew:'TAN10101'}]
  })});
  const request={lineId,dateFrom:'20261203',dateTo:'20261204',startTimeZone:'07',endTimeZone:'07',
    page:1,start:0,limit:2,procstep:1,orderId:'',prodModel:'',workShift:'ALL'};
  await assert.rejects(read('grouped',request),error=>{
    assert.deepEqual(error.observation,{rows:3,limit:2,modelSelected:false,explicitLineRows:1,
      otherLineRows:1,distinctDefectCodes:2,units:8});
    assert.ok(!JSON.stringify(error).includes('PRIVATE'));
    return true;
  });
});
