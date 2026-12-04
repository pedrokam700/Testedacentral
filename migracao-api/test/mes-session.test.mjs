import assert from 'node:assert/strict';
import test from 'node:test';
import {inspectMesSession,readyMesTab} from '../bridge/mes-session.mjs';

const profile={origin:'http://127.0.0.1:9042'};
const home={id:8,windowId:4,url:profile.origin+'/asymes/home',status:'complete'};
const central='http://127.0.0.1:8876/Central-de-Controle-/';

function browser({tab=home,receiver=true}={}){
  const events=[];
  let state={...tab},active=7,receiving=receiver;
  const api={
    tabs:{
      query:async({active:onlyActive})=>onlyActive?[{id:active}]:[state],
      get:async()=>state,
      update:async(id,patch)=>{
        events.push(['activate',id,patch]);
        active=id;
        if(id===state.id)state={...state,discarded:false,frozen:false};
      },
      sendMessage:async(id,data,options)=>{
        events.push(['message',id,data.type,options]);
        if(!receiving)throw Error('No receiver');
        return {state:'open'};
      }
    },
    scripting:{executeScript:async options=>{events.push(['inject',options]);receiving=true;}}
  };
  return {api,events};
}

test('recovers the packaged receiver in the authorized main frame without sending a query',async()=>{
  const {api,events}=browser({receiver:false});
  assert.equal(await inspectMesSession(api,profile,4),'reload');
  assert.equal((await readyMesTab(api,profile,4)).id,home.id);
  await readyMesTab(api,profile,4);
  assert.deepEqual(events.filter(([kind])=>kind==='inject'),[
    ['inject',{target:{tabId:8,frameIds:[0]},files:['mes-tab.js']}]
  ]);
  assert.ok(events.every(([kind,,type])=>kind!=='message'||type==='mes-tab-state'));
});

test('restores one suspended tab and returns to the central tab without changing its reload policy',async()=>{
  const {api,events}=browser({tab:{...home,discarded:true},receiver:false});
  assert.equal(await inspectMesSession(api,profile,4),'sleeping');
  await assert.rejects(readyMesTab(api,profile,4,{activate:false}),{code:'mes-tab-sleeping'});
  assert.deepEqual(events,[]);
  assert.equal((await readyMesTab(api,profile,4)).id,8);
  assert.deepEqual(events.filter(([type])=>type==='activate'),[
    ['activate',8,{active:true}],['activate',7,{active:true}]
  ]);
});

test('fails closed on duplicate home, expired login or navigation outside the configured origin',async()=>{
  const {api,events}=browser();
  api.tabs.query=async()=>[home,{...home,id:10,discarded:true}];
  await assert.rejects(readyMesTab(api,profile,4),{code:'mes-tab-multiple'});
  api.tabs.query=async()=>[{...home,url:profile.origin+'/asymes/login'}];
  await assert.rejects(readyMesTab(api,profile,4),{code:'mes-login'});
  api.tabs.query=async()=>[home];
  api.tabs.get=async()=>({...home,url:'https://example.test/asymes/home'});
  await assert.rejects(readyMesTab(api,profile,4),{code:'mes-not-home'});
  assert.deepEqual(events,[]);
});

test('the worker serves capabilities during a live read while keeping other MES operations exclusive',async()=>{
  const {api}=browser();
  let listener,release;
  const baseSend=api.tabs.sendMessage;
  api.tabs.sendMessage=async(...args)=>args[1].type==='query-mes'
    ?new Promise(resolve=>{release=resolve;})
    :baseSend(...args);
  globalThis.chrome={...api,
    permissions:{contains:async()=>true},
    storage:{local:{get:async()=>({profile})}},
    runtime:{getURL:name=>'chrome-extension://fixture/'+name,getManifest:()=>({version:'0.6.1'}),
      onMessage:{addListener(handler){listener=handler;}}}
  };
  try{
    await import('../bridge/worker.mjs');
    const request=operation=>new Promise(resolve=>{
      const sender={url:central,frameId:0,tab:{id:7,windowId:4}};
      assert.equal(listener({type:'central-api-query',operation},sender,resolve),true);
    });
    const first=request('production');
    while(!release)await new Promise(resolve=>setImmediate(resolve));
    try{
      const cap=await request('capabilities');
      assert.equal(cap.permission,true);
      assert.equal(cap.connectorVersion,'0.6.1');
      assert.equal((await request('process')).code,'mes-busy');
    }finally{release({rows:[]});}
    assert.deepEqual(await first,{rows:[]});
  }finally{delete globalThis.chrome;}
});
