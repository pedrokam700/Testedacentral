// Executed in the active native 3028 tab after an explicit operator action.
// Inspect only grid definitions. The receipt contains no record or filter values.
export function inspect3028(repairPath=null,reportError=false,allowRegistered=false) {
  try {
  const ids={summary:'grdListByConds',classification:'grdListByConds2',grouped:'grdSum',detail:'grdListDetail'};
  const registry=window.Ext?.ComponentManager?.all;
  const registered=registry?.items || registry?.getArray?.() || [];
  const components=registered.length ? registered : (window.Ext?.ComponentQuery?.query('*') || []);
  const safeName=value=>typeof value==='string' && /^[A-Za-z][A-Za-z0-9_.]{0,79}$/.test(value) ? value : null;
  const tryRead=read=>{try{return read();}catch{return undefined;}};
  function readerAddress(proxy){
    const configured=tryRead(()=>proxy.getApi?.()) || proxy.api;
    const rawUrl=configured?.read || tryRead(()=>proxy.getUrl?.()) || proxy.url;
    if(typeof rawUrl!=='string')return null;
    const url=tryRead(()=>new URL(rawUrl,location.href));
    if(!url)return null;
    return url.origin===location.origin && /^\/asymes\/service\/[A-Za-z0-9_]+\.json$/.test(url.pathname)
      ? url.pathname : null;
  }
  const grids={};
  for (const [name,id] of Object.entries(repairPath?{repairs:null}:ids)) {
    const matches=components.flatMap(c=>{
      if(c?.destroyed)return [];
      if(!repairPath && c?.itemId!==id)return [];
      // ExtJS registers the grid, its view and its paging control. The
      // controls can expose the same store and are not separate grids.
      if(repairPath && typeof c?.isXType==='function' &&
          !tryRead(()=>c.isXType('gridpanel')||c.isXType('grid')))return [];
      const store=tryRead(()=>c?.getStore?.());
      const proxy=tryRead(()=>store?.getProxy?.()) || store?.proxy;
      if(!proxy || repairPath && tryRead(()=>readerAddress(proxy))!==repairPath)return [];
      return [{grid:c,store,proxy}];
    });
    const visible=matches.filter(({grid})=>tryRead(()=>grid.isVisible?.(true))===true);
    if(visible.length>1)throw Error('Mais de uma grade corresponde à consulta. Mantenha aberta somente a tela nativa desejada.');
    const match=visible.length===1 ? visible[0] : matches.length===1 && (!repairPath||allowRegistered) ? matches[0] : null;
    if(!match)throw Error(repairPath?'Nenhuma grade 3012 visível corresponde à rota aprovada no catálogo.':'Abra e mantenha visível a tela nativa 3028.');
    const {grid,store,proxy}=match;
    if(tryRead(()=>store.isLoading?.()))throw Error('Aguarde o fim da consulta nativa.');
    const path=readerAddress(proxy);
    if(!path)throw Error('A grade não expõe uma rota de leitura válida.');
    const reader=tryRead(()=>proxy.getReader?.()) || proxy.reader;
    const fields=tryRead(()=>grid.getColumnManager?.()?.getColumns?.()) || grid.columns || [];
    const lineField=fields.filter(col=>!col.hidden && ['lineId','lineIdNew'].includes(col.dataIndex) &&
      String(col.text || '').replace(/<[^>]*>/g,'').toLowerCase().replace(/[^a-z]/g,'')==='lineid');
    const method=(tryRead(()=>proxy.getActionMethods?.()) || proxy.actionMethods)?.read;
    const pageSize=tryRead(()=>store.getPageSize?.()) || store.pageSize;
    const paramsAsJson=tryRead(()=>proxy.getParamsAsJson?.()) ?? proxy.paramsAsJson;
    const root=safeName(tryRead(()=>reader?.getRootProperty?.()) ?? reader?.rootProperty ?? reader?.root);
    const raw=reader?.rawData;
    const example=Array.isArray(raw?.[root])?raw[root][0]:null;
    const keysOf=value=>value && typeof value==='object' && !Array.isArray(value)
      ? Object.keys(value).filter(safeName).sort().slice(0,200) : [];
    grids[name]={
      path, method:['GET','POST'].includes(method) ? method : null,
      pageSize:Number.isSafeInteger(pageSize) && pageSize>0 ? pageSize : null,
      paramsAsJson:typeof paramsAsJson==='boolean' ? paramsAsJson : null,
      pageParam:safeName(tryRead(()=>proxy.getPageParam?.()) ?? proxy.pageParam),
      startParam:safeName(tryRead(()=>proxy.getStartParam?.()) ?? proxy.startParam),
      limitParam:safeName(tryRead(()=>proxy.getLimitParam?.()) ?? proxy.limitParam),
      root,
      total:safeName(tryRead(()=>reader?.getTotalProperty?.()) ?? reader?.totalProperty),
      success:safeName(tryRead(()=>reader?.getSuccessProperty?.()) ?? reader?.successProperty),
      lineField:lineField.length===1 ? lineField[0].dataIndex : null,
      filterNames:keysOf(tryRead(()=>proxy.getExtraParams?.()) || proxy.extraParams),
      previousRequestNames:keysOf(tryRead(()=>store.lastOptions?.getParams?.()) || store.lastOptions?.params),
      responseKeys:keysOf(raw),
      responseRowFields:keysOf(example).map(key=>[key,example[key]===null?'null':Array.isArray(example[key])?'array':typeof example[key]])
    };
  }
  return {schema:repairPath?'central-api-3012-grid-config-v1':'central-api-3028-grid-config-v1',
    evidence:'native_proxy_configuration',grids};
  }catch(error){
    if(!reportError)throw error;
    const message=String(error?.message||'');
    return {error:/^(?:Abra |Aguarde |Mais de uma |Nenhuma grade |A grade )/.test(message)
      ? message : 'O leitor nativo desta grade não pôde ser inspecionado.'};
  }
}
