import {factoryWallMinute} from '../data/history.mjs';
import {boardMountings} from './mounting-3074.mjs';
import {projectPassages,projectDebug,exactLinks,observedShifts} from './sn-investigation.mjs';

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
    total_pcba_count_known_now:previous.length?previous.length+1:null,
    // An observed prefix does not establish the first use or full ordinal.
    relation_to_current_failure:null,source_view:'3074'};
}

export function createTraceReader(query,{boardBlock=20,partBlock=20}={}){
  return async function trace(snapshot,mode,{checkpoint,signal,defects=snapshot.datasets.defects,progress=async()=>{}}){
    const boards=unique(defects.map(row=>row.pcba_sn));
    const byPcba=Map.groupBy(defects,row=>row.pcba_sn);
    const rows={pcba_history:[],material_reuse:[],history_contexts:[],process_timeline:[]};
    const warnings=[];
    const board_mountings=[];
    const modes={
      full:['materials','debug','process'],reuse_only:['materials','debug'],process_only:['process']
    };
    const sources=modes[mode];
    let nextReadAt=0;
    const read=async(op,filters)=>{
      signal.throwIfAborted();
      try {
        return await checkpoint(JSON.stringify([op,filters]),async()=>{
          const wait=nextReadAt-Date.now();
          if(wait>0)await new Promise(resolve=>setTimeout(resolve,wait));
          signal.throwIfAborted();
          nextReadAt=Date.now()+200;
          const data=await query(op,filters,{signal});
          if(!Array.isArray(data?.rows))throw Error('Lista indisponível.');
          return op==='shifts'?{rows:data.rows,complete:data.complete===true}:data.rows;
        });
      } catch(error){
        signal.throwIfAborted();
        warnings.push(op+' · '+error.message);
        return null;
      }
    };
    const shifts=sources.includes('debug')?await read('shifts',{}):null;
    const {codes:shiftCodes,complete:shiftCoverage}=observedShifts(shifts);
    if(sources.includes('debug')&&(!shiftCoverage||!shiftCodes.length))
      warnings.push('2114 · cobertura parcial de turnos.');
    const seenDebug=new Map();
    async function debug(sn){
      if(seenDebug.has(sn))return seenDebug.get(sn);
      const combined=[];
      for(const shift of shiftCodes){
        const subset=await read('debug',{sn,shift});
        if(subset)combined.push(...subset);
      }
      let records=[];
      try{records=projectDebug(combined,sn).map(row=>({...row,source_view:'2114'}));}
      catch(error){warnings.push(error.message);}
      seenDebug.set(sn,records);
      return records;
    }
    for(const [index,sn] of boards.entries()){
      signal.throwIfAborted();
      if(index%boardBlock===0)await progress({source:'PCBAs',completed:index,total:boards.length});
      const product=unique(byPcba.get(sn).map(row=>row.product));
      const boardProduct=product.length===1?product[0]:null;
      if(sources.includes('process')){
        const evidence=await read('process',{sn});
        for(const row of projectPassages(evidence||[],sn)){
          if(!row.hist_seq || !row.event_time || row.line && row.line!==snapshot.line_id)continue;
          rows.process_timeline.push({...row,product:boardProduct,process:row.operation_name,
            valid:true,source_view:'3022',provenance:{adapter:{hist_seq:row.hist_seq,observed_line:row.line||null}}});
        }
      }
      if(sources.includes('debug')){
        rows.pcba_history.push(...(await debug(sn)).map(row=>({...row,product:boardProduct})));
      }
      if(sources.includes('materials')){
        const bindings=await read('materials',{sn});
        const {cycles}=boardMountings(bindings||[],sn);
        const latestFailure=byPcba.get(sn).map(row=>clock(row.defect_time)).filter(Boolean).sort().at(-1);
        const observed=cycles.filter(row=>row.line===snapshot.line_id && latestFailure && row.bind_time<=latestFailure);
        if(observed.length)board_mountings.push({pcba_sn:sn,product_model:boardProduct,source_view:'3074',
          pcba_known_use_count:observed.length,cycles:observed});
        const scoped=(bindings||[]).filter(row=>text(row.autCmf2)===sn && text(row.sn) && text(row.matId));
        const uniqueParts=[...new Map(scoped.map(row=>[JSON.stringify([row.sn,row.matId]),row])).values()];
        for(const [partIndex,link] of uniqueParts.entries()){
          if(partIndex%partBlock===0)await progress({source:'3074',completed:partIndex,total:uniqueParts.length});
          const reverse=await read('materials',{sn:text(link.sn)});
          if(!reverse)continue;
          for(const occurrence of byPcba.get(sn)){
            const record=materialAtOccurrence(reverse,link,occurrence);
            if(record)rows.material_reuse.push({...record,product:occurrence.product,pcba_sn:sn});
          }
        }
      }
    }
    const linkedProcess=Object.create(null);
    if(sources.includes('debug')){
      const selected=new Set(boards);
      const saved=new Set(rows.pcba_history.map(row=>JSON.stringify([row.pcba_sn,row.hist_seq])));
      const linked=new Map();
      for(const binding of rows.material_reuse)for(const previous of binding.previous_pcbas){
        if(!linked.has(previous))linked.set(previous,[]);
        linked.get(previous).push(binding);
      }
      for(const [index,[previous,bindings]] of [...linked].entries()){
        if(index%boardBlock===0)await progress({source:'2114',completed:index,total:linked.size});
        for(const row of await debug(previous)){
          const key=JSON.stringify([row.pcba_sn,row.hist_seq]);
          if(!saved.has(key)){rows.pcba_history.push(row);saved.add(key);}
          for(const binding of bindings)rows.history_contexts.push({
            ...row,current_pcba:binding.current_pcba_sn,historical_pcba:previous,
            current_defect_key:binding.current_defect_key,material_sn:binding.material_sn,material_type:binding.item_type,
            context_kind:'previous_material_pcba',product:binding.product,relation:'UNKNOWN',
            provenance:{contexts:[{pcba_sn:previous,product:binding.product,line_id:snapshot.line_id,
              kind:'previous_material_pcba',defect_key:binding.current_defect_key}]}
          });
        }
      }
      if(sources.includes('process')){
        const previous=Array.from(linked.keys()).filter(sn=>!selected.has(sn));
        for(const [index,sn] of previous.entries()){
          if(index%boardBlock===0)await progress({source:'3022',completed:index,total:previous.length});
          const evidence=await read('process',{sn});
          if(evidence)linkedProcess[sn]=projectPassages(evidence,sn).filter(row=>row.hist_seq && row.event_time);
        }
      }
    }
    return {rows,warnings,sources,linkedProcess,board_mountings};
  };
}
