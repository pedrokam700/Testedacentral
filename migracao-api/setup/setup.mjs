import {networkMessage,readNetwork} from '/Central-de-Controle-/ames/api-migration/network-state.mjs';
const form=document.querySelector('form');
const status=document.querySelector('[role=status]');
const rules=document.querySelector('#rules');
function showResult(data){
  if(!data.rules)return;
  rules.value=data.rules;
  document.querySelector('#open-rules').href='https://console.firebase.google.com/project/'+
    encodeURIComponent(data.projectId)+'/firestore/rules';
  document.querySelector('#rules-card').hidden=false;
}
form.onsubmit=async event=>{
  event.preventDefault();
  const button=form.querySelector('button');
  button.disabled=true;
  try{
    const body=Object.fromEntries(new FormData(form));
    const response=await fetch('/configurar/firebase',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data=await response.json();
    if(!response.ok)throw Error(data.error||'Não foi possível salvar a configuração.');
    showResult(data);
    status.textContent='Configuração salva neste computador. Publique as regras no projeto de teste antes de entrar.';
  }catch(error){status.textContent=error.message;}
  finally{button.disabled=false;}
};
document.querySelector('#copy-rules').onclick=async()=>{
  try{await navigator.clipboard.writeText(rules.value);status.textContent='Regras copiadas.';}
  catch{rules.select();status.textContent='Use Ctrl+C para copiar as regras selecionadas.';}
};
try{
  const response=await fetch('/central-api-settings.json');
  const saved=await response.json();
  if(saved?.firebase){
    form.elements.webConfig.value=JSON.stringify(saved.firebase,null,2);
    form.elements.adminEmail.value=saved.adminEmail||'';
    form.elements.bootstrapUid.value=saved.bootstrapUid||'';
    status.textContent='Configuração local encontrada. Salve para gerar as regras novamente.';
  }
}catch{status.textContent='Configuração local indisponível.';}

const schedule=document.querySelector('#schedule');
const toggle=document.querySelector('#toggle-schedule');
const scheduleStatus=document.querySelector('#schedule-status');
function renderSchedule(enabled){
  toggle.textContent=enabled?'Desativar coleta em segundo plano':'Ativar coleta em segundo plano';
  scheduleStatus.textContent=enabled?'Agendamento autorizado para o usuário atual do Windows.':'Agendamento em segundo plano desativado.';
}
const runtime=await fetch('/central-api-runtime.json').then(res=>res.json()).catch(()=>null);
if(runtime?.scheduleAvailable){
  let enabled=runtime.schedule;
  schedule.hidden=false;
  renderSchedule(enabled);
  toggle.onclick=async()=>{
    toggle.disabled=true;
    try{
      const response=await fetch('/configurar/agenda',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({enabled:!enabled})});
      const data=await response.json();
      if(!response.ok)throw Error(data.error||'Agendamento indisponível.');
      enabled=data.enabled;
      renderSchedule(enabled);
    }catch(error){scheduleStatus.textContent=error.message;}
    finally{toggle.disabled=false;}
  };
}

const testNetwork=document.querySelector('#test-network');
const networkStatus=document.querySelector('#network-status');
testNetwork.onclick=async()=>{
  testNetwork.disabled=true;
  networkStatus.textContent='Verificando a rota…';
  try{
    networkStatus.textContent=networkMessage(await readNetwork());
  }  finally{testNetwork.disabled=false;}
};
