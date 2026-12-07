import {factoryWallMinute} from '../data/history.mjs';
import {boardMountings,isOwnBoardRow,mountingUsage} from './mounting-3074.mjs';

const txt=value=>typeof value==='string' || typeof value==='number' ? String(value).trim() : '';
const stamp=value=>{
  const text=txt(value);
  return /^\d{14}$/.test(text) ? text.replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/,'$1-$2-$3T$4:$5:$6') : text || null;
};

export const exactLinks=(rows,{sn,code})=>rows.filter(row=>txt(row.sn)===sn && txt(row.matId)===code);

export function observedShifts(value){
  const rows=Array.isArray(value)?value:value?.rows;
  const codes=Array.isArray(rows)?rows.map(row=>txt(row?.key1)).filter(Boolean):[];
  return {codes:[...new Set(codes)],complete:value?.complete===true};
}

export function projectPassages(rows,sn) {
  return rows.filter(row=>!txt(row.lotId) || txt(row.lotId)===sn).map(row=>({
    pcba_sn:sn,hist_seq:row.histSeq ?? null,operation_code:txt(row.workingOperCode),
    operation_name:txt(row.workingOper),station:txt(row.workingOperCode)==='A6900'?'A6900':txt(row.station||row.workingOperCode),
    mes_station:txt(row.station),event_time:stamp(row.tranTime),
    line:txt(row.lineCodeNew),shift:txt(row.shiftEnglish),
    operator_id:txt(row.tranUserId),operator_name:txt(row.tranUser || row.tranUserName),
    transaction:txt(row.tranDescEnglish).toUpperCase(),repair_action:txt(row.tranCmf3)
  }));
}

export function projectDebug(rows,sn) {
  const unique=new Map();
  for(const row of rows) {
    if(txt(row.lotId)!==sn || !/^\d+$/.test(txt(row.defectHistSeq)))continue;
    const entry={pcba_sn:sn,hist_seq:txt(row.defectHistSeq),defect_code:txt(row.defectCode),
      defect_desc:txt(row.defectDescription),station:txt(row.defectOper),material_id:txt(row.defectMaterialId),
      defect_location:txt(row.defectLocation),defect_type:txt(row.defectType),
      repair_status:txt(row.repairStatus),defect_time:null};
    const old=unique.get(entry.hist_seq);
    if(old && JSON.stringify(old)!==JSON.stringify(entry))throw Error('A 2114 devolveu dois registros diferentes com a mesma sequência.');
    unique.set(entry.hist_seq,entry);
  }
  return [...unique.values()].sort((a,b)=>Number(a.hist_seq)-Number(b.hist_seq));
}

function cycle(row) {
  const bind=stamp(row.createTime);
  const end=txt(row.bindStatus)==='N' ? stamp(row.updateTime) : null;
  const start=factoryWallMinute(bind), stop=factoryWallMinute(end);
  return {pcba_sn:txt(row.autCmf2),material_sn:txt(row.sn),line:txt(row.lineId),model:txt(row.productModel),
    part_number:txt(row.matId),iss_status_now:txt(row.bindStatus),
    bind_time_utc:start ? bind : null,unbind_time_utc:stop && start && stop>=start ? end : null};
}

function cyclesOf(rows) {
  const grouped=new Map();
  for(const row of rows) {
    const entry=cycle(row);
    if(!entry.pcba_sn)continue;
    const id=JSON.stringify([entry.pcba_sn,entry.material_sn,entry.part_number,entry.bind_time_utc,entry.unbind_time_utc,entry.iss_status_now]);
    const old=grouped.get(id);
    grouped.set(id,{...entry,event_count:(old?.event_count||0)+1});
  }
  return [...grouped.values()].sort((a,b)=>(factoryWallMinute(a.bind_time_utc)||'').localeCompare(factoryWallMinute(b.bind_time_utc)||''));
}

export function createSnInvestigator(read,{boardBlock=12,partBlock=20}={}) {
  return async function investigate({sn,lookup_mode='sn',include_3012=false}, {checkpoint,signal,progress=async()=>{}}) {
    const warnings=[];
    const call=async(op,filters)=>{
      const key=JSON.stringify([op,filters.sn||'',filters.shift||'']);
      try{return await checkpoint(key,async()=>{
        const data=await read(op,filters,{signal});
        if(!Array.isArray(data?.rows))throw Error('Lista não confirmada.');
        return op==='shifts'?{rows:data.rows,complete:data.complete===true}:data.rows;
      });}
      catch(error){
        signal.throwIfAborted();
        warnings.push(({materials:'3074',shifts:'2114 · turnos',debug:'2114',process:'3022'})[op]+' · '+error.message);
        return null;
      }
    };
    const materialRows=await call('materials',{sn});
    const ownBoard=materialRows?.some(row=>isOwnBoardRow(row,sn));
    const exact=materialRows?.filter(row=>txt(row.sn)===sn && txt(row.matId))||[];
    const boardLinks=materialRows?.filter(row=>txt(row.autCmf2)===sn && txt(row.sn)!==sn && txt(row.sn) && txt(row.matId))||[];
    const isComponent=lookup_mode==='component'||(!ownBoard && exact.length>0 && boardLinks.length===0);
    const process=isComponent?null:await call('process',{sn});
    const {codes:keys,complete:shiftCoverage}=observedShifts(await call('shifts',{}));
    if(!shiftCoverage||!keys.length)warnings.push('2114 · a lista de turnos não comprovou cobertura integral.');
    const queriedBoards=new Map();
    async function debug(board){
      if(queriedBoards.has(board))return queriedBoards.get(board);
      const rows=[];
      let complete=shiftCoverage&&keys.length>0;
      for(const shift of keys){
        const result=await call('debug',{sn:board,shift});
        if(result)rows.push(...result);
        else complete=false;
      }
      let result;
      try{result={rows:projectDebug(rows,board),complete};}
      catch(error){warnings.push(error.message);result={rows:[],complete:false};}
      queriedBoards.set(board,result);
      return result;
    }
    async function forEachBlock(items,size,source,work){
      for(let start=0;start<items.length;start+=size){
        signal.throwIfAborted();
        await progress({source,completed:start,total:items.length});
        for(const item of items.slice(start,start+size))await work(item);
      }
    }
    const result={sn,lookup_mode,detected_type:null,warnings,summary:{local_only:true}};
    if(!isComponent){
      const observed=await debug(sn);
      if(ownBoard || process?.length || boardLinks.length || observed.rows.length)result.detected_type='PCBA';
      const passages=process===null ? null : projectPassages(process,sn);
      if(passages)result.trace_3022={status:'complete',process_passages:passages};
      const mounting=boardMountings(materialRows||[],sn);
      const materialHistory=[];
      const observedPrevious=new Map();
      const exactItems=[...new Map(boardLinks.map(row=>[JSON.stringify([txt(row.sn),txt(row.matId)]),row])).values()];
      await forEachBlock(exactItems,partBlock,'3074',async item=>{
        const links=await call('materials',{sn:txt(item.sn)});
        if(!links)return;
        const records=cyclesOf(exactLinks(links,{sn:txt(item.sn),code:txt(item.matId)}));
        const local=mounting.current.components.find(row=>row.item_sn===txt(item.sn)&&row.part_number===txt(item.matId))||
          mounting.last_recorded.components.find(row=>row.item_sn===txt(item.sn)&&row.part_number===txt(item.matId));
        const linksToBoard=records.filter(row=>row.pcba_sn===sn&&row.bind_time_utc &&
          (local ? row.iss_status_now===local.iss_status_now &&
            factoryWallMinute(row.bind_time_utc)===local.bind_time_utc &&
            factoryWallMinute(row.unbind_time_utc)===local.unbind_time_utc : row.iss_status_now==='Y'));
        if(linksToBoard.length!==1)return;
        const bound=factoryWallMinute(linksToBoard[0].bind_time_utc);
        const previous=[...new Set(records.filter(row=>row.pcba_sn!==sn&&row.iss_status_now==='N'&&
          row.bind_time_utc&&row.unbind_time_utc&&factoryWallMinute(row.unbind_time_utc)<=bound).map(row=>row.pcba_sn))];
        if(!previous.length)return;
        for(const prior of previous)observedPrevious.set(prior,null);
        materialHistory.push({item_sn:txt(item.sn),part_number:txt(item.matId),item_type:txt(item.snName),
          previous_pcbas:previous,known_use_count:1+previous.length,reuse_count:previous.length,
          relation_to_current_failure:null});
      });
      await forEachBlock([...observedPrevious.keys()],boardBlock,'2114',async prior=>{
        observedPrevious.set(prior,await debug(prior));
      });
      if(materialRows){
        const usage=view=>mountingUsage(view,materialHistory).map(row=>({...row,
          previous_pcba_failures_2114:row.other_pcbas.map(board=>({
            pcba_sn:board,status:observedPrevious.get(board)?.complete?'COMPLETE':'PARTIAL',
            failures:observedPrevious.get(board)?.rows||[]
          }))
        }));
        for(const view of [mounting.current,mounting.last_recorded]){
          view.component_usage=usage(view);
          view.incomplete_count=view.component_usage.filter(row=>row.is_reused===null).length;
          view.reused_count=view.incomplete_count||!view.component_usage.length?null:
            view.component_usage.filter(row=>row.is_reused===true).length;
        }
        const current=mounting.current.current_mounting_proven;
        result.trace_3074={status:'partial',query:{rows:materialRows.filter(row=>isOwnBoardRow(row,sn)||boardLinks.includes(row))
          .map(row=>({...cycle(row),'Iss Status':txt(row.bindStatus),batch_id:txt(row.snBatchId),
            self_record:isOwnBoardRow(row,sn)})),
          no_data:materialRows.length===0},mounting_views:mounting,
          material_selection:{status:current?'current_mounting_unanchored':'unverified'},
          component_usage:current?mounting.current.component_usage:[],
          reused_components:current || !mounting.last_recorded.components.length ? materialHistory : []};
      }
      result.trace_2114={status:observed.complete?'complete':'partial',sequence_only:true,
        rows:[...observed.rows,...[...observedPrevious.values()].flatMap(entry=>entry.rows)]};
      // An ordered 2114 record does not prove the failure of the current physical mounting.
      result.api_evidence={debug:observed.rows,debug_complete:observed.complete,bindings:cyclesOf(boardLinks)};
      return result;
    }
    const codes=[...new Set(exact.map(row=>txt(row.matId)))];
    if(codes.length!==1){
      warnings.push(codes.length?'3074 · mais de um código para este SN. Vínculos não combinados.':'3074 · código exato da peça indisponível.');
      return result;
    }
    const cycles=cyclesOf(exactLinks(exact,{sn,code:codes[0]}));
    const boards=[...new Set(cycles.map(row=>row.pcba_sn))];
    const observed=new Map();
    await forEachBlock(boards,boardBlock,'2114',async board=>{observed.set(board,await debug(board));});
    const unresolved=boards.filter(board=>!observed.get(board)?.complete);
    result.detected_type='MATERIAL_SN';
    result.resumable=unresolved.length>0;
    result.component_progress={identified:boards.length,completed:boards.length-unresolved.length,repairs_pending:include_3012?boards:[]};
    result.material_investigation={query_material_sn:sn,coverage:'partial',known_use_count:null,
      distinct_pcba_count:boards.length,omitted_pcba_count:0,
      observed_cycles:cycles.map(entry=>({...entry,use_number:null,
        history_coverage:observed.get(entry.pcba_sn)?.complete?'complete':'partial',
        failures:(observed.get(entry.pcba_sn)?.rows||[]).map(row=>({...row,temporal_relation:'unknown',repairs:[]}))})),
      failure_links:{proven:[],candidates:[],excluded:[]},recurrences:[]};
    return result;
  };
}
