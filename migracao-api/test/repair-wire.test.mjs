import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {nativeTraffic} from '../bridge/native-traffic.mjs';

const wire=await readFile(new URL('../bridge/repair-client.js',import.meta.url),'utf8');
const scope={sn:'SYNTHETIC',start_at:'2026-12-02T10:00:00Z',end_at:'2026-12-03T07:00'};
const profile={paths:{repairs:'/service/RepairFixture.json'}};
const contract={approved:true,method:'POST',encoding:'json',root:'list',total:'total',
  pageParam:'page',startParam:'start',limitParam:'limit',limit:100,wire:'compact-factory-v1',
  fields:{sn:'fixtureSerial',start_at:'fixtureFrom',end_at:'fixtureTo'}};

test('3012 wire sends factory clock and fixed typed flags without trusting HTTP 200',async()=>{
  let response={success:true,msgcode:'CMN-0000',statusvalue:'0',total:1,list:[{lotId:scope.sn}]};
  let calls=0;
  const fetch=async(url,options)=>{
    calls++;
    assert.equal(url.pathname,'/asymes/service/RepairFixture.json');
    assert.match(url.searchParams.get('_dc'),/^\d+$/);
    assert.deepEqual(JSON.parse(options.body),{
      procstep:'1',unDisassemble:false,fixtureSerial:'SYNTHETIC',fixtureFrom:'20261202070000',
      fixtureTo:'20261203070000',page:1,start:0,limit:100
    });
    return Response.json(response);
  };
  const read=runInNewContext(wire+'\nreadRepairs',{URL,URLSearchParams,AbortSignal,fetch,location:{origin:'http://mes.example.test'}});
  assert.equal((await read(profile,contract,scope)).rows.length,1);
  response={...response,statusvalue:'9'};
  await assert.rejects(read(profile,contract,scope),/Envelope/);
  await assert.rejects(read(profile,contract,{...scope,start_at:'2026-11-31T07:00'}),/escopo/);
  assert.equal(calls,2);
});

test('native observer exports HTTP shape, not form values, serials, headers or credentials',()=>{
  class Xhr extends EventTarget{
    open(){}
    setRequestHeader(){}
    send(){
      this.status=200;
      this.responseType='json';
      this.response={success:true,list:[{lotId:'PRIVATE-SN',secret:'do not expose'}]};
      this.dispatchEvent(new Event('loadend'));
    }
  }
  const path='/asymes/service/RepairFixture.json';
  globalThis.window={};
  globalThis.XMLHttpRequest=Xhr;
  globalThis.location=new URL('http://mes.fixture.test/asymes/home');
  try{
    assert.equal(nativeTraffic('start',[path]).active,true);
    const xhr=new Xhr();
    xhr.open('POST',path+'?_dc=12345&token=do-not-expose');
    xhr.setRequestHeader('Content-Type','application/json; charset=UTF-8');
    xhr.setRequestHeader('Authorization','do-not-expose');
    xhr.send('{"lotId":"PRIVATE-SN","credentialToken":"do-not-expose"}');
    const receipt=nativeTraffic('finish');
    assert.deepEqual(receipt.entries[0].bodyFields,[['lotId','string']]);
    assert.deepEqual(receipt.entries[0].queryNames,['_dc']);
    assert.equal(receipt.entries[0].contentType,'application/json');
    assert.doesNotMatch(JSON.stringify(receipt),/PRIVATE|do-not|secret|12345|credential/i);
  }finally{
    nativeTraffic('finish');
    delete globalThis.window;delete globalThis.XMLHttpRequest;delete globalThis.location;
  }
});

test('native observer compares page populations only in the same scope without exporting filter values',()=>{
  let data;
  class Xhr extends EventTarget{
    open(){}
    setRequestHeader(){}
    send(){
      this.status=200;
      this.responseType='json';
      this.response={success:true,msgcode:'CMN-0000',...data};
      this.dispatchEvent(new Event('loadend'));
    }
  }
  const path='/asymes/service/ClassFixture.json';
  globalThis.window={};
  globalThis.XMLHttpRequest=Xhr;
  globalThis.location=new URL('http://mes.fixture.test/asymes/home');
  try{
    nativeTraffic('start',[path]);
    const base={lineId:'PRIVATE-LINE',dateFrom:'20261202',dateTo:'20261203',startTimeZone:'07',endTimeZone:'07',
      prodModel:'PRIVATE-MODEL',limit:2};
    function request(filters,response){
      data=response;
      const xhr=new Xhr();
      xhr.open('POST',path);
      xhr.send(JSON.stringify({...base,...filters}));
    }
    const rows=[{lotId:'PRIVATE-SN-A',qty:1},{lotId:'PRIVATE-SN-B',qty:2}];
    request({page:1,start:0},{listTwo:rows});
    request({page:2,start:2},{listTwo:[...rows].reverse()});
    request({page:1,start:0,prodModel:'OTHER-PRIVATE-MODEL'},{listTwo:rows});
    request({page:1,start:0},{total:0});
    const {entries}=nativeTraffic('finish');
    assert.deepEqual(entries[1].transfer,{page:{page:2,start:2,limit:2},hasLine:true,hasModel:true,
      businessSuccess:true,total:'undefined',lists:{listTwo:{rows:2,samePopulationAs:1}}});
    assert.deepEqual(entries[2].transfer.lists.listTwo,{rows:2});
    assert.deepEqual(entries[3].transfer.lists,{});
    assert.equal(entries[3].transfer.total,'zero');
    assert.doesNotMatch(JSON.stringify(entries),/PRIVATE|20261202|20261203/);
  }finally{
    nativeTraffic('finish');
    delete globalThis.window;delete globalThis.XMLHttpRequest;delete globalThis.location;
  }
});

test('3012 retries one interrupted response without skipping or duplicating pages',async()=>{
  const offsets=[];
  let fail=true;
  const fetch=async(_url,options)=>{
    const body=JSON.parse(options.body);
    offsets.push(body.start);
    if(body.start===1&&fail){
      fail=false;
      return {status:0,ok:false};
    }
    return Response.json({success:true,msgcode:'CMN-0000',total:2,list:[
      {lotId:scope.sn,defectCode:'LAB'+body.start,...(body.start===0?{repairComment:'Synthetic'}:{})}
    ]});
  };
  const read=runInNewContext(wire+'\nreadRepairs',{URL,URLSearchParams,AbortSignal,fetch,location:{origin:'http://mes.example.test'}});
  const response=await read(profile,{...contract,limit:1},scope);
  assert.deepEqual(offsets,[0,1,1]);
  assert.deepEqual(Array.from(response.rows,row=>row.defectCode),['LAB0','LAB1']);
  let attempts=0;
  const down=runInNewContext(wire+'\nreadRepairs',{URL,URLSearchParams,AbortSignal,location:{origin:'http://mes.example.test'},
    fetch:async()=>{attempts++;return {status:0,ok:false};}});
  await assert.rejects(down(profile,contract,scope),/nenhuma resposta HTTP válida/);
  assert.equal(attempts,2);
});

test('3012 without an SN requires signed period scope and limits each request',async()=>{
  let calls=0;
  const read=runInNewContext(wire+'\nreadRepairs',{URL,URLSearchParams,AbortSignal,location:{origin:'http://mes.example.test'},
    fetch:async(_url,options)=>{
      calls++;
      assert.equal(Object.hasOwn(JSON.parse(options.body),'fixtureSerial'),false);
      return Response.json({success:true,msgcode:'CMN-0000',total:0,list:[]});
    }});
  const {sn,...period}=scope;
  await assert.rejects(read(profile,contract,period),/informe o SN/);
  await assert.rejects(read(profile,{...contract,periodOnly:true},{...period,end_at:'2026-12-12T00:00'}),/sete dias/);
  assert.equal((await read(profile,{...contract,periodOnly:true},period)).rows.length,0);
  assert.equal(calls,1);
});
