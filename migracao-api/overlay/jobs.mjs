import {projectRepairs,repairClock} from './repairs.mjs';
import {createTraceReader} from './trace.mjs';
import {createSnInvestigator} from './sn-investigation.mjs';
import {createProductionCollector} from './production-capture.mjs';
import {readingPeriod} from '../data/reading-period.mjs';
import {LINE_IDS} from '../data/contract.mjs';

const live=['queued','running','cancelling'];
const time=()=>new Date().toISOString();
const exactSn=v=>typeof v==='string' && v.trim() && v.trim().length<=128 && !/[\x00-\x1f\x7f]/.test(v);

export function createJobEngine(db,query,{locks=navigator.locks,clock=()=>new Date(),interval=2000,updated=()=>{}}={}) {
  const session=new AbortController();
  const investigate=createSnInvestigator(query);
  const readTrace=createTraceReader(query);
  let timer;
  let active;
  const lookup=id=>db.localGet('job',id);
  const list=async()=>(await db.localList('job')).sort((a,b)=>b.created_at.localeCompare(a.created_at));
  const change=(id,delta)=>db.localUpdate('job',id,old=>old?{...old,...delta}:null);
  const inspect=options=>query('capabilities',{},options);
  const submit=async(kind,scope,requestId=crypto.randomUUID())=>{
    if(!/^[A-Za-z0-9_-]{1,128}$/.test(requestId))throw Error('Identidade da solicitação inválida.');
    const signature=JSON.stringify([kind,scope]);
    return db.localUpdate('job',requestId,old=>{
      if(old && old.signature!==signature)throw Error('A solicitação já tem escopo diferente.');
      return old || {id:requestId,kind,scope,signature,status:'queued',stage:'queued',message:'Na fila local.',
        progress:0,created_at:time(),checkpoints:{}};
    });
  };
  async function configuredProduction(signal){
    const cap=await inspect({signal});
    if(!cap.production)throw Error('Ative somente após revisar os contratos das quatro grades da 3028.');
    return cap.production;
  }
  async function productionRequest(body){
    const lines=[...new Set(body.lines || [])];
    if(!lines.length || lines.some(line=>!LINE_IDS.includes(line)))throw Error('Selecione linhas válidas.');
    if(!['today','previous_day','custom'].includes(body.preset))throw Error('Modo 3028 indisponível.');
    await configuredProduction(session.signal);
    const period=body.preset==='custom'
      ? readingPeriod('custom',{start:body.start_at,end:body.end_at})
      : readingPeriod(body.preset==='today'?'today':'previous',{now:clock()});
    return {lines,start:period.start,end:period.end,mode:body.preset};
  }
  async function execute(job,signal){
    const id=job.id;
    async function guard(){
      signal.throwIfAborted();
      if((await lookup(id))?.status==='cancelling')throw new DOMException('Consulta cancelada.','AbortError');
    }
    async function checkpoint(key,read){
      await guard();
      const before=await lookup(id);
      if(Object.hasOwn(before.checkpoints,key))return before.checkpoints[key];
      const value=await read();
      await guard();
      await db.localUpdate('job',id,current=>({...current,checkpoints:{...current.checkpoints,[key]:value}}));
      return value;
    }
    if(job.kind==='sn_lookup') {
      const key=JSON.stringify(['sn-resume',job.scope.sn,job.scope.lookup_mode]);
      const cache=async(step,read)=>{
        const saved=await db.localGet('sn-cache',key);
        const hit=saved && Date.now()-saved.at<30*60000 && Object.hasOwn(saved.steps,step);
        if(job.scope.lookup_mode==='component' && hit)return saved.steps[step];
        const value=await checkpoint(step,read);
        if(job.scope.lookup_mode==='component')await db.localUpdate('sn-cache',key,old=>({
          at:old && Date.now()-old.at<30*60000?old.at:Date.now(),steps:{...(old && Date.now()-old.at<30*60000?old.steps:{}),[step]:value}
        }));
        return value;
      };
      const result=await investigate(job.scope,{checkpoint:cache,signal});
      await guard();
      return {result};
    }
    if(job.kind==='repair_3012'){
      const rows=await checkpoint('repairs',async()=>(await query('repairs',job.scope,{signal})).rows);
      const result=await projectRepairs(rows,job.scope);
      await guard();
      for(const row of result)await db.localPut('repairs',row.row_key,row);
      return {result:{rows:result.length,source:'3012',coverage:'observed_partial'}};
    }
    if(job.kind==='deep_trace'){
      const snapshots={...job.result?.snapshot_ids};
      const warnings=[];
      for(const [line,target] of Object.entries(job.scope.targets)){
        if(snapshots[line])continue;
        await guard();
        const base=(await db.list(line)).find(p=>String(p.snapshot_id)===String(target.snapshot_id));
        if(!base || base.content_hash!==target.content_hash || base.snapshot_revision!==target.snapshot_revision)
          throw Error('A extração '+line+' mudou. Reabra a revisão.');
        const trace=await readTrace(base,job.scope.trace_mode,{checkpoint,signal});
        warnings.push(...trace.warnings);
        await guard();
        const saved=await db.saveTrace(target,trace);
        snapshots[line]=saved.snapshot_id;
        await change(id,{result:{snapshot_ids:snapshots,warnings},partial_refresh:Object.keys(snapshots).length});
      }
      return {result:{snapshot_ids:snapshots,warnings,trace_mode:job.scope.trace_mode}};
    }
    const schema=await configuredProduction(signal);
    const collect=createProductionCollector(async(grade,params,options)=>{
      await guard();
      return query('grid-3028',{grade,params},options);
    },schema);
    const saved={...(await lookup(id)).result?.snapshot_ids};
    const validations=[...((await lookup(id)).result?.validations||[])];
    const line_errors={};
    for(const line of job.scope.lines){
      if(saved[line])continue;
      await guard();
      try {
        const period={...job.scope,line};
        const capture=await collect(period,{signal});
        await guard();
        const {payload}=await db.saveProduction(capture,period);
        saved[line]=payload.snapshot_id;
        validations.push({line,ok:true,summary_quantity:payload.summary.quantity,
          summary_defective_units:capture.counts.summaryDefectiveUnits,
          native_grouped_total:capture.counts.nativeGroupedTotal,native_detail_occurrences:capture.counts.nativeOccurrences,
          unique_pcbas:capture.counts.uniquePcbas});
        await change(id,{result:{snapshot_ids:saved,validations,start_at:period.start,end_at:period.end},
          partial_refresh:Object.keys(saved).length,progress:Math.round(100*Object.keys(saved).length/job.scope.lines.length)});
      } catch(error){
        await guard();
        line_errors[line]='3028 '+line+' · '+String(error.message).slice(0,150);
      }
    }
    return {result:{snapshot_ids:saved,validations,line_errors,pending_lines:Object.keys(line_errors),
      start_at:job.scope.start,end_at:job.scope.end},failed:Object.keys(line_errors).length>0};
  }
  async function runAvailable(){
    if(!locks)return;
    await locks.request('central-api-job:'+db.uid,{ifAvailable:true},async lock=>{
      if(!lock || session.signal.aborted)return;
      const job=(await list()).reverse().find(item=>live.includes(item.status));
      if(!job)return;
      if(job.status==='cancelling'){
        await change(job.id,{status:'cancelled',stage:'cancelled',finished_at:time()});
        return;
      }
      const claimed=await db.localUpdate('job',job.id,current=>current.status==='cancelling'
        ? {...current,status:'cancelled',stage:'cancelled',finished_at:time()}
        : {...current,status:'running',stage:'running',started_at:current.started_at||time(),message:'Consultando fontes autorizadas.'});
      if(claimed.status!=='running')return;
      active={id:job.id,cancel:new AbortController()};
      const signal=AbortSignal.any([session.signal,active.cancel.signal]);
      try {
        const {result,failed}=await execute(claimed,signal);
        const patch=failed?{status:'error',stage:'partial',message:'Há linhas pendentes.'}:
          {status:'done',stage:'done',message:'Consulta local concluída.',progress:100};
        await db.localUpdate('job',job.id,current=>({...current,
          ...(current.status==='cancelling'?{status:'cancelled',stage:'cancelled'}:patch),
          result,checkpoints:{},finished_at:time()}));
      } catch(error){
        if(!session.signal.aborted){
          const cancelled=signal.aborted || error.name==='AbortError';
          await change(job.id,{status:cancelled?'cancelled':'error',stage:cancelled?'cancelled':'error',
            error:cancelled?'':error.message,finished_at:time()});
        }
      } finally {
        active=null;
        if(!session.signal.aborted)updated();
      }
    });
  }
  async function monitorTick(){
    const settings=await db.localGet('setting','monitor');
    if(!settings?.enabled || document.hidden || clock().getTime()<Date.parse(settings.next_run_at))return;
    await locks?.request('central-api-monitor:'+db.uid,{ifAvailable:true},async lock=>{
      if(!lock || session.signal.aborted)return;
      const fresh=await db.localGet('setting','monitor');
      if(!fresh?.enabled || clock().getTime()<Date.parse(fresh.next_run_at))return;
      try {
        const scope=await productionRequest({preset:'today',lines:fresh.lines});
        if(!(await list()).some(j=>j.kind==='analysis' && live.includes(j.status)))await submit('analysis',scope);
      } finally {
        await db.localPut('setting','monitor',{...fresh,next_run_at:new Date(clock().getTime()+fresh.interval_minutes*60000).toISOString()});
      }
    });
  }
  async function tick(){
    try {
      if(!session.signal.aborted)await monitorTick();
    } catch { /* monitor failures never stop queued individual queries */ }
    try { await runAvailable(); }
    catch { /* persistent queue can be reread after browser restart */ }
    finally {if(!session.signal.aborted)timer=setTimeout(tick,interval);}
  }
  return {
    start(){if(timer===undefined)timer=setTimeout(tick,0);},
    stop(){session.abort();clearTimeout(timer);},
    lookup,list,runAvailable,
    openMes:()=>query('open-mes',{}, {signal:session.signal}),
    sn(body){
      if(!exactSn(body.sn))throw Error('Informe um SN válido.');
      return submit('sn_lookup',{sn:body.sn.trim(),lookup_mode:body.lookup_mode==='component'?'component':'sn',
        include_3012:body.include_3012===true},body.request_id);
    },
    async repairs(body){
      const cap=await inspect({signal:session.signal});
      if(!cap.repairs)throw Error('Contrato HTTP da 3012 ainda não confirmado.');
      const scope=Object.fromEntries(['sn','start_at','end_at','line','model','defect_code','repair_code','defect_type']
        .map(key=>[key,typeof body[key]==='string'?body[key].trim():'']));
      const start=repairClock(scope.start_at),end=repairClock(scope.end_at);
      if(!exactSn(scope.sn) || !start || !end || start>=end || scope.line && !LINE_IDS.includes(scope.line))
        throw Error('Selecione um SN exato e um período válido na 3012.');
      return submit('repair_3012',scope,body.request_id);
    },
    async repairCapability(){
      try {return Boolean((await inspect({signal:AbortSignal.timeout(1600)})).repairs);}
      catch{return false;}
    },
    async trace(body){
      if(!['full','reuse_only','process_only'].includes(body.trace_mode))throw Error('Modo de rastreabilidade API indisponível.');
      if(body.include_3012)throw Error('Contrato HTTP da 3012 pendente. Selecione o modo sem consulta histórica 3012.');
      const targets=Object.fromEntries(Object.entries(body.snapshot_targets||{}).map(([line,target])=>{
        if(!LINE_IDS.includes(line) || target.source_id!==db.sourceId || !target.content_hash ||
           !Number.isSafeInteger(target.snapshot_revision))throw Error('Extração local imutável obrigatória.');
        return [line,{...target,line_id:line}];
      }));
      if(!Object.keys(targets).length)throw Error('Selecione uma extração API.');
      return submit('deep_trace',{trace_mode:body.trace_mode,targets},body.request_id);
    },
    async production(body){
      if(body.preset==='retry_pending'){
        const prior=await lookup(body.job_id);
        const lines=prior?.result?.pending_lines || [];
        if(!lines.length || prior.kind!=='analysis' || prior.stage!=='partial')throw Error('Coleta sem linhas pendentes.');
        return submit('analysis',{...prior.scope,lines},body.request_id);
      }
      return submit('analysis',await productionRequest(body),body.request_id);
    },
    async cancel(id){
      const job=await lookup(id);
      if(job && live.includes(job.status)){
        await db.localUpdate('job',id,current=>live.includes(current.status)?{...current,status:'cancelling'}:current);
        if(active?.id===id)active.cancel.abort();
      }
      return {ok:true};
    },
    async monitor(enabled,body={}){
      let settings={enabled:false,next_run_at:null};
      if(enabled){
        if(!Number.isSafeInteger(body.interval_minutes) || body.interval_minutes<5)throw Error('Intervalo mínimo de cinco minutos.');
        const {lines}=await productionRequest({preset:'today',lines:body.lines});
        settings={enabled:true,lines,interval_minutes:body.interval_minutes,
          next_run_at:new Date(clock().getTime()+body.interval_minutes*60000).toISOString()};
      }
      await db.localPut('setting','monitor',settings);
      return settings;
    }
  };
}
