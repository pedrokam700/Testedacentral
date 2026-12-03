if (location.origin==='http://127.0.0.1:8876' && location.pathname==='/Central-de-Controle-/') {
  addEventListener('message', async event=>{
    const data=event.data;
    if (event.source!==window || event.origin!==location.origin ||
        data?.channel!=='central-api-read' || typeof data.id!=='string') return;
    let result;
    try {
      result=await chrome.runtime.sendMessage({type:'summary-proof',filters:data.filters});
    } catch { result={error:'Conector API indisponível nesta aba.'}; }
    window.postMessage({channel:'central-api-result',id:data.id,result},location.origin);
  });
}
