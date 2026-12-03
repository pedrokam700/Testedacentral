import {parseFailureInstant} from '../data/production-evidence.mjs';

function explicitInstant(value){
  return /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value||'')?parseFailureInstant(value):null;
}
const assembly=row=>{
  const number=/^A(\d{4})$/.exec(row.operation_code)?.[1];
  return row.transaction==='END LOT' && number>=5100 && number<=5162 &&
    !/repair|disassembly|rework|desmontagem/i.test(row.operation_name) && !/^BRM/i.test(row.operator_id);
};
const stamp=row=>row.event_time;

export function processContexts(occurrences,passages,line){
  const boardRows=Map.groupBy(passages.filter(row=>row.line===line && explicitInstant(stamp(row))!==null),row=>row.pcba_sn);
  const byOccurrence=Map.groupBy(occurrences,row=>row.pcba_sn);
  return occurrences.flatMap(item=>{
    const at=explicitInstant(item.defect_time);
    const matching=boardRows.get(item.pcba_sn);
    if(at===null || !matching?.length || !item.defect_key)return [];
    const history=[...matching].sort((a,b)=>explicitInstant(stamp(a))-explicitInstant(stamp(b)));
    const prior=history.filter(row=>assembly(row)&&explicitInstant(stamp(row))<=at).at(-1);
    const future=history.filter(row=>explicitInstant(stamp(row))>at);
    const laterDefects=byOccurrence.get(item.pcba_sn).map(row=>explicitInstant(row.defect_time)).filter(time=>time!==null&&time>at);
    const otherAtSameTime=byOccurrence.get(item.pcba_sn).some(row=>row.defect_key!==item.defect_key &&
      explicitInstant(row.defect_time)===at);
    // A return can be assigned to this occurrence only within an independently
    // bounded 3022 cycle and without a competing 3028 occurrence.
    const nextChange=future.find(row=>row.transaction==='CHANGE CMF');
    const stop=Math.min(nextChange?explicitInstant(stamp(nextChange)):Infinity,...laterDefects);
    const window=Number.isFinite(stop)&&!otherAtSameTime?future.filter(row=>explicitInstant(stamp(row))<stop):[];
    const repairs=window.filter(row=>row.transaction==='REPAIR');
    const repair=repairs.length===1?repairs[0]:null;
    const returning=repair?window.find(row=>assembly(row)&&explicitInstant(stamp(row))>explicitInstant(stamp(repair))):null;
    if(!prior&&!repair)return [];
    const context={source:'3022',line,pcba_sn:item.pcba_sn,product_model:item.product_model,defect_key:item.defect_key,
      defect_code:item.defect_code,defect_desc:item.defect_desc,defect_time:item.defect_time,
      reference_status:'REFERENCE_UNMAPPED',status:'observed_partial'};
    if(prior)Object.assign(context,{previous_operation_code:prior.operation_code,previous_operation_name:prior.operation_name,
      previous_event_time:stamp(prior),previous_hist_seq:prior.hist_seq});
    if(repair)Object.assign(context,{repair_event_time:stamp(repair),
      repair_action:repair.repair_action||null,
      repair_class:/phone bat(?:tery)? cover/i.test(repair.repair_action||'')?'PHONE_BAT_COVER':null});
    if(returning && repair.repair_action)Object.assign(context,{return_station_code:returning.operation_code,
      return_operation_name:returning.operation_name,return_event_time:stamp(returning)});
    return [context];
  });
}
