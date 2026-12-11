import assert from 'node:assert/strict';
import {test} from 'node:test';
import {replayOfflineCreation} from '../overlay/offline-write.mjs';

test('offline retry acknowledges identical delivery and refuses a competing edit',async()=>{
  const writes=[];
  let remote=null;
  const tx={get:async()=>({exists:()=>remote!==null,data:()=>remote}),set:(key,data)=>writes.push([key,data])};
  const original={subject:'Incident',detail:{code:'F-1',status:'open'}};
  await replayOfflineCreation(tx,'report',original,()=>true);
  assert.deepEqual(writes,[['report',original]]);
  remote={detail:{status:'open',code:'F-1'},subject:'Incident'};
  await replayOfflineCreation(tx,'report',original,()=>true);
  remote.detail.status='closed';
  await assert.rejects(replayOfflineCreation(tx,'report',original,()=>true),/Conflito/);
  await assert.rejects(replayOfflineCreation(tx,'report',original,()=>false),/Sessão alterada/);
  assert.equal(writes.length,1);
});
