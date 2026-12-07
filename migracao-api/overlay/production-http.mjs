const grades=['summary','classification','grouped','detail'];
const encodings=['json','form','query'];
const field=value=>typeof value==='string' && /^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(value);
const productionModels=value=>typeof value==='string'&&value.length<=240&&
  (value===''||value.split(',').every(item=>/^[A-Za-z0-9][A-Za-z0-9._ -]{0,79}$/.test(item.trim())));
const businessFields=new Set(['msg','msgcate','msgcode','statusvalue','success']);

// Only combine a reviewed private profile with the four per-grade protocols.
// The request side of the connector accepts a grade and filters, never a URL.
export function createProductionReader(profile,{origin,fetcher=fetch}={}) {
  if (typeof origin!=='string' || origin!==new URL(origin).origin) throw Error('Origem do MES inválida.');
  const routes=new Map();
  for (const grade of grades) {
    const route=profile?.[grade];
    if(route?.approved!==true || typeof route.path!=='string' ||
       !/^\/asymes\/service\/[A-Za-z0-9_]+\.json$/.test(route.path) ||
       !encodings.includes(route.encoding) || !['GET','POST'].includes(route.method) ||
       (route.method==='GET')!==(route.encoding==='query') ||
       ![route.root,route.pageParam,route.startParam,route.limitParam].every(field) ||
       !(['single','probe'].includes(route.pagination) ? ['classification','grouped'].includes(grade)&&route.total===null : field(route.total)) ||
       route.emptyEnvelope!==undefined && (route.pagination!=='single'||route.emptyEnvelope!=='omitted-list-v1') ||
       new Set([route.pageParam,route.startParam,route.limitParam]).size!==3) {
      throw Error('Contrato HTTP 3028 não aprovado para '+grade+'.');
    }
    routes.set(grade,Object.freeze({...route}));
  }
  return async(grade,request,{signal}={})=>{
    const route=routes.get(grade);
    if(!route)throw Error('Grade 3028 desconhecida.');
    const {page,start,limit,...filters}=request;
    const base=['lineId','dateFrom','dateTo','startTimeZone','endTimeZone','procstep'];
    const isSummary=grade==='summary'||grade==='classification';
    const fields=[...base,...(isSummary?['area','productionType']:['prodModel','orderId','workShift'])];
    if(Object.keys(filters).some(key=>!fields.includes(key)) ||
       !/^TAN1010[123]$/.test(filters.lineId) || !/^\d{8}$/.test(filters.dateFrom) || !/^\d{8}$/.test(filters.dateTo) ||
       !/^(?:[01]\d|2[0-3])$/.test(filters.startTimeZone) || !/^(?:[01]\d|2[0-3])$/.test(filters.endTimeZone) ||
       !Number.isSafeInteger(page)||page<1||page>250||!Number.isSafeInteger(limit)||limit<1||limit>250||
       start!==(page-1)*limit || (isSummary
         ? filters.area!=='TA'||filters.productionType!=='LC'||filters.procstep!=='1'
         : !productionModels(filters.prodModel)||filters.orderId!==''||filters.workShift!=='ALL'||filters.procstep!==1))
      throw Error('Parâmetros fora do escopo autorizado da 3028.');
    const body={...filters,[route.pageParam]:page,[route.startParam]:start,[route.limitParam]:limit};
    const url=new URL(route.path,origin);
    const query=new URLSearchParams(body);
    const params={method:route.method,credentials:'same-origin',redirect:'error',cache:'no-store',
      signal:signal?AbortSignal.any([signal,AbortSignal.timeout(20000)]):AbortSignal.timeout(20000),
      headers:{Accept:'application/json, text/plain'}};
    if(route.encoding==='query')url.search=query;
    else if(route.encoding==='form')params.body=query;
    else {
      url.searchParams.set('_dc',String(Date.now()));
      params.headers['Content-Type']='application/json; charset=UTF-8';
      params.body=JSON.stringify(body);
    }
    const response=await fetcher(url,params);
    if(response.status===401 || response.status===403)throw Error('Acesso do A-MES indisponível para '+grade+'.');
    if(!response.ok)throw Error(grade+' · HTTP '+response.status+'.');
    let data;
    try { data=await response.json(); }
    catch { throw Error(grade+' · sessão ou resposta JSON indisponível.'); }
    if(data?.success!==true || data?.msgcode!=='CMN-0000' ||
        data.statusvalue!==undefined && String(data.statusvalue)!=='0')throw Error(grade+' · retorno de negócio sem sucesso.');
    const withoutTotal=['single','probe'].includes(route.pagination);
    const total=withoutTotal?null:data[route.total];
    const omittedEmptySummary=grade==='summary'&&page===1&&start===0&&total===0&&
      String(data.statusvalue)==='0'&&!Object.hasOwn(data,route.root)&&!['list','listTwo'].some(key=>Object.hasOwn(data,key));
    const omittedEmptyAggregate=route.emptyEnvelope==='omitted-list-v1' && page===1 && start===0 &&
      data.statusvalue==='0' && !Object.hasOwn(data,route.root) && Object.keys(data).every(key=>businessFields.has(key));
    const rows=omittedEmptyAggregate||omittedEmptySummary||total===0&&data[route.root]===null?[]:data[route.root];
    if(!Array.isArray(rows) || withoutTotal && (
        route.pagination==='single' && (rows.length>10000 || page!==1 || Object.hasOwn(data,'total')&&data.total!==rows.length) ||
        route.pagination==='probe' && (rows.length>limit || Object.hasOwn(data,'total'))) ||
        !withoutTotal && (!Number.isSafeInteger(total) || total<0)){
      const kind=value=>value===undefined?'ausente':value===null?'nulo':Array.isArray(value)?'lista':typeof value;
      const totalKind=Number.isSafeInteger(total)?(total===0?'zero':total>0?'inteiro positivo':'inteiro negativo'):
        typeof total==='number'?'numérico inválido':kind(total);
      const detail=withoutTotal?(Object.hasOwn(data,'total')?'total inesperado':
        Array.isArray(rows)?'lista com '+rows.length+' linhas para limite '+limit:'lista '+kind(rows)):
        'lista '+kind(rows)+', total '+totalKind;
      const error=Error(grade+' · envelope inválido ('+detail+').');
      if(grade==='grouped' && route.pagination==='probe' && page===1 && !Object.hasOwn(data,'total') &&
          Array.isArray(rows) && rows.length>limit && rows.length<=10000 &&
          rows.every(row=>row&&typeof row==='object'&&!Array.isArray(row))){
        const lineFields=row=>[row.lineId,row.lineIdNew].filter(value=>typeof value==='string'&&value.trim());
        const quantities=rows.map(row=>row.qty);
        const units=quantities.every(value=>/^\d+$/.test(String(value))&&Number.isSafeInteger(Number(value)))
          ? quantities.reduce((sum,value)=>sum+Number(value),0) : null;
        error.observation={rows:rows.length,limit,modelSelected:filters.prodModel!=='',
          explicitLineRows:rows.filter(row=>lineFields(row).includes(filters.lineId)).length,
          otherLineRows:rows.filter(row=>lineFields(row).some(line=>/^TAN1010[123]$/.test(line)&&line!==filters.lineId)).length,
          distinctDefectCodes:new Set(rows.map(row=>String(row.defectCode??'').trim()).filter(Boolean)).size,
          units:Number.isSafeInteger(units)?units:null};
      }
      throw error;
    }
    return {request,total,rows};
  };
}
