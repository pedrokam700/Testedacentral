function canonical(value){
  if(Array.isArray(value))return value.map(canonical);
  if(value&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype)
    return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
  return value;
}

// The inherited outbox submits new records with stable document IDs.
// A replay may acknowledge an identical commit, but must never edit a
// record that another workstation has since changed.
export async function replayOfflineCreation(tx,reference,payload,sessionIsCurrent){
  const existing=await tx.get(reference);
  if(!sessionIsCurrent())throw Error('Sessão alterada durante a sincronização offline.');
  if(!existing.exists()){
    tx.set(reference,payload);
    return;
  }
  if(JSON.stringify(canonical(existing.data()))!==JSON.stringify(canonical(payload)))
    throw Error('Conflito no registro offline. A versão local permanece na fila para conferência.');
}
