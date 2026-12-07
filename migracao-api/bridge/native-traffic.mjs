// Starts only on explicit instruction in the connector popup. Observe only
// the exact read paths supplied from that tab's 3028/3012 proxies.
export function nativeTraffic(action,allowed=[]){
  const key=Symbol.for('central-api-read-metadata-v1');
  const old=window[key];
  if(action==='finish')return old?.finish()||null;
  if(old)old.finish();
  const paths=new Set(allowed.filter(path=>/^\/asymes\/service\/[A-Za-z0-9_]+\.json$/.test(path)));
  if(!paths.size||paths.size>5)throw Error('Identifique antes as grades nativas para iniciar a captura.');
  const requestMeta=new WeakMap();
  const entries=[];
  const populations=[];
  const proto=XMLHttpRequest.prototype;
  const original={open:proto.open,send:proto.send,setRequestHeader:proto.setRequestHeader};
  const safe=value=>/^[A-Za-z_][A-Za-z0-9_]{0,79}$/.test(value)&&
    !/cookie|authorization|session|token|password|passwd|credential|secret/i.test(value);
  const keys=value=>value&&typeof value==='object'&&!Array.isArray(value)?Object.keys(value).filter(safe).sort().slice(0,180):[];
  const kind=value=>value===null?'null':Array.isArray(value)?'array':typeof value;
  const pagination=['page','start','limit'];
  const requestNumber=value=>{
    if(typeof value==='string'&&/^\d{1,6}$/.test(value))value=Number(value);
    return Number.isSafeInteger(value)&&value>=0&&value<=250000?value:null;
  };
  const scopeOf=params=>Object.keys(params).sort().filter(key=>!pagination.includes(key)&&key!=='_dc')
    .map(key=>[key,params[key]]);
  function populationOf(rows){
    if(rows.length>250)return null;
    let bytes=0;
    const parts=[];
    for(const row of rows){
      if(!row||typeof row!=='object'||Array.isArray(row))return null;
      const fields=Object.keys(row).sort();
      if(fields.some(key=>row[key]!==null&&typeof row[key]==='object'))return null;
      const part=JSON.stringify(fields.map(key=>[key,row[key]]));
      bytes+=part.length;
      if(bytes>160000)return null;
      parts.push(part);
    }
    return JSON.stringify(parts.sort());
  }
  function opened(method,url,...args){
    const output=original.open.call(this,method,url,...args);
    requestMeta.delete(this);
    try{
      const target=new URL(url,location.href);
      if(target.origin===location.origin&&paths.has(target.pathname)&&['GET','POST'].includes(method.toUpperCase()))
        requestMeta.set(this,{path:target.pathname,method:method.toUpperCase(),
          queryNames:[...new Set([...target.searchParams.keys()].filter(safe))].sort()});
    }catch{/* Ignore unrelated requests. */}
    return output;
  }
  function header(name,value){
    const output=original.setRequestHeader.call(this,name,value);
    const data=requestMeta.get(this);
    if(data&&typeof name==='string'&&name.toLowerCase()==='content-type'){
      const mime=String(value).toLowerCase().split(';')[0].trim();
      if(['application/json','application/x-www-form-urlencoded','text/plain'].includes(mime))data.contentType=mime;
    }
    return output;
  }
  function sent(body){
    const data=requestMeta.get(this);
    if(data&&entries.length<40){
      try{
        let params;
        if(typeof body==='string'&&body.length<120000){
          try{params=JSON.parse(body);data.bodyKind='json';}
          catch{params=Object.fromEntries(new URLSearchParams(body));data.bodyKind='form';}
        }else if(body instanceof URLSearchParams){params=Object.fromEntries(body);data.bodyKind='form';}
        data.bodyFields=keys(params).map(key=>[key,kind(params[key])]);
        const page=Object.fromEntries(pagination.flatMap(name=>{
          const value=requestNumber(params?.[name]);
          return value===null?[]:[[name,value]];
        }));
        const comparable=typeof params?.lineId==='string'&&params.lineId.length>0&&
          ['dateFrom','dateTo','startTimeZone','endTimeZone'].every(key=>typeof params[key]==='string'&&params[key].length>0);
        const scope=comparable?JSON.stringify([data.path,data.method,scopeOf(params)]):null;
        this.addEventListener('loadend',()=>{
          if(!active||entries.length>=40)return;
          const record={...data,status:this.status};
          try{
            const result=this.responseType==='json'?this.response:JSON.parse(this.responseText);
            record.responseFields=keys(result).map(key=>[key,kind(result[key])]);
            record.rowFields=Object.fromEntries(keys(result).filter(key=>Array.isArray(result[key])).map(key=>
              [key,keys(result[key][0]).map(field=>[field,kind(result[key][0][field])])]));
            const transfer={page,hasLine:typeof params?.lineId==='string'&&params.lineId.length>0,
              hasModel:typeof params?.prodModel==='string'&&params.prodModel.length>0,
              businessSuccess:result?.success===true&&result?.msgcode==='CMN-0000'&&
                (result.statusvalue===undefined||String(result.statusvalue)==='0'),
              total:result?.total===0?'zero':Number.isSafeInteger(result?.total)&&result.total>0?'positive':kind(result?.total),
              lists:{}};
            for(const key of ['list','listTwo']){
              const rows=result?.[key];
              if(!Array.isArray(rows))continue;
              const measured={rows:rows.length};
              const population=scope&&record.status===200&&transfer.businessSuccess?populationOf(rows):null;
              if(population!==null){
                const match=populations.find(old=>old.scope===scope&&old.key===key&&old.population===population);
                if(match)measured.samePopulationAs=match.index;
                else populations.push({scope,key,population,index:entries.length+1});
              }
              transfer.lists[key]=measured;
            }
            record.transfer=transfer;
          }catch{/* Status still describes the response. */}
          entries.push(record);
        },{once:true});
      }catch{/* An unsupported body must leave the original request unchanged. */}
    }
    return original.send.call(this,body);
  }
  let active=true;
  function finish(){
    if(active){
      active=false;
      if(proto.open===opened)proto.open=original.open;
      if(proto.send===sent)proto.send=original.send;
      if(proto.setRequestHeader===header)proto.setRequestHeader=original.setRequestHeader;
      clearTimeout(timer);
      populations.length=0;
    }
    return {schema:'central-api-native-http-v1',evidence:'native_http_metadata',entries};
  }
  proto.open=opened;
  proto.setRequestHeader=header;
  proto.send=sent;
  const timer=setTimeout(finish,180000);
  window[key]={finish};
  return {active:true};
}
