import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
import assert from 'node:assert/strict';

const root='http://127.0.0.1:8876/Central-de-Controle-/';
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined});
try {
  const context=await browser.newContext({serviceWorkers:'block'});
  const page=await context.newPage();
  const external=[];
  await context.route('**/*',route=>{
    if (route.request().url().startsWith('http://127.0.0.1:8876/')) return route.continue();
    external.push(new URL(route.request().url()).origin);
    return route.abort();
  });
  await page.goto(root);
  await page.waitForFunction(()=>Boolean(window.__centralAppImportError ||
    document.querySelector('#authLoginStatus')?.textContent.includes('Firebase de teste')));
  assert.equal(await page.evaluate(()=>Boolean(window.__centralLoginModuleReady)),false);
  const install=()=>{
    document.body.innerHTML='<div id="candidate"></div>';
    return (async()=>{
      const {createConsoleView,CANONICAL_VIEWS}=await import('./ames/console-view.mjs');
      const {createAmesStore}=await import('./ames/data/store.mjs');
      const {createMesIntegration}=await import('./ames/api-migration/integration.mjs');
      const {openStorage}=await import('./ames/api-migration/storage.mjs');
      const {createMesHistorySource}=await import('./ames/history-source.mjs');
      const {DATASETS}=await import('./ames/data/canonical.mjs');
      const store=createAmesStore();
      const uid='synthetic-lab-user';
      const db=await openStorage(uid);
      const identity=db.sourceId;
      let view;
      const integration=createMesIntegration(store,{setDoc(){throw Error('must never publish');}},{changed:()=>view?.render()});
      integration.start(uid);
      const history=createMesHistorySource(integration.sync,integration.client,store);
      view=createConsoleView(document.querySelector('#candidate'),store,{agentClient:integration.client,history,locale:()=> 'pt-BR'});
      view.render();
      const base={schema:'central-ames-v2',schema_version:2,source_id:identity,snapshot_id:'1',snapshot_revision:1,
        content_hash:'a'.repeat(64),line_id:'TAN10101',collected_at:'2024-01-02T12:00:00Z',
        summary:{period:{start_at:'2024-01-01T07:00',end_at:'2024-01-02T07:00',mode:'previous_day'},quantity:500},
        datasets:Object.fromEntries(DATASETS.map(dataset=>[dataset,[]])),
        coverage:Object.fromEntries(DATASETS.map(dataset=>[dataset,{stored_total:0,transport_complete:true}]))};
      const created=await db.saveRevision(base);
      const repeated=await db.saveRevision(base);
      let collision=false, otherOwner=false;
      try { await db.saveRevision({...base,summary:{...base.summary,quantity:501}}); } catch { collision=true; }
      const other=await openStorage('another-user');
      otherOwner=(await other.list('TAN10101')).length===0 && other.sourceId!==identity;
      other.close();
      db.close();
      const reopened=await openStorage(uid);
      const persisted=(await reopened.list('TAN10101'))[0]?.summary.quantity;
      const sameIdentity=reopened.sourceId===identity;
      reopened.close();
      window.caseData={store,integration,history,views:CANONICAL_VIEWS.map(row=>row[0])};
      return {created,repeated,collision,otherOwner,persisted,sameIdentity};
    })();
  };
  const checks=await page.evaluate(install);
  assert.deepEqual(checks,{created:true,repeated:false,collision:true,otherOwner:true,persisted:500,sameIdentity:true});
  await page.waitForFunction(()=>window.caseData?.store.agent().status==='connected');
  assert.equal(await page.evaluate(async()=>{
    const {history}=window.caseData;
    const rows=await history.list('TAN10101');
    return (await history.open(rows[0])).summary.quantity;
  }),500);
  const expected=await page.evaluate(()=>window.caseData.views);
  assert.equal(expected.length,9);
  for (const id of expected) {
    await page.locator('[data-console-view="'+id+'"]').evaluate(item=>item.click());
    assert.equal(await page.locator('[data-console-pane="'+id+'"]').getAttribute('hidden'),null);
  }
  await page.locator('[data-console-view="monitor"]').evaluate(item=>item.click());
  await page.evaluate(()=>{
    addEventListener('message',event=>{
      if (event.data?.channel!=='central-api-read')return;
      const {id,filters}=event.data;
      window.postMessage({channel:'central-api-result',id,result:{rows:[{lineId:filters.line,qty:'100',fpy:'95%',totalDefectQty:5}]}},location.origin);
    });
    document.querySelector('[data-api-proof] button').click();
  });
  await page.waitForFunction(()=>document.querySelector('[data-api-proof]')?.textContent.includes('recibo local'));
  assert.equal(await page.evaluate(async()=>{
    const {store}=window.caseData;
    const period=store.readingPeriod();
    const {openStorage}=await import('./ames/api-migration/storage.mjs');
    const db=await openStorage('synthetic-lab-user');
    try {return (await db.latestProof(store.context().line_id||store.preferredLine(),period.start,period.end)).count;}
    finally {db.close();}
  }),1);
  assert.ok(!external.some(origin=>origin.includes(':8765') || /googleapis|firebaseio|firebaseapp/.test(origin)),external.join(', '));
  console.log('Chromium: proteção Firebase, nove telas, histórico canônico, recibo 3028 sintético, isolamento por conta e reabertura IndexedDB.');
} finally { await browser.close(); }
