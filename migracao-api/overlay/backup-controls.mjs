import {encryptBackup,decryptBackup} from './backup.mjs';

export function appendBackupControls(root,getStorage){
  const details=document.createElement('details');
  const summary=document.createElement('summary');
  summary.textContent='Backup e restauração da base API';
  const form=document.createElement('form');
  const instructions=document.createElement('p');
  instructions.textContent='Guarde a cópia criptografada e a frase secreta. A restauração preserva as revisões e recusa conflitos.';
  const fields=document.createElement('div');
  fields.className='mes-filters';
  const field=(label,input)=>{
    const group=document.createElement('label');group.textContent=label;
    group.append(input);fields.append(group);
  };
  const pass=document.createElement('input');
  pass.type='password';pass.autocomplete='off';pass.minLength=12;pass.required=true;
  field('Frase secreta',pass);
  const file=document.createElement('input');
  file.type='file';file.accept='.json,application/json';field('Arquivo para restauração',file);
  const button=(label,action)=>{
    const control=document.createElement('button');control.type='button';control.className='button secondary';
    control.textContent=label;control.onclick=()=>run(action);fields.append(control);return control;
  };
  const status=document.createElement('p');
  status.setAttribute('role','status');
  const controls=[
    button('Baixar backup',async(db,password)=>{
      const encrypted=await encryptBackup(await db.exportBackup(),password);
      const url=URL.createObjectURL(new Blob([JSON.stringify(encrypted)],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;
      a.download='Central-API-backup-'+new Date().toISOString().slice(0,10)+'.json';
      a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
      return 'Backup criptografado gerado.';
    }),
    button('Restaurar backup',async(db,password)=>{
      if(!file.files[0] || file.files[0].size>242000000)throw Error('Selecione um arquivo de backup válido.');
      const archive=await decryptBackup(JSON.parse(await file.files[0].text()),password);
      const restored=await db.restoreBackup(archive);
      if(restored.reopen)setTimeout(()=>location.reload(),800);
      return 'Restauração concluída · '+restored.count+' revisões verificadas.';
    })
  ];
  async function run(action){
    if(!form.reportValidity())return;
    const password=pass.value;
    controls.forEach(c=>c.disabled=true);
    status.textContent='Processando…';
    try {status.textContent=await action(await getStorage(),password);}
    catch(error){status.textContent=error.message;}
    finally{pass.value='';controls.forEach(c=>c.disabled=false);}
  }
  form.onsubmit=event=>event.preventDefault();
  form.append(instructions,fields,status);
  details.append(summary,form);root.append(details);
}
