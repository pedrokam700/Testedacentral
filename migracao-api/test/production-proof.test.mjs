import {test} from 'node:test';
import assert from 'node:assert/strict';
import {qualifyProductionEvidence} from '../overlay/production-proof.mjs';

const scope={lineId:'TAN10101',dateFrom:'20261201',startTimeZone:'07',dateTo:'20261202',endTimeZone:'07'};
const row={lineId:'TAN10101',lotId:'ITEM-1',productModel:'TEST-A',defectCode:'F-1'};
const grid=(rows,lineField='lineId',limit=10)=>{
  const batches=Array.from({length:Math.max(1,Math.ceil(rows.length/limit))},(_,i)=>({
    request:{...scope,page:i+1,start:i*limit,limit},total:rows.length,rows:rows.slice(i*limit,(i+1)*limit)
  }));
  return {first:batches,recheck:structuredClone(batches),lineField,limit};
};
const full=()=>({
  summary:grid([{lineId:scope.lineId,totalDefectQty:2}]),
  classification:grid([{qty:99}]),grouped:grid([{qty:7,defectCode:'F-1',repairComment:'original'}]),
  detail:grid([row,row,{...row,productModel:'TEST-B'}])
});

test('the four grids preserve occurrence multiplicity and distinct counters',()=>{
  const capture=full();
  capture.grouped.recheck[0].rows[0].repairComment='new observation';
  const data=qualifyProductionEvidence(capture,scope);
  assert.deepEqual(data.counts,{summaryDefectiveUnits:2,nativeGroupedTotal:7,nativeOccurrences:3,uniquePcbas:1});
  assert.equal(data.grids.grouped[0].repairComment,'original');
  assert.equal(data.grids.detail[2].productModel,'TEST-B');
});
test('rejects missing grade, cross-line aggregate, different pages and empty detail',()=>{
  assert.throws(()=>qualifyProductionEvidence({...full(),classification:null},scope),/classification/);
  const capture=full();
  capture.summary=grid([{lineId:'TAN10101,TAN10102',lineIdNew:scope.lineId}], 'lineIdNew');
  assert.throws(()=>qualifyProductionEvidence(capture,scope),/linha/);
  assert.throws(()=>qualifyProductionEvidence({...full(),detail:grid([], 'lineId')},scope),/Detalhe vazio/);
  assert.throws(()=>qualifyProductionEvidence({...full(),detail:grid([row,row], 'lineId',1)},scope),/página repetida/);
  const changed=full();
  changed.detail.recheck[0].rows[2].defectCode='F-2';
  assert.throws(()=>qualifyProductionEvidence(changed,scope),/conteúdo mudou/);
});
test('accepts failure records when the summary legitimately has no production',()=>{
  const data=qualifyProductionEvidence({...full(),summary:grid([])},scope);
  assert.equal(data.counts.summaryDefectiveUnits,null);
  assert.equal(data.counts.nativeOccurrences,3);
});

test('rejects a confirmed clock outside the period and retains an unproven clock',()=>{
  const late={...row,defectTime:'2026-12-02T12:32:00-03:00',timeZone:'12'};
  assert.throws(()=>qualifyProductionEvidence({...full(),detail:grid([late])},scope),/fora da janela/);
  assert.equal(qualifyProductionEvidence({...full(),detail:grid([{...late,timeZone:''}])},scope).grids.detail.length,1);
});

test('the summary never substitutes grouped quantities or reports a missing grade as zero',()=>{
  const incomplete=full();
  delete incomplete.grouped;
  assert.throws(()=>qualifyProductionEvidence(incomplete,scope),/grouped/);
});
