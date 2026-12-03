import {factoryWallMinute} from '../data/history.mjs';

// Same aliases as the existing normalization boundary. A clock or name
// missing from the source stays missing, and candidates never become AT proof.
const aliases={
  pcba_sn:['lotId','sn','sn imei','pcba','pcba sn'],imei:['imei','lotCmf2','sn imei2'],
  department:['department'],line:['lineIdNew','lineId','line'],product_id:['productId','prodId'],
  product_model:['prodModel','productModel','model'],order_id:['orderId'],
  sample_batch_id:['sampleBatchId','batchId'],material_id:['matId','materialId'],
  material_desc:['matDesc','materialDesc'],defect_user:['defectUser'],
  defect_time:['defectEntryTime','defectTime'],defect_oper:['defectOper','oper','operation','station'],
  defect_code:['defectCode'],defect_desc:['defectDesc','defectDescription'],
  defect_category:['defectCategory'],defect_return_category:['defectReturnCategory'],
  defect_material_id:['defectMaterialId'],defect_material_desc:['defectMaterialDesc'],
  defect_reason_type:['defectReasonType'],defect_reason_desc:['defectReasonTypeDesc','defectReasonDesc'],
  reason_desc:['reasonDesc'],defect_location:['defectLocation'],
  repaired_location:['repairedLocation','repairLocation'],repaired_count:['repairedCount','repairCount'],
  repair_code:['repairCode'],repair_desc:['repairDesc','repairDescription'],repair_comment:['repairComment'],
  repair_user:['repairUser'],repair_time:['repairTime'],defect_source:['defectSource']
};
const field=value=>String(value).toLowerCase().replace(/[^a-z0-9]/g,'');
const scalar=value=>typeof value==='string'||typeof value==='number'?String(value).trim():'';
export function repairClock(value){
  const text=scalar(value);
  const expanded=/^\d{14}$/.test(text)?text.replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/,'$1-$2-$3T$4:$5:$6'):text;
  return factoryWallMinute(expanded);
}

export async function projectRepairs(rows,scope){
  if(!Array.isArray(rows))throw Error('Lista 3012 ausente.');
  const boundaries=[scope.start_at,scope.end_at].map(repairClock);
  if(!scope.sn || !boundaries[0] || !boundaries[1] || boundaries[0]>=boundaries[1])
    throw Error('Escopo 3012 inválido.');
  const data=new Map();
  for(const raw of rows){
    if(!raw || typeof raw!=='object' || Array.isArray(raw))throw Error('Registro 3012 inválido.');
    const rawFields=new Map(Object.entries(raw).map(([k,v])=>[field(k),v]));
    const row=Object.fromEntries(Object.entries(aliases).map(([key,names])=>[key,
      names.map(name=>scalar(rawFields.get(field(name)))).find(Boolean)||null]));
    const timestamp=repairClock(row.defect_time);
    if(row.pcba_sn!==scope.sn || row.defect_time && !timestamp || timestamp && (timestamp<boundaries[0] || timestamp>boundaries[1]) ||
        scope.line && row.line!==scope.line)throw Error('Resultado 3012 fora do SN ou da janela de defeito.');
    for(const [filter,key] of [['model','product_model'],['defect_code','defect_code'],['repair_code','repair_code'],['defect_type','defect_reason_type']]){
      if(scope[filter] && row[key]!==scope[filter])throw Error('Filtro 3012 divergente na resposta.');
    }
    const body=Object.keys(row).sort().filter(k=>k!=='reason_desc').map(k=>row[k]||'').join('|');
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body));
    const row_key=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('').slice(0,32);
    const repair_user_name=scalar(rawFields.get('repairusername'));
    data.set(row_key,{...row,row_key,period_evidence:timestamp?'defect_clock':'query_only',
      repair_user_name:row.repair_user && repair_user_name ? repair_user_name : null,source_view:'3012'});
  }
  return [...data.values()];
}
