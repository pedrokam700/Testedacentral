import {qualifyProductionEvidence,population} from './production-proof.mjs';

const grades=['summary','classification','grouped','detail'];
const positiveInteger=n=>Number.isSafeInteger(n) && n>0;
const productionSources=new Set(['today','previous_day','custom']);

function captureScope({line,start,end,mode}) {
  const hour=/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):00$/;
  if (!/^TAN1010[123]$/.test(line) || !hour.test(start) || !hour.test(end) || start>=end || !productionSources.has(mode))
    throw Error('Selecione linha, modo e janela operacional válidos.');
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
  return async function collect(period,{signal}={}) {
    if (running) throw Error('Já existe uma coleta 3028 em andamento.');
    const scope=captureScope(period);
    for (const grade of grades) {
      if (schema?.[grade]?.approved!==true || !positiveInteger(schema[grade].limit) ||
          !['lineId','lineIdNew',null].includes(schema[grade].lineField))
        throw Error('Contrato 3028 pendente para a grade '+grade+'.');
    }
    running=true;
    try {
      const common={area:'TA',productionType:'LC',procstep:'1'};
      const wholeLine={prodModel:'',orderId:'',procstep:1,workShift:'ALL'};
      const scans={};
      async function request(grade,page) {
        signal?.throwIfAborted();
        const limit=schema[grade].limit;
        const filters=grade==='summary' || grade==='classification' ? common : wholeLine;
        const params={...scope,...filters,page,start:(page-1)*limit,limit};
        const value=await read(grade,params,{signal});
        signal?.throwIfAborted();
        if (!value || Object.entries(params).some(([key,v])=>value.request?.[key]!==v) ||
            !(['single','probe'].includes(schema[grade].pagination)?value.total===null:Number.isSafeInteger(value.total)&&value.total>=0) ||
            !Array.isArray(value.rows))
          throw Error(grade+' · resposta sem prova da requisição.');
        return value;
      }
      for (const grade of grades) {
        const {limit,lineField,pagination}=schema[grade];
        const first=[await request(grade,1)];
        const probe=pagination==='probe';
        const seen=probe?new Set([population(first[0].rows)]):null;
        const count=pagination==='single'?1:probe?maxPages:Math.max(1,Math.ceil(first[0].total/limit));
        if(count>maxPages)throw Error(grade+' · a janela ultrapassa o limite de páginas.');
        for(let page=2;page<=count;page++){
          if(probe && !first.at(-1).rows.length)break;
          const result=await request(grade,page);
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
        scans[grade]={first,limit,lineField,pagination,recheck:new Array(first.length)};
      }
      for(const grade of grades.slice().reverse()) {
        const pages=scans[grade].recheck;
        for(let page=pages.length;page>=1;page--) pages[page-1]=await request(grade,page);
      }
      return {scope,...qualifyProductionEvidence(scans,scope)};
    } finally {running=false;}
  };
}
