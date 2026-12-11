import {CANONICAL_SCHEMA, DATASETS} from '../data/canonical.mjs';
import {LINE_IDS} from '../data/contract.mjs';
import {SCHEDULER_POLICY} from '../data/agent-contract.mjs';
import {readLocal} from './local-reads.mjs';
import {matchesReadingPeriod, readingPeriod} from '../data/reading-period.mjs';

const json = (value, status=200) => Response.json(value, {status});
const head = payload => {
  const {datasets,insights,api_3028,...metadata} = payload;
  return api_3028 ? {...metadata,api_3028:{counts:api_3028.counts}} : metadata;
};

export function createAgentFetch(open, {now=()=>new Date(), getJobs=()=>null}={}) {
  return async (input, options={}) => {
    options.signal?.throwIfAborted();
    const url = new URL(input);
    const path = url.pathname.replace(/^\/ames-api(?=\/)/, '');
    if (path === url.pathname) return json({}, 501);
    const storage = await open();
    options.signal?.throwIfAborted();
    const args = url.searchParams;
    const defaultConfig={configured_lines:LINE_IDS,production_day_start:'07:00',timezone:'America/Sao_Paulo',performance:'balanced'};
    const getConfig=async()=>({...defaultConfig,...await storage.localGet('setting','config')});
    const jobs=await getJobs();
    const method=options.method||'GET';
    if(method==='POST'){
      if(path==='/repairs/refresh')return json({error:'Contrato HTTP da 3012 ainda não confirmado.'},501);
      if(!jobs)return json({error:'Sessão de consultas indisponível.'},503);
      const body=JSON.parse(options.body||'{}');
      try {
        if(path==='/config'){
          const previous=await getConfig();
          const patch={};
          if(body.configured_lines!==undefined){
            if(!Array.isArray(body.configured_lines)||!body.configured_lines.length||
                body.configured_lines.some(line=>!LINE_IDS.includes(line)))throw Error('Linhas da edição API inválidas.');
            patch.configured_lines=[...new Set(body.configured_lines)];
          }
          if(['fast','balanced','safe'].includes(body.performance))patch.performance=body.performance;
          if(body.ames_start_date!==undefined){
            if(!/^\d{4}-\d{2}-\d{2}$/.test(body.ames_start_date))throw Error('Data inicial inválida.');
            patch.ames_start_date=body.ames_start_date;
          }
          if(!Object.keys(patch).length)throw Error('Nenhuma configuração independente da edição API foi selecionada.');
          const config={...previous,...patch};
          await storage.localPut('setting','config',config);
          return json({config});
        }
        if(path==='/chrome/start')return json(await jobs.openMes());
        if(path==='/3012/query')return json(await jobs.repairs(body));
        if(path==='/sn-lookup')return json(await jobs.sn(body));
        if(path==='/runs')return json(await jobs.production(body));
        if(path==='/deep-trace')return json(await jobs.trace(body));
        if(path==='/monitor/start'||path==='/monitor/stop')return json(await jobs.monitor(path.endsWith('/start'),body));
        const cancel=/^\/jobs\/([A-Za-z0-9_-]+)\/cancel$/.exec(path);
        if(cancel)return json(await jobs.cancel(cancel[1]));
      }catch(error){return json({error:error.message},422);}
      return json({error:'Operação ainda não migrada.'},501);
    }
    if(method!=='GET')return json({},405);
    if (path === '/ready') return json({agent_build:'Central API'});
    if (path === '/health') return json({agent_build:'Central API',agent_version:'0.5.23',
      mes_scheduler:{policy:SCHEDULER_POLICY},setup_complete:false});
    if (path === '/v2/capabilities') return json({schema:CANONICAL_SCHEMA,native_console:true,cursor:true,
      revision:true,exact_trace_targets:!!jobs,process_timeline:!!jobs,component_history:!!jobs,source_id:storage.sourceId});
    if (path === '/config') return json(await getConfig());
    if(path==='/3012/capability')return json({factory_validated:false,ames_start_date:(await getConfig()).ames_start_date||null,status:await jobs?.repairCapability()?'contract_reviewed':'catalog_contract_pending'});
    if(path==='/deep-trace/pending')return json({jobs:(await jobs?.list()||[]).filter(j=>j.kind==='deep_trace'&&['queued','running','cancelling'].includes(j.status)).map(({checkpoints,result,...job})=>job)});
    if (path === '/monitor') return json(await storage.localGet('setting','monitor') || {enabled:false});
    if(path==='/jobs')return json({jobs:(await jobs?.list()||[]).map(({checkpoints,result,...job})=>job)});
    if(path==='/v2/history-candidates')return json({candidates:[]});
    const jobId=/^\/jobs\/([A-Za-z0-9_-]+)$/.exec(path);
    if(jobId){
      const job=await jobs?.lookup(jobId[1]);
      return job ? json(job) : json({},404);
    }
    const local=await readLocal(storage,path,args);
    if(local!==undefined)return local instanceof Response?local:json(local||{},local?200:404);
    if (path === '/v2/snapshots') {
      const today = readingPeriod('today',{now:now()});
      const snapshots = await Promise.all(LINE_IDS.map(async line =>
        (await storage.list(line)).find(payload => matchesReadingPeriod(payload,today))));
      return json({snapshots:snapshots.filter(Boolean).map(head)});
    }
    if (path === '/local-history' || path === '/v2/records') {
      const line = args.get('line');
      if (!LINE_IDS.includes(line)) return json({},400);
      const rows = await storage.list(line);
      const id = args.get('snapshot_id');
      if (path === '/local-history' && !id) {
        return json(rows.map(p => ({line_id:line,source_id:p.source_id,snapshot_id:p.snapshot_id,
          snapshot_revision:p.snapshot_revision,content_hash:p.content_hash,collected_at:p.collected_at,
          period_start:p.summary.period.start_at,period_end:p.summary.period.end_at,mode:p.summary.period.mode})));
      }
      const revision = args.get('revision') ?? args.get('snapshot_revision');
      const payload = rows.find(p => String(p.snapshot_id) === id &&
        (!revision || String(p.snapshot_revision) === revision));
      if (!payload) return json({},404);
      if (path === '/local-history') return json(payload);
      const dataset = args.get('dataset');
      if (![...DATASETS,'insights'].includes(dataset)) return json({},400);
      const offset = Number(args.get('cursor') ?? '0');
      const limit = Number(args.get('limit') ?? '250');
      if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(limit) || offset < 0 || limit < 1 || limit > 500)
        return json({},400);
      const all = dataset === 'insights' ? (payload.insights ? [payload.insights] : []) : payload.datasets[dataset];
      const {source_id,line_id,snapshot_id,snapshot_revision} = payload;
      return json({source_id,line_id,snapshot_id,snapshot_revision,total:all.length,
        rows:all.slice(offset,offset+limit),next_cursor:offset+limit<all.length ? String(offset+limit) : null});
    }
    return json({error:'Operação ainda não migrada.'},501);
  };
}
