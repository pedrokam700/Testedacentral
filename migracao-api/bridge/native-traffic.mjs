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
  const proto=XMLHttpRequest.prototype;
  const original={open:proto.open,send:proto.send,setRequestHeader:proto.setRequestHeader};
  const safe=value=>/^[A-Za-z_][A-Za-z0-9_]{0,79}$/.test(value)&&
    !/cookie|authorization|session|token|password|passwd|credential|secret/i.test(value);
  const keys=value=>value&&typeof value==='object'&&!Array.isArray(value)?Object.keys(value).filter(safe).sort().slice(0,180):[];
  const kind=value=>value===null?'null':Array.isArray(value)?'array':typeof value;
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
        this.addEventListener('loadend',()=>{
          if(!active||entries.length>=40)return;
          const record={...data,status:this.status};
          try{
            const result=this.responseType==='json'?this.response:JSON.parse(this.responseText);
            record.responseFields=keys(result).map(key=>[key,kind(result[key])]);
            record.rowFields=Object.fromEntries(keys(result).filter(key=>Array.isArray(result[key])).map(key=>
              [key,keys(result[key][0]).map(field=>[field,kind(result[key][0][field])])]));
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
