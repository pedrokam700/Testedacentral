let lastVerified=0;
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if(sender.id!==chrome.runtime.id || location.pathname!=='/asymes/home')return;
  if(message?.type==='mes-tab-state'){
    const login=[...document.querySelectorAll('input[type="password"]')].some(field=>field.getClientRects().length);
    reply({state:login?'login':Date.now()-lastVerified<300000?'verified':'open'});
    return;
  }
  if(message?.type!=='query-mes')return;
  async function read(){
    const {profile}=await chrome.storage.local.get('profile');
    if(!profile || profile.origin!==location.origin)throw Error('Conexão não configurada para este MES.');
    if(message.operation==='repairs')return readRepairs(profile,message.reviewed,message.filters);
    if(message.operation==='grid-3028'){
      const reader=createProductionReader(message.reviewed,{origin:location.origin});
      return reader(message.filters.grade,message.filters.params);
    }
    return {rows:await createMesClient({profile}).query(message.operation,message.filters)};
  }
  read().then(value=>{lastVerified=Date.now();reply(value);},
    error=>reply({error:error.name==='TimeoutError'?'Tempo de consulta excedido.':error.message}));
  return true;
});
