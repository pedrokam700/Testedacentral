const messages={
  reachable:'A-MES alcançável pelo Windows.',
  unreachable:'A-MES indisponível pelo Windows nesta verificação.',
  'not-configured':'O Windows não expôs a rota específica nesta verificação.',
  'invalid-config':'A configuração privada de rede requer revisão.',
  unsupported:'A verificação da rota está disponível no Windows do posto.',
  error:'O Windows não retornou o estado da rede.'
};

export function networkMessage(result){
  return (messages[result?.status]||messages.error)+
    (result?.persistentRoute?' Rota de host ativa e persistente confirmada.':'')+
    (result?.interface==='wlan'?' Interface efetiva WLAN.':result?.interface==='ethernet'?' Interface efetiva Ethernet.':'');
}

export async function readNetwork(signal){
  const timeout=AbortSignal.timeout(12000);
  try{
    const response=await fetch('/configurar/rede',{method:'POST',headers:{'Content-Type':'application/json'},
      body:'{}',cache:'no-store',signal:signal?AbortSignal.any([signal,timeout]):timeout});
    if(!response.ok)throw Error('Verificação de rede indisponível.');
    const result=await response.json();
    return Object.hasOwn(messages,result?.status)?result:{status:'error'};
  }catch{
    return {status:'error'};
  }
}
