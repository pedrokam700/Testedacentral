export const operations = Object.freeze({
  production: 'fpy-list',
  materials: 'auto-scan-serial',
  shifts: 'defect-history-work-shift-selector',
  debug: 'defect-history-by-serial',
  process: 'lot-history'
});

export function profileFromCatalog(catalog) {
  if (catalog?.schemaVersion !== 1 || !Array.isArray(catalog.endpoints)) throw Error('Selecione o api-catalog.json do MES.');
  let base;
  try { base = new URL(catalog.baseUrl); }
  catch { throw Error('O catálogo não informa o endereço do MES.'); }
  if (!['https:', 'http:'].includes(base.protocol) || base.username || base.password ||
      base.pathname.replace(/\/$/, '') !== '/asymes' || base.search || base.hash) {
    throw Error('O endereço do A-MES no catálogo é inválido.');
  }
  const paths = {};
  for (const [operation, id] of Object.entries(operations)) {
    const matches = catalog.endpoints.filter(entry => entry?.id === id);
    if (matches.length !== 1 || typeof matches[0].path !== 'string' || !/^\/service\/[A-Za-z0-9_]+\.json$/.test(matches[0].path)) {
      throw Error('O catálogo não identifica a consulta ' + id + '.');
    }
    if (matches[0].method !== 'POST' && !(operation === 'production' && matches[0].method === null))
      throw Error('O método da consulta ' + id + ' está diferente do mapeamento.');
    paths[operation] = matches[0].path;
  }
  return {origin: base.origin, paths};
}
