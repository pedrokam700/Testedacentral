import {profileFromCatalog} from './profile.mjs';
import {operations} from './allowed.mjs';
import {catalogDigest} from './contracts.mjs';

// Pin the reviewed private artifact by digest. The published source contains
// no internal host, URL or source contract values.
const catalog=document.querySelector('#catalog');
const connect=document.querySelector('#connect');
const status=document.querySelector('#action-status');
const byId=id=>document.getElementById(id);
const sessionLabels={unconfigured:'Aguardando catálogo',permission:'Aguardando permissão',closed:'Aba MES fechada',
  multiple:'Mais de uma aba do MES',login:'Login necessário',open:'Aba disponível · sessão ainda sem consulta verificada',
  verified:'Sessão verificada por consulta recente',reload:'A conexão com a guia será verificada na próxima leitura',
  sleeping:'Guia MES suspensa · a próxima leitura tentará retomá-la', 'not-home':'Abra a tela inicial do MES'};
const contractLabels={pending:'Pendente',disabled:'Desativado',invalid:'Pendente · contrato inválido'};
let storedProfile;
byId('connector-version').textContent='Versão '+chrome.runtime.getManifest().version;
async function refresh(){
  const {id:windowId}=await chrome.windows.getCurrent();
  const state=await chrome.runtime.sendMessage({type:'connector-state',windowId});
  if(!state || state.error){
    byId('connection').textContent='Estado do conector indisponível.';
    return;
  }
  const {profile}=await chrome.storage.local.get('profile');
  storedProfile=state.catalog?profile:undefined;
  byId('catalog-state').textContent=state.catalog?'Configurado neste perfil':'Pendente';
  byId('permission-state').textContent=state.permission?'Concedida':'Pendente';
  byId('session-state').textContent=sessionLabels[state.session]||'Indisponível';
  byId('contract-state').textContent=state.contract==='active'?'Ativo · revisão '+state.revision:contractLabels[state.contract];
  byId('api-state').textContent=state.catalog&&state.permission?[
    state.production?'3028 integral':'3028 resumo','3074','3022','2114',...(state.repairs?['3012']:[])
  ].join(' · '):'Aguardando configuração';
  byId('connection').textContent=state.releaseNote||(!state.catalog?'Configure o catálogo privado deste posto.':
    !state.permission?'Autorize o endereço já configurado.':
    state.session==='verified'?'Conexão MES verificada.':
    state.session==='open'?'Catálogo e permissão disponíveis.':sessionLabels[state.session]+'.');
  byId('catalog-options').open=!state.catalog||!state.permission;
  byId('contract-options').open=state.catalog&&state.permission&&state.contract!=='active';
  byId('fingerprint-label').hidden=state.hasTrustedKey===true;
  byId('disable').hidden=state.contract!=='active';
  byId('open-mes').hidden=!state.permission||['open','verified','multiple'].includes(state.session);
  connect.disabled=!(pending||storedProfile&&!state.permission);
}
byId('open-mes').onclick=async()=>{
  const {id:windowId}=await chrome.windows.getCurrent();
  const result=await chrome.runtime.sendMessage({type:'connector-open-mes',windowId});
  if(result?.error)status.textContent=result.error;
  else await refresh();
};
let pending;
catalog.onchange=async()=>{
  const file=catalog.files[0];
  pending=undefined;
  connect.disabled=true;
  if (!file){await refresh();return;}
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
  const profile=pending||storedProfile;
  if (!profile) return;
  connect.disabled=true;
  catalog.disabled=true;
  try {
    const origin=new URL(profile.origin);
    if (!await chrome.permissions.request({origins:[origin.protocol+'//'+origin.hostname+'/*']}))
      throw Error('Acesso ao endereço do MES não concedido.');
    const script={id:'ames-api-proof',matches:[origin.protocol+'//'+origin.hostname+'/asymes/*'],
      js:['mes-tab.js'],runAt:'document_idle'};
    const registered=await chrome.scripting.getRegisteredContentScripts({ids:[script.id]});
    if (registered.length) await chrome.scripting.updateContentScripts([script]);
    else await chrome.scripting.registerContentScripts([script]);
    await chrome.storage.local.set({profile});
    pending=undefined;
    catalog.value='';
    status.textContent='Permissão concedida.';
    await refresh();
  } catch(error) { status.textContent=error.message; }
  finally { catalog.disabled=false; await refresh().catch(()=>{}); }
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
      status.textContent='Metadados HTTP salvos sem registros do MES. Use o canal privado da equipe.';
    }catch(error){status.textContent=error.message;}
  };
}
const importButton=byId('import');
byId('contracts').onchange=()=>{importButton.disabled=!byId('contracts').files.length;};
importButton.onclick=async()=>{
  importButton.disabled=true;
  try{
    const file=document.querySelector('#contracts').files[0];
    if(!file || file.size>35000)throw Error('Selecione o pacote assinado fornecido pela equipe responsável.');
    const bundle=JSON.parse(await file.text());
    const trusted=document.querySelector('#fingerprint').value.trim().toLowerCase().replaceAll(' ','');
    const result=await chrome.runtime.sendMessage({type:'install-contracts',bundle,trusted});
    if(!result?.ok)throw Error(result?.error||'Instalação do contrato recusada.');
    byId('contracts').value='';
    byId('fingerprint').value='';
    status.textContent='Contratos instalados · revisão '+result.revision+'.';
    await refresh();
  }catch(error){status.textContent=error.message;}
  finally{importButton.disabled=!byId('contracts').files.length;}
};
document.querySelector('#disable').onclick=async()=>{
  const result=await chrome.runtime.sendMessage({type:'disable-contracts'});
  if(result?.ok)await refresh();
  status.textContent=result?.ok?'Contratos desativados neste posto.':result?.error||'Não foi possível desativar.';
};
await refresh().catch(()=>{byId('connection').textContent='Estado do conector indisponível.';});
