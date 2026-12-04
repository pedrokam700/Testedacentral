import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

const run=promisify(execFile);
const check=fileURLToPath(new URL('./network/ames-route.ps1',import.meta.url));
const states=new Set(['reachable','unreachable','not-configured','invalid-config','error']);
let pending;
export function windowsNetwork(){
  if(process.platform!=='win32')return Promise.resolve({status:'unsupported',persistentRoute:false,interface:'unknown'});
  if(!pending){
    pending=run('powershell.exe',['-NoProfile','-NonInteractive','-File',check,'-AsJson'],
      {timeout:11000,windowsHide:true,maxBuffer:8192}).then(({stdout})=>{
      const result=JSON.parse(stdout);
      if(!states.has(result.status)||typeof result.persistentRoute!=='boolean'||!['wlan','ethernet','unknown'].includes(result.interface))throw Error('Estado de rede inválido.');
      return {status:result.status,persistentRoute:result.persistentRoute,interface:result.interface};
    }).catch(()=>({status:'error',persistentRoute:false,interface:'unknown'})).finally(()=>{pending=undefined;});
  }
  return pending;
}
