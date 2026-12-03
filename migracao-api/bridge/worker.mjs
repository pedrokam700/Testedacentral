import {inspect3028} from './inspect-3028.mjs';
import {operations,gridNames} from './allowed.mjs';
import {approved3028,approved3012} from './approved-3028.mjs';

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
  const proof=message?.type==='central-api-query' && sender.frameId===0 && sender.tab && sender.url?.split(/[?#]/)[0]===central;
  const inspect=message?.type==='inspect-3028' && sender.url===settings && Number.isSafeInteger(message.windowId);
  if(!proof && !inspect) return;
  async function read(){
    if (busy) throw Error('Já há uma verificação 3028 em andamento.');
    busy=true;
    try {
      if (proof && message.operation==='capabilities') {
        const {profile}=await chrome.storage.local.get('profile');
        return {configured:!!profile, production:profile && approved3028 ? approved3028.schema : null,repairs:!!(profile?.paths?.repairs && approved3012)};
      }
      if(proof && message.operation==='open-mes'){
        const {profile}=await chrome.storage.local.get('profile');
        if(!profile)throw Error('Configure o catálogo privado no conector API.');
        const origin=new URL(profile.origin);
        const tabs=await chrome.tabs.query({windowId:sender.tab.windowId,url:origin.protocol+'//'+origin.hostname+'/asymes/*'});
        const tab=tabs.find(item=>item.url && new URL(item.url).origin===profile.origin &&
          new URL(item.url).pathname==='/asymes/home');
        if(tab)await chrome.tabs.update(tab.id,{active:true});
        else await chrome.tabs.create({url:profile.origin+'/asymes/home',windowId:sender.tab.windowId});
        return {ok:true};
      }
      if (proof && !operations.includes(message.operation) && message.operation!=='grid-3028' && !(message.operation==='repairs' && approved3012)) throw Error('Consulta não autorizada.');
      if (proof && message.operation==='grid-3028' &&
          (!approved3028 || !gridNames.includes(message.filters?.grade))) throw Error('Contratos integrais da 3028 pendentes.');
      const tab=await mesTab(proof?sender.tab.windowId:message.windowId);
      if(inspect) {
        const [execution]=await chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[0]},world:'MAIN',func:inspect3028});
        if(!execution?.result) throw Error('A configuração da tela 3028 não está disponível.');
        return {receipt:execution.result};
      }
      try {
        return await chrome.tabs.sendMessage(tab.id,{type:'query-mes',operation:message.operation,
          filters:message.filters,reviewed:message.operation==='grid-3028'?approved3028.routes:message.operation==='repairs'?approved3012:null},{frameId:0});
      } catch { throw Error('Recarregue a aba autenticada do A-MES para ativar o conector.'); }
    } finally {busy=false;}
  }
  read().then(respond,error=>respond({error:error.message}));
  return true;
});
