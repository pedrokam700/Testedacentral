// Executed in the active native 3028 tab after an explicit operator action.
// Inspect only grid definitions. The receipt contains no record or filter values.
export function inspect3028(repairPath=null) {
  const ids={summary:'grdListByConds',classification:'grdListByConds2',grouped:'grdSum',detail:'grdListDetail'};
  const registry=window.Ext?.ComponentManager?.all;
  const registered=registry?.items || registry?.getArray?.() || [];
  const components=registered.length ? registered : (window.Ext?.ComponentQuery?.query('*') || []);
  const safeName=value=>typeof value==='string' && /^[A-Za-z][A-Za-z0-9_.]{0,79}$/.test(value) ? value : null;
  function readerAddress(proxy){
    const configured=proxy.getApi?.() || proxy.api;
    const rawUrl=configured?.read || proxy.getUrl?.() || proxy.url;
    if(typeof rawUrl!=='string')return null;
    const url=new URL(rawUrl,location.href);
    return url.origin===location.origin && /^\/asymes\/service\/[A-Za-z0-9_]+\.json$/.test(url.pathname)
      ? url.pathname : null;
  }
  const grids={};
  for (const [name,id] of Object.entries(repairPath?{repairs:null}:ids)) {
    const matches=components.filter(c=>{
      if(c?.destroyed)return false;
      if(!repairPath)return c?.itemId===id;
      const store=c?.getStore?.();
      const proxy=store?.getProxy?.() || store?.proxy;
      return proxy && readerAddress(proxy)===repairPath;
    });
    const visible=matches.filter(c=>c.isVisible?.(true));
    const grid=visible.length===1 ? visible[0] : matches.length===1 && !repairPath ? matches[0] : null;
    if(!grid)throw Error('Abra e mantenha visível a tela nativa '+(repairPath?'3012':'3028')+'.');
    const store=grid.getStore?.();
    const proxy=store?.getProxy?.() || store?.proxy;
    if(!proxy || store.isLoading?.())throw Error('Aguarde o fim da consulta nativa.');
    const path=readerAddress(proxy);
    if(!path)throw Error('A grade não expõe uma rota de leitura válida.');
    const reader=proxy.getReader?.() || proxy.reader;
    const fields=grid.getColumnManager?.()?.getColumns?.() || grid.columns || [];
    const lineField=fields.filter(col=>!col.hidden && ['lineId','lineIdNew'].includes(col.dataIndex) &&
      String(col.text || '').replace(/<[^>]*>/g,'').toLowerCase().replace(/[^a-z]/g,'')==='lineid');
    const method=(proxy.getActionMethods?.() || proxy.actionMethods)?.read;
    const pageSize=store.getPageSize?.() || store.pageSize;
    const paramsAsJson=proxy.getParamsAsJson?.() ?? proxy.paramsAsJson;
    const root=safeName(reader?.getRootProperty?.() ?? reader?.rootProperty ?? reader?.root);
    const raw=reader?.rawData;
    const example=Array.isArray(raw?.[root])?raw[root][0]:null;
    const keysOf=value=>value && typeof value==='object' && !Array.isArray(value)
      ? Object.keys(value).filter(safeName).sort().slice(0,200) : [];
    grids[name]={
      path, method:['GET','POST'].includes(method) ? method : null,
      pageSize:Number.isSafeInteger(pageSize) && pageSize>0 ? pageSize : null,
      paramsAsJson:typeof paramsAsJson==='boolean' ? paramsAsJson : null,
      pageParam:safeName(proxy.getPageParam?.() ?? proxy.pageParam),
      startParam:safeName(proxy.getStartParam?.() ?? proxy.startParam),
      limitParam:safeName(proxy.getLimitParam?.() ?? proxy.limitParam),
      root,
      total:safeName(reader?.getTotalProperty?.() ?? reader?.totalProperty),
      success:safeName(reader?.getSuccessProperty?.() ?? reader?.successProperty),
      lineField:lineField.length===1 ? lineField[0].dataIndex : null,
      filterNames:keysOf(proxy.getExtraParams?.() || proxy.extraParams),
      previousRequestNames:keysOf(store.lastOptions?.getParams?.() || store.lastOptions?.params),
      responseKeys:keysOf(raw),
      responseRowFields:keysOf(example).map(key=>[key,example[key]===null?'null':Array.isArray(example[key])?'array':typeof example[key]])
    };
  }
  return {schema:repairPath?'central-api-3012-grid-config-v1':'central-api-3028-grid-config-v1',
    evidence:'native_proxy_configuration',grids};
}
