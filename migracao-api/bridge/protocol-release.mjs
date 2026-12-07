import {catalogDigest,validateContracts,verifyContracts} from './contracts.mjs';
import {gridNames} from './allowed.mjs';

// Reviewed metadata stays in the private distribution. The revision and
// digest are reviewed in the same source control as the adapter.
export const reviewedProtocol={
  revision:2026120701,
  sha256:'fc3a9fab5aa2af4f80ac325cb91baf5dcfe3060078639b266140b94ca8cd1af7'
};
export const protocolFile='protocol-release.json';

export async function decodeProtocolRelease(bytes,expected=reviewedProtocol){
  if(bytes.byteLength>72000)throw Error('Definições do A-MES excedem o limite.');
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  const hex=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
  if(hex!==expected.sha256)throw Error('Definições do A-MES divergem da revisão publicada.');
  const release=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  if(release?.protocol?.revision!==expected.revision ||
      Object.keys(release).some(key=>!['protocol','native3028','native3012'].includes(key)))
    throw Error('Revisão das definições do A-MES incompatível.');
  validateContracts(release.protocol);
  return release;
}

export async function resolveProtocol(release,state,{enable=false}={}){
  const {profile,contractApproval,native3028,native3012,protocolState}=state;
  if(profile?.catalogDigest!==catalogDigest)return null;
  const revoked=protocolState?.disabled || !protocolState && contractApproval?.trusted && !contractApproval.bundle;
  if(revoked&&!enable)return null;
  if(!release){
    if(protocolState || !contractApproval?.bundle)return null;
    const approval=await verifyContracts(contractApproval.bundle,{trusted:contractApproval.trusted,profile,
      receipt:native3028,repairReceipt:native3012});
    return {approval,managed:false};
  }
  const next=validateContracts(release.protocol,{profile,receipt:release.native3028,repairReceipt:release.native3012});
  if(next.revision<Math.max(protocolState?.revision||0,contractApproval?.revision||0))
    throw Error('A atualização contém definições do A-MES de uma revisão anterior.');
  if(!protocolState && contractApproval?.bundle){
    const previous=await verifyContracts(contractApproval.bundle,{trusted:contractApproval.trusted,profile,
      receipt:native3028,repairReceipt:native3012});
    if(next.revision<=previous.revision || !sameQueries(previous,next))
      throw Error('A revisão distribuída altera o escopo aprovado para o posto.');
  }
  return {approval:next,managed:true,state:{revision:next.revision,disabled:false}};
}

function sameQueries(previous,next){
  const sorted=value=>value && typeof value==='object'?Object.fromEntries(Object.keys(value).sort()
    .map(key=>[key,sorted(value[key])])):value;
  if(JSON.stringify(sorted(previous.repairs))!==JSON.stringify(sorted(next.repairs)))return false;
  const fields=['path','method','encoding','root','total','pageParam','startParam','limitParam','limit','lineField'];
  return Boolean(previous.production)===Boolean(next.production) && (!previous.production ||
    gridNames.every(grade=>fields.every(key=>previous.production.routes[grade][key]===next.production.routes[grade][key])));
}
