import assert from 'node:assert/strict';
import test from 'node:test';
import {readHostRoute} from '../windows-network.mjs';

test('reads the approved host route without depending on the Windows display language',()=>{
  const target='192.0.2.15';
  const isTarget=value=>value===target;
  const active=`${target} 255.255.255.255 192.0.2.1 192.0.2.10 27`;
  const persistent=`${target} 255.255.255.255 192.0.2.1 1`;
  const report=`Rotas ativas:\r\n${active}\r\nRotas persistentes:\r\n${persistent}`;
  assert.deepEqual(readHostRoute(report,isTarget),{target,persistentRoute:true});
  assert.deepEqual(readHostRoute(persistent,isTarget),{target:undefined,persistentRoute:false});
  assert.deepEqual(readHostRoute(`${report}\n${active}`,isTarget),{target,persistentRoute:false});
  assert.deepEqual(readHostRoute(report.replace('192.0.2.1 1','192.0.2.2 1'),isTarget),{target,persistentRoute:false});
  assert.deepEqual(readHostRoute(report,()=>false),{target:undefined,persistentRoute:false});
});
