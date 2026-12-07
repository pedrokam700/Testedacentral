import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';

const {chromium}=createRequire(import.meta.url)('playwright');
const server=createServer(async(request,response)=>{
  const path=new URL(request.url,'http://localhost').pathname;
  if(path==='/')return response.writeHead(200,{'Content-Type':'text/html'}).end('<main id="monitor"></main>');
  if(!/^\/ames\/[\w./-]+\.mjs$/.test(path)||path.includes('..'))return response.writeHead(404).end();
  try{
    const data=await readFile(new URL('../dist/Central-de-Controle-'+path,import.meta.url));
    response.writeHead(200,{'Content-Type':'text/javascript'}).end(data);
  }catch{response.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH||undefined});
  const page=await browser.newPage();
  page.setDefaultTimeout(12000);
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await page.goto(origin);
  await page.evaluate(async()=>{
    const {createAmesStore}=await import('/ames/data/store.mjs');
    const {createMesIntegration}=await import('/ames/api-migration/integration.mjs');
    const {createConsoleView}=await import('/ames/console-view.mjs');
    const {createMesHistorySource}=await import('/ames/history-source.mjs');
    const {openStorage}=await import('/ames/api-migration/storage.mjs');
    const store=createAmesStore(),user='monitor-regression';
    let view;
    const integration=createMesIntegration(store,null,{changed:()=>view?.render()});
    const history=createMesHistorySource(integration.sync,integration.client,store);
    const fixture={store,gridCalls:[],rejectCapability:true,holdGrid:false,failGrid:false};
    window.fixture=fixture;
    const grades=['summary','classification','grouped','detail'];
    const production=Object.fromEntries(grades.map(grade=>[grade,{approved:true,limit:1,lineField:'lineId'}]));
    addEventListener('message',async event=>{
      const call=event.data;
      if(event.source!==window||call?.channel!=='central-api-read')return;
      const reply=result=>postMessage({channel:'central-api-result',id:call.id,result},location.origin);
      if(call.operation==='capabilities'){
        if(fixture.rejectCapability){
          await new Promise(resolve=>{fixture.releaseCapability=resolve;});
          fixture.rejectCapability=false;
          return reply({error:'Recarregue a aba autenticada do A-MES para ativar o conector.'});
        }
        return reply({configured:true,permission:true,production});
      }
      if(call.operation!=='grid-3028')return reply({error:'Operação sintética inesperada.'});
      const {grade,params}=call.filters;
      fixture.gridCalls.push([grade,params.lineId,params.dateFrom,params.dateTo,params.page]);
      if(fixture.holdGrid){
        fixture.holdGrid=false;
        await new Promise(resolve=>{fixture.releaseGrid=resolve;});
      }
      if(fixture.failGrid)return reply({error:'Sessão do A-MES expirou.'});
      const product=params.prodModel?Number(params.prodModel.split('-').at(-1)):params.page;
      const date=params.dateFrom.replace(/^(\d{4})(\d\d)(\d\d)$/,'$1-$2-$3');
      const row={lineId:params.lineId,lotId:'FIXTURE-'+product,productModel:'MODEL-'+product,defectCode:'F-1',
        defectTime:date+'T'+params.startTimeZone+':00:30-03:00',timeZone:Number(params.startTimeZone)};
      const evidence={summary:{...row,qty:10,fpy:'90%',totalDefectQty:1},classification:{...row,qty:10},
        grouped:{...row,qty:1},detail:row};
      reply({total:params.prodModel?1:2,rows:[evidence[grade]],request:params});
    });
    fixture.readSaved=async(line)=>{
      const db=await openStorage(user);
      try{return (await db.list(line)).map(row=>({period:row.summary.period,counts:row.api_3028?.counts}));}
      finally{db.close();}
    };
    fixture.restart=async()=>{
      integration.stop();
      const db=await openStorage(user);
      const scope={lines:['TAN10103'],start:'2024-01-03T07:00',end:'2024-01-04T07:00',mode:'custom'};
      try{await db.localPut('job','resume-monitor',{id:'resume-monitor',kind:'analysis',scope,status:'queued',
        stage:'queued',created_at:new Date().toISOString(),progress:0,checkpoints:{}});}
      finally{db.close();}
      integration.start(user);
    };
    fixture.reconnect=()=>{integration.stop();integration.start(user);};
    view=createConsoleView(document.querySelector('#monitor'),store,{agentClient:integration.client,history});
    view.render();
    integration.start(user);
  });
  const collect=page.locator('[data-line-one]'),feedback=page.locator('[data-api-3028-feedback]');
  const waitText=text=>page.waitForFunction(value=>document.querySelector('[data-api-3028-feedback]')?.textContent.includes(value),text);
  await collect.click();
  await waitText('Coleta 3028 iniciada');
  await page.waitForFunction(()=>!!fixture.releaseCapability);
  assert.equal(await collect.isDisabled(),true);
  await page.evaluate(()=>fixture.releaseCapability());
  await waitText('Recarregue a aba autenticada');
  assert.equal(await page.evaluate(()=>fixture.gridCalls.length),0);

  await page.locator('[data-read-period="previous"]').click();
  assert.equal(await collect.isEnabled(),true);
  assert.equal(await page.evaluate(()=>fixture.gridCalls.length),0);
  const previous=await page.evaluate(()=>fixture.store.readingPeriod());
  await page.evaluate(()=>{fixture.holdGrid=true;});
  await collect.click();
  await waitText('Lendo Resumo');
  await page.waitForFunction(()=>!!fixture.releaseGrid);
  assert.equal(await collect.isDisabled(),true);
  await page.evaluate(()=>fixture.releaseGrid());
  await waitText('Coleta 3028 concluída');
  const stored=await page.evaluate(()=>fixture.readSaved('TAN10101'));
  assert.equal(stored[0].period.mode,'previous_day');
  assert.equal(stored[0].period.start_at,previous.start);
  assert.equal(stored[0].period.end_at,previous.end);
  await page.waitForFunction(()=>fixture.store.read('TAN10101').snapshot?.canonical?.summary.quantity===20);
  assert.deepEqual(await page.evaluate(()=>fixture.store.agent().job.collection_summary.line_counts.TAN10101.grid_pages),
    {summary:2,classification:2,grouped:2,detail:2});
  assert.deepEqual(await page.evaluate(()=>fixture.gridCalls.map(row=>row[0])),
    ['summary','classification','grouped','detail','detail','grouped','classification','summary'].flatMap(grade=>[grade,grade]));

  const selectCustom=async start=>{
    await page.locator('[data-read-period="custom"]').click();
    await page.locator('[data-reading-range] [name="start"]').fill(start);
    await page.locator('[data-reading-range] [name="end"]').fill('2024-01-02T07:00');
    await page.locator('[data-reading-range] [type="submit"]').click();
    await page.waitForFunction(value=>fixture.store.readingPeriod().start===value,start);
  };
  await page.locator('[data-line-tab="TAN10102"]').click();
  await selectCustom('2024-01-01T07:30');
  await collect.click();
  await waitText('com minutos 00');
  await selectCustom('2024-01-01T07:00');
  assert.equal(await page.evaluate(()=>fixture.gridCalls.length),16);
  await collect.click();
  await waitText('Coleta 3028 concluída');
  assert.equal((await page.evaluate(()=>fixture.readSaved('TAN10102')))[0].period.mode,'custom');

  await page.locator('[data-read-period="today"]').click();
  await page.evaluate(()=>{fixture.failGrid=true;});
  await collect.click();
  await waitText('Sessão do A-MES expirou');
  assert.equal((await page.evaluate(()=>fixture.readSaved('TAN10102'))).length,1);
  await page.evaluate(()=>{fixture.failGrid=false;});
  await collect.click();
  await waitText('Coleta 3028 concluída');
  assert.equal((await page.evaluate(()=>fixture.readSaved('TAN10102'))).some(row=>row.period.mode==='today'),true);

  const beforeRefresh=await page.evaluate(()=>fixture.gridCalls.length);
  await page.locator('[data-line-refresh]').click();
  await page.waitForFunction(()=>fixture.store.agent().period_read?.status==='ready');
  assert.equal(await page.evaluate(()=>fixture.gridCalls.length),beforeRefresh);
  await page.locator('[data-line-all]').click();
  await waitText('Coleta 3028 concluída');
  assert.deepEqual(await page.evaluate(()=>[...new Set(fixture.gridCalls.slice(-48).map(row=>row[1]))]),
    ['TAN10101','TAN10102','TAN10103']);

  await page.evaluate(()=>fixture.restart());
  await page.waitForFunction(()=>fixture.store.agent().job?.id==='resume-monitor'&&fixture.store.agent().job.status==='done');
  assert.match(await feedback.textContent(),/Coleta 3028 concluída/);
  assert.deepEqual((await page.evaluate(()=>fixture.readSaved('TAN10103'))).map(row=>row.period.mode).sort(),['custom','today']);
  await page.evaluate(async()=>{
    // Older jobs stored the reason only in the per-line receipt.
    const {openStorage}=await import('/ames/api-migration/storage.mjs');
    const db=await openStorage('monitor-regression');
    try{await db.localUpdate('job','resume-monitor',job=>({...job,status:'error',stage:'partial',message:'Há linhas pendentes.',
      error:undefined,result:{line_errors:{TAN10103:'Aba A-MES indisponível na revisão anterior.'}}}));}
    finally{db.close();}
    await fixture.reconnect();
  });
  await waitText('Aba A-MES indisponível na revisão anterior.');
  console.log('Monitoramento: Hoje, Último dia produtivo, Período, fila, retomada, progresso e falhas verificados.');
}finally{
  await browser?.close();
  server.close();
}
