// Preserve the native result views. Extra API rows remain explicitly
// unassociated until a verified current mounting or a defect clock exists.
export function renderApiSnEvidence(root,store) {
  if(!root)return;
  const {job,resultSource}=store.agent();
  const result=resultSource==='sn'&&job?.result;
  const evidence=result?.api_evidence;
  const warnings=Array.isArray(result?.warnings)?[...new Set(result.warnings.filter(item=>typeof item==='string'))]:[];
  const key=evidence||warnings.length?job.id:'';
  if(root.dataset.job===key)return;
  root.dataset.job=key;
  root.replaceChildren();
  if(!key)return;
  const section=document.createElement('section');
  section.className='mes-context-panel';
  if(warnings.length){
    const heading=document.createElement('h3');heading.textContent='Avisos da consulta por SN';
    const list=document.createElement('ul');
    for(const warning of warnings){const item=document.createElement('li');item.textContent=warning;list.append(item);}
    section.append(heading,list);
  }
  if(!evidence){root.append(section);return;}
  for(const [title,columns,rows] of [
    ['2114 · Falhas por sequência', [['hist_seq','Sequência'],['defect_code','Código'],
      ['defect_desc','Falha'],['station','Estação'],['repair_status','Estado informado']],evidence.debug],
    ['3074 · Vínculos observados', [['material_sn','SN'],['part_number','Código'],['pcba_sn','PCBA'],['iss_status_now','Vínculo'],
      ['bind_time_utc','Montagem'],['unbind_time_utc','Desmontagem']],evidence.bindings]
  ]){
    const h=document.createElement('h3');h.textContent=title;section.append(h);
    if(!rows.length){const p=document.createElement('p');p.textContent='Sem registros comprovados nesta leitura.';section.append(p);continue;}
    const box=document.createElement('div');box.className='table-wrap';
    const table=document.createElement('table');
    const header=table.createTHead().insertRow();
    for(const [,label] of columns){const th=document.createElement('th');th.textContent=label;header.append(th);}
    const body=table.createTBody();
    for(const row of rows){
      const tr=body.insertRow();
      for(const [name] of columns)tr.insertCell().textContent=row[name] || '—';
    }
    box.append(table);section.append(box);
  }
  root.append(section);
}
