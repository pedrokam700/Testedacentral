// Port of the four-grid acceptance boundary in comment_provenance_3028.py.
// Network adapters must supply the response paired with its exact request.
const mutableGroupFields=new Set(['repairComment','repair_comment','Repair Comment']);
const normalize=value=>String(value ?? '').trim();
const integer=value=>/^\d+$/.test(String(value)) && Number.isSafeInteger(Number(value));

export function modelCodes(scope){
  if(typeof scope!=='string'||!scope||scope.length>240)return null;
  const codes=scope.split(',').map(code=>code.trim());
  return codes.every(code=>/^[A-Za-z0-9][A-Za-z0-9._ -]{0,79}$/.test(code))?new Set(codes):null;
}

export function modelScopes(rows){
  const raw=rows.map(row=>normalize(row?.prodModel||row?.productModel));
  if(!raw.some(Boolean))return [''];
  const candidates=[...new Set(raw)].map(model=>({model,codes:modelCodes(model)}));
  if(candidates.some(({codes})=>!codes))throw Error('Resumo 3028 · escopo de modelo inválido ou ausente.');
  candidates.sort((a,b)=>b.codes.size-a.codes.size);
  const partitions=[];
  for(const {model,codes} of candidates){
    if(partitions.some(candidate=>[...codes].every(code=>candidate.codes.has(code))))continue;
    if(partitions.some(candidate=>[...codes].some(code=>candidate.codes.has(code))))
      throw Error('Resumo 3028 · escopos de modelo sobrepostos.');
    partitions.push({model,codes});
  }
  return partitions.map(({model})=>model);
}

export function detailModels(rows){
  const models=[...new Set(rows.map(row=>normalize(row.productModel||row.prodModel)))].sort();
  if(models.some(model=>!modelCodes(model) || model.includes(',')))
    throw Error('Detalhamento 3028 · modelo de ocorrência inválido para conferir o Agrupamento.');
  return models;
}

function groupedByCode(rows){
  const quantities=new Map();
  for(const row of rows){
    const code=normalize(row.defectCode);
    const total=(quantities.get(code)||0)+Number(row.qty);
    if(!code || !integer(row.qty) || !Number.isSafeInteger(total))
      throw Error('Agrupamento · código ou quantidade não comprovados no recorte sem modelo.');
    quantities.set(code,total);
  }
  return JSON.stringify([...quantities].sort(([a],[b])=>a.localeCompare(b)));
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value==='object') return Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])]));
  return value;
}

export const population=(rows,omit=new Set())=>JSON.stringify(rows.map(row=>
  JSON.stringify(stable(Object.fromEntries(Object.entries(row).filter(([key])=>!omit.has(key)))))).sort());

const plantClock=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',
  month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function clockEvidence(row) {
  const value=row.defectTime;
  if(typeof value!=='string' || !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) || !Number.isFinite(Date.parse(value)))return null;
  const p=Object.fromEntries(plantClock.formatToParts(new Date(value)).map(x=>[x.type,x.value]));
  const bucket=normalize(row.timeZone);
  return /^\d{1,2}$/.test(bucket) && Number(bucket)===Number(p.hour)
    ? p.year+p.month+p.day+p.hour+p.minute+p.second : null;
}

export function checkedGrid(name, source, scope, model='') {
  if (!source || !Array.isArray(source.first) || !source.first.length || !Array.isArray(source.recheck) ||
      source.first.length!==source.recheck.length || !Number.isSafeInteger(source.limit) || source.limit<1)
    throw Error(name+' · grade ou releitura ausente.');
  const total=source.first[0].total;
  const optional=['classification','grouped'].includes(name);
  const single=optional&&source.pagination==='single';
  const probe=optional&&source.pagination==='probe';
  if(single ? total!==null||source.first.length!==1 : probe ? total!==null||source.first.at(-1).rows?.length!==0 :
      !Number.isSafeInteger(total)||total<0||Math.max(1,Math.ceil(total/source.limit))!==source.first.length)
    throw Error(name+' · total de páginas incompatível.');
  const rows=[];
  const signatures=new Set();
  for (const [index,page] of source.first.entries()) {
    const witness=source.recheck[index];
    const start=index*source.limit;
    const count=single?page.rows?.length:probe?page.rows?.length:Math.min(source.limit,Math.max(0,total-start));
    if(probe && (count>source.limit || index<source.first.length-2&&count!==source.limit ||
        index<source.first.length-1&&count===0))throw Error(name+' · população sem total não pôde ser paginada.');
    const params={...scope,page:index+1,start,limit:source.limit};
    for (const read of [page,witness]) {
      if (read?.total!==total || !read.request || Object.entries(params).some(([key,value])=>read.request[key]!==value) ||
          !Array.isArray(read.rows) || read.rows.length!==count || read.rows.some(row=>!row || typeof row!=='object' || Array.isArray(row)))
        throw Error(name+' · escopo ou paginação divergente.');
      if ((read.request.prodModel??'')!==model)throw Error(name+' · filtro de modelo divergente.');
    }
    const signature=population(page.rows);
    if (signatures.has(signature)) throw Error(name+' · página repetida.');
    signatures.add(signature);
    if (signature!==population(witness.rows) &&
        (name!=='grouped' || source.first.length!==1 || population(page.rows,mutableGroupFields)!==population(witness.rows,mutableGroupFields)))
      throw Error(name+' · conteúdo mudou na releitura.');
    rows.push(...page.rows);
  }
  const models=model&&modelCodes(model);
  for (const row of rows) {
    const selected=source.lineField&&normalize(row[source.lineField]);
    const aliases=['lineId','lineIdNew'].filter(field=>field!==source.lineField)
      .flatMap(key=>{
        const value=normalize(row[key]);
        if(!value)return [];
        return source.lineField?value.split(/[,;|\s]+/).filter(item=>/^TAN1010[123]$/.test(item)):[value];
      });
    // The native column proves scope. Other explicit physical lines still
    // contradict it, while internal codes in a second alias do not.
    if(selected&&selected!==scope.lineId || aliases.some(value=>value!==scope.lineId) ||
        ['summary','detail'].includes(name)&&selected!==scope.lineId)
      throw Error(name+' · linha da resposta não comprovada.');
    if (name==='detail') {
      const product=normalize(row.productModel||row.prodModel);
      if (!normalize(row.lotId) || !product)
        throw Error(name+' · ocorrência sem SN ou produto.');
      if(models&&!models.has(product))throw Error(name+' · ocorrência de modelo fora do recorte.');
      const observed=clockEvidence(row);
      if (observed && (observed<scope.dateFrom+scope.startTimeZone+'0000' || observed>scope.dateTo+scope.endTimeZone+'0000'))
        throw Error(name+' · relógio corroborado fora da janela.');
    }
  }
  return rows;
}

export function qualifyProductionEvidence(sources,scope) {
  if (!/^TAN1010[123]$/.test(scope?.lineId) ||
      !['dateFrom','dateTo'].every(key=>/^\d{8}$/.test(scope[key])) ||
      !['startTimeZone','endTimeZone'].every(key=>/^(?:[01]\d|2[0-3])$/.test(scope[key])) ||
      scope.dateFrom+scope.startTimeZone>=scope.dateTo+scope.endTimeZone)
    throw Error('Escopo 3028 inválido.');
  const summary=checkedGrid('summary',sources?.summary,scope);
  const classification=checkedGrid('classification',sources?.classification,scope);
  const models=modelScopes(summary);
  function scopedGrade(name){
    const partitions=sources?.[name]?.partitions;
    if(!partitions&&models.length===1&&!models[0])return checkedGrid(name,sources?.[name],scope);
    if(!Array.isArray(partitions)||partitions.length!==models.length||
        partitions.some(({model},index)=>model!==models[index]))throw Error(name+' · cobertura dos modelos não comprovada.');
    return partitions.flatMap(({model,scan})=>checkedGrid(name,scan,scope,model));
  }
  const grids={summary,classification,grouped:scopedGrade('grouped'),detail:scopedGrade('detail')};
  const groupSource=sources?.grouped?.partitions?.[0]?.scan??sources?.grouped;
  if(!summary.length && grids.detail.length && groupSource?.pagination==='single'){
    const products=detailModels(grids.detail);
    const witnesses=sources.grouped.modelWitnesses;
    if(!Array.isArray(witnesses) || witnesses.length!==products.length ||
        witnesses.some(({model},index)=>model!==products[index]))
      throw Error('Agrupamento · faltam as consultas pelos modelos comprovados no Detalhamento.');
    const scopedRows=witnesses.flatMap(({model,scan})=>checkedGrid('grouped',scan,scope,model));
    if(groupedByCode(grids.grouped)!==groupedByCode(scopedRows))
      throw Error('Agrupamento · a população sem modelo diverge da leitura pelos modelos da linha.');
  }
  if (grids.grouped.some(row=>!integer(row.qty))) throw Error('Agrupamento sem quantidade comprovada.');
  const grouped=grids.grouped.reduce((sum,row)=>sum+Number(row.qty),0);
  const units=grids.summary.length && grids.summary.every(row=>integer(row.totalDefectQty))
    ? grids.summary.reduce((sum,row)=>sum+Number(row.totalDefectQty),0) : null;
  if (!grids.detail.length && (grouped>0 || units>0)) throw Error('Detalhe vazio com falhas em outra grade.');
  return {grids, counts:{summaryDefectiveUnits:units,nativeGroupedTotal:grouped,
    nativeOccurrences:grids.detail.length, uniquePcbas:new Set(grids.detail.map(row=>normalize(row.lotId))).size}};
}
