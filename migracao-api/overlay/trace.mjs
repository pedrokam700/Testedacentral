import {factoryWallMinute} from '../data/history.mjs';
import {projectPassages,projectDebug,exactLinks} from './sn-investigation.mjs';

const text=value=>typeof value==='string'||typeof value==='number'?String(value).trim():'';
function clock(value){
  const v=text(value);
  return factoryWallMinute(/^\d{14}$/.test(v)?v.replace(
    /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/,'$1-$2-$3T$4:$5:$6'):v);
}
const unique=values=>[...new Set(values)];

export function materialAtOccurrence(rows,link,occurrence){
  const sn=text(link.sn),code=text(link.matId),board=occurrence.pcba_sn;
  const at=clock(occurrence.defect_time);
  if(!sn||!code||!at)return null;
  const relevant=exactLinks(rows,{sn,code}).map(row=>({
    board:text(row.autCmf2),status:text(row.bindStatus),bind:clock(row.createTime),
    unbind:text(row.bindStatus)==='N'?clock(row.updateTime):null
  }));
  const exactCycles=[...new Map(relevant.map(row=>[JSON.stringify(row),row])).values()];
  const current=exactCycles.filter(row=>row.board===board && row.bind && row.bind<=at &&
    ((row.status==='N'&&row.unbind&&row.unbind>at) || row.status==='Y'));
  if(current.length!==1)return null;
  const bound=current[0];
  const older=exactCycles.filter(row=>row.board!==board && row.status==='N' &&
    row.bind && row.unbind && row.bind<=row.unbind && row.unbind<=bound.bind);
  const previous=unique(older.map(row=>row.board).filter(Boolean));
  return {item_sn:sn,material_sn:sn,part_number:code,item_type:text(link.snName),current_pcba_sn:board,
    current_defect_key:occurrence.defect_key,bind_time_utc:bound.bind,unbind_time_utc:bound.unbind,
    previous_pcbas:previous,previous_pcbas_json:JSON.stringify(previous),current_pcba_confirmed:true,
    previous_pcba_count:previous.length?previous.length:null,
    // An observed prefix does not establish the first use or full ordinal.
    relation_to_current_failure:null,source_view:'3074'};
}

export function createTraceReader(query,{maxBoards=40,maxShifts=20,maxParts=40}={}){
  return async function trace(snapshot,mode,{checkpoint,signal}){
    const defects=snapshot.datasets.defects;
    const boards=unique(defects.map(row=>row.pcba_sn));
    const byPcba=Map.groupBy(defects,row=>row.pcba_sn);
    const rows={pcba_history:[],material_reuse:[],process_timeline:[]};
    const warnings=[];
    const modes={
      full:['materials','debug','process'],reuse_only:['materials','debug'],process_only:['process']
    };
    const sources=modes[mode];
    const read=async(op,filters)=>{
      signal.throwIfAborted();
      try {
        return await checkpoint(JSON.stringify([op,filters]),async()=>{
          const data=await query(op,filters,{signal});
          if(!Array.isArray(data?.rows))throw Error('Lista indisponível.');
          return data.rows;
        });
      } catch(error){
        signal.throwIfAborted();
        warnings.push(op+' · '+error.message);
        return null;
      }
    };
    const shifts=sources.includes('debug')?await read('shifts',{}):[];
    const shiftCodes=unique((shifts||[]).map(row=>text(row.key1)).filter(Boolean));
    if(sources.includes('debug')&&(!shiftCodes.length||shiftCodes.length>maxShifts))warnings.push('2114 · cobertura parcial de turnos.');
    let parts=0;
    for(const sn of boards.slice(0,maxBoards)){
      const product=unique(byPcba.get(sn).map(row=>row.product));
      const boardProduct=product.length===1?product[0]:null;
      if(sources.includes('process')){
        const evidence=await read('process',{sn});
        for(const row of projectPassages(evidence||[],sn)){
          if(!row.hist_seq || !row.event_time || row.line && row.line!==snapshot.line_id)continue;
          rows.process_timeline.push({...row,product:boardProduct,process:row.operation_name,station:row.operation_code,
            valid:true,source_view:'3022',provenance:{adapter:{hist_seq:row.hist_seq,observed_line:row.line||null}}});
        }
      }
      if(sources.includes('debug')){
        const combined=[];
        for(const shift of shiftCodes.slice(0,maxShifts)){
          const subset=await read('debug',{sn,shift});
          if(subset)combined.push(...subset);
        }
        try{rows.pcba_history.push(...projectDebug(combined,sn).map(row=>({...row,product:boardProduct,source_view:'2114'})));}
        catch(error){warnings.push(error.message);}
      }
      if(sources.includes('materials')){
        const bindings=await read('materials',{sn});
        const scoped=(bindings||[]).filter(row=>text(row.autCmf2)===sn && text(row.sn) && text(row.matId));
        const uniqueParts=[...new Map(scoped.map(row=>[JSON.stringify([row.sn,row.matId]),row])).values()];
        for(const link of uniqueParts){
          if(parts++>=maxParts)break;
          const reverse=await read('materials',{sn:text(link.sn)});
          if(!reverse)continue;
          for(const occurrence of byPcba.get(sn)){
            const record=materialAtOccurrence(reverse,link,occurrence);
            if(record)rows.material_reuse.push({...record,product:occurrence.product,pcba_sn:sn});
          }
        }
      }
    }
    if(boards.length>maxBoards || parts>maxParts)warnings.push('Limite local de consultas atingido. Cobertura parcial.');
    return {rows,warnings,sources};
  };
}
