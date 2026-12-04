import {CANONICAL_SCHEMA,DATASETS,normalizeCanonical} from '../data/canonical.mjs';
import {productKey,requireLine} from '../data/contract.mjs';

const clean=value=>typeof value==='string' || typeof value==='number' ? String(value).trim() : '';
const number=value=>clean(value)!=='' && Number.isFinite(+value) ? +value : null;
const percent=value=>{
  const n=number(clean(value).replace(/%$/,''));
  return n!==null && n>=0 && n<=100 ? n : null;
};
const nonnegative=value=>{
  const n=number(value);
  return Number.isSafeInteger(n) && n>=0 ? n : null;
};
const ordered=value=>{
  if(Array.isArray(value))return value.map(ordered);
  if(value && typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,ordered(value[key])]));
  return value;
};
const encode=value=>JSON.stringify(ordered(value));
async function digest(value){
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(encode(value)))),
    byte=>byte.toString(16).padStart(2,'0')).join('');
}
const sortKey=(a,b)=>a<b?-1:a>b?1:0;

function projectDetail(row,line){
  return {
    line,pcba_sn:clean(row.lotId),product_model:clean(row.productModel || row.prodModel),
    defect_code:clean(row.defectCode),defect_desc:clean(row.defectDesc),defect_time:row.defectTime ?? null,
    defect_oper:clean(row.defectOper),defect_oper_desc:clean(row.defectOperDesc),repair_user:clean(row.repairUser),
    repair_comment:clean(row.repairComment),repair_code:clean(row.repairCode),repair_desc:clean(row.repairDesc),
    repair_time:row.repairTime ?? null,work_shift:clean(row.workShift),manual_or_auto:clean(row.lotFlag),
    defect_reason_type:clean(row.defectReasonType),defect_reason_desc:clean(row.defectReasonTypeDesc)
  };
}

export async function projectProductionCapture(capture, {sourceId,snapshotId,revision,period,collectedAt,ledger=[]}) {
  const line=requireLine(period.line);
  const key=String(snapshotId);
  const [start,end]=[period.start,period.end].map(value=>[value.slice(0,10).replaceAll('-',''),value.slice(11,13)]);
  if(capture.scope.lineId!==line || capture.scope.dateFrom!==start[0] || capture.scope.startTimeZone!==start[1] ||
     capture.scope.dateTo!==end[0] || capture.scope.endTimeZone!==end[1])throw Error('Coleta e janela divergem.');

  const previous=Map.groupBy(ledger,row=>row.signature);
  const current=Map.groupBy(capture.grids.detail.map(raw=>{
    const record=projectDetail(raw,line);
    const signature=encode([line,record.pcba_sn,clean(record.defect_time),record.defect_code,
      record.defect_oper,record.product_model]);
    return {record,signature,evidence:encode(raw)};
  }),row=>row.signature);
  const updated=[];
  const defects=[];
  for(const [signature,batch] of [...current].sort(([a],[b])=>sortKey(a,b))){
    const old=(previous.get(signature)||[]).slice().sort((a,b)=>sortKey(a.key,b.key));
    const reserved=new Set();
    const assignment=[];
    const pending=batch.sort((a,b)=>sortKey(a.evidence,b.evidence)).filter(next=>{
      const match=old.find(row=>!reserved.has(row.key) && row.evidence===next.evidence);
      if(!match)return true;
      reserved.add(match.key);
      assignment.push({...next,key:match.key});
      return false;
    });
    const remaining=old.filter(row=>!reserved.has(row.key));
    let ordinal=old.length;
    for(const next of pending){
      const previousKey=remaining.shift()?.key;
      const newKey=previousKey || (await digest(['3028-occurrence',sourceId,key,signature,ordinal++])).slice(0,20);
      reserved.add(newKey);
      assignment.push({...next,key:newKey});
    }
    for(const entry of old)if(!reserved.has(entry.key))updated.push({...entry,present:false});
    for(const next of assignment.sort((a,b)=>sortKey(a.key,b.key))){
      const record=next.record;
      const id=await digest([sourceId,key,'defects',next.key]);
      const product=productKey(record.product_model);
      updated.push({signature,key:next.key,evidence:next.evidence,present:true});
      defects.push({...record,product,product_candidates:[product],defect_key:next.key,occurrence_id:id,
        record_id:id,line_id:line,snapshot_id:key,snapshot_revision:revision,collected_at:collectedAt,
        source_view:'3028',source_timestamp:record.defect_time,raw_ref:'api:'+key+':3028:'+next.key,
        provenance:{identity_scope:'api_snapshot_observation',source_id:sourceId,line_candidates:[line],
          line_ambiguous:false,contexts:[{line_id:line,product,pcba_sn:record.pcba_sn,
            kind:'current_observation',defect_key:next.key}]}});
    }
  }
  for(const [signature,entries] of previous)if(!current.has(signature)){
    for(const entry of entries)updated.push({...entry,present:false});
  }
  const summary=capture.grids.summary;
  const metric=summary.length===1?summary[0]:{};
  let quantity=nonnegative(metric.qty);
  if(summary.length>1){
    const products=summary.map(row=>clean(row.productModel||row.prodModel));
    const quantities=summary.map(row=>nonnegative(row.qty));
    if(products.every(Boolean)&&new Set(products.map(productKey)).size===summary.length&&quantities.every(n=>n!==null))
      quantity=nonnegative(quantities.reduce((sum,n)=>sum+n,0));
  }
  const datasets=Object.fromEntries(DATASETS.map(name=>[name,name==='defects'?defects:[]]));
  const coverage=Object.fromEntries(DATASETS.map(name=>[name,{
    transport_complete:true,stored_total:datasets[name].length,source_complete:name==='defects',
    status:name==='defects'?'observed_partial':'not_collected'
  }]));
  const periodIdentity={mode:period.mode,start_at:period.start,end_at:period.end};
  const content_hash=await digest({scope:periodIdentity,grids:Object.fromEntries(
    Object.entries(capture.grids).map(([name,rows])=>[name,rows.map(encode).sort()])),
    ...(summary.length>1&&quantity!==null?{summary_quantity:quantity}:{}),
    keys:updated.map(({key,present})=>[key,present]).sort()});
  const payload={
    schema:CANONICAL_SCHEMA,schema_version:2,projection_version:'api-3028-lab-v1',source_id:sourceId,
    snapshot_id:key,snapshot_revision:revision,line_id:line,collected_at:collectedAt,content_hash,
    source_view:'3028',summary:{line,snapshot_id:key,collected_at:collectedAt,period:periodIdentity,
      quantity,fpy:percent(metric.fpy),check_fpy:percent(metric.checkFpy),defect_rows:defects.length},
    datasets,coverage,source_coverage:{3028:{status:'observed_partial',stored_rows:defects.length,
      scope:'native_line_period_grids',transport_complete:true,source_complete:true,population_complete:true,
      proof:'api_four_grid_recheck'}},
    capabilities:{process_timeline:false},insights:null,process_contexts:[],
    api_3028:{counts:capture.counts,grids:capture.grids}
  };
  normalizeCanonical(payload);
  return {payload,ledger:updated};
}
