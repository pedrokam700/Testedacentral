import {profileFromCatalog} from './profile.mjs';
import {operations} from './allowed.mjs';

// Pin the reviewed private artifact by digest. The published source contains
// no internal host, URL or source contract values.
const approvedDigest='35763a99cc2a30dade5a4745230a56e833c2a03efb8af3466747230ace56f1ca';
const catalog=document.querySelector('#catalog');
const connect=document.querySelector('#connect');
const status=document.querySelector('[role=status]');
let pending;
catalog.onchange=async()=>{
  const file=catalog.files[0];
  pending=undefined;
  connect.disabled=true;
  if (!file) return;
  try {
    const bytes=await file.arrayBuffer();
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
    if (digest!==approvedDigest) throw Error('Selecione a revisão do catálogo indicada no guia desta edição.');
    const profile=profileFromCatalog(JSON.parse(new TextDecoder().decode(bytes)));
    if (catalog.files[0]!==file) return;
    pending={origin:profile.origin,paths:Object.fromEntries(operations.map(op=>[op,profile.paths[op]]))};
    const repair=JSON.parse(new TextDecoder().decode(bytes)).endpoints.find(item=>item.id==='defect-repair-query');
    if(repair?.path && /^\/service\/[A-Za-z0-9_]+\.json$/.test(repair.path))pending.paths.repairs=repair.path;
    status.textContent='Catálogo conferido.';
    connect.disabled=false;
  } catch(error) { if(catalog.files[0]===file)status.textContent=error.message; }
};
connect.onclick=async()=>{
  const profile=pending;
  if (!profile) return;
  connect.disabled=true;
  catalog.disabled=true;
  try {
    const origin=new URL(profile.origin);
    if (!await chrome.permissions.request({origins:[origin.protocol+'//'+origin.hostname+'/*']}))
      throw Error('Acesso ao endereço do MES não concedido.');
    const script={id:'ames-api-proof',matches:[origin.protocol+'//'+origin.hostname+'/asymes/*'],
      js:['mes-client.js','grid-client.js','repair-client.js','mes-tab.js'],runAt:'document_idle'};
    const registered=await chrome.scripting.getRegisteredContentScripts({ids:[script.id]});
    if (registered.length) await chrome.scripting.updateContentScripts([script]);
    else await chrome.scripting.registerContentScripts([script]);
    await chrome.storage.local.set({profile});
    status.textContent='Conectado. Recarregue a aba autenticada do MES e volte à Central API.';
  } catch(error) { status.textContent=error.message; }
  finally { connect.disabled=false; catalog.disabled=false; }
};

const inspect=document.querySelector('#inspect');
inspect.onclick=async()=>{
  inspect.disabled=true;
  try {
    const {id:windowId}=await chrome.windows.getCurrent();
    const response=await chrome.runtime.sendMessage({type:'inspect-3028',windowId});
    if(!response?.receipt) throw Error(response?.error || 'Configuração das grades indisponível.');
    const file=new Blob([JSON.stringify(response.receipt,null,2)],{type:'application/json'});
    const link=document.createElement('a');
    link.href=URL.createObjectURL(file);
    link.download='3028-configuracao-privada.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),10000);
    status.textContent='Configuração das quatro grades salva. Guarde o arquivo no canal privado.';
  } catch(error) {status.textContent=error.message;}
  finally {inspect.disabled=false;}
};
