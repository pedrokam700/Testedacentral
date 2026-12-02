import {LINES} from '../mes-client.mjs';
import {profileFromCatalog} from '../profile.mjs';
import {factoryWindow} from './operational-period.mjs';

const $ = id => document.getElementById(id);
const production = $('production');
const serial = $('serial-form');
const materials = $('material-form');
let productionRun = 0;
let serialRun = 0;
let materialRun = 0;
let appliedPeriod;
let activeView;
let shiftsLoading = false;
let configured = false;
let candidate;
const connect = $('connect');
const catalog = $('catalog');

catalog.onchange = async () => {
  const file = catalog.files[0];
  candidate = undefined;
  connect.disabled = true;
  if (!file) return;
  try {
    const profile = profileFromCatalog(JSON.parse(await file.text()));
    if (catalog.files[0] !== file) return;
    candidate = profile;
    connect.disabled = false;
    status('setup-status', 'Catálogo carregado.');
  } catch (error) { status('setup-status', error.message, true); }
};

connect.onclick = async () => {
  if (!candidate || connect.disabled) return;
  const profile = candidate;
  const origins = [profile.origin + '/*'];
  connect.disabled = true;
  catalog.disabled = true;
  try {
    const granted = await chrome.permissions.request({origins});
    if (!granted) throw Error('Autorize o endereço do MES para concluir a conexão.');
    const spec = {id: 'ames-session', matches: [profile.origin + '/asymes/*'],
      js: ['mes-client.js', 'mes-tab.js'], runAt: 'document_idle'};
    const registered = await chrome.scripting.getRegisteredContentScripts({ids: [spec.id]});
    if (registered.length) await chrome.scripting.updateContentScripts([spec]);
    else await chrome.scripting.registerContentScripts([spec]);
    await chrome.storage.local.set({profile});
    configured = true;
    serialRun++;
    materialRun++;
    for (const id of ['process', 'debug', 'phone-materials', 'material']) {
      $(id + '-result').replaceChildren();
      status(id + '-status', '');
    }
    serial.elements.shift.options.length = 1;
    status('setup-status', 'Conectado. Abra o A-MES e entre com sua conta.');
    $('setup').open = false;
    status('connection', 'Abra o A-MES e entre com sua conta. Se a aba já estiver aberta, recarregue-a.');
    if (activeView === 'monitor') void runProduction();
    if (activeView === 'serial') void loadShifts();
  } catch (error) { status('setup-status', error.message, true); }
  finally { connect.disabled = false; catalog.disabled = false; }
};

const columns = {
  production: [['prodModel', 'Modelo'], ['workShift', 'Turno'], ['qty', 'Quantidade'],
    ['totalDefectQty', 'Defeitos'], ['fpy', 'FPY'], ['checkFpy', 'Check FPY']],
  process: [['histSeq', 'Sequência'], ['tranTime', 'Horário'], ['workingOperCode', 'Operação'],
    ['workingOper', 'Descrição'], ['station', 'Estação'], ['lineCodeNew', 'Linha'], ['shiftEnglish', 'Turno']],
  debug: [['defectHistSeq', 'Sequência'], ['defectCode', 'Código'], ['defectDescription', 'Falha'],
    ['defectOper', 'Operação'], ['defectMaterialId', 'Material'], ['repairStatus', 'Status de reparo']],
  materials: [['sn', 'SN do material'], ['matId', 'Código'], ['snName', 'Material'], ['autCmf2', 'SN do celular'],
    ['bindStatus', 'Vínculo'], ['createTime', 'Criação'], ['updateTime', 'Última alteração']]
};

function addOption(select, value, text) {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = text;
  select.append(option);
}

function status(id, text, error = false) {
  const el = $(id);
  el.textContent = text;
  el.toggleAttribute('data-error', error);
}

async function send(task) {
  const data = await chrome.runtime.sendMessage(task);
  if (!data || data.error) throw Error(data?.error || 'A conexão com o MES está indisponível.');
  return data;
}

async function query(operation, filters) {
  const {rows} = await send({type: 'query-mes', operation, filters});
  return rows;
}

function display(field, value) {
  if (!['number', 'string'].includes(typeof value) || value === '') return '—';
  if (field === 'bindStatus') return ({Y: 'Ativo', N: 'Encerrado'})[value] || value;
  if (field === 'tranTime' && /^\d{14}$/.test(value)) {
    return value.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/, '$3/$2/$1 $4:$5:$6');
  }
  return value;
}

function table(id, fields, rows, {onRow, action} = {}) {
  const target = $(id + '-result');
  target.replaceChildren();
  if (!rows.length) return;
  const scroll = document.createElement('div');
  scroll.className = 'table-scroll';
  const element = document.createElement('table');
  const heading = element.createTHead().insertRow();
  for (const name of [...fields.map(([,label]) => label), ...(action ? ['Consulta'] : [])]) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = name;
    heading.append(th);
  }
  const body = element.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const [field] of fields) tr.insertCell().textContent = display(field, row[field]);
    if (action) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'secondary';
      button.textContent = action.label;
      button.disabled = !action.available(row);
      button.onclick = () => onRow(row);
      tr.insertCell().append(button);
    }
  }
  scroll.append(element);
  target.append(scroll);
}

async function renderQuery({id, op, filters, fields, current, project = rows => rows, actions}) {
  $(id + '-result').replaceChildren();
  status(id + '-status', 'Consultando o A-MES…');
  try {
    const rows = project(await query(op, filters));
    if (!current()) return;
    table(id, fields, rows, actions);
    status(id + '-status', rows.length ? rows.length + ' registro(s) · ' + new Date().toLocaleTimeString('pt-BR', {timeZone: 'America/Sao_Paulo'}) : 'Nenhum registro para a consulta.');
  } catch (error) {
    if (current()) status(id + '-status', error.message, true);
  }
}

function showView() {
  const target = location.hash.slice(1);
  activeView = ['serial', 'material'].includes(target) ? target : 'monitor';
  for (const name of ['monitor', 'serial', 'material']) {
    $(name).hidden = name !== activeView;
    const link = document.querySelector('nav a[href="#' + name + '"]');
    if (name === activeView) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (activeView === 'serial') void loadShifts();
  if (activeView === 'monitor' && configured) void runProduction(Boolean(appliedPeriod));
}

function setPeriod(previous = false) {
  const window = factoryWindow();
  let start = window.start_at;
  let end = window.end_at;
  if (previous) {
    end = start;
    start = new Date(Date.parse(start + 'Z') - 86400000).toISOString().slice(0, 16);
  }
  production.elements.start.value = start;
  production.elements.end.value = end;
}

async function runProduction(refresh = false) {
  if (refresh && !appliedPeriod) return;
  if (!configured) { $('setup').open = true; return; }
  const filters = refresh ? appliedPeriod : Object.fromEntries(new FormData(production));
  if (refresh && production.elements.apply.disabled) return;
  const run = ++productionRun;
  appliedPeriod = filters;
  production.elements.apply.disabled = true;
  try {
    await renderQuery({id: 'production', op: 'production', filters, fields: columns.production, current: () => run === productionRun});
    if (run === productionRun) {
      const el = $('production-status');
      el.textContent = filters.line + ' · ' + filters.start.replace('T', ' ') + ' → ' +
        filters.end.replace('T', ' ') + ' · ' + el.textContent;
    }
  } finally { if (run === productionRun) production.elements.apply.disabled = false; }
}

async function loadShifts() {
  if (!configured) return;
  const shift = serial.elements.shift;
  if (shift.options.length > 1 || shiftsLoading) return;
  shiftsLoading = true;
  status('shifts-status', 'Buscando turnos do MES…');
  try {
    const rows = await query('shifts');
    const seen = new Set();
    for (const row of rows) {
      if (typeof row.key1 !== 'string' || !row.key1 || seen.has(row.key1)) continue;
      seen.add(row.key1);
      addOption(shift, row.key1, row.data2 || row.data1 || row.key1);
    }
    status('shifts-status', seen.size ? '' : 'O MES não retornou turnos.');
  } catch (error) {
    status('shifts-status', error.message, true);
  } finally { shiftsLoading = false; }
}

async function runSerial() {
  if (!configured) { $('setup').open = true; return; }
  const run = ++serialRun;
  const sn = serial.elements.sn.value.trim();
  const shift = serial.elements.shift.value;
  const current = () => run === serialRun;
  const process = renderQuery({id: 'process', op: 'process', filters: {sn}, fields: columns.process, current,
    project: rows => rows.slice().sort((a, b) => String(a.tranTime || '').localeCompare(String(b.tranTime || '')))});
  const linked = renderQuery({id: 'phone-materials', op: 'materials', filters: {sn}, fields: columns.materials, current,
    project: rows => rows.filter(row => row.autCmf2 === sn),
    actions: {
      action: {label: 'Ver vínculos', available: row => Boolean(row.sn && row.matId)},
      onRow: row => {
        materials.elements.sn.value = row.sn;
        materials.elements.code.value = row.matId;
        location.hash = 'material';
        void runMaterial();
      }
    }
  });
  if (shift) {
    await renderQuery({id: 'debug', op: 'debug', filters: {sn, shift}, fields: columns.debug, current});
  } else {
    $('debug-result').replaceChildren();
    status('debug-status', 'Selecione um turno para incluir o histórico de debug.');
    void loadShifts();
  }
  await Promise.all([process, linked]);
}

async function runMaterial() {
  if (!configured) { $('setup').open = true; return; }
  const run = ++materialRun;
  const sn = materials.elements.sn.value.trim();
  const code = materials.elements.code.value.trim();
  await renderQuery({id: 'material', op: 'materials', filters: {sn}, fields: columns.materials, current: () => run === materialRun,
    project: rows => rows.filter(row => row.sn === sn && row.matId === code)
      .sort((a, b) => String(a.createTime || '').localeCompare(String(b.createTime || ''))),
    actions: {
      action: {label: 'Consultar celular', available: row => Boolean(row.autCmf2)},
      onRow: row => {
        serial.elements.sn.value = row.autCmf2;
        location.hash = 'serial';
        void runSerial();
      }
    }
  });
}

$('open-mes').onclick = async () => {
  try { await send({type: 'open-mes'}); status('connection', ''); }
  catch (error) { status('connection', error.message, true); }
};
for (const line of LINES) addOption(production.elements.line, line, line);
$('today').onclick = () => { setPeriod(); production.requestSubmit(); };
$('previous').onclick = () => { setPeriod(true); production.requestSubmit(); };
production.onsubmit = event => { event.preventDefault(); void runProduction(); };
serial.onsubmit = event => { event.preventDefault(); void runSerial(); };
materials.onsubmit = event => { event.preventDefault(); void runMaterial(); };
production.addEventListener('input', () => {
  appliedPeriod = undefined;
  productionRun++;
  production.elements.apply.disabled = false;
  $('production-result').replaceChildren();
  status('production-status', 'Clique em Consultar para aplicar o período.');
});
production.elements.line.addEventListener('change', () => production.requestSubmit());
serial.addEventListener('input', () => {
  serialRun++;
  for (const id of ['process', 'debug', 'phone-materials']) {
    $(id + '-result').replaceChildren();
    status(id + '-status', 'Clique em Consultar SN para aplicar os filtros.');
  }
});
materials.addEventListener('input', () => {
  materialRun++;
  $('material-result').replaceChildren();
  status('material-status', 'Clique em Consultar vínculos para aplicar os filtros.');
});
setPeriod();
addEventListener('hashchange', showView);
showView();
const {profile} = await chrome.storage.local.get('profile');
configured = Boolean(profile);
$('setup').open = !configured;
if (configured && activeView === 'monitor') void runProduction();
if (configured && activeView === 'serial') void loadShifts();
const refreshVisible = () => {
  if (document.hidden) return;
  if (activeView === 'monitor') void runProduction(true);
  if (activeView === 'serial') void loadShifts();
  if (activeView === 'monitor' && configured) void runProduction(Boolean(appliedPeriod));
};
setInterval(refreshVisible, 60000);
