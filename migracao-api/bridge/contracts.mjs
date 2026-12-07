import {gridNames} from './allowed.mjs';

export const catalogDigest='35763a99cc2a30dade5a4745230a56e833c2a03efb8af3466747230ace56f1ca';
const format='central-api-contracts-v1';
const reviewedHttp='native-http-v1';
// Digests bind only reviewed wire metadata. The routes and local catalogue
// remain private and the site retains its independently approved signing key.
const reviewedProduction='78ef3e3c09b98c64be363d37b4dc972ef347da20b4f044f75d5f265329fe22ac';
const reviewedRepairs='127fc1e9b25a740524eb463e8634d27c3a06bbe6bb6dabb60f5429abdf6f8299';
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
  (['single','probe'].includes(route.pagination) ? route.total===null : field(route.total)) &&
  route.root!==route.total && new Set(pageFields.map(key=>route[key])).size===3;
const validLimit=value=>Number.isSafeInteger(value)&&value>=1&&value<=250;

function sameProxy(native,entry){
  return native && ['method','root',...pageFields].every(key=>native[key]===entry[key]) &&
    (['single','probe'].includes(entry.pagination)||native.total===entry.total) &&
    native.pageSize===entry.limit &&
    (typeof native.paramsAsJson!=='boolean'||native.paramsAsJson===(entry.encoding==='json'));
}
export function validateContracts(data,{profile,receipt,repairReceipt,approvedHttp=false}={}){
  if(!only(data,['format','catalogDigest','revision','production','repairs','review']) ||
    data.format!==format || data.catalogDigest!==catalogDigest ||
    data.review!==undefined && data.review!==reviewedHttp ||
    !Number.isSafeInteger(data.revision) || data.revision<1 || (!data.production&&!data.repairs))
    throw Error('Versão ou catálogo do pacote de contratos incompatível.');
  const output={revision:data.revision};
  if(data.production){
    if(!only(data.production,gridNames) || profile && !approvedHttp && receipt?.schema!=='central-api-3028-grid-config-v1')
      throw Error('Abra a consulta nativa 3028 para vincular o pacote às quatro grades.');
    const routes={},schema={};
    for(const grade of gridNames){
      const entry=data.production[grade];
      const aggregate=['classification','grouped'].includes(grade);
      if(!only(entry,[...common,'path','limit','lineField','pagination','emptyEnvelope']) || !path(entry.path) || !validProtocol(entry) ||
          ![undefined,'counted',...(aggregate?['single','probe']:[])].includes(entry.pagination) ||
          entry.emptyEnvelope!==undefined && (!aggregate || entry.pagination!=='single' ||
            entry.emptyEnvelope!=='omitted-list-v1' || data.review!==undefined) ||
          !validLimit(entry.limit) || !['lineId','lineIdNew',null].includes(entry.lineField) ||
          pageFields.some(key=>filters.includes(entry[key])))
        throw Error('Contrato incompatível com o leitor 3028 · '+grade+'.');
      if(profile&&!approvedHttp){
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
    if(profile&&!approvedHttp){
      const native=repairReceipt?.grids?.repairs;
      if(repairReceipt?.schema!=='central-api-3012-grid-config-v1' || !sameProxy(native,entry) ||
         native.path!=='/asymes'+profile.paths.repairs)
        throw Error('O contrato 3012 diverge da grade nativa ou falta o diagnóstico.');
    }
    output.repairs={...entry,approved:true};
  }
  return output;
}

async function checkReviewedHttp(data,profile){
  const fields=[...common,'limit'];
  const wire=entry=>fields.map(key=>entry[key]);
  const digest=async value=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',
    new TextEncoder().encode(JSON.stringify(value))))].map(byte=>byte.toString(16).padStart(2,'0')).join('');
  if(data.production){
    const pins={summary:profile.paths.production,classification:profile.paths.classification};
    const wireRoutes=gridNames.map(grade=>{
      const entry=data.production[grade];
      if(Object.hasOwn(pins,grade) && entry.path!=='/asymes'+pins[grade])
        throw Error('A grade revisada não corresponde ao catálogo local.');
      return [entry.path,...wire(entry),entry.lineField,entry.pagination];
    });
    if(await digest(wireRoutes)!==reviewedProduction)throw Error('Contrato HTTP da 3028 diverge da revisão auditada.');
  }
  if(data.repairs){
    const entry=data.repairs;
    const shape=['/asymes'+profile.paths.repairs,...wire(entry),entry.wire,entry.periodOnly,
      Object.entries(entry.fields).sort(([left],[right])=>left.localeCompare(right))];
    if(await digest(shape)!==reviewedRepairs)throw Error('Contrato HTTP da 3012 diverge da revisão auditada.');
  }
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
  if(data.review===reviewedHttp){
    validateContracts(data);
    await checkReviewedHttp(data,profile);
    return validateContracts(data,{profile,approvedHttp:true});
  }
  return validateContracts(data,{profile,receipt,repairReceipt});
}

// The ZIP transports the update. Only the key already approved at this
// station can authorize it. A revoked station stays revoked.
export async function stageReleaseContract(update,{profile,contractApproval,native3028,native3012}){
  if(!contractApproval?.bundle || !contractApproval.trusted)return null;
  if(!only(update,['bundle','native3028','native3012']) || !update.bundle)
    throw Error('Contrato entregue com a atualização inválido.');
  if(update.bundle.data===contractApproval.bundle.data && update.bundle.signature===contractApproval.bundle.signature)
    return null;
  const active={trusted:contractApproval.trusted,profile,receipt:native3028,repairReceipt:native3012};
  const prior=await verifyContracts(contractApproval.bundle,active);
  const receipt=native3028??update.native3028, repairReceipt=native3012??update.native3012;
  const next=await verifyContracts(update.bundle,{...active,receipt,repairReceipt});
  if(next.revision<=Math.max(prior.revision,contractApproval.revision??0))return null;
  const canonical=value=>object(value)?Object.fromEntries(Object.keys(value).sort()
    .map(key=>[key,canonical(value[key])])):value;
  const repairsEqual=JSON.stringify(canonical(prior.repairs))===JSON.stringify(canonical(next.repairs));
  const wire=['path',...common,'limit','lineField'];
  if(!repairsEqual || Boolean(prior.production)!==Boolean(next.production) ||
      prior.production&&gridNames.some(grade=>wire.some(key=>
        prior.production.routes[grade][key]!==next.production.routes[grade][key])))
    throw Error('A revisão altera consultas aprovadas. Use a revisão administrativa do posto.');
  return {contractApproval:{trusted:active.trusted,bundle:update.bundle,revision:next.revision},
    ...(receipt?{native3028:receipt}:{}),...(repairReceipt?{native3012:repairReceipt}:{})};
}
