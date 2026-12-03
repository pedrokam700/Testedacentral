import {normalizeCanonical} from '../data/canonical.mjs';
import {requireLine} from '../data/contract.mjs';
import {factoryWallMinute} from '../data/history.mjs';

const result = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export async function openStorage(uid, {database = indexedDB, randomId = () => crypto.randomUUID()} = {}) {
  if (typeof uid !== 'string' || !uid) throw Error('Sessão da Central API indisponível.');
  const request = database.open('central-api-v1', 1);
  request.onupgradeneeded = () => {
    const db = request.result;
    db.createObjectStore('identities');
    db.createObjectStore('revisions', {keyPath:['uid','line_id','snapshot_id','snapshot_revision']})
      .createIndex('line', ['uid','line_id']);
    db.createObjectStore('evidence', {keyPath:['uid','id']});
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
      const value = await work(tx.objectStore(store));
      await done;
      return value;
    } catch (error) {
      try { tx.abort(); } catch {}
      await done.catch(() => {});
      throw error;
    }
  }
  const sourceId = await transact('identities', 'readwrite', async s => {
    const existing = await result(s.get(uid));
    if (existing) return existing;
    const created = 'api-' + randomId();
    await result(s.add(created, uid));
    return created;
  });
  function validate(payload) {
    if (payload.source_id !== sourceId) throw Error('Revisão pertence a outra instalação.');
    const {start_at, end_at} = payload.summary?.period || {};
    if (!factoryWallMinute(start_at) || !factoryWallMinute(end_at) ||
        factoryWallMinute(start_at) >= factoryWallMinute(end_at)) throw Error('Janela da revisão inválida.');
    if (!Number.isSafeInteger(Number(payload.snapshot_id)) || Number(payload.snapshot_id) < 1) throw Error('Snapshot inválido.');
    if (!/^[a-f0-9]{64}$/.test(payload.content_hash || '') || !Number.isFinite(Date.parse(payload.collected_at))) throw Error('Proveniência da revisão inválida.');
    normalizeCanonical(payload);
  }
  return {
    sourceId,
    close() { db.close(); },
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
