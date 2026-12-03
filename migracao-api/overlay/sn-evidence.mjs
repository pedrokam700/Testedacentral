// Preserve the native result views. Extra API rows remain explicitly
// unassociated until a verified current mounting or a defect clock exists.
export function renderApiSnEvidence(root,store) {
  if(!root)return;
  const {job,resultSource}=store.agent();
  const evidence=resultSource==='sn' && job?.result?.api_evidence;
  const key=evidence?job.id:'';
  if(root.dataset.job===key)return;
  root.dataset.job=key;
  root.replaceChildren();
  if(!evidence)return;
  const section=document.createElement('section');
  section.className='mes-context-panel';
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
