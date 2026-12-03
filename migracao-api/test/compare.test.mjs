import test from 'node:test';
import assert from 'node:assert/strict';
import {compareSources} from '../compare.mjs';

const inputs=['python','api','mes'].map(source=>({
  source,scope:{line:'LAB',start:'START',end:'END',observation:'verified-lab'},
  records:{detail:[{sn:'LAB',time:1},{sn:'LAB',time:1}],grouped:[]}
}));
test('detects equal totals with different records and preserves multiplicity',()=>{
  const data=structuredClone(inputs);
  data[1].records.detail[1].time=2;
  const report=compareSources(data);
  assert.deepEqual(report.detail.apiMes,{equal:false,onlyLeft:1,onlyRight:1});
  assert.equal(report.detail.pythonMes.equal,true);
  assert.equal(report.grouped.apiMes.equal,true);
  assert.equal(report.repair.state,'evidencia_ausente');
  assert.ok(!JSON.stringify(report).includes('LAB'));
});
test('requires a comparable observation in addition to period and line',()=>{
  const data=structuredClone(inputs);
  data[0].scope.observation='other-generation';
  assert.throws(()=>compareSources(data),/divergem/);
});
