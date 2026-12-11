let lastVerified=0;
let reading=false;
const mesNeedsLogin=()=>[...document.querySelectorAll('input[type="password"]')].some(field=>field.getClientRects().length);
function onMesMessage(message,sender,reply){
  if(sender.id!==chrome.runtime.id || location.pathname!=='/asymes/home')return;
  if(message?.type==='mes-tab-state'){
    reply({state:mesNeedsLogin()?'login':Date.now()-lastVerified<300000?'verified':'open'});
    return;
  }
  if(message?.type!=='query-mes')return;
  if(reading){
    reply({error:'A guia do A-MES ainda está finalizando a leitura anterior.',code:'mes-busy'});
    return;
  }
  const timeRemaining=()=>{
    const remaining=message.expiresAt-Date.now();
    // Edge can round the shared clock differently in the worker and page.
    // The tolerated skew cannot extend the receiver's active read.
    if(!Number.isSafeInteger(message.expiresAt)||remaining<=0||remaining>27100)
      throw new DOMException('Prazo de leitura excedido.','TimeoutError');
    return Math.min(remaining,27000);
  };
  const fetcher=async(url,options)=>{
    const deadline=AbortSignal.timeout(timeRemaining());
    try{
      return await fetch(url,{...options,signal:options?.signal?AbortSignal.any([options.signal,deadline]):deadline});
    }catch(error){
      if(error?.name==='TimeoutError' && !deadline.aborted)
        throw Object.assign(Error('O servidor A-MES não respondeu à leitura no prazo.'),{code:'mes-http-timeout'});
      throw error;
    }
  };
  async function read(){
    const {profile}=await chrome.storage.local.get('profile');
    if(!profile || profile.origin!==location.origin)throw Error('Conexão não configurada para este MES.');
    if(mesNeedsLogin())throw Object.assign(Error('Entre novamente no A-MES na janela dedicada.'),{code:'mes-login'});
    timeRemaining();
    if(message.operation==='repairs')return readRepairs(profile,message.reviewed,message.filters,{fetcher});
    if(message.operation==='grid-3028'){
      const reader=createProductionReader(message.reviewed,{origin:location.origin,fetcher});
      return reader(message.filters.grade,message.filters.params);
    }
    const client=createMesClient({profile,fetcher});
    if(message.operation==='shifts')return client.shiftCatalog();
    return {rows:await client.query(message.operation,message.filters)};
  }
  reading=true;
  async function checkedRead(){
    try{
      const value=await read();
      timeRemaining();
      lastVerified=Date.now();
      return value;
    }finally{reading=false;}
  }
  checkedRead().then(reply,error=>reply(error.name==='TimeoutError'?
      {error:'O A-MES não concluiu a leitura no prazo.',code:'mes-query-timeout'}:
      {error:error.message,code:error.code,observation:error.observation}));
  return true;
}
chrome.runtime.onMessage.addListener(onMesMessage);
