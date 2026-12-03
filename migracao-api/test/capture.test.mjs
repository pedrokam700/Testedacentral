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
