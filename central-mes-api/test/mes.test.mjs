import assert from 'node:assert/strict';
import test from 'node:test';
import {createMesClient} from '../mes-client.mjs';
import {operations, profileFromCatalog} from '../profile.mjs';

const fakePaths = Object.fromEntries(Object.keys(operations).map(name => [name, '/service/' + name + '.json']));
const catalog = {schemaVersion: 1, baseUrl: 'https://mes.example.test/asymes',
  endpoints: Object.entries(operations).map(([key, id]) => ({id, path: fakePaths[key], method: key === 'production' ? null : 'POST'}))};
const profile = profileFromCatalog(catalog);
const filters = {line: 'TAN10102', start: '2026-01-01T07:00', end: '2026-01-02T07:00'};
const reply = body => new Response(JSON.stringify({success: true, msgcode: 'CMN-0000', ...body}),
  {headers: {'Content-Type': 'text/plain'}});

test('uses only the five documented queries from the imported catalog', () => {
  assert.deepEqual(profile, {origin: 'https://mes.example.test', paths: fakePaths});
  const badPath = structuredClone(catalog);
  badPath.endpoints[0].path = '/service/../write.json';
  assert.throws(() => profileFromCatalog(badPath), /não identifica/);
  assert.throws(() => profileFromCatalog({...catalog, baseUrl: 'http://user:pass@example.test/asymes'}), /inválido/);
});

test('paginates production, validates exact line and retains MES values', async () => {
  const seen = [];
  const client = createMesClient({profile, fetcher: async (url, options) => {
    assert.match(url, /^\/asymes\/service\/production\.json/);
    assert.equal(options.credentials, 'same-origin');
    const body = JSON.parse(options.body);
    seen.push(body);
    const row = {lineId: filters.line, qty: '90', totalDefectQty: 2, fpy: '97.78%'};
    return reply({total: 11, list: Array.from({length: body.page === 1 ? 10 : 1}, () => row)});
  }});
  assert.equal((await client.query('production', filters)).length, 11);
  assert.deepEqual(seen.map(({lineId, dateFrom, startTimeZone, start}) => [lineId, dateFrom, startTimeZone, start]),
    [[filters.line, '20260101', '07', 0], [filters.line, '20260101', '07', 10]]);
  await assert.rejects(client.query('production', {...filters, start: '2026-02-31T07:00'}), /Data inválida/);
});

test('sends the documented JSON and form encodings', async () => {
  const seen = [];
  const client = createMesClient({profile, fetcher: async (url, options) => {
    seen.push([url.split('?')[0], options.headers['Content-Type'], options.body.toString()]);
    return reply({list: null, listHis: [], total: 0});
  }});
  await client.query('process', {sn: 'SERIAL+1'});
  await client.query('debug', {sn: 'SERIAL+1', shift: 'LOCAL'});
  await client.query('materials', {sn: 'PART+1'});
  await client.query('shifts');
  assert.deepEqual(seen.map(([path, type]) => [path, type.split(';')[0]]), [
    ['/asymes/service/process.json','application/x-www-form-urlencoded'],
    ['/asymes/service/debug.json','application/x-www-form-urlencoded'],
    ['/asymes/service/materials.json','application/json'],
    ['/asymes/service/shifts.json','application/json']
  ]);
  assert.equal(seen[0][2], 'lotId=SERIAL%2B1&historyDbFlag=false');
  assert.equal(seen[1][2], 'lotId=SERIAL%2B1&defectType=&procstep=3&shift=LOCAL');
  assert.deepEqual(JSON.parse(seen[2][2]), {sn:'PART+1',statusFlag:false,hisdbFlag:false,procstep:1,page:1,start:0,limit:100});
});

test('fails closed on business error, HTML login, and mixed-line summaries', async () => {
  const query = fetcher => createMesClient({profile, fetcher}).query('production', filters);
  await assert.rejects(query(() => reply({success: false, msgcode: 'CMN-0009'})), /CMN-0009/);
  await assert.rejects(query(() => new Response('<html>Login</html>')), /sessão/);
  await assert.rejects(query(() => reply({total: 1, list: [{lineId: 'TAN10101,TAN10102'}]})), /outra linha/);
});
