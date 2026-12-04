const home='/asymes/home';
const checkTab={type:'mes-tab-state'};
const frame={frameId:0};
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const problem=(code,message)=>Object.assign(Error(message),{code});

async function bounded(request,ms,failure){
  let timer;
  try{
    return await Promise.race([request,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(failure),ms);
    })]);
  }finally{clearTimeout(timer);}
}

export const hostPattern=profile=>{
  const {protocol,hostname}=new URL(profile.origin);
  return protocol+'//'+hostname+'/*';
};
const sameOrigin=(tab,profile)=>tab?.url&&new URL(tab.url).origin===profile.origin;
const isHome=(tab,profile)=>sameOrigin(tab,profile)&&new URL(tab.url).pathname===home;
const isLogin=(tab,profile)=>sameOrigin(tab,profile)&&/^\/asymes\/login\/?$/i.test(new URL(tab.url).pathname);

export async function mesTabs(api,profile,windowId){
  const tabs=await api.tabs.query({windowId,url:hostPattern(profile)});
  return tabs.filter(tab=>sameOrigin(tab,profile)&&new URL(tab.url).pathname.startsWith('/asymes/'));
}

function selectHome(tabs,profile){
  const homes=tabs.filter(tab=>isHome(tab,profile));
  if(homes.length>1)return {state:'multiple'};
  if(homes.length===1)return {tab:homes[0]};
  return {state:tabs.some(tab=>isLogin(tab,profile))?'login':tabs.length?'not-home':'closed'};
}

async function receiveState(api,tab,probeLimit=1500){
  if(tab.discarded||tab.frozen)return 'sleeping';
  const response=await bounded(api.tabs.sendMessage(tab.id,checkTab,frame).catch(()=>null),probeLimit,null)
    .catch(()=>({state:'silent'}));
  return ['login','open','verified','silent'].includes(response?.state)?response.state:'reload';
}

export async function inspectMesSession(api,profile,windowId){
  const selection=selectHome(await mesTabs(api,profile,windowId),profile);
  if(!selection.tab)return selection.state;
  const state=await receiveState(api,selection.tab);
  return state==='silent'?'sleeping':state;
}

const stateErrors={
  multiple:['mes-tab-multiple','Mantenha uma única aba inicial do A-MES na janela da Central API.'],
  login:['mes-login','Entre novamente no A-MES na janela dedicada.'],
  'not-home':['mes-not-home','Abra a tela inicial do A-MES na janela dedicada.'],
  closed:['mes-tab-closed','Abra o A-MES na mesma janela da Central API.'],
  sleeping:['mes-tab-sleeping','A guia A-MES está suspensa e não pôde ser retomada nesta execução.'],
  reload:['mes-receiver','O conector não conseguiu restabelecer a comunicação com a guia A-MES.']
};
const sessionProblem=state=>problem(...stateErrors[state]);

export async function withMesTab(api,profile,windowId,run,{activate=true,wait=pause,probeLimit=1500}={}){
  const picked=selectHome(await mesTabs(api,profile,windowId),profile);
  if(!picked.tab)throw sessionProblem(picked.state);
  let tab=picked.tab;
  let previous;
  let activated=false;
  async function wake(){
    if(!activate||activated)throw sessionProblem('sleeping');
    [previous]=await api.tabs.query({windowId,active:true});
    activated=true;
    await bounded(api.tabs.update(tab.id,{active:true}),2200,sessionProblem('sleeping'));
  }
  async function waitForHome(){
    for(let attempt=0;attempt<24;attempt++){
      tab=await api.tabs.get(tab.id).catch(()=>null);
      if(!tab||tab.windowId!==windowId)throw sessionProblem('closed');
      if(isLogin(tab,profile))throw sessionProblem('login');
      if(!isHome(tab,profile))throw sessionProblem('not-home');
      if(!tab.discarded&&!tab.frozen&&tab.status!=='loading')return;
      await wait(250);
    }
    throw sessionProblem('sleeping');
  }
  async function handshake(){
    let state=await receiveState(api,tab,probeLimit);
    if(state!=='reload')return state;
    try{
      await bounded(api.scripting.executeScript({target:{tabId:tab.id,frameIds:[0]},files:['mes-tab.js']}),
        1800,sessionProblem('sleeping'));
    }catch(error){return error?.code==='mes-tab-sleeping'?'sleeping':'reload';}
    return receiveState(api,tab,probeLimit);
  }
  try{
    if(tab.discarded||tab.frozen)await wake();
    await waitForHome();
    let state=await handshake();
    // Edge can suspend a background tab without reporting Chrome's discarded flag.
    if(['silent','sleeping','reload'].includes(state)&&!activated&&activate){
      await wake();
      await waitForHome();
      state=await handshake();
    }
    if(state!=='open'&&state!=='verified')throw sessionProblem(state==='silent'?'sleeping':state);
    const current=selectHome(await mesTabs(api,profile,windowId),profile);
    if(!current.tab||current.tab.id!==tab.id)throw sessionProblem(current.state||'not-home');
    return await run(tab);
  }finally{
    if(activated&&previous?.id&&previous.id!==picked.tab.id){
      const [current]=await api.tabs.query({windowId,active:true}).catch(()=>[]);
      if(current?.id===picked.tab.id)
        await bounded(api.tabs.update(previous.id,{active:true}),1200,sessionProblem('sleeping')).catch(()=>{});
    }
  }
}

export async function sendMesQuery(api,tab,request,{duration=27000}={}){
  const expiresAt=Date.now()+duration;
  const interrupted=problem('mes-interrupted','A comunicação com o A-MES foi interrompida durante a leitura. Confira a sessão antes de repetir.');
  const timedOut=problem('mes-query-timeout','O A-MES não concluiu a leitura no prazo. Confira a guia e tente novamente.');
  const response=await bounded(api.tabs.sendMessage(tab.id,{...request,expiresAt},frame).catch(()=>{throw interrupted;}),duration,timedOut);
  if(response===undefined)throw interrupted;
  return response;
}
