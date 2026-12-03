import {gridNames} from './allowed.mjs';

export const catalogDigest='35763a99cc2a30dade5a4745230a56e833c2a03efb8af3466747230ace56f1ca';
const format='central-api-contracts-v1';
const field=value=>typeof value==='string' && /^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(value) &&
  !['constructor','prototype','__proto__'].includes(value);
const path=value=>typeof value==='string' && /^\/asymes\/service\/[A-Za-z0-9_]+\.json$/.test(value);
const object=value=>value && typeof value==='object' && !Array.isArray(value);
const only=(value,keys)=>object(value) && Object.keys(value).every(key=>keys.includes(key));
const b64=value=>{
  if(typeof value!=='string' || !/^[A-Za-z0-9_-]+$/.test(value))throw Error('Codificação inválida no pacote de contratos.');
  return Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
};
export const encode=value=>btoa(String.fromCharCode(...value)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
export async function fingerprint(key){
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',b64(key)))].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}

const pageFields=['pageParam','startParam','limitParam'];
const common=['method','encoding','root','total',...pageFields];
const filters=['lineId','dateFrom','dateTo','startTimeZone','endTimeZone','procstep','area',
  'productionType','prodModel','orderId','workShift'];
const validProtocol=route=>['GET','POST'].includes(route.method) &&
  (route.method==='GET' ? route.encoding==='query' : ['json','form'].includes(route.encoding)) &&
  ['root',...pageFields].every(key=>field(route[key])) &&
  (route.pagination==='single' ? route.total===null : field(route.total)) &&
  route.root!==route.total && new Set(pageFields.map(key=>route[key])).size===3;
const validLimit=value=>Number.isSafeInteger(value)&&value>=1&&value<=250;

function sameProxy(native,entry){
  return native && ['method','root',...pageFields].every(key=>native[key]===entry[key]) &&
    (entry.pagination==='single'||native.total===entry.total) &&
    native.pageSize===entry.limit &&
    (typeof native.paramsAsJson!=='boolean'||native.paramsAsJson===(entry.encoding==='json'));
}
export function validateContracts(data,{profile,receipt,repairReceipt}={}){
  if(!only(data,['format','catalogDigest','revision','production','repairs']) ||
    data.format!==format || data.catalogDigest!==catalogDigest ||
    !Number.isSafeInteger(data.revision) || data.revision<1 || (!data.production&&!data.repairs))
    throw Error('Versão ou catálogo do pacote de contratos incompatível.');
  const output={revision:data.revision};
  if(data.production){
    if(!only(data.production,gridNames) || profile && receipt?.schema!=='central-api-3028-grid-config-v1')
      throw Error('Abra a consulta nativa 3028 para vincular o pacote às quatro grades.');
    const routes={},schema={};
    for(const grade of gridNames){
      const entry=data.production[grade];
      if(!only(entry,[...common,'path','limit','lineField','pagination']) || !path(entry.path) || !validProtocol(entry) ||
          ![undefined,'counted',...(['classification','grouped'].includes(grade)?['single']:[])].includes(entry.pagination) ||
          !validLimit(entry.limit) || !['lineId','lineIdNew',null].includes(entry.lineField) ||
          pageFields.some(key=>filters.includes(entry[key])))
        throw Error('Contrato incompatível com o leitor 3028 · '+grade+'.');
      if(profile){
        const native=receipt.grids?.[grade];
        const pinned={summary:profile.paths.production,classification:profile.paths.classification};
        if(!sameProxy(native,entry) || native.path!==entry.path ||
            Object.hasOwn(pinned,grade) && entry.path!=='/asymes'+pinned[grade] ||
            entry.lineField!==null && native.lineField!==entry.lineField &&
              !native.responseRowFields?.some(pair=>pair?.[0]===entry.lineField))
          throw Error('O contrato diverge da configuração da grade 3028 · '+grade+'.');
      }
      routes[grade]={...entry,approved:true};
      schema[grade]={approved:true,limit:entry.limit,lineField:entry.lineField,pagination:entry.pagination||'counted'};
    }
    output.production={routes,schema};
  }
  if(data.repairs){
    const entry=data.repairs;
    const keys=['sn','start_at','end_at','line','model','defect_code','repair_code','defect_type'];
    if(!only(entry,[...common,'limit','fields','wire','periodOnly']) || !validProtocol(entry) || !validLimit(entry.limit) ||
      !only(entry.fields,keys) || !['sn','start_at','end_at'].every(key=>field(entry.fields[key])) ||
      !Object.values(entry.fields).every(field) ||
      new Set([...Object.values(entry.fields),...pageFields.map(key=>entry[key])]).size!==Object.keys(entry.fields).length+3 ||
      profile&&!profile.paths.repairs ||
      entry.periodOnly!==undefined && (entry.periodOnly!==true||entry.wire!=='compact-factory-v1') ||
      entry.wire!==undefined && (entry.wire!=='compact-factory-v1'||entry.method!=='POST'||entry.encoding!=='json'||
        Object.values(entry.fields).some(name=>['procstep','unDisassemble'].includes(name))||
        pageFields.some(key=>['procstep','unDisassemble'].includes(entry[key]))))
      throw Error('Contrato 3012 inválido ou fora do catálogo autorizado.');
    if(profile){
      const native=repairReceipt?.grids?.repairs;
      if(repairReceipt?.schema!=='central-api-3012-grid-config-v1' || !sameProxy(native,entry) ||
         native.path!=='/asymes'+profile.paths.repairs)
        throw Error('O contrato 3012 diverge da grade nativa ou falta o diagnóstico.');
    }
    output.repairs={...entry,approved:true};
  }
  return output;
}

export async function verifyContracts(bundle,{trusted,profile,receipt,repairReceipt}){
  if(!only(bundle,['key','data','signature']) || !trusted ||
    typeof bundle.data!=='string' || bundle.data.length>32000)
    throw Error('Pacote de contratos inválido.');
  if(typeof bundle.key!=='string' || bundle.key.length!==87 || await fingerprint(bundle.key)!==trusted)
    throw Error('A assinatura usa uma chave diferente da aprovada para este posto.');
  if(typeof bundle.signature!=='string' || bundle.signature.length!==86)throw Error('Assinatura de contrato inválida.');
  const key=await crypto.subtle.importKey('raw',b64(bundle.key),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  const bytes=b64(bundle.data);
  if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,b64(bundle.signature),bytes))
    throw Error('O pacote de contratos foi alterado ou a assinatura é inválida.');
  if(!profile || profile.catalogDigest!==catalogDigest)throw Error('Importe o catálogo privado antes dos contratos.');
  const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  return validateContracts(data,{profile,receipt,repairReceipt});
}
