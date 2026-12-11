import {appendBackupControls} from './backup-controls.mjs';
import {browserQuery} from './connector.mjs';
import {readNetwork} from './network-state.mjs';
import {checks,qualifyPost} from './qualification.mjs';
import {jobLockName} from './jobs.mjs';

const servicesByStore=new WeakMap();
const versionPattern=/^\d{1,4}(?:\.\d{1,4}){2}$/;
async function installedBuild(){
  const response=await fetch('/api-build.json',{cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error('A revisão da Central API está indisponível.');
  const build=await response.json();
  if(build?.edition!=='API'||!(/^[a-f0-9]{40}$/).test(build.apiRevision||'')||!versionPattern.test(build.extensionVersion||''))
    throw Error('O serviço local não informou uma revisão reconhecida da Central API.');
  return {revision:build.apiRevision,extensionVersion:build.extensionVersion};
}
export function registerProofStorage(store,storage,firebase) {
  servicesByStore.set(store,{storage,firebase});
}

export function mountProof(root,store) {
  const service=servicesByStore.get(store);
  const period=store.readingPeriod();
  const line=store.context().line_id || store.preferredLine();
  if(!root || !service || !period || !line)return;
  const scope=[store.sessionGeneration(),line,period.start,period.end].join('|');
  if(root.dataset.scope===scope)return;
  root.dataset.scope=scope;
  root.replaceChildren();

  const form=document.createElement('form');
  const label=document.createElement('label');
  label.textContent='SN conhecido no período (opcional)';
  const sn=document.createElement('input');
  sn.maxLength=128;
  sn.autocomplete='off';
  label.append(sn);
  const button=document.createElement('button');
  button.className='button secondary';
  button.textContent='Homologar Central API';
  const cancel=document.createElement('button');
  cancel.className='button secondary';
  cancel.type='button';
  cancel.textContent='Cancelar verificação';
  cancel.hidden=true;
  const download=document.createElement('button');
  download.className='button secondary';
  download.type='button';
  download.textContent='Baixar diagnóstico';
  download.hidden=true;
  const status=document.createElement('p');
  status.setAttribute('role','status');
  status.textContent='A verificação usa a linha e o período selecionados. A 3012 também pode ser verificada pelo período quando o contrato permite. Informe um SN para validar vínculos, processo e histórico.';
  const list=document.createElement('ul');
  form.append(label,button,cancel,download);
  root.append(form,status,list);
  const connector=document.createElement('p');
  connector.setAttribute('role','status');
  connector.textContent='Verificando a revisão local e o conector.';
  root.append(connector);
  void Promise.allSettled([
    installedBuild(),browserQuery('capabilities',{},{signal:AbortSignal.timeout(8000)})
  ]).then(([runtime,extension])=>{
    const revision=runtime.status==='fulfilled'?'Revisão '+runtime.value.revision.slice(0,7)+'.':
      'A revisão da Central API não pôde ser lida.';
    const version=extension.status==='fulfilled'&&extension.value?.connectorVersion;
    const loaded=versionPattern.test(version||'')?'Conector '+version+' carregado.':
      'O conector não respondeu à verificação de versão nesta aba.';
    const mismatch=runtime.status==='fulfilled'&&version&&version!==runtime.value.extensionVersion;
    connector.textContent=[revision,loaded,mismatch?'Recarregue o conector no Edge e atualize a aba Central.':''].filter(Boolean).join(' ');
  });
  appendBackupControls(root,service.storage);
  form.onsubmit=async event=>{
    event.preventDefault();
    const serial=sn.value.trim();
    if(serial && !/^[^\s\x00-\x1f\x7f]{1,128}$/.test(serial)){
      status.textContent='Confira o SN informado.';
      return;
    }
    const owner=store.sessionGeneration();
    const visible=()=>owner===store.sessionGeneration() && root.dataset.scope===scope;
    const controller=new AbortController();
    cancel.onclick=()=>controller.abort();
    list.replaceChildren();
    button.disabled=true;
    cancel.hidden=false;
    download.hidden=true;
    download.onclick=null;
    status.textContent='Homologação em andamento.';
    try{
      const db=await service.storage();
      if(!visible())return;
      if(!navigator.locks)throw Error('A fila local está indisponível nesta aba.');
      const report=await navigator.locks.request(jobLockName(db.uid),{ifAvailable:true},lock=>lock?qualifyPost({
        period:{line,start:period.start,end:period.end},sn:serial,
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(480000)]),
        query:browserQuery,
        network:readNetwork,
        runtime:installedBuild,
        storage:()=>db.checkStorage(),
        projection:()=>db.checkProjectedPeriod(line,period.start,period.end),
        firebase:service.firebase,
        onStep(name,{detail}){
          if(!visible()){controller.abort();return;}
          const item=document.createElement('li');
          item.textContent=checks[name]+' · '+detail;
          list.append(item);
        }
      }):null);
      if(!visible())return;
      if(!report){status.textContent='Há uma coleta ou homologação em execução. Aguarde o término para verificar novamente.';return;}
      status.textContent='Verificação encerrada. Confira as etapas e baixe o diagnóstico consolidado.';
      download.hidden=false;
      download.onclick=()=>{
        const link=document.createElement('a');
        link.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
        link.download='central-api-homologacao.json';
        link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),10000);
      };
    }catch(error){
      if(visible())status.textContent=controller.signal.aborted?'Verificação cancelada.':
        error.name==='TimeoutError'?'A verificação atingiu o limite de tempo.':error.message;
    }finally{
      button.disabled=false;
      cancel.hidden=true;
    }
  };
}
