// The path comes from the pinned private A-MES catalog; methods, parameter
// names and envelope require an independently reviewed private profile.
function repairWireClock(value){
  const normalized=String(value).replace(' ','T');
  const match=/^(\d{4}-\d{2}-\d{2})T([0-2]\d):([0-5]\d)(?::([0-5]\d))?(Z|[+-]\d{2}:\d{2})?$/.exec(normalized);
  if(!match||Number(match[2])>23)return null;
  const day=new Date(match[1]+'T00:00Z');
  if(!Number.isFinite(+day)||day.toISOString().slice(0,10)!==match[1])return null;
  if(!match[5])return match[1].replaceAll('-','')+match[2]+match[3]+(match[4]||'00');
  const instant=new Date(normalized);
  if(!Number.isFinite(+instant))return null;
  const fields=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',
    year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
    .formatToParts(instant).map(x=>[x.type,x.value]));
  return fields.year+fields.month+fields.day+fields.hour+fields.minute+fields.second;
}

async function repairResponse(url,options,compact,fetcher){
  for(let attempt=0;attempt<2;attempt++){
    if(compact)url.searchParams.set('_dc',String(Date.now()));
    let response;
    try { response=await fetcher(url,options); }
    catch(error){
      if(options.signal.aborted)throw error;
      if(error.name!=='TypeError')throw error;
    }
    if(response && ![0,502,503,504].includes(response.status))return response;
    if(attempt===0)continue;
    if(response?.status)throw Error('3012 · serviço temporariamente indisponível (HTTP '+response.status+').');
    throw Error('3012 · nenhuma resposta HTTP válida. Confira a conexão com o MES.');
  }
}

async function readRepairs(profile,contract,scope,{fetcher=fetch}={}){
  const field=value=>typeof value==='string' && /^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(value);
  const path=profile.paths.repairs;
  const fields=contract?.fields;
  if(contract?.approved!==true || !/^\/service\/[A-Za-z0-9_]+\.json$/.test(path||'') ||
     !['GET','POST'].includes(contract.method) || !['query','form','json'].includes(contract.encoding) ||
     (contract.method==='GET')!==(contract.encoding==='query') ||
     ![contract.root,contract.total,contract.pageParam,contract.startParam,contract.limitParam,
       fields?.sn,fields?.start_at,fields?.end_at].every(field) ||
     !Number.isSafeInteger(contract.limit) || contract.limit<1 || contract.limit>250)
    throw Error('Contrato HTTP 3012 ainda não confirmado.');
  const keys=['sn','start_at','end_at','line','model','defect_code','repair_code','defect_type'];
  if(!scope || !['start_at','end_at'].every(key=>typeof scope[key]==='string' && scope[key]) ||
      !scope.sn && contract.periodOnly!==true)
    throw Error('Selecione uma janela explícita e informe o SN quando o contrato exigir.');
  const start=repairWireClock(scope.start_at),end=repairWireClock(scope.end_at);
  if(scope.sn && !/^[^\s\x00-\x1f\x7f]{1,128}$/.test(scope.sn) || !start || !end || start>=end ||
      scope.line && !/^TAN1010[123]$/.test(scope.line))
    throw Error('SN, linha ou período fora do escopo autorizado da 3012.');
  const compact=contract.wire==='compact-factory-v1';
  if(!scope.sn){
    const epoch=value=>Date.parse(value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6,8)+
      'T'+value.slice(8,10)+':'+value.slice(10,12)+':'+value.slice(12,14)+'Z');
    if(!compact || epoch(end)-epoch(start)>7*86400000)throw Error('Limite de sete dias por consulta 3012 sem SN.');
  }
  const payload=compact?{procstep:'1',unDisassemble:false}:{};
  for(const key of keys)if(scope[key]){
    if(!field(fields[key]) || typeof scope[key]!=='string' || scope[key].length>128)
      throw Error('Filtro 3012 não autorizado: '+key);
    if(Object.hasOwn(payload,fields[key]))throw Error('Filtro 3012 colide com um parâmetro fixo.');
    payload[fields[key]]=compact && key==='start_at'?start:compact && key==='end_at'?end:scope[key];
  }
  const pageKeys=[contract.pageParam,contract.startParam,contract.limitParam];
  if(new Set([...Object.keys(payload),...pageKeys]).size!==Object.keys(payload).length+3)
    throw Error('Parâmetros 3012 colidem.');
  const deadline=AbortSignal.timeout(26000);
  const rows=[];
  const witnessed=new Set();
  let total;
  for(let page=1;page<=100;page++){
    const body={...payload,[contract.pageParam]:page,[contract.startParam]:(page-1)*contract.limit,
      [contract.limitParam]:contract.limit};
    const url=new URL('/asymes'+path,location.origin);
    const query=new URLSearchParams(body);
    const options={method:contract.method,credentials:'same-origin',cache:'no-store',redirect:'error',
      signal:deadline,headers:{Accept:'application/json, text/plain'}};
    if(contract.encoding==='query')url.search=query;
    else if(contract.encoding==='form')options.body=query;
    else {options.body=JSON.stringify(body);options.headers['Content-Type']='application/json; charset=UTF-8';}
    const response=await repairResponse(url,options,compact,fetcher);
    if(response.status===401||response.status===403)throw Error('3012 · sessão MES ou permissão indisponível.');
    if(!response.ok)throw Error('3012 · HTTP '+response.status+'.');
    const result=await response.json().catch(()=>null);
    const count=result?.[contract.total];
    const batch=result?.[contract.root]===null && count===0?[]:result?.[contract.root];
    if(result?.success!==true || result.msgcode!=='CMN-0000' ||
        result.statusvalue!==undefined && String(result.statusvalue)!=='0' || !Number.isSafeInteger(count) || count<0 ||
        total!==undefined && total!==count || !Array.isArray(batch) || batch.length>contract.limit ||
        rows.length+batch.length>count)throw Error('Envelope ou paginação 3012 não comprovados.');
    const signature=JSON.stringify(batch);
    if(witnessed.has(signature))throw Error('A 3012 repetiu uma página.');
    witnessed.add(signature);
    rows.push(...batch);total=count;
    if(rows.length===total)return {rows};
    if(batch.length!==contract.limit)throw Error('A 3012 devolveu uma página incompleta.');
  }
  throw Error('Reduza a janela da 3012.');
}
