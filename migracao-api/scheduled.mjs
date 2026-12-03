import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {appPath,openEdge,origin} from './windows-runtime.mjs';
import {scheduleEnabled} from './windows-task.mjs';

const read=()=>fetch(origin+'/central-api-runtime.json',{signal:AbortSignal.timeout(1500)})
  .then(res=>res.json()).catch(()=>null);
if(await scheduleEnabled()){
  let runtime=await read();
  if(!runtime){
    const entry=fileURLToPath(new URL('./serve.mjs',import.meta.url));
    const child=spawn(process.execPath,[entry],{detached:true,windowsHide:true,stdio:'ignore'});
    child.on('error',()=>{process.exitCode=1;});
    child.unref();
    for(let i=0;i<12&&!runtime;i++){
      await delay(500);
      runtime=await read();
    }
  }
  if(runtime?.edition==='Central-API' && runtime.schedule===true && !runtime.workerPresent)
    await openEdge(appPath+'coleta-api.html',{minimized:true});
}
