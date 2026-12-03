import {normalizeCanonical} from '../data/canonical.mjs';
import {requireLine} from '../data/contract.mjs';
import {factoryWallMinute} from '../data/history.mjs';
import {projectProductionCapture} from './project-production.mjs';

const result = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export async function openStorage(uid, {database = indexedDB, randomId = () => crypto.randomUUID(), locks = navigator.locks} = {}) {
  if (typeof uid !== 'string' || !uid) throw Error('Sessão da Central API indisponível.');
  const request = database.open('central-api-v1', 3);
  request.onupgradeneeded = ({oldVersion}) => {
    const db = request.result;
    if (oldVersion < 1) {
      db.createObjectStore('identities');
      db.createObjectStore('revisions', {keyPath:['uid','line_id','snapshot_id','snapshot_revision']})
        .createIndex('line', ['uid','line_id']);
      db.createObjectStore('evidence', {keyPath:['uid','id']});
    }
    if (oldVersion < 2) db.createObjectStore('production', {keyPath:'scope'})
      .createIndex('snapshot', ['uid','snapshot_id'], {unique:true});
    if (oldVersion < 3) db.createObjectStore('local', {keyPath:['uid','type','id']});
  };
  const db = await result(request);
  db.onversionchange = () => db.close();
  async function transact(store, mode, work) {
    const tx = db.transaction(store, mode, mode === 'readwrite' ? {durability:'strict'} : undefined);
    const done = new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || Error('Transação cancelada.'));
    });
    try {
      const value = await work(Array.isArray(store) ? tx : tx.objectStore(store));
      await done;
      return value;
    } catch (error) {
      try { tx.abort(); } catch {}
      await done.catch(() => {});
      throw error;
    }
  }
  let sourceId = await transact('identities', 'readwrite', async s => {
    const existing = await result(s.get(uid));
    if (existing) return existing;
    const created = 'api-' + randomId();
    await result(s.add(created, uid));
    return created;
  });
  function validate(payload, owner=sourceId) {
    if (payload.source_id !== owner) throw Error('Revisão pertence a outra instalação.');
    const {start_at, end_at} = payload.summary?.period || {};
    if (!factoryWallMinute(start_at) || !factoryWallMinute(end_at) ||
        factoryWallMinute(start_at) >= factoryWallMinute(end_at)) throw Error('Janela da revisão inválida.');
    if (!Number.isSafeInteger(Number(payload.snapshot_id)) || Number(payload.snapshot_id) < 1) throw Error('Snapshot inválido.');
    if (!/^[a-f0-9]{64}$/.test(payload.content_hash || '') || !Number.isFinite(Date.parse(payload.collected_at))) throw Error('Proveniência da revisão inválida.');
    normalizeCanonical(payload);
  }
  return {
    uid,
    get sourceId(){return sourceId;},
    close() { db.close(); },
    async localGet(type,id) {
      const row=await transact('local','readonly',s=>result(s.get([uid,type,id])));
      return row?.data ?? null;
    },
    localPut(type,id,data) {
      return transact('local','readwrite',s=>result(s.put({uid,type,id,data})));
    },
    async localList(type) {
      const rows=await transact('local','readonly',s=>result(s.getAll(IDBKeyRange.bound([uid,type,''],[uid,type,'\uffff']))));
      return rows.map(row=>row.data);
    },
    localUpdate(type,id,transform) {
      return transact('local','readwrite',async s=>{
        const old=await result(s.get([uid,type,id]));
        const data=transform(old?.data ?? null);
        await result(s.put({uid,type,id,data}));
        return data;
      });
    },
    async exportBackup(){
      return transact(['revisions','evidence','production','local'],'readonly',async tx=>{
        const stores=['revisions','evidence','production','local'];
        const data=await Promise.all(stores.map(name=>result(tx.objectStore(name).getAll())));
        const entries=Object.fromEntries(stores.map((name,i)=>[name,data[i].filter(row=>row.uid===uid)]));
        entries.local=entries.local.filter(row=>row.type==='repairs' || row.type==='job' &&
          ['done','error','cancelled'].includes(row.data.status)).map(row=>row.type==='job'
            ? {...row,data:{...row.data,checkpoints:{}}} : row);
        return {format:'central-api-storage-v1',uid,sourceId,createdAt:new Date().toISOString(),entries};
      });
    },
    async restoreBackup(archive){
      if(archive?.format!=='central-api-storage-v1'||archive.uid!==uid||
          !/^api-[a-f0-9-]{36}$/.test(archive.sourceId||''))throw Error('Backup de outra conta ou edição.');
      const storeNames=['revisions','evidence','production','local'];
      const entries=archive.entries;
      if(storeNames.some(name=>!Array.isArray(entries?.[name]) ||
          entries[name].some(row=>!row || row.uid!==uid)))throw Error('Registros de backup inválidos.');
      for(const row of entries.revisions){
        validate(row.payload,archive.sourceId);
        if(row.line_id!==row.payload.line_id || row.snapshot_id!==String(row.payload.snapshot_id) ||
            row.snapshot_revision!==row.payload.snapshot_revision)throw Error('Identidade de revisão incompatível no backup.');
      }
      if(entries.production.some(row=>!Array.isArray(row.scope) || row.scope[0]!==uid ||
          !entries.revisions.some(revision=>revision.line_id===row.scope[1] && revision.snapshot_id===row.snapshot_id &&
            revision.snapshot_revision===row.snapshot_revision && revision.payload.content_hash===row.content_hash &&
            revision.payload.summary.period.start_at===row.scope[2] && revision.payload.summary.period.end_at===row.scope[3] &&
            revision.payload.summary.period.mode===row.scope[4])))throw Error('Registro de produção sem revisão correspondente.');
      if(entries.local.some(row=>row.type==='repairs'
          ? row.id!==row.data?.row_key || !/^[a-f0-9]{32}$/.test(row.id)
          : row.type!=='job' || row.id!==row.data?.id || !['done','error','cancelled'].includes(row.data.status)))throw Error('Backup contém jobs incompatíveis.');
      if(!locks)throw Error('Coordenação entre abas indisponível.');
      return locks.request('central-api-job:'+uid,{ifAvailable:true},async jobLock=>{
        if(!jobLock)throw Error('Aguarde a consulta atual terminar antes da restauração.');
        return locks.request('central-api-production',async()=>{
          const previousId=sourceId;
          const count=await transact([...storeNames,'identities'],'readwrite',async tx=>{
          if(archive.sourceId!==previousId){
            for(const name of storeNames){
              if((await result(tx.objectStore(name).getAll())).some(row=>row.uid===uid))
                throw Error('Restaure um backup de outra instalação em um perfil API vazio.');
            }
            await result(tx.objectStore('identities').put(archive.sourceId,uid));
          }
          const local=tx.objectStore('local');
          const pending=await result(local.getAll(IDBKeyRange.bound([uid,'job',''],[uid,'job','\uffff'])));
          if(pending.some(row=>['queued','running','cancelling'].includes(row.data.status)))
            throw Error('Resolva os jobs pendentes antes de restaurar.');
          const key={revisions:row=>[uid,row.line_id,row.snapshot_id,row.snapshot_revision],
            evidence:row=>[uid,row.id],production:row=>row.scope,local:row=>[uid,row.type,row.id]};
          for(const name of storeNames){
            const target=tx.objectStore(name);
            for(const row of entries[name]){
              const id=key[name](row);
              const old=await result(target.get(id));
              if(!old){await result(target.add(row));continue;}
              if(JSON.stringify(old)===JSON.stringify(row))continue;
              if(name==='production'&&old.snapshot_id===row.snapshot_id&&old.snapshot_revision>row.snapshot_revision)continue;
              if(name==='production'&&old.snapshot_id===row.snapshot_id&&old.snapshot_revision<row.snapshot_revision){
                await result(target.put(row));continue;
              }
              if(name==='local'&&row.type==='job'&&JSON.stringify({...old.data,checkpoints:{}})===JSON.stringify(row.data))continue;
              throw Error('Conflito de identidade durante a restauração.');
            }
          }
          return entries.revisions.length;
          });
          sourceId=archive.sourceId;
          return {count,reopen:sourceId!==previousId};
        });
      });
    },
    async saveRevision(payload) {
      validate(payload);
      return transact('revisions', 'readwrite', async s => {
        const key = [uid,payload.line_id,String(payload.snapshot_id),payload.snapshot_revision];
        const old = await result(s.get(key));
        if (old) {
          if (old.payload.content_hash !== payload.content_hash || JSON.stringify(old.payload)!==JSON.stringify(payload)) throw Error('Conflito de revisão imutável.');
          // Reopening an identical revision is idempotent. Keep the original bytes.
          return false;
        }
        await result(s.add({uid,line_id:payload.line_id,snapshot_id:key[2],snapshot_revision:key[3],payload}));
        return true;
      });
    },
    async list(line) {
      requireLine(line);
      const rows = await transact('revisions','readonly', s => result(s.index('line').getAll([uid,line])));
      return rows.map(row => row.payload).sort((a,b) => Number(b.snapshot_id)-Number(a.snapshot_id) ||
        b.snapshot_revision-a.snapshot_revision);
    },
    async saveProduction(capture,period,{now=()=>new Date()}={}) {
      const line=requireLine(period.line);
      const scope=[uid,line,period.start,period.end,period.mode];
      if (!locks) throw Error('Coordenação entre abas indisponível para gravar a 3028.');
      return locks.request('central-api-production',async()=>{
        const state=await transact('production','readonly',s=>result(s.get(scope)));
        const snapshotId=state?.snapshot_id ?? await transact('revisions','readonly',async s=>{
          const keys=await result(s.getAllKeys(IDBKeyRange.bound([uid],[uid,'\uffff'])));
          return String(keys.reduce((max,entry)=>Math.max(max,Number(entry[2])),0)+1);
        });
        const collectedAt=now().toISOString();
        const revision=(state?.snapshot_revision || 0)+1;
        const projected=await projectProductionCapture(capture,{sourceId,snapshotId,revision,period,collectedAt,
          ledger:state?.ledger || []});
        const payload=projected.payload;
        validate(payload);
        return transact(['production','revisions'],'readwrite',async tx=>{
          const revisions=tx.objectStore('revisions');
          if((state?.production_hash||state?.content_hash)===payload.content_hash){
            const saved=await result(revisions.get([uid,line,snapshotId,state.snapshot_revision]));
            if(!saved)throw Error('Revisão 3028 não encontrada para a janela.');
            return {created:false,payload:saved.payload};
          }
          await result(revisions.add({uid,line_id:line,snapshot_id:snapshotId,snapshot_revision:revision,payload}));
          await result(tx.objectStore('production').put({scope,uid,snapshot_id:snapshotId,
            snapshot_revision:revision,content_hash:payload.content_hash,production_hash:payload.content_hash,ledger:projected.ledger}));
          return {created:true,payload};
        });
      });
    },
    async saveTrace(target,trace){
      if(!locks)throw Error('Coordenação entre abas indisponível.');
      return locks.request('central-api-production',async()=>{
        const line=requireLine(target.line_id);
        const id=String(target.snapshot_id);
        const base=(await transact('revisions','readonly',s=>result(s.index('line').getAll([uid,line]))))
          .map(row=>row.payload).filter(row=>row.snapshot_id===id).sort((a,b)=>b.snapshot_revision-a.snapshot_revision)[0];
        if(!base || base.source_id!==sourceId || base.snapshot_revision!==target.snapshot_revision ||
            target.source_id!==base.source_id || target.content_hash!==base.content_hash)
          throw Error('A extração mudou durante a coleta. Reabra a revisão antes de continuar.');
        const snapshot_revision=base.snapshot_revision+1;
        const datasets={};
        const key=(name,row)=>JSON.stringify(name==='material_reuse'
          ?[row.pcba_sn,row.current_defect_key,row.item_sn,row.part_number,row.bind_time_utc,row.unbind_time_utc]
          :name==='pcba_history'?[row.pcba_sn,row.hist_seq,row.defect_code,row.defect_desc,row.repair_status]
          :name==='history_contexts'?[row.historical_pcba,row.hist_seq,row.current_pcba,row.current_defect_key,row.material_sn]
          :[row.pcba_sn,row.hist_seq,row.event_time,row.operation_code,row.station,row.operator_id,row.operator_name]);
        for(const [name,previous] of Object.entries(base.datasets)){
          const enabled=trace.sources.includes({pcba_history:'debug',history_contexts:'debug',material_reuse:'materials',process_timeline:'process'}[name]);
          const map=new Map(previous.map(row=>[key(name,row),row]));
          if(enabled) for(const row of trace.rows[name]){
            const idKey=key(name,row);
            if(map.has(idKey))continue;
            const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(idKey));
            const record_id=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
            map.set(idKey,{...row,record_id,line_id:line,line,snapshot_id:id,source_id:sourceId,
              source_timestamp:row.event_time||null,raw_ref:'api:'+id+':'+name+':'+record_id});
          }
          const next=enabled?[...map.values()]:previous;
          datasets[name]=next.map(row=>({...row,snapshot_revision}));
        }
        const coverage=Object.fromEntries(Object.entries(datasets).map(([name,rows])=>[name,{
          ...base.coverage[name],stored_total:rows.length,
          status:rows.length?'observed_partial':base.coverage[name]?.status
        }]));
        const source_coverage={...base.source_coverage};
        for(const [view,dataset] of [[3074,'material_reuse'],[2114,'pcba_history'],[3022,'process_timeline']]){
          if(!datasets[dataset].length)continue;
          source_coverage[view]={status:'observed_partial',stored_rows: datasets[dataset].length,
            scope:'api_snapshot_line',transport_complete:true,source_complete:false,population_complete:false};
        }
        const fingerprint=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(
          JSON.stringify([base.content_hash,datasets,trace.warnings]))));
        const content_hash=Array.from(fingerprint,b=>b.toString(16).padStart(2,'0')).join('');
        const payload={...base,snapshot_revision,content_hash,datasets,coverage,source_coverage,
          capabilities:{process_timeline:datasets.process_timeline.length>0},
          api_trace:{warnings:trace.warnings,job_id:trace.jobId,base_hash:base.content_hash,stages:trace.stages}};
        validate(payload);
        return transact(['production','revisions'],'readwrite',async tx=>{
          await result(tx.objectStore('revisions').add({uid,line_id:line,snapshot_id:id,snapshot_revision,payload}));
          const states=tx.objectStore('production');
          const state=await result(states.index('snapshot').get([uid,id]));
          if(state)await result(states.put({...state,snapshot_revision,content_hash,
            production_hash:state.production_hash||state.content_hash}));
          return payload;
        });
      });
    },
    async latestProof(line,start,end) {
      requireLine(line);
      const rows=await transact('evidence','readonly',s=>result(s.getAll(IDBKeyRange.bound([uid,''],[uid,'\uffff']))));
      const latest=rows.filter(row=>row.line===line && row.start===start && row.end===end)
        .sort((a,b)=>b.readAt.localeCompare(a.readAt))[0];
      return latest ? {id:latest.id,readAt:latest.readAt,count:latest.rows.length} : null;
    },
    async saveProof({line,start,end,rows,readAt}) {
      requireLine(line);
      // This receipt remains a partial reading. It has no canonical revision or publication identity.
      const id = randomId();
      await transact('evidence','readwrite',s => result(s.add({uid,id,kind:'3028-summary',line,start,end,
        rows,readAt,completeness:'summary_only'})));
      return id;
    }
  };
}
