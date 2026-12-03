import {CANONICAL_SCHEMA, DATASETS} from '../data/canonical.mjs';
import {LINE_IDS} from '../data/contract.mjs';
import {SCHEDULER_POLICY} from '../data/agent-contract.mjs';
import {matchesReadingPeriod, readingPeriod} from '../data/reading-period.mjs';

const json = (value, status=200) => Response.json(value, {status});
const head = payload => {
  const {datasets,insights,api_3028,...metadata} = payload;
  return api_3028 ? {...metadata,api_3028:{counts:api_3028.counts}} : metadata;
};

export function createAgentFetch(open, {now=()=>new Date()}={}) {
  return async (input, options={}) => {
    options.signal?.throwIfAborted();
    const url = new URL(input);
    const path = url.pathname.replace(/^\/ames-api(?=\/)/, '');
    if (path === url.pathname || (options.method || 'GET') !== 'GET') return json({}, 501);
    const storage = await open();
    options.signal?.throwIfAborted();
    const args = url.searchParams;
    if (path === '/ready') return json({agent_build:'Central API'});
    if (path === '/health') return json({agent_build:'Central API',agent_version:'0.5.23',
      mes_scheduler:{policy:SCHEDULER_POLICY},setup_complete:false});
    if (path === '/v2/capabilities') return json({schema:CANONICAL_SCHEMA,native_console:true,cursor:true,
      revision:true,process_timeline:false,source_id:storage.sourceId});
    if (path === '/config') return json({configured_lines:LINE_IDS,production_day_start:'07:00',timezone:'America/Sao_Paulo'});
    if (path === '/monitor') return json({enabled:false});
    if (path === '/jobs' || path === '/v2/history-candidates') return json(path === '/jobs'?{jobs:[]}:{candidates:[]});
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
