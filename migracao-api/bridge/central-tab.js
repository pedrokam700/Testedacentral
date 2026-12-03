if (location.origin==='http://127.0.0.1:8876' &&
    ['/Central-de-Controle-/','/Central-de-Controle-/coleta-api.html'].includes(location.pathname)) {
  addEventListener('message', async event=>{
    const data=event.data;
    if (event.source!==window || event.origin!==location.origin ||
        data?.channel!=='central-api-read' || !/^[a-f0-9-]{36}$/.test(data.id)) return;
    let result;
    try {
      result=await chrome.runtime.sendMessage({type:'central-api-query',operation:data.operation || 'production',filters:data.filters});
    } catch { result={error:'Conector API indisponível nesta aba.'}; }
    window.postMessage({channel:'central-api-result',id:data.id,result},location.origin);
  });
}
