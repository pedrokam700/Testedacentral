import {execFileSync} from 'node:child_process';
import {access,mkdir,rm,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {windowsDirectory} from './windows-runtime.mjs';

const appDir=dirname(fileURLToPath(import.meta.url));
const flag=windowsDirectory&&join(windowsDirectory,'agenda-api.enabled');
const whoami=()=>execFileSync('whoami.exe',['/user','/fo','csv','/nh'],{encoding:'utf8'}).match(/S-1-[\d-]+/)?.[0];
const taskName=sid=>'Central API - '+sid;
export const scheduleEnabled=async()=>!!flag && await access(flag).then(()=>true,()=>false);

export async function setSchedule(enabled){
  if(!windowsDirectory)throw Error('O agendador do posto está disponível no Windows.');
  const sid=whoami();
  if(!sid)throw Error('Usuário do Windows não identificado.');
  const name=taskName(sid);
  if(!enabled){
    await rm(flag,{force:true});
    try{execFileSync('schtasks.exe',['/Delete','/TN',name,'/F'],{stdio:'pipe',windowsHide:true});}
    catch{ /* Com a autorização local removida, uma tarefa remanescente sai sem coletar. */ }
    return {enabled:false};
  }
  await mkdir(windowsDirectory,{recursive:true});
  const command='"'+process.execPath+'" "'+join(appDir,'scheduled.mjs')+'"';
  if(command.length>261)throw Error('Use uma pasta mais curta para o ZIP da Central API e tente novamente.');
  try{
    execFileSync('schtasks.exe',['/Create','/TN',name,'/SC','MINUTE','/MO','5','/IT','/RL','LIMITED','/TR',command,'/F'],
      {stdio:'pipe',windowsHide:true});
    await writeFile(flag,'Central API\n',{mode:0o600});
  }catch(error){
    const reason=error.stderr?.toString().trim().slice(0,180);
    throw Error('O Windows recusou o registro da tarefa de coleta.'+(reason?' '+reason:''));
  }
  return {enabled:true};
}
