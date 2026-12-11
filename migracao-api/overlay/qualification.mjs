import {networkMessage} from './network-state.mjs';
import {createProductionCollector} from './production-capture.mjs';
import {projectRepairs,repairWindows} from './repairs.mjs';
import {observedShifts} from './sn-investigation.mjs';

export const checks={
  runtime:'Revisão da Central e versão carregada no Edge',
  network:'Rede Windows e rota efetiva',
  firebase:'Autenticação e perfil autorizado no Firebase de teste',
  storage:'Gravação e releitura na base local',
  catalog:'Catálogo privado e permissão de acesso do conector',
  native:'Comparação com as grades nativas do A-MES',
  summary:'Resumo 3028 e sessão MES',
  production:'3028 integral · escopo e paginação das quatro grades',
  repairs:'3012 · reparos do SN e do período',
  materials:'3074 · consulta de vínculos do SN',
  process:'3022 · histórico de processo do SN',
  debug:'2114 · sequência histórica do SN',
  screens:'Atualização das telas com dados operacionais'
};

const messages={
  verified:'Verificado nesta execução.',
  pending:'Precisa de validação no posto.',
  failed:'Falhou nesta execução.',
  empty:'Consulta concluída sem registros.',
  blocked:'Requisito indisponível.',
  untested:'Etapa não executada.'
};

function rows(value){
  if(!Array.isArray(value?.rows) || value.rows.some(row=>!row || typeof row!=='object' || Array.isArray(row)))
    throw Error('Resposta inválida.');
  return value.rows;
}
const match=(a,b)=>typeof a==='string' && a.trim()===b;
const revision=value=>/^[a-f0-9]{40}$/.test(value||'')?value:null;
const version=value=>/^\d{1,4}(?:\.\d{1,4}){2}$/.test(value||'')?value:null;

export async function qualifyPost({period,sn,query,runtime,firebase,storage,network,projection,signal,onStep=()=>{}}){
  const report={format:'central-api-qualification-v1',at:new Date().toISOString(),revision:null,
    connectorVersion:null,contractRevision:null,checks:{}};
  const result=(name,state,detail=messages[state])=>{
    report.checks[name]={state,detail};
    onStep(name,report.checks[name]);
  };
  async function check(name,run,failed){
    signal?.throwIfAborted();
    try{
      const status=await run();
      signal?.throwIfAborted();
      result(name,status||'verified');
    }catch(error){
      signal?.throwIfAborted();
      result(name,'failed',typeof failed==='function'?failed(error):failed);
    }
  }
  const read=(op,params)=>query(op,params,{signal});
  const route=network?.(signal);
  const [expected,cap]=await Promise.all([
    runtime().catch(()=>null),read('capabilities',{}).catch(()=>null)
  ]);
  signal?.throwIfAborted();
  report.revision=revision(expected?.revision);
  report.connectorVersion=version(cap?.connectorVersion);
  report.contractRevision=Number.isSafeInteger(cap?.contractRevision)&&cap.contractRevision>0?cap.contractRevision:null;
  result('runtime',report.revision && report.connectorVersion && expected.extensionVersion===report.connectorVersion
    ? 'verified':'failed',report.revision && report.connectorVersion && expected.extensionVersion===report.connectorVersion
    ? 'A Central e o Edge informaram versões compatíveis.'
    : 'Confira a revisão da Central. Recarregue o conector no Edge e atualize as abas do MES e da Central.');
  let authorized=false;
  await check('firebase',async()=>{
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Tempo excedido.')),10000);
      Promise.resolve().then(firebase).then(resolve,reject).finally(()=>clearTimeout(timer));
    });
    authorized=true;
  },
    'Confira a conexão e o acesso da conta ao projeto Firebase de teste. Use sua conta autorizada.');
  await check('storage',storage,'A base local recusou a transação de verificação. Confira espaço e permissões do perfil.');
  result('catalog',cap?.configured&&cap?.permission?'verified':'blocked',cap?.configured&&cap?.permission
    ? 'Catálogo reconhecido e acesso à origem autorizado.'
    : 'Confira o catálogo e a autorização do endereço na extensão.');

  if(route){
    const observed=await route.catch(()=>null);
    result('network',observed?.status==='reachable'?'verified':
      observed?.status==='unreachable'?'failed':'pending',networkMessage(observed));
  }
  const projected=projection?await projection().catch(()=>false):false;
  result('screens',projected?'verified':'pending',projected
    ? 'Uma revisão integral desta janela abriu pela projeção canônica das telas.'
    : 'Após Atualizar esta linha, a verificação confirma a revisão local que alimenta as telas.');
  const dataChecks=['summary','production','repairs','materials','process','debug'];
  if(!authorized || !cap?.configured || !cap?.permission || report.checks.runtime.state!=='verified'){
    result('native','untested','Resolva primeiro os requisitos de acesso e versão.');
    for(const name of dataChecks)result(name,'untested','Resolva primeiro os requisitos de acesso e versão.');
    return report;
  }
  const native=await read('native-summary',{}).catch(()=>null);
  signal?.throwIfAborted();
  result('native','pending',native?.production&&native?.repairs
    ? 'As configurações das duas consultas nativas estão registradas no conector. A igualdade dos registros com a mesma linha e janela ainda precisa ser verificada.'
    : 'A comparação dos registros com as grades nativas ainda está pendente.');
  async function verifyProduction(){
    if(!cap.production){
      await check('summary',async()=>{
        const received=rows(await read('production',{line:period.line,start:period.start,end:period.end}));
        if(received.some(row=>!match(row.lineId,period.line)))throw Error('Escopo.');
        return received.length?'verified':'empty';
      },'O resumo não comprovou a linha solicitada. Confira se há uma única aba autenticada do MES na janela.');
      result('production','blocked','Confira a versão da Central com as definições revisadas das quatro grades 3028.');
      return;
    }
    await check('production',async()=>{
      const collect=createProductionCollector((grade,params)=>read('grid-3028',{grade,params}),cap.production);
      report.productionEvidence={line:period.line,start:period.start,end:period.end,grids:{}};
      const {grids}=await collect({...period,mode:'custom'},{signal,observe(grade,observation){
        if(grade==='grouped'&&observation.scopeConfirmed===false)
          (report.productionEvidence.unprovedGrouped??=[]).push(observation);
        else report.productionEvidence.grids[grade]=observation;
      }});
      return Object.values(grids).some(list=>list.length)?'verified':'empty';
    },error=>{
      const labels={summary:'Resumo',classification:'Classificação',grouped:'Agrupamento',detail:'Detalhamento'};
      if(error.cause?.failures){
        const failed=Object.entries(error.cause.failures).map(([grade,message])=>{
          const detail=message.split(' · ').at(-1);
          const known=/^(a fonte repetiu uma página sem total\.|envelope inválido \((?:lista ausente|lista com \d+ linhas para limite \d+)\)\.)$/.test(detail);
          return labels[grade]+' · '+(known?detail:'Escopo, resposta ou paginação pendente.');
        });
        const detail=report.productionEvidence.grids.detail;
        if(detail)failed.push('Detalhamento · '+detail.rows+' registros confirmados na linha em '+detail.pages+
          ' página(s)'+(detail.modelSelected?'.':' sem modelo selecionado.'));
        return failed.join(' · ');
      }
      const grade=/^(summary|classification|grouped|detail) ·/.exec(error?.message||'')?.[1];
      const label=labels[grade];
      if(grade==='summary'&&error.message.endsWith('envelope inválido (lista ausente, total zero).'))
        return 'O Resumo omitiu a lista com total zero, sem satisfazer as condições do envelope vazio observado na grade nativa.';
      return (label?'Falha no '+label+'. ':'A leitura não comprovou todas as grades. ')+
        'Confira escopo, estabilidade e paginação antes de usar o período.';
    });
    const summary=report.productionEvidence?.grids.summary;
    if(summary)result('summary',summary.rows?'verified':'empty');
    else result('summary','pending','O Resumo ainda não foi comprovado no ensaio das quatro grades.');
  }
  if(cap.repairs&&(sn||cap.repairPeriod===true))await check('repairs',async()=>{
    const scope={start_at:period.start,end_at:period.end,...(sn?{sn}:{})};
    let found=false;
    for(const window of repairWindows(scope)){
      const normalized=await projectRepairs(rows(await read('repairs',window)),window);
      found ||= normalized.length>0;
    }
    return found?'verified':'empty';
  },'A consulta 3012 não comprovou a resposta para o escopo informado. Confira a sessão e os filtros.');
  else if(!sn)result('repairs','untested',cap.repairs?'Informe um SN para validar a consulta 3012 nesta versão.':
    'Confira a versão da Central com as definições revisadas da 3012.');
  else result('repairs','blocked','Confira a versão da Central com as definições revisadas da 3012.');
  if(!sn){
    for(const name of ['materials','process','debug'])result(name,'untested','Informe um SN conhecido para validar esta consulta.');
    await verifyProduction();
    return report;
  }
  await check('materials',async()=>{
    const received=rows(await read('materials',{sn}));
    if(received.some(row=>!match(row.sn,sn)&&!match(row.autCmf2,sn)))throw Error('Escopo.');
    return received.length?'verified':'empty';
  },'A 3074 não comprovou a resposta do SN consultado.');
  await check('process',async()=>{
    const received=rows(await read('process',{sn}));
    if(received.some(row=>!match(row.lotId,sn)))throw Error('Escopo.');
    return received.length?'verified':'empty';
  },'A 3022 não comprovou a resposta do SN consultado.');
  await check('debug',async()=>{
    const {codes:shifts,complete}=observedShifts(await read('shifts',{}));
    if(!shifts.length || shifts.length>20)throw Error('Turnos inválidos.');
    let found=false;
    for(const shift of shifts){
      const history=rows(await read('debug',{sn,shift}));
      if(history.some(row=>!match(row.lotId,sn)||!/^\d+$/.test(String(row.defectHistSeq))))throw Error('Escopo.');
      found ||= history.length>0;
    }
    return complete?(found?'verified':'empty'):'pending';
  },'A 2114 não comprovou os turnos ou a sequência para o SN. Uma sequência válida não estabelece a hora da falha.');
  await verifyProduction();
  return report;
}
