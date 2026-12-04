import {factoryWallMinute} from '../data/history.mjs';

const text=value=>typeof value==='string'||typeof value==='number'?String(value).trim():'';
const id=row=>[row.item_sn,row.part_number];
const unique=rows=>[...new Map(rows.map(row=>[JSON.stringify(row),row])).values()];
const boardType=row=>text(row.snName).normalize('NFKC').toUpperCase()==='PCBA';

function clock(value){
  const raw=text(value);
  const expanded=/^\d{14}$/.test(raw)?raw.replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/,'$1-$2-$3T$4:$5:$6'):raw;
  const time=factoryWallMinute(expanded);
  if(!time || !Number.isFinite(Date.parse(time+'Z')))return null;
  const date=new Date(time+'Z');
  if(date.toISOString().slice(0,10)!==time.slice(0,10))return null;
  return time;
}

export function isOwnBoardRow(row,sn){
  return text(row.sn)===sn && boardType(row);
}

export function boardMountings(rows,sn){
  const own=unique(rows.filter(row=>isOwnBoardRow(row,sn)).flatMap(row=>{
    const batch=text(row.snBatchId),bound=clock(row.createTime);
    if(!batch || !bound || !['Y','N'].includes(row.bindStatus))return [];
    return [{batch_id:batch,bind_time:bound,status:row.bindStatus,line:text(row.lineId)}];
  }));
  const groups=Map.groupBy(own,row=>row.batch_id);
  const cycles=[...groups.values()].filter(group=>group.length===1).map(([row])=>row)
    .sort((a,b)=>a.bind_time.localeCompare(b.bind_time));
  const latest=own.reduce((max,row)=>row.bind_time>max?row.bind_time:max,'');
  const last=cycles.filter(row=>row.bind_time===latest);
  const anchor=last.length===1 && own.filter(row=>row.bind_time===latest).length===1?last[0]:null;
  const links=unique(rows.filter(row=>text(row.autCmf2)===sn && text(row.sn)!==sn &&
    !boardType(row) && text(row.sn) && text(row.matId)).map(row=>({
    item_sn:text(row.sn),part_number:text(row.matId),item_type:text(row.snName),batch_id:text(row.snBatchId),
    bind_time_utc:clock(row.createTime),unbind_time_utc:row.bindStatus==='N'?clock(row.updateTime):null,
    binding_operation:text(row.oper),iss_status_now:text(row.bindStatus),line:text(row.lineId)
  })));
  function items(population){
    const components=[],candidates=[];
    for(const group of Map.groupBy(population,row=>row.item_sn).values()){
      const row=group[0];
      if(group.length!==1 || !row.bind_time_utc || row.iss_status_now==='N' &&
          (!row.unbind_time_utc || row.unbind_time_utc<row.bind_time_utc)){
        candidates.push(...group);
      }else components.push(row);
    }
    return {components,candidates};
  }
  const batch=items(anchor?links.filter(row=>row.batch_id===anchor.batch_id &&
    (!anchor.line || row.line===anchor.line) && ['Y','N'].includes(row.iss_status_now)):[]);
  const active=links.filter(row=>row.iss_status_now==='Y');
  const activeBatch=items(active);
  const mounted=anchor?.status==='Y' && active.length>0 && !activeBatch.candidates.length &&
    active.every(row=>row.batch_id===anchor.batch_id&&(!anchor.line||row.line===anchor.line));
  const reason=anchor?'3074_pcba_self_batch_and_material_bind':'missing_pcba_cycle_batch_or_bind';
  return {
    cycles, history_audit:links,
    last_recorded:{...batch,status:batch.components.length?'historical_batch_observed':'unverified',basis:reason,
      batch_id:anchor?.batch_id||null,pcba_last_bind_utc:anchor?.bind_time||null,
      current_mounting_proven:false,failure_mounting_proven:false},
    current:mounted?{...activeBatch,status:'current_cycle_unanchored',basis:'3074_pcba_self_batch_and_active_links',
      current_mounting_proven:true}:{status:'unverified',components:[],candidates:active},
    last_failure:{status:'no_2114_anchor',components:[]}
  };
}

export function mountingUsage(view,history){
  const byPart=new Map(history.map(row=>[JSON.stringify(id(row)),row]));
  return view.components.map(part=>{
    const reuse=byPart.get(JSON.stringify(id(part)));
    const previous=reuse?.previous_pcbas||[];
    return {...part,is_reused:reuse?true:null,source_partial:!reuse,
      current_pcba_link_proven:!!reuse,other_pcbas:previous,previous_pcbas:previous,
      known_use_count_min:reuse?.known_use_count??null,known_use_count:reuse?.known_use_count??null};
  });
}
