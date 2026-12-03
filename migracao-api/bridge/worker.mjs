import {inspect3028} from './inspect-3028.mjs';

const central='http://127.0.0.1:8876/Central-de-Controle-/';
const settings=chrome.runtime.getURL('config.html');
let busy=false;

async function mesTab(windowId) {
  const {profile}=await chrome.storage.local.get('profile');
  if (!profile) throw Error('Configure o catálogo privado no conector API.');
  const origin=new URL(profile.origin);
  const tabs=await chrome.tabs.query({windowId,url:origin.protocol+'//'+origin.hostname+'/asymes/*'});
  const candidates=tabs.filter(tab=>{
    const url=new URL(tab.url);
    return url.origin===profile.origin && url.pathname==='/asymes/home' && !tab.discarded;
  });
  if (candidates.length!==1) throw Error('Mantenha uma única aba autenticada do A-MES nesta janela da edição API.');
  return candidates[0];
}

chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  const proof=message?.type==='summary-proof' && sender.frameId===0 && sender.tab && sender.url?.split(/[?#]/)[0]===central;
  const inspect=message?.type==='inspect-3028' && sender.url===settings && Number.isSafeInteger(message.windowId);
  if(!proof && !inspect) return;
  async function read(){
    if (busy) throw Error('Já há uma verificação 3028 em andamento.');
    busy=true;
    try {
      const tab=await mesTab(proof?sender.tab.windowId:message.windowId);
      if(inspect) {
        const [execution]=await chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[0]},world:'MAIN',func:inspect3028});
        if(!execution?.result) throw Error('A configuração da tela 3028 não está disponível.');
        return {receipt:execution.result};
      }
      try {
        return await chrome.tabs.sendMessage(tab.id,{type:'query-mes',operation:'production',filters:message.filters},{frameId:0});
      } catch { throw Error('Recarregue a aba autenticada do A-MES para ativar o conector.'); }
    } finally {busy=false;}
  }
  read().then(respond,error=>respond({error:error.message}));
  return true;
});
