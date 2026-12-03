import {LINE_IDS} from '../data/contract.mjs';
import {DATASETS} from '../data/canonical.mjs';
import {SOURCE_STATE} from '../data/source-provenance.mjs';

export async function allVersions(db){
  return (await Promise.all(LINE_IDS.map(line=>db.list(line)))).flat();
}
const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
  new TextEncoder().encode(JSON.stringify(value)))),v=>v.toString(16).padStart(2,'0')).join('');
const str=value=>String(value??'').trim();
const limit=(value,fallback=100)=>/^[1-9]\d*$/.test(value||'')?Math.min(Number(value),100000):fallback;
const meta={clock_kind:'query_created_at',local_only:true,line_id:null,production_date:null};

export async function savedSn(db,args){
  const jobs=(await db.localList('job')).filter(job=>job.kind==='sn_lookup' && job.result);
  const row=async job=>({...meta,job_id:job.id,query_sn:job.scope.sn,query_created_at:job.created_at,
    query_status:job.status,entry_hash:await digest([job.id,job.result])});
  const selected=args.get('job_id');
  if(selected){
    const job=jobs.find(j=>j.id===selected);
    if(!job)return null;
    const entry=await row(job);
    return entry.entry_hash===args.get('entry_hash')?{...entry,result:job.result}:null;
  }
  const key=j=>JSON.stringify([j.created_at,j.id]);
  const before=args.get('before'),start=args.get('start'),end=args.get('end'),sn=args.get('sn');
  const max=limit(args.get('limit'),20);
  const filtered=jobs.filter(j=>(!sn||j.scope.sn===sn) && (!start||Date.parse(j.created_at)>=Date.parse(start)) &&
    (!end||Date.parse(j.created_at)<Date.parse(end)) && (!before||key(j)<before)).sort((a,b)=>key(b).localeCompare(key(a)));
  const page=filtered.slice(0,max);
  return {...meta,items:await Promise.all(page.map(row)),next_cursor:filtered.length>max?key(page.at(-1)):null};
}

function latestBySnapshot(versions){
  const seen=new Set();
  return versions.filter(row=>{
    const key=row.line_id+':'+row.snapshot_id;
    if(seen.has(key))return false;
    seen.add(key);return true;
  });
}

export async function readLocal(db,path,args){
  const line=args.get('line');
  if(path==='/saved-sn-history')return savedSn(db,args);
  if(path==='/local/sn'){
    const sn=str(args.get('sn'));
    if(!sn || sn.length>128)return null;
    const saved=(await db.localList('job')).filter(j=>j.kind==='sn_lookup'&&j.result&&j.scope.sn===sn)
      .sort((a,b)=>b.created_at.localeCompare(a.created_at))[0]?.result;
    const revisions=latestBySnapshot(await allVersions(db));
    const take=limit(args.get('limit'),5000);
    const of=dataset=>revisions.flatMap(p=>p.datasets[dataset]||[]).filter(row=>row.pcba_sn===sn ||
      row.current_pcba_sn===sn || row.item_sn===sn || row.material_sn===sn).slice(0,take);
    const defects=of('defects');
    const process=[...(saved?.trace_3022?.process_passages||[]),...of('process_timeline')].slice(0,take);
    const history=[...(saved?.api_evidence?.debug||[]),...of('pcba_history')].slice(0,take);
    const materials=of('material_reuse');
    return {query_sn:sn,detected_type:saved?.detected_type || (defects.length?'PCBA':null),
      defects,pcba_history:history,material_reuse:materials,process_events:process,repair_3012:[],
      database_meta:{origin:'LOCAL_API',snapshots:revisions.length},coverage:{
        3028:defects.length>0,2114:history.length>0,3022:process.length>0,3074:materials.length>0},summary:{}};
  }
  if(path==='/3012/history'){
    const sn=args.get('sn'),line=args.get('line'),start=args.get('start_at'),end=args.get('end_at'),defect=args.get('defect_code');
    if(!sn&&!line&&!start)return {rows:[]};
    const revisions=line&&LINE_IDS.includes(line)?await db.list(line):await allVersions(db);
    const rows=new Map((await db.localList('repairs')).filter(row=>row.row_key && (!line||row.line===line) &&
      (!sn||row.pcba_sn===sn) && (!start||String(row.defect_time||'')>=start) &&
      (!end||String(row.defect_time||'')<end) && (!defect||row.defect_code===defect)).map(row=>[row.row_key,row]));
    for(const p of latestBySnapshot(revisions))for(const defect of p.datasets.defects){
      for(const row of defect.repair_evidence_3012||[]){
        if(row.row_key && (!sn||row.pcba_sn===sn) && (!start||String(row.defect_time||'')>=start) && (!end||String(row.defect_time||'')<end) &&
           (!defect||row.defect_code===defect))rows.set(row.row_key,row);
      }
    }
    return {rows:[...rows.values()].slice(0,limit(args.get('limit'),5000))};
  }
  if(path==='/3012/technician-names'){
    // The legacy endpoint name is reused by the read view. These rows keep
    // their true source, including operators explicitly named by the 3022.
    if(args.get('source_id')!==db.sourceId)return {rows:[]};
    const requested=new Set(args.getAll('user').map(user=>user.toUpperCase()));
    const found=new Map();
    for(const job of await db.localList('job')){
      for(const row of job.result?.trace_3022?.process_passages||[]){
        const id=str(row.operator_id).toUpperCase();
        if(!requested.has(id) || !row.operator_name)continue;
        const names=found.get(id)||new Set();
        names.add(row.operator_name);found.set(id,names);
      }
    }
    return {rows:[...found].filter(([,names])=>names.size===1).map(([user,names])=>({
      user_id:user,operator_id:user,operator_name:[...names][0],source:'3022',source_id:db.sourceId
    }))};
  }
  if(!['/base','/base/catalog','/cora/search','/trends','/export/excel/download'].includes(path))return undefined;
  const versions=line&&LINE_IDS.includes(line)?await db.list(line):await allVersions(db);
  const snapshots=latestBySnapshot(versions);
  const id=args.get('snapshot_id');
  const selected=id ? snapshots.filter(p=>String(p.snapshot_id)===id) :
    LINE_IDS.flatMap(key=>snapshots.find(p=>p.line_id===key)||[]);
  if(path==='/trends')return {rows:snapshots.slice(0,limit(args.get('limit'),80)).map(p=>({
    ...p.summary,line:p.line_id,collected_at:p.collected_at,snapshot_id:p.snapshot_id}))};
  if(path==='/base/catalog')return {datasets:DATASETS.map(name=>({
    dataset:name,name,label:name,rows:selected.reduce((total,p)=>total+p.datasets[name].length,0)
  }))};
  if(path==='/base'){
    const dataset=args.get('dataset');
    if(!DATASETS.includes(dataset))return null;
    const all=selected.flatMap(p=>p.datasets[dataset]);
    const offset=Math.max(0,Number(args.get('offset'))||0);
    return {rows:all.slice(offset,offset+limit(args.get('limit'))),total:all.length,server_paged:true,
      source_state:all.length?SOURCE_STATE.CACHED:SOURCE_STATE.NOT_COLLECTED};
  }
  if(path==='/cora/search'){
    const q=str(args.get('q')).toLocaleLowerCase('pt-BR');
    const rows=q?selected.flatMap(p=>p.datasets.defects).filter(row=>
      [row.pcba_sn,row.defect_desc,row.defect_code,row.product_model].some(v=>str(v).toLocaleLowerCase('pt-BR').includes(q))):[];
    return {rows:rows.slice(0,100),total:rows.length,local_only:true};
  }
  const xlsx=globalThis.XLSX;
  if(!xlsx)throw Error('Exportador Excel não carregado.');
  const workbook=xlsx.utils.book_new();
  for(const dataset of DATASETS){
    const rows=selected.flatMap(p=>p.datasets[dataset]).map(row=>Object.fromEntries(
      Object.entries(row).filter(([,v])=>typeof v==='string'||typeof v==='number'||typeof v==='boolean')));
    xlsx.utils.book_append_sheet(workbook,xlsx.utils.json_to_sheet(rows),dataset);
  }
  const sheet=xlsx.utils.json_to_sheet(selected.map(p=>({
    linha:p.line_id,snapshot:p.snapshot_id,revisao:p.snapshot_revision,inicio:p.summary.period.start_at,
    fim:p.summary.period.end_at,quantidade:p.summary.quantity,fpy:p.summary.fpy,
    origem:p.source_id,coleta:p.collected_at,defeitos:p.summary.defect_rows})));
  xlsx.utils.book_append_sheet(workbook,sheet,'Revisões');
  return new Response(xlsx.write(workbook,{bookType:'xlsx',type:'array'}),{
    headers:{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}
  });
}
