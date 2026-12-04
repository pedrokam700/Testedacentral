const presets={today:'today',previous:'previous_day',custom:'custom'};
const live=new Set(['starting','queued','running','in_progress','cancelling']);

export function createMonitorCollection(store,client,render){
  return async (lines,range=store.readingPeriod(),afterAdmission)=>{
    const session=store.sessionGeneration();
    const active=()=>store.sessionGeneration()===session;
    if(store.agent().apiCollection?.status==='starting')return;
    const scope={lines,start_at:range?.start,end_at:range?.end};
    store.updateAgent({apiCollection:{status:'starting',scope}});
    render();
    try{
      const preset=presets[range?.mode];
      if(!preset || !scope.start_at || !scope.end_at)throw Error('Selecione um período de leitura válido.');
      await client.collect(preset,{...scope,performance:store.agent().config?.performance||'balanced',
        max_failures:0,max_pcbas:0,defect_codes:[]});
    }catch(error){
      if(active()){
        store.updateAgent({apiCollection:{status:'rejected',scope,error:error.message}});
        render();
      }
      return;
    }
    if(!active())return;
    store.updateAgent({apiCollection:null});
    render();
    await afterAdmission?.();
  };
}

export function paintMonitorCollection(root,agent){
  if(!root)return;
  const request=agent.apiCollection||(agent.collectionSubmission?{status:'starting'}:null);
  const job=agent.job?.kind==='analysis'?agent.job:null;
  const state=request||job;
  const busy=request?.status==='starting'||live.has(agent.job?.status);
  const missing=agent.status!=='connected';
  for(const button of root.querySelectorAll('[data-line-one],[data-line-all],[data-reading-collect]'))button.disabled=busy||missing;
  const feedback=root.querySelector('[data-api-3028-feedback]');
  const progress=root.querySelector('[data-api-3028-progress]');
  if(!feedback||!progress)return;
  const labels={starting:'Coleta 3028 iniciada · verificando o conector e enviando para a fila.',
    queued:'Coleta 3028 na fila local · aguardando execução.', running:'Coleta 3028 em execução.',
    cancelling:'Cancelando a coleta 3028.', cancelled:'Coleta 3028 cancelada.',
    done:'Coleta 3028 concluída · revisão salva na base local.', error:'Falha na coleta 3028.',
    rejected:'Coleta 3028 não admitida.', skipped:'Coleta 3028 não executada.'};
  const scope=state?.scope;
  const start=scope?.start||scope?.start_at,end=scope?.end||scope?.end_at;
  const window=start&&end?`${scope.lines?.join(', ')||''} · ${start.replace('T',' ')} → ${end.replace('T',' ')}`:'';
  const message=state?[labels[state.status],state.message,state.error,
    !request&&state.status!=='done'?agent.error:'',window].filter(Boolean).join(' '):
    missing?'Coleta 3028 indisponível enquanto a base local estiver desconectada.':busy?'Há uma execução em andamento.':'Coleta 3028 pronta para a linha e o período selecionados.';
  if(feedback.textContent!==message)feedback.textContent=message;
  progress.hidden=!state||['rejected','skipped'].includes(state.status);
  if(Number.isFinite(state?.progress))progress.value=state.progress;
  else progress.removeAttribute('value');
}
