import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createConnection,isIPv4} from 'node:net';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {promisify} from 'node:util';
import {windowsDirectory} from './windows-runtime.mjs';

const run=promisify(execFile);
const check=fileURLToPath(new URL('./network/ames-route.ps1',import.meta.url));
const states=new Set(['reachable','unreachable','not-configured','invalid-config','error']);
const targetDigest='ad5194a78b94187546a554c5a2a388dcdf7a332441e4f10565563725368e39a6';
const approvedTarget=value=>typeof value==='string'&&isIPv4(value)&&
  createHash('sha256').update(value,'ascii').digest('hex')===targetDigest;
const networkResult=(status,persistentRoute=false)=>({status,persistentRoute,interface:'unknown'});

export function readHostRoute(output,isTarget=approvedTarget){
  const routes=output.split(/\r?\n/).map(line=>line.trim().split(/\s+/))
    .filter(([destination,mask])=>mask==='255.255.255.255'&&isTarget(destination));
  const active=routes.filter(route=>route.length>=5&&/^\d+$/.test(route.at(-1)));
  const saved=routes.filter(route=>route.length===4&&isIPv4(route[2])&&/^\d+$/.test(route[3]));
  // The printed table omits the persistent route's interface index.
  const target=active[0]?.[0];
  const persistentRoute=active.length===1&&saved.length===1&&active[0][2]===saved[0][2];
  return {target,persistentRoute};
}

function canConnect(host){
  return new Promise(resolve=>{
    const socket=createConnection({host,port:80});
    const finish=reachable=>{socket.destroy();resolve(reachable);};
    socket.setTimeout(3500,()=>finish(false));
    socket.once('error',()=>finish(false));
    socket.once('connect',()=>finish(true));
  });
}

async function readWindowsRoute(){
  const configPath=join(windowsDirectory,'mes-rede.local.json');
  let config;
  try{config=await readFile(configPath,'utf8');}
  catch(error){if(error.code!=='ENOENT')throw error;}
  let configuredTarget;
  if(config!==undefined){
    let parsed;
    try{parsed=JSON.parse(config.replace(/^\uFEFF/,''));}
    catch{return networkResult('invalid-config');}
    if(!approvedTarget(parsed?.ip)||typeof parsed.wlanProfile!=='string'||!(/^[A-Za-z0-9 ._-]{1,64}$/).test(parsed.wlanProfile))
      return networkResult('invalid-config');
    configuredTarget=parsed.ip;
  }
  const {stdout}=await run('route.exe',['PRINT','-4'],{timeout:2000,windowsHide:true,maxBuffer:131072});
  const route=readHostRoute(stdout);
  const target=configuredTarget||route.target;
  if(!target)return networkResult('not-configured');
  const reachable=await canConnect(target);
  return networkResult(reachable?'reachable':'unreachable',route.persistentRoute);
}

let pending;
export function windowsNetwork(){
  if(!windowsDirectory)return Promise.resolve(networkResult('unsupported'));
  if(!pending){
    pending=run('powershell.exe',['-NoProfile','-NonInteractive','-File',check,'-AsJson'],
      {timeout:5500,windowsHide:true,maxBuffer:8192}).then(({stdout})=>{
      const result=JSON.parse(stdout);
      if(result.status==='error'||!states.has(result.status)||typeof result.persistentRoute!=='boolean'||!['wlan','ethernet','unknown'].includes(result.interface))throw Error('Estado de rede inválido.');
      return {status:result.status,persistentRoute:result.persistentRoute,interface:result.interface};
    }).catch(readWindowsRoute).catch(()=>networkResult('error')).finally(()=>{pending=undefined;});
  }
  return pending;
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const result=await windowsNetwork();
  const messages={
    reachable:'A-MES acessivel pelo Windows.',
    unreachable:'A-MES indisponivel nesta verificacao.',
    'not-configured':'O Windows nao expoe uma rota especifica para o A-MES.',
    'invalid-config':'A configuracao privada de rede requer revisao.'
  };
  console.log(messages[result.status]||'O Windows nao retornou o estado da rede.');
  if(result.persistentRoute)console.log('Rota de host ativa e persistente confirmada.');
  process.exitCode=result.status==='reachable'?0:2;
}
