const storageByStore = new WeakMap();
export function registerProofStorage(store, getStorage) { storageByStore.set(store,getStorage); }

function askMes(filters, signal) {
  return new Promise((resolve,reject) => {
    const id=crypto.randomUUID();
    const finish=(error, data)=>{
      clearTimeout(timer);
      removeEventListener('message',listener);
      signal.removeEventListener('abort',cancel);
      if (error) reject(error); else resolve(data);
    };
    const cancel=()=>finish(new DOMException('Sessão encerrada','AbortError'));
    const listener=event=>{
      if (event.source!==window || event.origin!==location.origin ||
          event.data?.channel!=='central-api-result' || event.data.id!==id) return;
      const data=event.data.result;
      finish(data?.error ? Error(data.error) : null, data?.rows);
    };
    const timer=setTimeout(()=>finish(Error('O conector API não respondeu. Verifique a configuração e a sessão do MES.')),30000);
    addEventListener('message',listener);
    signal.addEventListener('abort',cancel,{once:true});
    window.postMessage({channel:'central-api-read',id,filters},location.origin);
  });
}

export function mountProof(root,store) {
  if (!root || !storageByStore.has(store)) return;
  const period=store.readingPeriod();
  const line=store.context().line_id || store.preferredLine();
  if(!period || !line) return;
  const scope=[line,period.start,period.end].join('|');
  if(root.dataset.scope===scope) return;
  root.dataset.scope=scope;
  root.replaceChildren();
  const button=document.createElement('button');
  button.className='button secondary';
  button.textContent='Verificar API 3028';
  button.type='button';
  const status=document.createElement('p');
  status.setAttribute('role','status');
  status.textContent='Verificação do resumo com a linha e o período selecionados.';
  root.append(button,status);
  const {start,end}=period;
  const remembered=async()=>{
    const db=await storageByStore.get(store)();
    const receipt=await db.latestProof(line,start,end);
    if(receipt && status.isConnected && !button.disabled) {
      status.textContent='Última verificação local · '+receipt.count+' registro(s) de resumo · '+receipt.readAt;
    }
  };
  void remembered().catch(()=>{});
  button.onclick=async()=>{
    const getStorage=storageByStore.get(store);
    button.disabled=true;
    status.textContent='Consultando o resumo 3028…';
    try {
      const lease=store.sessionGeneration();
      const db=await getStorage();
      const rows=await askMes({line,start,end},AbortSignal.timeout(31000));
      if (lease!==store.sessionGeneration() || db!==await getStorage()) return;
      if (!Array.isArray(rows) || rows.some(row=>row?.lineId!==line)) throw Error('O resumo retornou fora do escopo solicitado.');
      const readAt=new Date().toISOString();
      const receipt=await db.saveProof({line,start,end,readAt,rows:rows.map(row=>
        Object.fromEntries(['lineId','prodModel','workShift','qty','totalDefectQty','fpy','checkFpy']
          .filter(field=>['number','string'].includes(typeof row[field])).map(field=>[field,row[field]])))});
      status.textContent=line+' · '+rows.length+' registro(s) de resumo · recibo local '+receipt.slice(0,8)+
        '. Classificação, agrupamento e ocorrências ainda pendentes.';
    } catch(error) { status.textContent=error.message; }
    finally { button.disabled=false; }
  };
}
