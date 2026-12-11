export function mountHistoricalExcel(container,client,revision){
  if(!container||!revision)return;
  const english=document.documentElement.lang.startsWith('en');
  const button=document.createElement('button');
  button.type='button';
  button.className='button secondary';
  button.dataset.exportHistoricalExcel='';
  button.textContent=english?'Export this revision to Excel':'Exportar esta revisão para Excel';
  const status=document.createElement('p');
  status.setAttribute('role','status');
  container.prepend(button,status);
  button.addEventListener('click',async()=>{
    button.disabled=true;
    status.textContent=english?'Preparing the file…':'Preparando o arquivo…';
    try{
      const {line_id,snapshot_id,snapshot_revision,source_id}=revision;
      const blob=await client.excel({line:line_id,snapshot_id,snapshot_revision,source_id});
      if(!button.isConnected)return;
      const url=URL.createObjectURL(blob);
      const link=document.createElement('a');
      link.href=url;
      link.download=`AMES_${line_id}_snapshot-${snapshot_id}_r${snapshot_revision}.xlsx`;
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),10000);
      status.textContent=english?'Export ready.':'Exportação pronta.';
    }catch(error){
      status.textContent=error?.message||(english?'Excel export failed.':'Falha na exportação Excel.');
    }finally{button.disabled=false;}
  });
}
