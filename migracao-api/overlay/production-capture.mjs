import {checkedGrid,detailModels,qualifyProductionEvidence,modelScopes,population} from './production-proof.mjs';

const grades=['summary','classification','grouped','detail'];
const positiveInteger=n=>Number.isSafeInteger(n) && n>0;
const productionSources=new Set(['today','previous_day','custom']);

export function productionScope({line,start,end,mode}) {
  const hour=/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):00$/;
  if (!/^TAN1010[123]$/.test(line) || start>=end || !productionSources.has(mode))
    throw Error('Selecione linha, modo e janela operacional válidos.');
  if (!hour.test(start) || !hour.test(end))throw Error('A 3028 exige início e fim em horas inteiras, com minutos 00.');
  for (const value of [start,end]) {
    const day=value.slice(0,10), parsed=Date.parse(day+'T00:00Z');
    if (!Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0,10)!==day)
      throw Error('Data inválida no período da 3028.');
  }
  return {lineId:line,dateFrom:start.slice(0,10).replaceAll('-',''),dateTo:end.slice(0,10).replaceAll('-',''),
    startTimeZone:start.slice(11,13),endTimeZone:end.slice(11,13)};
}

// Read is a capability supplied by the configured connector, independent of
// browser UI internals. The caller cannot supply URLs in a capture request.
export function createProductionCollector(read, schema, {maxPages=250}={}) {
  let running=false;
  return async function collect(period,{signal,progress=async()=>{},observe}={}) {
    if (running) throw Error('Já existe uma coleta 3028 em andamento.');
    const scope=productionScope(period);
    for (const grade of grades) {
      if (schema?.[grade]?.approved!==true || !positiveInteger(schema[grade].limit) ||
          !['lineId','lineIdNew',null].includes(schema[grade].lineField))
        throw Error('Contrato 3028 pendente para a grade '+grade+'.');
    }
    running=true;
    try {
      const common={area:'TA',productionType:'LC',procstep:'1'};
      const dependent={orderId:'',procstep:1,workShift:'ALL'};
      const scans={};
      async function request(grade,page,step,total=null,model='') {
        signal?.throwIfAborted();
        await progress({grade,page,step,total,phase:step<grades.length?'reading':'rechecking'});
        signal?.throwIfAborted();
        const limit=schema[grade].limit;
        const filters=grade==='summary' || grade==='classification' ? common : {...dependent,prodModel:model};
        const params={...scope,...filters,page,start:(page-1)*limit,limit};
        let value;
        try{
          value=await Promise.resolve().then(()=>read(grade,params,{signal})).catch(async error=>{
            // The receiver reports this only after its HTTP request ended.
            if(error?.code!=='mes-http-timeout')throw error;
            signal?.throwIfAborted();
            await progress({grade,page,step,total,phase:'retrying'});
            signal?.throwIfAborted();
            return read(grade,params,{signal});
          });
        }
        catch(error){
          signal?.throwIfAborted();
          throw Error(`${grade} · página ${page}: ${error.message}`,{cause:error});
        }
        signal?.throwIfAborted();
        if (!value || Object.entries(params).some(([key,v])=>value.request?.[key]!==v) ||
            !(['single','probe'].includes(schema[grade].pagination)?value.total===null:Number.isSafeInteger(value.total)&&value.total>=0) ||
            !Array.isArray(value.rows))
          throw Error(grade+' · resposta sem prova da requisição.');
        return value;
      }
      async function scan(grade,step,model=''){
        const {limit,lineField,pagination}=schema[grade];
        const first=[await request(grade,1,step,null,model)];
        const probe=pagination==='probe';
        const seen=probe?new Set([population(first[0].rows)]):null;
        const count=pagination==='single'?1:probe?maxPages:Math.max(1,Math.ceil(first[0].total/limit));
        if(count>maxPages)throw Error(grade+' · a janela ultrapassa o limite de páginas.');
        for(let page=2;page<=count;page++){
          if(probe && !first.at(-1).rows.length)break;
          const result=await request(grade,page,step,probe?null:count,model);
          if(result.total!==first[0].total)throw Error(grade+' · total mudou na paginação.');
          if(probe){
            const signature=population(result.rows);
            if(seen.has(signature))throw Error(grade+' · a fonte repetiu uma página sem total.');
            if(first.at(-1).rows.length<limit && result.rows.length)
              throw Error(grade+' · paginação contraditória após uma página curta.');
            seen.add(signature);
          }
          first.push(result);
        }
        if(probe && first.at(-1).rows.length)throw Error(grade+' · sem página final vazia para comprovar completude.');
        return {first,limit,lineField,pagination,recheck:new Array(first.length)};
      }
      scans.summary=await scan('summary',0);
      const summary=scans.summary.first.flatMap(page=>page.rows);
      if(summary.some(row=>!row||row[scans.summary.lineField]!==scope.lineId)||summary.length!==scans.summary.first[0].total)
        throw Error('summary · escopo ou população de origem não comprovada.');
      const models=modelScopes(summary);
      const failures={};
      async function scanOrReport(grade,step,model=''){
        try{return await scan(grade,step,model);}
        catch(error){
          signal?.throwIfAborted();
          if(!observe)throw error;
          failures[grade]??=error.message;
          const witness=error.cause?.observation;
          if(grade==='grouped' && witness && witness.modelSelected===Boolean(model)){
            const {rows,limit,explicitLineRows,otherLineRows,distinctDefectCodes,units}=witness;
            if([rows,limit,explicitLineRows,otherLineRows,distinctDefectCodes].every(Number.isSafeInteger) &&
                (units===null||Number.isSafeInteger(units)))
              observe(grade,{rows,limit,modelSelected:Boolean(model),explicitLineRows,otherLineRows,distinctDefectCodes,units,
                scopeConfirmed:false});
          }
          return null;
        }
      }
      scans.classification=await scanOrReport('classification',1);
      for(const [offset,grade] of ['grouped','detail'].entries()){
        const partitions=[];
        for(const model of models){
          const observation=await scanOrReport(grade,offset+2,model);
          if(observation)partitions.push({model,scan:observation});
        }
        scans[grade]={partitions};
      }
      for(const [index,grade] of grades.slice().reverse().entries()) {
        if(failures[grade])continue;
        const partitions=scans[grade].partitions||[{model:'',scan:scans[grade]}];
        try{
          for(const {model,scan} of partitions.slice().reverse()){
            const pages=scan.recheck;
            for(let page=pages.length;page>=1;page--)pages[page-1]=await request(grade,page,grades.length+index,pages.length,model);
          }
          if(observe){
            const rows=partitions.flatMap(({model,scan})=>checkedGrid(grade,scan,scope,model));
            const codes=new Set(rows.map(row=>String(row.defectCode??'').trim()).filter(Boolean));
            const products=new Set(rows.map(row=>String(row.productModel??row.prodModel??'').trim()).filter(Boolean));
            observe(grade,{rows:rows.length,pages:partitions.reduce((sum,{scan})=>sum+scan.first.length,0),
              distinctDefectCodes:codes.size,distinctModels:products.size,
              ...(grade==='grouped'||grade==='detail'?{modelSelected:models.every(Boolean)}:{})});
          }
        }catch(error){
          signal?.throwIfAborted();
          if(!observe)throw error;
          failures[grade]??=error.message;
        }
      }
      if(Object.keys(failures).length)throw Error(Object.values(failures).join(' · '),{cause:{failures}});
      if(!summary.length && schema.grouped.pagination==='single'){
        const detail=checkedGrid('detail',scans.detail.partitions[0].scan,scope);
        const witnesses=[];
        const step=grades.length*2-1;
        for(const model of detailModels(detail)){
          const scopeScan=await scan('grouped',step,model);
          scopeScan.recheck[0]=await request('grouped',1,step,1,model);
          witnesses.push({model,scan:scopeScan});
        }
        scans.grouped.modelWitnesses=witnesses;
      }
      const evidence=qualifyProductionEvidence(scans,scope);
      const gridPages=Object.fromEntries(grades.map(grade=>{
        const source=scans[grade];
        return [grade,source.first?.length??source.partitions.reduce((sum,{scan})=>sum+scan.first.length,0)];
      }));
      return {scope,...evidence,gridPages};
    } finally {running=false;}
  };
}
