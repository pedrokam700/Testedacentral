// Executed in the active native 3028 tab after an explicit operator action.
// Inspect only grid definitions. The receipt contains no record or filter values.
export function inspect3028() {
  const ids={summary:'grdListByConds',classification:'grdListByConds2',grouped:'grdSum',detail:'grdListDetail'};
  const registry=window.Ext?.ComponentManager?.all;
  const registered=registry?.items || registry?.getArray?.() || [];
  const components=registered.length ? registered : (window.Ext?.ComponentQuery?.query('*') || []);
  const safeName=value=>typeof value==='string' && /^[A-Za-z][A-Za-z0-9_.]{0,79}$/.test(value) ? value : null;
  const grids={};
  for (const [name,id] of Object.entries(ids)) {
    const matches=components.filter(c=>c?.itemId===id && !c.destroyed);
    const visible=matches.filter(c=>c.isVisible?.(true));
    const grid=matches.length===1 ? matches[0] : visible.length===1 ? visible[0] : null;
    if(!grid) throw Error('Abra a tela nativa 3028 nesta janela.');
    const store=grid.getStore?.();
    const proxy=store?.getProxy?.() || store?.proxy;
    if(!proxy || store.isLoading?.()) throw Error('Aguarde as grades da 3028 concluírem o carregamento.');
    const configured=proxy.getApi?.() || proxy.api;
    const rawUrl=configured?.read || proxy.getUrl?.() || proxy.url;
    if(typeof rawUrl!=='string') throw Error('Uma das grades não expõe endereço de consulta.');
    const url=new URL(rawUrl,location.href);
    if (url.origin!==location.origin || !/^\/asymes\/service\/[A-Za-z0-9_]+\.json$/.test(url.pathname))
      throw Error('Endereço inesperado para uma das grades da 3028.');
    const reader=proxy.getReader?.() || proxy.reader;
    const fields=grid.getColumnManager?.()?.getColumns?.() || grid.columns || [];
    const lineField=fields.filter(col=>!col.hidden && ['lineId','lineIdNew'].includes(col.dataIndex) &&
      String(col.text || '').replace(/<[^>]*>/g,'').toLowerCase().replace(/[^a-z]/g,'')==='lineid');
    const method=(proxy.getActionMethods?.() || proxy.actionMethods)?.read;
    const pageSize=store.getPageSize?.() || store.pageSize;
    const paramsAsJson=proxy.getParamsAsJson?.() ?? proxy.paramsAsJson;
    grids[name]={
      path:url.pathname, method:['GET','POST'].includes(method) ? method : null,
      pageSize:Number.isSafeInteger(pageSize) && pageSize>0 ? pageSize : null,
      paramsAsJson:typeof paramsAsJson==='boolean' ? paramsAsJson : null,
      pageParam:safeName(proxy.getPageParam?.() ?? proxy.pageParam),
      startParam:safeName(proxy.getStartParam?.() ?? proxy.startParam),
      limitParam:safeName(proxy.getLimitParam?.() ?? proxy.limitParam),
      root:safeName(reader?.getRootProperty?.() ?? reader?.rootProperty ?? reader?.root),
      total:safeName(reader?.getTotalProperty?.() ?? reader?.totalProperty),
      success:safeName(reader?.getSuccessProperty?.() ?? reader?.successProperty),
      lineField:lineField.length===1 ? lineField[0].dataIndex : null,
      filterNames:Object.keys(proxy.getExtraParams?.() || proxy.extraParams || {}).filter(safeName).sort()
    };
  }
  return {schema:'central-api-3028-grid-config-v1',evidence:'native_proxy_configuration',grids};
}
