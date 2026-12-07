import {inspect3028} from './inspect-3028.mjs';
import {operations,gridNames} from './allowed.mjs';
import {stageReleaseContract,verifyContracts} from './contracts.mjs';
import {nativeTraffic} from './native-traffic.mjs';
import {hostPattern,inspectMesSession,mesTabs,sendMesQuery,withMesTab} from './mes-session.mjs';

const central='http://127.0.0.1:8876/Central-de-Controle-/';
const settings=chrome.runtime.getURL('config.html');
let busy=false;
let pendingRelease;
function applyReleaseContract(){
  return pendingRelease??=(async()=>{
    const response=await fetch(chrome.runtime.getURL('contract-update.json'),{cache:'no-store'}).catch(()=>null);
    if(!response?.ok)return null;
    try{
      const raw=await response.text();
      if(raw.length>72000)throw Error('Contrato grande demais.');
      const keys=['profile','contractApproval','native3028','native3012'];
      const current=await chrome.storage.local.get(keys);
      const patch=await stageReleaseContract(JSON.parse(raw),current);
      if(patch)await chrome.storage.local.set(patch);
      return null;
    }catch{return 'A atualização do contrato não foi aplicada. O contrato anterior foi preservado.';}
  })();
}

async function withBrowserMesTab(profile,windowId,background,run) {
  if (!profile) throw Error('Configure o catálogo privado no conector API.');
  if(!await hasPermission(profile))throw Error('O Edge não concedeu acesso à origem configurada do A-MES.');
  return withMesTab(chrome,profile,windowId,run,{activate:!background});
}

const hasPermission=profile=>chrome.permissions.contains({origins:[hostPattern(profile)]});

async function connectorState(windowId){
  const releaseNote=await applyReleaseContract();
  const {profile,contractApproval,native3028,native3012}=await chrome.storage.local.get(
    ['profile','contractApproval','native3028','native3012']);
  if(!profile)return {catalog:false,permission:false,contract:'pending',session:'unconfigured'};
  const permission=await hasPermission(profile);
  const approval=contractApproval?.bundle?await verifyContracts(contractApproval.bundle,
    {trusted:contractApproval.trusted,profile,receipt:native3028,repairReceipt:native3012}).catch(()=>null):null;
  const session=permission?await inspectMesSession(chrome,profile,windowId):'permission';
  return {catalog:true,permission,session,production:!!approval?.production,repairs:!!approval?.repairs,
    contract:approval?'active':contractApproval?.bundle?'invalid':contractApproval?.trusted?'disabled':'pending',
    revision:approval?.revision??null,hasTrustedKey:!!contractApproval?.trusted,releaseNote};
}

chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  const proof=message?.type==='central-api-query' && sender.frameId===0 && sender.tab && sender.url?.split(/[?#]/)[0]===central;
  const background=message?.type==='central-api-query' && sender.frameId===0 && sender.tab &&
    sender.url===central+'coleta-api.html' && ['capabilities','open-mes','grid-3028'].includes(message.operation);
  const inspect=message?.type==='inspect-mes' && sender.url===settings && Number.isSafeInteger(message.windowId) &&
    ['3012','3028'].includes(message.view);
  const traffic=message?.type==='traffic-mes' && sender.url===settings && Number.isSafeInteger(message.windowId) &&
    ['start','finish'].includes(message.action);
  const manage=sender.url===settings && ['install-contracts','disable-contracts'].includes(message?.type);
  if(sender.url===settings && Number.isSafeInteger(message?.windowId) &&
     ['connector-state','connector-open-mes'].includes(message.type)){
    (async()=>{
      if(message.type==='connector-state')return connectorState(message.windowId);
      const {profile}=await chrome.storage.local.get('profile');
      if(!profile)throw Error('Configure o catálogo privado.');
      if(!await hasPermission(profile))throw Error('O Edge não concedeu acesso ao A-MES.');
      const tabs=await mesTabs(chrome,profile,message.windowId);
      const existing=tabs.find(tab=>new URL(tab.url).pathname==='/asymes/home')||tabs[0];
      if(existing)await chrome.tabs.update(existing.id,{active:true});
      else await chrome.tabs.create({url:profile.origin+'/asymes/home',windowId:message.windowId});
      return {ok:true};
    })().then(respond,()=>respond({error:'Não foi possível verificar ou abrir a sessão deste posto.'}));
    return true;
  }
  if(!proof && !background && !inspect && !manage && !traffic) return;
  async function read(){
    const passive=(proof||background)&&['capabilities','open-mes'].includes(message.operation);
    if (!passive&&busy)throw Object.assign(Error('O conector está ocupado com outra leitura ou diagnóstico do A-MES.'),{code:'mes-busy'});
    if(!passive)busy=true;
    try {
      await applyReleaseContract();
      const {profile,contractApproval,native3028,native3012}=await chrome.storage.local.get(['profile','contractApproval','native3028','native3012']);
      if(manage){
        if(message.type==='disable-contracts'){
          if(contractApproval)await chrome.storage.local.set({contractApproval:{...contractApproval,bundle:null}});
          return {ok:true};
        }
        const trusted=contractApproval?.trusted||message.trusted;
        if(!/^[a-f0-9]{64}$/.test(trusted||'') || message.trusted && message.trusted!==trusted)
          throw Error('Confira a impressão digital da chave da equipe por um canal separado.');
        const validated=await verifyContracts(message.bundle,{trusted,profile,receipt:native3028,repairReceipt:native3012});
        if(validated.revision<=(contractApproval?.revision||0))throw Error('Use uma revisão mais recente do pacote.');
        await chrome.storage.local.set({contractApproval:{trusted,bundle:message.bundle,revision:validated.revision}});
        return {ok:true,revision:validated.revision};
      }
      let approval;
      if(contractApproval?.bundle && (traffic||(proof||background)&&['capabilities','grid-3028','repairs'].includes(message.operation))){
        approval=await verifyContracts(contractApproval.bundle,{
          trusted:contractApproval.trusted,profile,receipt:native3028,repairReceipt:native3012
        }).catch(()=>null);
      }
      if ((proof||background) && message.operation==='capabilities') {
        const permission=profile?await hasPermission(profile):false;
        return {configured:!!profile,permission,contractRevision:approval?.revision||null,production:approval?.production?.schema||null,repairs:!!approval?.repairs,repairPeriod:approval?.repairs?.periodOnly===true,
          connectorVersion:chrome.runtime.getManifest().version};
      }
      if((proof||background) && message.operation==='open-mes'){
        if(!profile)throw Error('Configure o catálogo privado no conector API.');
        if(!await hasPermission(profile))throw Error('O Edge não concedeu acesso ao A-MES.');
        const tabs=await mesTabs(chrome,profile,sender.tab.windowId);
        const tab=tabs.find(item=>new URL(item.url).pathname==='/asymes/home')||tabs[0];
        if(tab && !background)await chrome.tabs.update(tab.id,{active:true});
        if(!tab)await chrome.tabs.create({url:profile.origin+'/asymes/home',windowId:sender.tab.windowId,active:!background});
        if(background)await chrome.windows.update(sender.tab.windowId,{state:'minimized'}).catch(()=>{});
        return {ok:true};
      }
      if(proof && message.operation==='native-summary'){
        return await withBrowserMesTab(profile,sender.tab.windowId,false,async tab=>{
          const status={production:!!native3028,repairs:!!native3012};
          for(const [kind,key,stored,repairPath] of [
            ['production','native3028',native3028,null],['repairs','native3012',native3012,profile?.paths?.repairs]
          ]){
            if(stored || kind==='repairs'&&!repairPath)continue;
            const [execution]=await chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[0]},world:'MAIN',
              func:inspect3028,args:[repairPath?'/asymes'+repairPath:null,true,true]});
            if(execution?.result?.grids){
              await chrome.storage.local.set({[key]:execution.result});
              status[kind]=true;
            }
          }
          return status;
        });
      }
      if (proof && !operations.includes(message.operation) && message.operation!=='grid-3028' && !(message.operation==='repairs' && approval?.repairs)) throw Error('Consulta não autorizada.');
      if ((proof||background) && message.operation==='grid-3028' &&
          (!approval?.production || !gridNames.includes(message.filters?.grade))) throw Error('Contratos integrais da 3028 pendentes.');
      const windowId=inspect||traffic?message.windowId:sender.tab.windowId;
      return await withBrowserMesTab(profile,windowId,background,async tab=>{
        if(traffic){
          const routes=approval?.production?.routes||native3028?.grids||{};
          const paths=[...Object.values(routes).map(grid=>grid.path),
            ...(profile?.paths?.repairs?['/asymes'+profile.paths.repairs]:[])];
          const [execution]=await chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[0]},world:'MAIN',
            func:nativeTraffic,args:[message.action,paths]});
          if(!execution?.result)throw Error('Nenhuma captura HTTP nesta aba do MES.');
          return execution.result;
        }
        if(inspect) {
          const repairPath=message.view==='3012' && profile?.paths?.repairs;
          if(message.view==='3012' && !repairPath)throw Error('Reimporte o catálogo privado nesta edição.');
          const [execution]=await chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[0]},world:'MAIN',
            func:inspect3028,args:[repairPath?'/asymes'+repairPath:null,true]});
          if(!execution?.result) throw Error('A configuração da consulta não está disponível.');
          if(execution.result.error)throw Error(execution.result.error);
          await chrome.storage.local.set({[message.view==='3028'?'native3028':'native3012']:execution.result});
          return {receipt:execution.result};
        }
        return sendMesQuery(chrome,tab,{type:'query-mes',operation:message.operation,
          filters:message.filters,reviewed:message.operation==='grid-3028'?approval.production.routes:message.operation==='repairs'?approval.repairs:null});
      });
    } finally {if(!passive)busy=false;}
  }
  read().then(respond,error=>respond({error:error.message,code:error.code}));
  return true;
});
