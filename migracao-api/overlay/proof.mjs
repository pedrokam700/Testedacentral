import {appendBackupControls} from './backup-controls.mjs';
import {browserQuery} from './connector.mjs';
const storageByStore = new WeakMap();
export function registerProofStorage(store, getStorage) { storageByStore.set(store,getStorage); }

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
  const connector=document.createElement('p');
  status.setAttribute('role','status');
  status.textContent='Verificação do resumo com a linha e o período selecionados.';
  root.append(button,status,connector);
  void Promise.all([
    browserQuery('capabilities',{},{signal:AbortSignal.timeout(2000)}),
    fetch('/central-api-runtime.json',{cache:'no-store',signal:AbortSignal.timeout(2000)}).then(res=>res.json())
  ]).then(([value,runtime])=>{
    connector.textContent=value.connectorVersion&&value.connectorVersion===runtime.extensionVersion
      ? 'Conector '+value.connectorVersion+' · revisão '+runtime.revision.slice(0,7)+'.':
      'Recarregue o conector no Edge e depois as abas da Central e do MES.';
  }).catch(()=>{connector.textContent='Conector ainda indisponível nesta aba.';});
  appendBackupControls(root,storageByStore.get(store));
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
      const {rows}=await browserQuery('production',{line,start,end},{signal:AbortSignal.timeout(33000)});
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
