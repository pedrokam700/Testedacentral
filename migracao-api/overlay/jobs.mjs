import {projectRepairs,repairClock,repairWindows} from './repairs.mjs';
import {createTraceReader} from './trace.mjs';
import {createSnInvestigator} from './sn-investigation.mjs';
import {createProductionCollector,productionScope} from './production-capture.mjs';
import {readingPeriod} from '../data/reading-period.mjs';
import {LINE_IDS} from '../data/contract.mjs';
import {collectionScope} from '../data/agent-contract.mjs';
import {readLocal} from './local-reads.mjs';

const live=['queued','running','cancelling'];
const gradeLabel={summary:'Resumo',classification:'Classificação',grouped:'Agrupamento',detail:'Detalhamento'};
const time=()=>new Date().toISOString();
const exactSn=v=>typeof v==='string' && v.trim() && v.trim().length<=128 && !/[\x00-\x1f\x7f]/.test(v);
const repairBlockSize=12;
export const jobLockName=uid=>'central-api-job:'+uid;

export function createJobEngine(db,query,{locks=navigator.locks,clock=()=>new Date(),interval=2000,updated=()=>{},
  background=false,scheduledOnly=false}={}) {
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
    if(cap.configured===false)throw Error('O conector não encontrou o catálogo neste perfil do Edge.');
    if(cap.permission===false)throw Error('O Edge não concedeu ao conector acesso à aba do A-MES.');
    if(!cap.production)throw Error('Ative somente após revisar os contratos das quatro grades da 3028.');
    return cap.production;
  }
  async function productionRequest(body){
    if(!locks?.request)throw Error('Fila local da 3028 indisponível nesta aba. Abra a Central API no Edge dedicado.');
    const lines=[...new Set(body.lines || [])];
    if(!lines.length || lines.some(line=>!LINE_IDS.includes(line)))throw Error('Selecione linhas válidas.');
    if(!['today','previous_day','custom'].includes(body.preset))throw Error('Modo 3028 indisponível.');
    const config=await db.localGet('setting','config')||{};
    const period=body.preset==='custom'
      ? readingPeriod('custom',{start:body.start_at,end:body.end_at})
      : readingPeriod(body.preset==='today'?'today':'previous',{now:clock(),config});
    if(body.preset!=='custom'&&(body.start_at!==undefined||body.end_at!==undefined)&&
        (period.start!==body.start_at||period.end!==body.end_at))
      throw Error('O período selecionado mudou. Atualize a leitura antes de tentar a coleta novamente.');
    productionScope({line:lines[0],start:period.start,end:period.end,mode:body.preset});
    await configuredProduction(session.signal);
    return {lines,start:period.start,end:period.end,mode:body.preset};
  }
  async function historicalRepairs(job,line,defects,links,{collectRepairs,signal}){
    const current=[...new Set(defects.map(row=>row.pcba_sn))].filter(exactSn);
    const keys=new Set(defects.map(row=>row.defect_key));
    const bound=links.filter(row=>keys.has(row.current_defect_key));
    const historical=[...new Set(bound.flatMap(row=>row.previous_pcbas||[]))]
      .filter(sn=>exactSn(sn)&&!current.includes(sn));
    const targets=[...current,...historical];
    const {start_at,end_at}=job.scope.repair_period;
    const result={status:'partial',target_count:targets.length,current_target_count:current.length,
      historical_target_count:historical.length,window_start:start_at,window_end:end_at,
      completed:0,records_count:0,omitted:0,failed:[],
      warning:'Cobertura da janela 3012 depende de validação no MES.'};
    const observed=new Map();
    for(const [index,sn] of targets.entries()){
      signal.throwIfAborted();
      await change(job.id,{stage:'3012',stage_progress:{3012:{current:index,total:targets.length,line,detail:sn}}});
      if(index%repairBlockSize===0)updated();
      try{
        await collectRepairs('repair-3012',{sn,start_at,end_at},observed);
        result.completed++;
      }catch(error){
        signal.throwIfAborted();
        result.failed.push({sn,error:String(error.message).slice(0,150)});
        if(result.failed.length>=2){
          result.omitted=targets.length-result.completed-result.failed.length;
          break;
        }
      }
    }
    result.records_count=observed.size;
    return result;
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
    let nextRepairReadAt=0;
    async function collectRepairs(source,scope,observed){
      for(const window of repairWindows(scope)){
        const rows=await checkpoint(JSON.stringify([source,window]),async()=>{
          const delay=nextRepairReadAt-Date.now();
          if(delay>0)await new Promise(resolve=>setTimeout(resolve,delay));
          await guard();
          nextRepairReadAt=Date.now()+200;
          return projectRepairs((await query('repairs',window,{signal})).rows,window);
        });
        for(const row of rows){
          await guard();
          await db.localPut('repairs',row.row_key,row);
          observed.set(row.row_key,row);
        }
      }
    }
    if(job.kind==='sn_lookup') {
      const key=JSON.stringify(['sn-resume',job.scope.sn,job.scope.lookup_mode]);
      const cache=async(step,read)=>{
        const saved=await db.localGet('sn-cache',key);
        const hit=saved && Date.now()-saved.at<30*60000 && Object.hasOwn(saved.steps,step) &&
          (!step.startsWith('["shifts",')||saved.steps[step]?.complete===true);
        if(job.scope.lookup_mode==='component' && hit)return saved.steps[step];
        const value=await checkpoint(step,read);
        if(job.scope.lookup_mode==='component')await db.localUpdate('sn-cache',key,old=>({
          at:old && Date.now()-old.at<30*60000?old.at:Date.now(),steps:{...(old && Date.now()-old.at<30*60000?old.steps:{}),[step]:value}
        }));
        return value;
      };
      const result=await investigate(job.scope,{checkpoint:cache,signal,progress:async({source,completed,total})=>{
        await guard();
        await change(id,{stage:source,message:source+' · '+completed+' de '+total+' processados.'});
        updated();
      }});
      if(job.scope.include_3012){
        const start=(await db.localGet('setting','config'))?.ames_start_date;
        const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date(job.created_at));
        if(!/^\d{4}-\d{2}-\d{2}$/.test(start||'')||start>today)
          result.warnings.push('3012 · configure a data inicial para consultar reparos.');
        else if(!(await inspect({signal}).catch(()=>null))?.repairs)
          result.warnings.push('3012 · confira se a versão da Central inclui as definições revisadas de reparos.');
        else{
          const targets=result.detected_type==='PCBA'?[job.scope.sn]:
            [...new Set((result.material_investigation?.observed_cycles||[]).map(row=>row.pcba_sn))].filter(exactSn);
          const pending=new Set(targets);
          const repairs=new Map();
          for(const [index,sn] of targets.entries()){
            if(index%repairBlockSize===0){
              await change(id,{stage:'3012',message:'3012 · '+index+' de '+targets.length+' placas processadas.'});
              updated();
            }
            try{
              await collectRepairs('3012',{sn,start_at:start+'T00:00',end_at:today+'T23:59'},repairs);
              pending.delete(sn);
            }catch(error){
              signal.throwIfAborted();
              result.warnings.push('3012 · '+error.message);
              break;
            }
          }
          result.trace_3012={status:pending.size?'partial':'complete',rows:[...repairs.values()]};
          if(result.component_progress)result.component_progress.repairs_pending=[...pending];
        }
      }
      if(result.detected_type==='PCBA'){
        const local=await readLocal(db,'/local/sn',new URLSearchParams({sn:job.scope.sn}));
        result.local_snapshot=local;
      }
      for(const cycle of result.material_investigation?.observed_cycles||[]){
        if(!cycle.failures.length)continue;
        const cached=await readLocal(db,'/3012/history',new URLSearchParams({sn:cycle.pcba_sn}));
        for(const failure of cycle.failures)failure.repairs=cached.rows.filter(row=>row.defect_code===failure.defect_code)
          .map(row=>({...row,association:'same_pcba_candidate'}));
      }
      await guard();
      return {result};
    }
    if(job.kind==='repair_3012'){
      const windows=repairWindows(job.scope);
      let count=0;
      for(const [index,scope] of windows.entries()){
        const key=JSON.stringify(['repairs',scope.start_at,scope.end_at]);
        await change(id,{stage:'3012',progress:Math.round(index/windows.length*100),
          message:'Janela '+(index+1)+' de '+windows.length+'.'});
        await guard();
        const saved=(await lookup(id)).checkpoints[key];
        if(Number.isSafeInteger(saved)){count+=saved;continue;}
        const result=await projectRepairs((await query('repairs',scope,{signal})).rows,scope);
        await guard();
        count+=await db.saveRepairChunk(id,key,result);
      }
      return {result:{rows:count,source:'3012',coverage:'observed_partial'}};
    }
    if(job.kind==='deep_trace'){
      const snapshots={...job.result?.snapshot_ids};
      const deep_trace={...job.result?.deep_trace};
      const stages={...job.result?.stages};
      const warnings=[...(job.result?.warnings||[])];
      for(const [line,target] of Object.entries(job.scope.targets)){
        if(snapshots[line])continue;
        await guard();
        const versions=(await db.list(line)).filter(p=>String(p.snapshot_id)===String(target.snapshot_id));
        const resumed=versions.find(p=>p.api_trace?.job_id===id&&p.api_trace?.base_hash===target.content_hash);
        const base=resumed?versions.find(p=>p.snapshot_revision===target.snapshot_revision):versions[0];
        if(!base || base.content_hash!==target.content_hash || base.snapshot_revision!==target.snapshot_revision)
          throw Error('A extração '+line+' mudou. Reabra a revisão.');
        const {defect_codes,max_failures,max_pcbas}=job.scope;
        const boards=new Set();
        const defects=base.datasets.defects.filter(row=>{
          if(defect_codes?.length&&!defect_codes.includes(row.defect_code))return false;
          if(max_pcbas&&!boards.has(row.pcba_sn)&&boards.size>=max_pcbas)return false;
          boards.add(row.pcba_sn);
          return true;
        }).slice(0,max_failures||undefined);
        const report={scope:{records:defects.length,unique_pcbas:new Set(defects.map(row=>row.pcba_sn)).size}};
        deep_trace[line]=report;
        let saved=base;
        if(resumed){
          saved=resumed;
          warnings.push(...(resumed.api_trace.warnings||[]));
          Object.assign(stages,resumed.api_trace.stages);
        }else if(job.scope.trace_mode!=='history_only'){
          const trace=await readTrace(base,job.scope.trace_mode,{checkpoint,signal,defects,progress:async({source,completed,total})=>{
            await guard();
            await change(id,{stage:'trace',message:source+' · '+completed+' de '+total+' processados.'});
            updated();
          }});
          warnings.push(...trace.warnings);
          await guard();
          const lineStages=Object.fromEntries([['materials','3074'],['debug','2114'],['process','3022']]
            .filter(([source])=>trace.sources.includes(source)).map(([,view])=>[view,'partial']));
          Object.assign(stages,lineStages);
          if(lineStages['3022'])report['3022']={status:'partial',events:trace.rows.process_timeline.length};
          saved=await db.saveTrace(target,{...trace,jobId:id,stages:lineStages});
        }
        if(job.scope.repair_period){
          if(job.scope.trace_mode==='history_only' && !base.source_coverage?.['3074']&&!base.source_coverage?.['2114'])
            throw Error('Execute a coleta de Reuso para selecionar o histórico 3012 nesta revisão.');
          report['3012']=await historicalRepairs(job,line,defects,saved.datasets.material_reuse,{collectRepairs,signal});
          stages['3012']='partial';
        }
        snapshots[line]=saved.snapshot_id;
        await change(id,{result:{snapshot_ids:snapshots,warnings,deep_trace,stages},partial_refresh:Object.keys(snapshots).length});
      }
      return {result:{snapshot_ids:snapshots,warnings,deep_trace,stages,trace_mode:job.scope.trace_mode}};
    }
    let saved={...(await lookup(id)).result?.snapshot_ids};
    let validations=[...((await lookup(id)).result?.validations||[])];
    if(job.scope.lines.every(line=>saved[line]))
      return {result:{snapshot_ids:saved,validations,pending_lines:[],line_errors:{},start_at:job.scope.start,end_at:job.scope.end}};
    const schema=await configuredProduction(signal);
    const collect=createProductionCollector(async(grade,params,options)=>{
      await guard();
      return query('grid-3028',{grade,params},options);
    },schema);
    const line_errors={};
    for(const [lineIndex,line] of job.scope.lines.entries()){
      if(saved[line])continue;
      await guard();
      try {
        const period={...job.scope,line};
        const percentage=step=>Math.floor((lineIndex+step/9)*100/job.scope.lines.length);
        const capture=await collect(period,{signal,progress:async({grade,page,step,total,phase})=>{
          const action=phase==='retrying'?'Repetindo':phase==='reading'?'Lendo':'Reverificando';
          const detail=`${action} ${gradeLabel[grade]} · página ${page}${total?`/${total}`:''}`;
          await change(id,{stage:'3028',message:`${line} · ${detail}`,progress:percentage(step),
            stage_progress:{3028:{line,current:page,total,detail,line_percent:Math.floor(step*100/9)}}});
        }});
        await guard();
        await change(id,{stage:'persisting',message:`${line} · Gravando a revisão comprovada na base local.`,progress:percentage(8)});
        const {receipt}=await db.saveProduction(capture,period,{jobId:id});
        saved=receipt.snapshot_ids;
        validations=receipt.validations;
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
    await locks.request(jobLockName(db.uid),{ifAvailable:true},async lock=>{
      if(!lock || session.signal.aborted)return;
      const job=(await list()).reverse().find(item=>live.includes(item.status)&&(!scheduledOnly||item.scope.scheduled));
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
        const patch=failed?{status:'error',stage:'partial',message:'Há linhas pendentes.',error:Object.values(result.line_errors).join(' · ')}:
          {status:'done',stage:'done',message:'Consulta local concluída.',progress:100};
        await db.localUpdate('job',job.id,current=>({...current,
          ...(current.status==='cancelling'?{status:'cancelled',stage:'cancelled'}:patch),
          result,checkpoints:{},finished_at:time()}));
        if(job.scope.scheduled)await recordMonitorOutcome(failed?'partial':'completed',result?.line_errors);
      } catch(error){
        if(!session.signal.aborted){
          const cancelled=signal.aborted || error.name==='AbortError';
          await change(job.id,{status:cancelled?'cancelled':'error',stage:cancelled?'cancelled':'error',
            error:cancelled?'':error.message,finished_at:time()});
          if(job.scope.scheduled&&!cancelled)await recordMonitorOutcome('failed',{job:error.message});
        }
      } finally {
        active=null;
        if(!session.signal.aborted)updated();
      }
    });
  }
  async function recordMonitorOutcome(status,errors={}){
    const expired=Object.values(errors).some(value=>/sessão|401|403|permissão/i.test(value));
    await db.localUpdate('setting','monitor',current=>{
      if(!current?.enabled)return current;
      const failure_streak=status==='completed'?0:(current.failure_streak||0)+1;
      const retry=Math.min(60,Math.max(current.interval_minutes,5)*2**Math.min(failure_streak,4));
      return {...current,failure_streak,last_state:expired?'action_required':status,last_result_at:clock().toISOString(),
        next_run_at:failure_streak?new Date(Math.max(Date.parse(current.next_run_at)||0,clock().getTime()+retry*60000)).toISOString():current.next_run_at};
    });
  }
  async function monitorTick(){
    const settings=await db.localGet('setting','monitor');
    if(!settings?.enabled || !background&&document.hidden || clock().getTime()<Date.parse(settings.next_run_at))return;
    await locks?.request('central-api-monitor:'+db.uid,{ifAvailable:true},async lock=>{
      if(!lock || session.signal.aborted)return;
      const fresh=await db.localGet('setting','monitor');
      if(!fresh?.enabled || clock().getTime()<Date.parse(fresh.next_run_at))return;
      try {
        const scope=await productionRequest({preset:'today',lines:fresh.lines});
        if(!(await list()).some(j=>j.kind==='analysis' && live.includes(j.status)&&(!scheduledOnly||j.scope.scheduled)))
          await submit('analysis',{...scope,scheduled:true});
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
    async sn(body){
      if(!exactSn(body.sn))throw Error('Informe um SN válido.');
      const scope={sn:body.sn.trim(),lookup_mode:body.lookup_mode==='component'?'component':'sn',
        include_3012:body.include_3012===true};
      const signature=JSON.stringify(['sn_lookup',scope]);
      const previous=(await list()).find(job=>job.signature===signature&&(live.includes(job.status)||
        ['cancelled','error'].includes(job.status)&&Date.now()-Date.parse(job.finished_at)<30*60000&&Object.keys(job.checkpoints||{}).length));
      if(!previous)return submit('sn_lookup',scope,body.request_id);
      return db.localUpdate('job',previous.id,current=>live.includes(current.status)?current:
        {...current,status:'queued',stage:'queued',message:'Retomando as consultas pendentes do SN.',error:'',finished_at:null});
    },
    async repairs(body){
      const cap=await inspect({signal:session.signal});
      if(!cap.repairs)throw Error('Contrato HTTP da 3012 ainda não confirmado.');
      const scope=Object.fromEntries(['sn','start_at','end_at','line','model','defect_code','repair_code','defect_type']
        .map(key=>[key,typeof body[key]==='string'?body[key].trim():'']));
      const start=repairClock(scope.start_at),end=repairClock(scope.end_at);
      if(scope.sn && !exactSn(scope.sn) || !scope.sn && !cap.repairPeriod || !start || !end ||
          start>=end || scope.line && !LINE_IDS.includes(scope.line))
        throw Error('Selecione um período válido. Informe o SN se o contrato não autorizar consulta por período.');
      repairWindows(scope);
      const signature=JSON.stringify(['repair_3012',scope]);
      const previous=(await list()).find(item=>item.signature===signature &&
        (live.includes(item.status)||['error','cancelled'].includes(item.status)&&Object.keys(item.checkpoints).length));
      if(previous){
        if(live.includes(previous.status))return previous;
        return db.localUpdate('job',previous.id,current=>({...current,status:'queued',stage:'queued',
          message:'Retomando as janelas pendentes.',error:'',finished_at:null}));
      }
      return submit('repair_3012',scope,body.request_id);
    },
    async repairCapability(){
      try {return Boolean((await inspect({signal:AbortSignal.timeout(1600)})).repairs);}
      catch{return false;}
    },
    async trace(body){
      if(!['full','reuse_only','process_only','history_only'].includes(body.trace_mode))throw Error('Modo de rastreabilidade API indisponível.');
      const include_3012=body.trace_mode==='history_only'||(body.trace_mode!=='process_only'&&body.include_3012===true);
      let repair_period;
      if(include_3012){
        if(!(await inspect({signal:session.signal})).repairs)throw Error('Contrato HTTP da 3012 pendente.');
        const start=(await db.localGet('setting','config'))?.ames_start_date;
        const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(clock());
        if(!/^\d{4}-\d{2}-\d{2}$/.test(start||'')||start>today)throw Error('Configure a data inicial da 3012 antes de consultar o histórico.');
        repair_period={start_at:start+'T00:00',end_at:today+'T23:59'};
      }
      const targets=Object.fromEntries(Object.entries(body.snapshot_targets||{}).map(([line,target])=>{
        if(!LINE_IDS.includes(line) || target.source_id!==db.sourceId || !target.content_hash ||
           !Number.isSafeInteger(target.snapshot_revision))throw Error('Extração local imutável obrigatória.');
        return [line,{...target,line_id:line}];
      }));
      if(!Object.keys(targets).length)throw Error('Selecione uma extração API.');
      const {defect_codes,max_failures,max_pcbas}=collectionScope({
        ...body,lines:Object.keys(targets),performance:body.performance||'balanced',
        max_failures:body.max_failures??0,max_pcbas:body.max_pcbas??0
      });
      return submit('deep_trace',{trace_mode:body.trace_mode,targets,include_3012,repair_period,defect_codes,max_failures,max_pcbas},body.request_id);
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
