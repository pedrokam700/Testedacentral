const home='/asymes/home';
const checkTab={type:'mes-tab-state'};
const frame={frameId:0};
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const problem=(code,message)=>Object.assign(Error(message),{code});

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

async function receiveState(api,tab){
  if(tab.discarded||tab.frozen)return 'sleeping';
  let timer;
  try{
    const response=await Promise.race([api.tabs.sendMessage(tab.id,checkTab,frame).catch(()=>null),
      new Promise(resolve=>{timer=setTimeout(()=>resolve(null),1500);})]);
    return ['login','open','verified'].includes(response?.state)?response.state:'reload';
  }finally{clearTimeout(timer);}
}

export async function inspectMesSession(api,profile,windowId){
  const selection=selectHome(await mesTabs(api,profile,windowId),profile);
  return selection.tab?receiveState(api,selection.tab):selection.state;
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

export async function readyMesTab(api,profile,windowId,{activate=true,wait=pause}={}){
  const picked=selectHome(await mesTabs(api,profile,windowId),profile);
  if(!picked.tab)throw sessionProblem(picked.state);
  let tab=picked.tab;
  let previous;
  let activated=false;
  try{
    if(tab.discarded||tab.frozen){
      if(!activate)throw sessionProblem('sleeping');
      [previous]=await api.tabs.query({windowId,active:true});
      await api.tabs.update(tab.id,{active:true});
      activated=true;
    }
    for(let attempt=0;attempt<24;attempt++){
      tab=await api.tabs.get(tab.id).catch(()=>null);
      if(!tab||tab.windowId!==windowId)throw sessionProblem('closed');
      if(isLogin(tab,profile))throw sessionProblem('login');
      if(!isHome(tab,profile))throw sessionProblem('not-home');
      if(!tab.discarded&&!tab.frozen&&tab.status!=='loading')break;
      if(attempt===23)throw sessionProblem('sleeping');
      await wait(250);
    }
    let state=await receiveState(api,tab);
    if(state==='reload'){
      try{await api.scripting.executeScript({target:{tabId:tab.id,frameIds:[0]},files:['mes-tab.js']});}
      catch{throw sessionProblem('reload');}
      state=await receiveState(api,tab);
    }
    if(state!=='open'&&state!=='verified')throw sessionProblem(state);
    const current=selectHome(await mesTabs(api,profile,windowId),profile);
    if(!current.tab||current.tab.id!==tab.id)throw sessionProblem(current.state||'not-home');
    return tab;
  }finally{
    if(activated&&previous?.id&&previous.id!==picked.tab.id){
      const [current]=await api.tabs.query({windowId,active:true}).catch(()=>[]);
      if(current?.id===picked.tab.id)await api.tabs.update(previous.id,{active:true}).catch(()=>{});
    }
  }
}
