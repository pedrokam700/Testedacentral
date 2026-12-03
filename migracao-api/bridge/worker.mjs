const central='http://127.0.0.1:8876/Central-de-Controle-/';
let busy=false;
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if (message?.type!=='summary-proof' || sender.frameId!==0 || !sender.tab ||
      sender.url?.split(/[?#]/)[0]!==central) return;
  async function read(){
    if (busy) throw Error('Já há uma verificação 3028 em andamento.');
    busy=true;
    try {
      const {profile}=await chrome.storage.local.get('profile');
      if (!profile) throw Error('Configure o catálogo privado no conector API.');
      const origin=new URL(profile.origin);
      const tabs=await chrome.tabs.query({windowId:sender.tab.windowId,url:origin.protocol+'//'+origin.hostname+'/asymes/*'});
      const candidates=tabs.filter(tab=>{
        const url=new URL(tab.url);
        return url.origin===profile.origin && url.pathname==='/asymes/home' && !tab.discarded;
      });
      if (candidates.length!==1) throw Error('Mantenha uma única aba autenticada do A-MES nesta janela da edição API.');
      try {
        return await chrome.tabs.sendMessage(candidates[0].id,{type:'query-mes',operation:'production',filters:message.filters},{frameId:0});
      } catch { throw Error('Recarregue a aba autenticada do A-MES para ativar o conector.'); }
    } finally { busy=false; }
  }
  read().then(respond,error=>respond({error:error.message}));
  return true;
});
