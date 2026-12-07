export const LINES = Object.freeze(['TAN10101', 'TAN10102', 'TAN10103']);

const routes = {
  production: ['list', 'json', 10],
  materials: ['list', 'json', 100],
  shifts: ['list', 'json', 100],
  debug: ['list', 'form'],
  process: ['listHis', 'form']
};

function identifier(value, label) {
  if (typeof value !== 'string' || !value.trim() || value.length > 160 || /[\x00-\x1f\x7f]/.test(value)) {
    throw Error(label + ' inválido.');
  }
  return value.trim();
}

function splitHour(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):00$/.test(value)) {
    throw Error('Selecione datas e horas inteiras.');
  }
  const date = value.slice(0, 10);
  const timestamp = new Date(date + 'T00:00:00Z');
  if (Number.isNaN(+timestamp) || timestamp.toISOString().slice(0, 10) !== date) throw Error('Data inválida.');
  return [date.replaceAll('-', ''), value.slice(11, 13)];
}

function parameters(operation, filters) {
  if (operation === 'shifts') return {};
  if (operation === 'production') {
    const {line, start, end} = filters;
    if (!LINES.includes(line)) throw Error('Selecione uma linha válida.');
    const [dateFrom, startTimeZone] = splitHour(start);
    const [dateTo, endTimeZone] = splitHour(end);
    if (start >= end) throw Error('O fim do período precisa ser posterior ao início.');
    return {lineId: line, dateFrom, dateTo, startTimeZone, endTimeZone, area: 'TA', productionType: 'LC', procstep: '1'};
  }
  const sn = identifier(filters.sn, 'Número de série');
  if (operation === 'materials') return {sn, statusFlag: false, hisdbFlag: false, procstep: 1};
  if (operation === 'process') return {lotId: sn, historyDbFlag: 'false'};
  return {lotId: sn, defectType: '', procstep: '3', shift: identifier(filters.shift, 'Turno')};
}

export function createMesClient({profile, fetcher = fetch}) {
  async function page(path, format, payload) {
    const response = await fetcher('/asymes' + path + '?_dc=' + Date.now(), {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
      signal: AbortSignal.timeout(20000),
      headers: {'Content-Type': format === 'json' ? 'application/json; charset=UTF-8' :
        'application/x-www-form-urlencoded; charset=UTF-8', 'Accept': 'application/json, text/plain'},
      body: format === 'json' ? JSON.stringify(payload) : new URLSearchParams(payload)
    });
    if (response.status === 401 || response.status === 403) throw Error('Confirme a sessão e a permissão da sua conta no MES.');
    if (!response.ok) throw Error('O MES respondeu com HTTP ' + response.status + '.');
    let data;
    try { data = await response.json(); }
    catch { throw Error('O MES retornou uma resposta sem JSON. Confira a sessão na aba do MES.'); }
    if (data?.success !== true || data.msgcode !== 'CMN-0000') {
      const code = /^[A-Z]+-\d+$/.test(data?.msgcode) ? ' (' + data.msgcode + ')' : '';
      throw Error('O MES recusou a consulta' + code + '.');
    }
    return data;
  }

  async function shiftCatalog() {
    const limit = routes.shifts[2];
    const read = number => page(profile.paths.shifts, 'json', {page: number, start: (number - 1) * limit, limit});
    const first = await read(1);
    const batch = data => data?.list === null && data.total === 0 ? [] : data?.list;
    const valid = rows => Array.isArray(rows) && rows.length <= limit && rows.every(row =>
      typeof row?.key1 === 'string' && row.key1.trim() && row.key1.length <= 160);
    const rows = batch(first);
    if (!valid(rows)) {
      throw Error('O seletor nativo não comprovou os códigos de turno.');
    }
    const hasTotal = Object.hasOwn(first, 'total');
    const total = first.total;
    if (hasTotal && (!Number.isSafeInteger(total) || total < rows.length)) {
      throw Error('O seletor nativo retornou um total de turnos inconsistente.');
    }
    const entries = new Map(rows.map(row => [row.key1, row]));
    let count = rows.length;
    let repeatedCode = entries.size !== count;
    if (hasTotal && count === total) return {rows: [...entries.values()], complete: !repeatedCode};
    for (let number = 2; number <= 20; number++) {
      const next = await read(number).catch(() => null);
      const pageRows = batch(next);
      if (!valid(pageRows) || Object.hasOwn(next, 'total') !== hasTotal || hasTotal &&
          (next.total !== total || count + pageRows.length > total)) break;
      if (!pageRows.length) return {rows: [...entries.values()], complete: !hasTotal && !repeatedCode};
      const size = entries.size;
      for (const row of pageRows) entries.set(row.key1, entries.get(row.key1) || row);
      count += pageRows.length;
      repeatedCode ||= entries.size - size !== pageRows.length;
      if (entries.size === size) break;
      if (hasTotal && count === total) return {rows: [...entries.values()], complete: !repeatedCode};
    }
    return {rows: [...entries.values()], complete: false};
  }

  return {shiftCatalog, async query(operation, filters = {}) {
    if (!Object.hasOwn(routes, operation)) throw Error('Consulta indisponível.');
    const [field, format, limit] = routes[operation];
    const path = profile.paths[operation];
    const params = parameters(operation, filters);
    if (!limit) {
      const data = await page(path, format, params);
      const rows = data[field];
      if (data.lotId && data.lotId !== params.lotId) throw Error('O MES devolveu outro número de série.');
      if (Array.isArray(rows) && rows.every(row => row && typeof row === 'object' && (!row.lotId || row.lotId === params.lotId))) return rows;
      if (rows === null && data.total === 0) return [];
      throw Error('A lista do MES veio em um formato inesperado.');
    }
    const rows = [];
    const pages = new Set();
    let total;
    for (let number = 1; number <= 100; number++) {
      const data = await page(path, format, {...params, page: number, start: (number - 1) * limit, limit});
      const emptySummary = operation === 'production' && number === 1 && String(data.statusvalue) === '0' &&
        !Object.hasOwn(data, field) && !Object.hasOwn(data, 'listTwo');
      const batch = data.total === 0 && (data[field] === null || emptySummary) ? [] : data[field];
      if (!Number.isSafeInteger(data.total) || data.total < 0 || (total !== undefined && total !== data.total) ||
          !Array.isArray(batch) || batch.length > limit || rows.length + batch.length > data.total) {
        throw Error('O MES retornou uma paginação inconsistente.');
      }
      total = data.total;
      if (batch.some(row => !row || typeof row !== 'object')) throw Error('O MES devolveu registros inválidos.');
      if (operation === 'production' && batch.some(row => row.lineId !== params.lineId ||
          ['qty', 'totalDefectQty', 'fpy'].some(key => !['string', 'number'].includes(typeof row[key]) || String(row[key]).trim() === ''))) {
        throw Error('O resumo do MES é incompleto ou inclui outra linha.');
      }
      const signature = JSON.stringify(batch);
      if (pages.has(signature)) throw Error('O MES repetiu uma página da consulta.');
      pages.add(signature);
      rows.push(...batch);
      if (rows.length === total) return rows;
      if (batch.length !== limit) throw Error('O MES retornou uma página incompleta.');
    }
    throw Error('O MES excedeu o limite de páginas desta consulta. Reduza o período ou o escopo.');
  }};
}
