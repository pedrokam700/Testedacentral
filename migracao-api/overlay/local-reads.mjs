import {normalizeCanonical} from '../data/canonical.mjs';
import {buildReuseCohorts} from '../data/reuse-cohorts.mjs';
import {LINE_IDS} from '../data/contract.mjs';
import {DATASETS} from '../data/canonical.mjs';
import {SOURCE_STATE} from '../data/source-provenance.mjs';
import {repairClock} from './repairs.mjs';
import {a6900TechnicianFor} from '../data/a6900-technician.mjs';

export async function allVersions(db){
  return (await Promise.all(LINE_IDS.map(line=>db.list(line)))).flat();
}
const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
  new TextEncoder().encode(JSON.stringify(value)))),v=>v.toString(16).padStart(2,'0')).join('');
const str=value=>String(value??'').trim();
const limit=(value,fallback=100)=>/^[1-9]\d*$/.test(value||'')?Math.min(Number(value),100000):fallback;
const meta={clock_kind:'query_created_at',local_only:true,line_id:null,production_date:null};

export async function savedSn(db,args){
  const jobs=(await db.localList('job')).filter(job=>job.kind==='sn_lookup' && job.result);
  const row=async job=>({...meta,job_id:job.id,query_sn:job.scope.sn,query_created_at:job.created_at,
    query_status:job.status,entry_hash:await digest([job.id,job.result])});
  const selected=args.get('job_id');
  if(selected){
    const job=jobs.find(j=>j.id===selected);
    if(!job)return null;
    const entry=await row(job);
    return entry.entry_hash===args.get('entry_hash')?{...entry,result:job.result}:null;
  }
  const key=j=>JSON.stringify([j.created_at,j.id]);
  const before=args.get('before'),start=args.get('start'),end=args.get('end'),sn=args.get('sn');
  const max=limit(args.get('limit'),20);
  const filtered=jobs.filter(j=>(!sn||j.scope.sn===sn) && (!start||Date.parse(j.created_at)>=Date.parse(start)) &&
    (!end||Date.parse(j.created_at)<Date.parse(end)) && (!before||key(j)<before)).sort((a,b)=>key(b).localeCompare(key(a)));
  const page=filtered.slice(0,max);
  return {...meta,items:await Promise.all(page.map(row)),next_cursor:filtered.length>max?key(page.at(-1)):null};
}

function latestBySnapshot(versions){
  const seen=new Set();
  return versions.filter(row=>{
    const key=row.line_id+':'+row.snapshot_id;
    if(seen.has(key))return false;
    seen.add(key);return true;
  });
}

function repairRows(stored,revisions,args){
  const sn=args.get('sn'),line=args.get('line'),defect=args.get('defect_code');
  const boundary=value=>repairClock(/^\d{4}-\d{2}-\d{2}$/.test(value||'')?value+'T00:00':value);
  const start=boundary(args.get('start_at')),end=boundary(args.get('end_at'));
  if(args.has('start_at')&&!start || args.has('end_at')&&!end)return [];
  const attached=revisions.flatMap(p=>p.datasets.defects.flatMap(row=>
    (row.repair_evidence_3012||[]).map(repair=>({...repair,line:repair.line||p.line_id}))));
  const rows=new Map();
  for(const row of [...attached,...stored]){
    const clock=repairClock(row.defect_time);
    if(!row.row_key || sn && row.pcba_sn!==sn || line && row.line!==line || defect && row.defect_code!==defect ||
       start && (!clock||clock<start) || end && (!clock||clock>=end))continue;
    rows.set(row.row_key,row);
  }
  return [...rows.values()].sort((a,b)=>(repairClock(b.defect_time)||'').localeCompare(repairClock(a.defect_time)||''));
}

function knowledge(snapshots,repairs,query){
  const terms=str(query).toLocaleLowerCase('pt-BR').split(/\s+/).filter(Boolean);
  if(!terms.length)return [];
  const results=[];
  const add=(kind,source,line,row,fields)=>{
    const text=fields.filter(value=>value!==null && value!==undefined && value!=='').join(' · ');
    const searchable=text.toLocaleLowerCase('pt-BR');
    if(terms.every(term=>searchable.includes(term)))results.push({
      kind,source,line,text,pcba_sn:row.pcba_sn||row.current_pcba_sn||null,
      item_sn:row.item_sn||row.material_sn||null,defect_code:row.defect_code||null
    });
  };
  for(const {line_id:line,datasets,summary} of snapshots){
    for(const r of datasets.defects)add('fact','3028 · detalhe',line,r,[
      r.pcba_sn,r.product,r.defect_code,r.defect_desc,r.defect_time,r.repair_comment
    ]);
    for(const r of datasets.material_reuse)add('correlation','3074 · vínculo',line,r,[
      r.item_sn,r.part_number,r.item_type,r.current_pcba_sn,...(r.previous_pcbas||[])
    ]);
    for(const r of datasets.pcba_history)add('fact','2114 · sequência',line,r,[
      r.pcba_sn,r.hist_seq,r.defect_code,r.defect_desc,r.repair_status
    ]);
    for(const r of datasets.history_contexts)add('correlation','2114 · contexto',line,r,[
      r.current_pcba,r.historical_pcba,r.defect_code,r.defect_desc,r.context_kind,r.material_sn
    ]);
    for(const r of datasets.process_timeline)add('fact','3022 · passagem',line,r,[
      r.pcba_sn,r.event_time,r.station,r.operation_code,r.operation_name,r.operator_id,r.operator_name
    ]);
    add('fact','3028 · métrica',line,{},[
      'FPY',line,summary.fpy,summary.quantity,summary.period.start_at
    ]);
    if(results.length>=30)break;
  }
  for(const r of repairs)add('fact','3012 · registro de reparo',r.line,r,[
    r.pcba_sn,r.product_model,r.defect_code,r.defect_desc,r.defect_time,r.repair_code,r.repair_time,r.repair_comment
  ]);
  return results.slice(0,30);
}

function addSpecializedSheets(xlsx,workbook,selected,repairs){
  function sheet(name,columns,rows){
    const table=xlsx.utils.aoa_to_sheet([columns.map(([label])=>label),
      ...rows.map(row=>columns.map(([,key])=>row[key]??null))]);
    table['!autofilter']={ref:table['!ref']};
    table['!cols']=columns.map(([label])=>({wch:Math.max(14,label.length+2)}));
    xlsx.utils.book_append_sheet(workbook,table,name);
  }
  const metrics=selected.map(p=>{
    const groups=new Map();
    for(const r of p.api_3028?.grids?.grouped||[]){
      const label=[r.defectCode,r.defectDesc].filter(Boolean).join(' · ');
      if(label && Number.isSafeInteger(Number(r.qty)))groups.set(label,(groups.get(label)||0)+Number(r.qty));
    }
    const top=[...groups].sort(([a,n],[b,m])=>m-n||a.localeCompare(b)).slice(0,3).flat();
    return {...p.summary,total_units:p.api_3028?.counts?.summaryDefectiveUnits,
      top1:top[0],qty1:top[1],top2:top[2],qty2:top[3],top3:top[4],qty3:top[5]};
  });
  sheet('TOP3_FPY',[
    ['Linha','line'],['FPY %','fpy'],['Check FPY %','check_fpy'],['Produção','quantity'],
    ['Unidades defeituosas','total_units'],['Ocorrências','defect_rows'],['Top 1','top1'],['Qtd 1','qty1'],
    ['Top 2','top2'],['Qtd 2','qty2'],['Top 3','top3'],['Qtd 3','qty3']
  ],metrics);
  const rows=dataset=>selected.flatMap(p=>p.datasets[dataset]);
  sheet('BASE_DADOS',[
    ['Linha','line'],['PCBA','pcba_sn'],['Produto','product_model'],['Defect Time','defect_time'],
    ['Defect Code','defect_code'],['Defect Description','defect_desc'],['Posto','defect_oper'],
    ['Comentário no detalhe 3028','repair_comment'],['Repair User','repair_user'],['Repair Time','repair_time'],
    ['Ocorrência','occurrence_id'],['Revisão','snapshot_revision']
  ],rows('defects'));
  sheet('HIST_PCBA',[
    ['PCBA','pcba_sn'],['Hist Seq','hist_seq'],['Defect Code','defect_code'],['Análise 2114','defect_type'],
    ['Defect Location','defect_location'],['Repair Status','repair_status'],['Defect Time','defect_time']
  ],rows('pcba_history'));
  sheet('HIST_MATERIAL',[
    ['Linha','line'],['PCBA atual','current_pcba_sn'],['Material SN','material_sn'],['Código','part_number'],
    ['Item','item_type'],['Vínculo','bind_time_utc'],['Desvínculo','unbind_time_utc'],['PCBAs anteriores confirmadas','previous_pcbas_json']
  ],rows('material_reuse'));
  sheet('PROCESSO_3022',[
    ['PCBA','pcba_sn'],['Posto','station'],['Passagem','event_time'],['Operador ID','operator_id'],['Operador','operator_name']
  ],rows('process_timeline'));
  sheet('REPAROS_3012',[
    ['PCBA','pcba_sn'],['Defect Code','defect_code'],['Defect Time','defect_time'],['Repair Time','repair_time'],
    ['Repair User','repair_user'],['Nome informado','repair_user_name'],['Comentário 3012','repair_comment'],
    ['A6900 na janela 3022','a6900_name'],['Operador A6900 ID','a6900_id']
  ],repairs);
  const indicatorRows=[],indicatorDetails=[],analysis=[];
  const labels={known_mountings:'Montagens conhecidas',known_reused_mountings:'Duas ou mais montagens conhecidas',
    unknown_use:'Uso indeterminado',prior_failure:'Falha anterior observada',
    same_failure:'Mesma falha',same_family:'Mesma família',reused:'Reuso comprovado'};
  for(const payload of selected){
    const snapshot=normalizeCanonical(payload);
    const model=buildReuseCohorts(snapshot,{}, {normalizeMaterialTypes:true});
    const scope={line:payload.line_id,snapshot:payload.snapshot_id,revision:payload.snapshot_revision};
    const boards=new Map(model.pcbas.rows.map(row=>[row.sn,row]));
    for(const occurrence of snapshot.occurrences){
      const board=boards.get(occurrence.pcba_sn);
      analysis.push({...scope,pcba:occurrence.pcba_sn,product:occurrence.product_key,code:occurrence.defect_code,
        at:occurrence.defect_time,occurrence:occurrence.occurrence_id,known:board?.known_mounting_cycles,
        use:board?.use_lower_bound?null:board?.use_index,
        lower:board?.use_lower_bound?board.use_index:null});
    }
    for(const [type,cohort] of [['PCBA',model.pcbas],['Material',model.components]]){
      for(const [key,label] of Object.entries(labels)){
        const items=cohort.metrics[key];
        indicatorRows.push({...scope,label,type,observed:items.length,population:cohort.population_coverage});
        for(const row of items)indicatorDetails.push({...scope,type,label,sn:row.sn,item:row.item_type,
          known:row.known_mounting_cycles,part:row.part_numbers.join(', '),basis:row.use_basis||null});
      }
    }
  }
  const sourceCols=[['Linha','line'],['Snapshot','snapshot'],['Revisão','revision']];
  sheet('INDICADORES',[...sourceCols,['Grupo','type'],['Indicador','label'],['Registros observados','observed'],
    ['Cobertura da população','population']],indicatorRows);
  sheet('ANALISE',[...sourceCols,['PCBA','pcba'],['Modelo','product'],['Defect Code','code'],['Defect Time','at'],
    ['Ocorrência','occurrence'],['Montagens conhecidas','known'],['Uso confirmado','use'],['Limite inferior','lower']],analysis);
  sheet('DETALHES_INDICADORES',[...sourceCols,['Grupo','type'],['Indicador','label'],['SN','sn'],['Item','item'],
    ['Montagens conhecidas','known'],['Part Number','part'],['Base de evidência','basis']],indicatorDetails);
  const provenance=selected.flatMap(p=>['3028','3074','2114','3022','3012'].map(source=>{
    const proof=p.source_coverage?.[source];
    return {line:p.line_id,snapshot:p.snapshot_id,revision:p.snapshot_revision,source,start:p.summary.period.start_at,
      end:p.summary.period.end_at,coverage:proof?.status||'not_collected',confirmed:proof?.source_complete===true?'Sim':'Não',
      rows:proof?.stored_rows,hash:p.content_hash};
  }));
  sheet('PROVENIENCIA',[
    ['Linha','line'],['Snapshot','snapshot'],['Revisão','revision'],['Início','start'],['Fim','end'],
    ['Fonte','source'],['Cobertura','coverage'],['Completude confirmada','confirmed'],['Registros armazenados','rows'],['SHA-256 da revisão','hash']
  ],provenance);
}

export async function readLocal(db,path,args){
  const line=args.get('line');
  if(path==='/saved-sn-history')return savedSn(db,args);
  if(path==='/local/sn'){
    const sn=str(args.get('sn'));
    if(!sn || sn.length>128)return null;
    const saved=(await db.localList('job')).filter(j=>j.kind==='sn_lookup'&&j.result&&j.scope.sn===sn)
      .sort((a,b)=>b.created_at.localeCompare(a.created_at))[0]?.result;
    const revisions=latestBySnapshot(await allVersions(db));
    const take=limit(args.get('limit'),5000);
    const of=dataset=>revisions.flatMap(p=>p.datasets[dataset]||[]).filter(row=>row.pcba_sn===sn ||
      row.current_pcba_sn===sn || row.item_sn===sn || row.material_sn===sn).slice(0,take);
    const defects=of('defects');
    const linked=(await db.localGet('linked-process',sn))?.rows||[];
    const entries=[...(saved?.trace_3022?.process_passages||[]),...of('process_timeline'),...linked];
    const process=[...new Map(entries.map(row=>[
      JSON.stringify([row.pcba_sn,String(row.hist_seq),row.event_time,row.station,row.operator_id,row.operator_name]),row
    ])).values()].slice(0,take);
    const history=[...(saved?.api_evidence?.debug||[]),...of('pcba_history')].slice(0,take);
    const materials=of('material_reuse');
    const repairs=repairRows(await db.localList('repairs'),revisions,new URLSearchParams({sn})).slice(0,take);
    return {query_sn:sn,detected_type:saved?.detected_type || (defects.length?'PCBA':null),
      defects,pcba_history:history,material_reuse:materials,process_events:process,repair_3012:repairs,
      database_meta:{origin:'LOCAL_API',snapshots:revisions.length},coverage:{
        3028:defects.length>0,2114:history.length>0,3022:process.length>0,3074:materials.length>0,3012:repairs.length>0},summary:{}};
  }
  if(path==='/3012/history'){
    if(!args.get('sn')&&!line&&!args.get('start_at'))return {rows:[]};
    const revisions=line&&LINE_IDS.includes(line)?await db.list(line):await allVersions(db);
    const rows=repairRows(await db.localList('repairs'),latestBySnapshot(revisions),args);
    return {rows:rows.slice(0,limit(args.get('limit'),5000))};
  }
  if(path==='/3012/technician-names'){
    // The legacy endpoint name is reused by the read view. These rows keep
    // their true source, including operators explicitly named by the 3022.
    if(args.get('source_id')!==db.sourceId)return {rows:[]};
    const requested=new Set(args.getAll('user').map(user=>user.toUpperCase()));
    const found=new Map();
    function remember(user,name,source){
      const id=str(user).toUpperCase(),label=str(name);
      if(!requested.has(id)||!label||label.toUpperCase()===id)return;
      const names=found.get(id)||new Map();
      const key=label.normalize('NFKC').replace(/\s+/g,' ').toLocaleLowerCase('pt-BR');
      const prior=names.get(key);
      if(!prior||source==='3012')names.set(key,{label,source});
      found.set(id,names);
    }
    for(const job of await db.localList('job'))
      for(const row of job.result?.trace_3022?.process_passages||[])remember(row.operator_id,row.operator_name,'3022');
    for(const p of latestBySnapshot(await allVersions(db)))
      for(const row of p.datasets.process_timeline)remember(row.operator_id,row.operator_name,'3022');
    for(const row of await db.localList('repairs'))remember(row.repair_user,row.repair_user_name,'3012');
    return {rows:[...found].filter(([,names])=>names.size===1).map(([user,names])=>{
      const {label,source}=names.values().next().value;
      return {user_id:user,operator_id:user,operator_name:label,source,source_id:db.sourceId};
    })};
  }
  if(!['/base','/base/catalog','/cora/search','/trends','/export/excel/download'].includes(path))return undefined;
  const id=args.get('snapshot_id');
  const revision=args.get('snapshot_revision');
  const source=args.get('source_id');
  const exactExport=path==='/export/excel/download'&&(args.has('snapshot_revision')||args.has('source_id'));
  let versions;
  if(exactExport){
    if(!LINE_IDS.includes(line)||!id||!source||!Number.isSafeInteger(Number(revision))||
        !/^[1-9]\d*$/.test(revision||''))
      return Response.json({error:'Identifique a revisão local que deve ser exportada.'},{status:400});
    const exact=await db.getRevision(line,id,Number(revision));
    if(!exact || exact.source_id!==source)
      return Response.json({error:'A revisão selecionada não está disponível na base deste posto.'},{status:404});
    versions=[exact];
  }else versions=line&&LINE_IDS.includes(line)?await db.list(line):await allVersions(db);
  const snapshots=latestBySnapshot(versions);
  const selected=id ? snapshots.filter(p=>String(p.snapshot_id)===id) :
    LINE_IDS.flatMap(key=>snapshots.find(p=>p.line_id===key)||[]);
  if(path==='/trends')return {rows:snapshots.slice(0,limit(args.get('limit'),80)).map(p=>({
    ...p.summary,line:p.line_id,collected_at:p.collected_at,snapshot_id:p.snapshot_id}))};
  const baseRows=(snapshot,name)=>name==='process_defect_contexts'?snapshot.process_contexts||[]:snapshot.datasets[name];
  const baseDatasets=[...DATASETS,'process_defect_contexts'];
  if(path==='/base/catalog')return {datasets:baseDatasets.map(name=>({
    dataset:name,name,label:name,rows:selected.reduce((total,p)=>total+baseRows(p,name).length,0)
  }))};
  if(path==='/base'){
    const dataset=args.get('dataset');
    if(!baseDatasets.includes(dataset))return null;
    const all=selected.flatMap(p=>baseRows(p,dataset));
    const offset=Math.max(0,Number(args.get('offset'))||0);
    return {rows:all.slice(offset,offset+limit(args.get('limit'))),total:all.length,server_paged:true,
      source_state:all.length?SOURCE_STATE.CACHED:SOURCE_STATE.NOT_COLLECTED};
  }
  if(path==='/cora/search'){
    if(!LINE_IDS.includes(line)||!str(args.get('q')))return {results:[],local_only:true};
    const repairs=repairRows(await db.localList('repairs'),snapshots,args);
    return {results:knowledge(snapshots,repairs,args.get('q')),local_only:true};
  }
  const xlsx=globalThis.XLSX;
  if(!xlsx)throw Error('Exportador Excel não carregado.');
  const workbook=xlsx.utils.book_new();
  const storedRepairs=exactExport?[]:await db.localList('repairs');
  const matchingRepairs=new Map();
  for(const p of selected){
    const period=p.summary.period;
    const scope=new URLSearchParams({line:p.line_id,start_at:period.start_at,end_at:period.end_at});
    for(const row of repairRows(storedRepairs,[p],scope))matchingRepairs.set(row.row_key,row);
  }
  const cachedProcess=exactExport?[]:await db.localList('linked-process');
  const selectedLinks=cachedProcess.flatMap(item=>item.rows).filter(row=>row.observations?.some(([line,id,revision])=>
    selected.some(p=>p.line_id===line&&String(p.snapshot_id)===String(id)&&p.snapshot_revision>=revision)));
  const process=Map.groupBy([...selected.flatMap(row=>row.datasets.process_timeline),...selectedLinks],
    row=>row.pcba_sn);
  const repairs=[...matchingRepairs.values()].map(row=>{
    const technician=a6900TechnicianFor(row,process.get(row.pcba_sn));
    return {...row,a6900_name:technician?.name,a6900_id:technician?.id};
  });
  addSpecializedSheets(xlsx,workbook,selected,repairs);
  for(const dataset of DATASETS){
    const rows=selected.flatMap(p=>p.datasets[dataset]).map(row=>Object.fromEntries(
      Object.entries(row).filter(([,v])=>typeof v==='string'||typeof v==='number'||typeof v==='boolean')));
    xlsx.utils.book_append_sheet(workbook,xlsx.utils.json_to_sheet(rows),dataset);
  }
  const sheet=xlsx.utils.json_to_sheet(selected.map(p=>({
    linha:p.line_id,snapshot:p.snapshot_id,revisao:p.snapshot_revision,inicio:p.summary.period.start_at,
    fim:p.summary.period.end_at,quantidade:p.summary.quantity,fpy:p.summary.fpy,
    origem:p.source_id,coleta:p.collected_at,defeitos:p.summary.defect_rows})));
  xlsx.utils.book_append_sheet(workbook,sheet,'Revisões');
  const processContextRows=selected.flatMap(snapshot=>snapshot.process_contexts||[]);
  xlsx.utils.book_append_sheet(workbook,xlsx.utils.json_to_sheet(processContextRows),'CONTEXTOS_3022');
  return new Response(xlsx.write(workbook,{bookType:'xlsx',type:'array'}),{
    headers:{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}
  });
}
