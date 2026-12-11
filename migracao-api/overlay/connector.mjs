export function browserQuery(operation,filters,{signal}={}) {
  signal?.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const id=crypto.randomUUID();
    const finish=(error,value)=>{
      clearTimeout(timer);
      removeEventListener('message',receive);
      signal?.removeEventListener('abort',cancel);
      if(error)reject(error);else resolve(value);
    };
    const cancel=()=>finish(signal.reason);
    const receive=event=>{
      if(event.source!==window || event.origin!==location.origin ||
          event.data?.channel!=='central-api-result' || event.data.id!==id)return;
      const data=event.data.result;
      if(!data || data.error)return finish(Object.assign(Error(data?.error || 'Resposta do conector ausente.'),
        {code:data?.code,observation:data?.observation}));
      finish(null,data);
    };
    const timer=setTimeout(()=>finish(Error('O conector API não respondeu a tempo. Confira a aba do A-MES.')),47000);
    addEventListener('message',receive);
    signal?.addEventListener('abort',cancel,{once:true});
    window.postMessage({channel:'central-api-read',id,operation,filters},location.origin);
  });
}
