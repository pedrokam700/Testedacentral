import {execFileSync} from 'node:child_process';
import {access,mkdir,rm,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {windowsDirectory} from './windows-runtime.mjs';

const appDir=dirname(fileURLToPath(import.meta.url));
const esc=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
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
  const file=join(windowsDirectory,'agenda-api.xml');
  const start=new Date(Date.now()+120000).toISOString().replace(/\.\d{3}Z$/,'Z');
  const document=`<?xml version="1.0" encoding="UTF-8"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
 <Triggers>
  <LogonTrigger><Enabled>true</Enabled><UserId>${sid}</UserId></LogonTrigger>
  <CalendarTrigger>
   <Repetition><Interval>PT5M</Interval><Duration>P1D</Duration></Repetition>
   <StartBoundary>${start}</StartBoundary><Enabled>true</Enabled>
   <ScheduleByDay><DaysInterval>1</DaysInterval></ScheduleByDay>
  </CalendarTrigger>
 </Triggers>
 <Principals><Principal id="Author"><UserId>${sid}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
 <Settings><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
  <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><StartWhenAvailable>true</StartWhenAvailable>
  <Enabled>true</Enabled><ExecutionTimeLimit>PT2M</ExecutionTimeLimit></Settings>
 <Actions Context="Author"><Exec><Command>${esc(process.execPath)}</Command>
  <Arguments>&quot;${esc(join(appDir,'scheduled.mjs'))}&quot;</Arguments><WorkingDirectory>${esc(appDir)}</WorkingDirectory>
 </Exec></Actions>
</Task>`;
  await mkdir(windowsDirectory,{recursive:true});
  await writeFile(file,document);
  try{
    execFileSync('schtasks.exe',['/Create','/TN',name,'/XML',file,'/F'],{stdio:'pipe',windowsHide:true});
    await writeFile(flag,'Central API\n',{mode:0o600});
  }catch{throw Error('O Windows recusou o registro da tarefa de coleta para este usuário.');}
  finally{await rm(file,{force:true});}
  return {enabled:true};
}
