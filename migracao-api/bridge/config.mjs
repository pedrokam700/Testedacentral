import {profileFromCatalog} from './profile.mjs';
import {operations} from './allowed.mjs';
import {catalogDigest} from './contracts.mjs';

// Pin the reviewed private artifact by digest. The published source contains
// no internal host, URL or source contract values.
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
    if (digest!==catalogDigest) throw Error('Selecione a revisão do catálogo indicada no guia desta edição.');
    const source=JSON.parse(new TextDecoder().decode(bytes));
    const profile=profileFromCatalog(source);
    if (catalog.files[0]!==file) return;
    pending={origin:profile.origin,catalogDigest,paths:Object.fromEntries(operations.map(op=>[op,profile.paths[op]]))};
    for(const [key,id] of [['repairs','defect-repair-query'],['classification','fpy-second-list']]){
      const entry=source.endpoints.find(entry=>entry.id===id);
      if(entry?.path && /^\/service\/[A-Za-z0-9_]+\.json$/.test(entry.path))pending.paths[key]=entry.path;
    }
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

async function saveDiagnostic(button,view){
  button.disabled=true;
  try {
    const {id:windowId}=await chrome.windows.getCurrent();
    const response=await chrome.runtime.sendMessage({type:'inspect-mes',windowId,view});
    if(!response?.receipt) throw Error(response?.error || 'Configuração da consulta indisponível.');
    const file=new Blob([JSON.stringify(response.receipt,null,2)],{type:'application/json'});
    const link=document.createElement('a');
    link.href=URL.createObjectURL(file);
    link.download=view+'-configuracao-privada.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),10000);
    status.textContent='Configuração salva. Compartilhe o diagnóstico no canal privado da equipe.';
  } catch(error) {status.textContent=error.message;}
  finally {button.disabled=false;}
}
for(const view of ['3028','3012']){
  const button=document.querySelector('#inspect-'+view);
  button.onclick=()=>saveDiagnostic(button,view);
}
for(const action of ['start','finish']){
  document.querySelector('#traffic-'+action).onclick=async()=>{
    try{
      const {id:windowId}=await chrome.windows.getCurrent();
      const receipt=await chrome.runtime.sendMessage({type:'traffic-mes',windowId,action});
      if(action==='start'&&receipt?.active){
        status.textContent='Capture a 3028 e a 3012 na aba do MES e volte para salvar os metadados.';
        return;
      }
      if(!receipt?.entries?.length)throw Error(receipt?.error||'Nenhuma requisição reconhecida nesta captura.');
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([JSON.stringify(receipt,null,2)],{type:'application/json'}));
      link.download='mes-metadados-http-privados.json';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),10000);
      status.textContent='Metadados HTTP salvos sem valores do MES. Use o canal privado da equipe.';
    }catch(error){status.textContent=error.message;}
  };
}
const importButton=document.querySelector('#import');
importButton.onclick=async()=>{
  importButton.disabled=true;
  try{
    const file=document.querySelector('#contracts').files[0];
    if(!file || file.size>35000)throw Error('Selecione o pacote assinado fornecido pela equipe responsável.');
    const bundle=JSON.parse(await file.text());
    const trusted=document.querySelector('#fingerprint').value.trim().toLowerCase().replaceAll(' ','');
    const result=await chrome.runtime.sendMessage({type:'install-contracts',bundle,trusted});
    if(!result?.ok)throw Error(result?.error||'Instalação do contrato recusada.');
    status.textContent='Contratos instalados · revisão '+result.revision+'.';
  }catch(error){status.textContent=error.message;}
  finally{importButton.disabled=false;}
};
document.querySelector('#disable').onclick=async()=>{
  const result=await chrome.runtime.sendMessage({type:'disable-contracts'});
  status.textContent=result?.ok?'Contratos desativados neste posto.':result?.error||'Não foi possível desativar.';
};
const {contractApproval}=await chrome.storage.local.get('contractApproval');
if(contractApproval?.trusted){
  document.querySelector('#fingerprint').placeholder='Chave deste posto já conferida';
  status.textContent=contractApproval.bundle?'Contratos instalados · revisão '+contractApproval.revision+'.':'Contratos desativados neste posto.';
}
