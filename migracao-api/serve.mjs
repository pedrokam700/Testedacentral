import {createHash,randomUUID,timingSafeEqual} from 'node:crypto';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile,rename,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve, join, sep, extname, dirname} from 'node:path';
import {parseFirebaseSetup,pilotRules} from './firebase-setup.mjs';
import {appPath,openEdge,origin,windowsDirectory} from './windows-runtime.mjs';
import {windowsNetwork} from './windows-network.mjs';
import {scheduleEnabled,setSchedule} from './windows-task.mjs';

const host = '127.0.0.1';
const port = 8876;
const root = fileURLToPath(new URL('./dist/', import.meta.url)).replace(/[\\/]$/, '');
const scriptFile=fileURLToPath(import.meta.url);
const directory=dirname(scriptFile);
const directoryId=createHash('sha256').update(directory.toLowerCase()).digest('hex');
const build=JSON.parse(await readFile(join(root,'api-build.json'),'utf8'));
const stopToken=randomUUID();
if(windowsDirectory)await mkdir(windowsDirectory,{recursive:true});
const settingsFile = windowsDirectory ? join(windowsDirectory,'firebase.local.json') :
  fileURLToPath(new URL('./firebase.local.json',import.meta.url));
const wantsSetup=process.argv.includes('--setup');
const types = {'.html':'text/html', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css',
  '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.webmanifest':'application/manifest+json'};
const json=(response,status,value)=>response.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(value));
let lastPulse=0;
const ownPost=request=>request.headers.origin===origin && request.headers['content-type']==='application/json';
const server=createServer(async (request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Security-Policy', "connect-src 'self' https:; object-src 'none'; base-uri 'self'");
  if (request.headers.host !== host + ':' + port) {
    response.writeHead(403).end(); return;
  }
  let pathname;
  try { pathname = decodeURIComponent(new URL(request.url, 'http://' + request.headers.host).pathname); }
  catch { response.writeHead(400).end(); return; }
  if(pathname==='/central-api-stop' && request.method==='POST'){
    const token=request.headers['x-central-stop'];
    if(!windowsDirectory||request.headers.origin||typeof token!=='string'||
       Buffer.byteLength(token)!==stopToken.length||!timingSafeEqual(Buffer.from(token),Buffer.from(stopToken)))
      return response.writeHead(403).end();
    response.on('finish',()=>{server.close();server.closeAllConnections();});
    return response.writeHead(204).end();
  }
  if(pathname==='/coleta/pulso' && request.method==='POST'){
    if(!ownPost(request))return response.writeHead(403).end();
    const enabled=await scheduleEnabled();
    if(enabled)lastPulse=Date.now();
    return json(response,200,{enabled});
  }
  if(pathname==='/configurar/rede' && request.method==='POST'){
    if(!ownPost(request))return response.writeHead(403).end();
    return json(response,200,await windowsNetwork());
  }
  if(pathname==='/configurar/agenda' && request.method==='POST'){
    if(!ownPost(request))return response.writeHead(403).end();
    const len=request.headers['content-length'];
    if(!len || Number(len)>32)return response.writeHead(400).end();
    try{
      const body=JSON.parse(await Array.fromAsync(request).then(chunks=>Buffer.concat(chunks).toString()));
      if(typeof body?.enabled!=='boolean')throw Error('Estado da agenda inválido.');
      return json(response,200,await setSchedule(body.enabled));
    }catch(error){return json(response,400,{error:error.message});}
  }
  if(pathname==='/configurar/firebase' && request.method==='POST'){
    if(!ownPost(request)){
      response.writeHead(403).end();return;
    }
    try{
      let body='';
      for await(const chunk of request){
        body+=chunk.toString();
        if(body.length>20000)throw Error('Configuração excede o tamanho permitido.');
      }
      const input=JSON.parse(body);
      if(input?.confirmed!=='on')throw Error('Confirme o uso de um projeto exclusivo para a Central API.');
      const guard=await readFile(join(root,appPath,'ames','api-migration','firebase-deny.mjs'),'utf8');
      const denied=/^export default "([a-f0-9]{64})";/.exec(guard)?.[1];
      if(!denied)throw Error('A lista de proteção desta instalação está inválida.');
      const config=parseFirebaseSetup(input,denied);
      const previous=await readFile(settingsFile,'utf8').then(JSON.parse).catch(()=>null);
      if(previous?.firebase?.projectId && previous.firebase.projectId!==config.firebase.projectId)
        throw Error('O perfil local já está vinculado ao Firebase informado na primeira configuração.');
      const rules=pilotRules(await readFile(join(root,'configurar','firebase-rules.txt'),'utf8'),config);
      const temp=settingsFile+'.'+randomUUID()+'.tmp';
      try{
        await writeFile(temp,JSON.stringify(config,null,2)+'\n',{mode:0o600,flag:'wx'});
        await rename(temp,settingsFile);
      }finally{await rm(temp,{force:true});}
      return json(response,200,{projectId:config.firebase.projectId,rules});
    }catch(error){return json(response,400,{error:error.message});}
  }
  if(request.method!=='GET'){response.writeHead(403).end();return;}
  if(pathname==='/central-api-runtime.json')return json(response,200,{edition:'Central-API',setup:true,
    revision:build.apiRevision,directoryId,pid:process.pid,extensionVersion:build.extensionVersion,
    scheduleAvailable:!!windowsDirectory,schedule:await scheduleEnabled(),workerPresent:Date.now()-lastPulse<110000});
  if (pathname === '/central-api-settings.json') {
    const settings=await readFile(settingsFile,'utf8').then(JSON.parse).catch(()=>null);
    return json(response,200,settings);
  }
  // The registered extension files and private release metadata are never
  // web assets. Keep the Windows path resolver behind this URL allowlist.
  const publicFile=['/','/index.html','/api-build.json'].includes(pathname);
  const publicDirectory=pathname.startsWith(appPath)||pathname.startsWith('/configurar/');
  if(!(publicFile||publicDirectory)||pathname.split('/').some(part=>part&&(!/^[\w.-]+$/.test(part)||part.endsWith('.'))))
    return response.writeHead(404).end();
  const filename = resolve(root, '.' + (pathname.endsWith('/') ? pathname + 'index.html' : pathname));
  const type = types[extname(filename)];
  if (!filename.startsWith(root + sep) || !type) {
    response.writeHead(404).end(); return;
  }
  try {
    const bytes = await readFile(filename);
    response.setHeader('Content-Type', type);
    response.end(bytes);
  } catch { response.writeHead(404).end(); }
});
server.on('error',async error=>{
  if(error.code==='EADDRINUSE' && (wantsSetup||process.argv.includes('--edge'))){
    const status=await fetch(origin+'/central-api-runtime.json',{signal:AbortSignal.timeout(1500)})
      .then(res=>res.json()).catch(()=>null);
    if(status?.edition==='Central-API' && status.revision===build.apiRevision && status.directoryId===directoryId){
      await openEdge(wantsSetup?'/configurar/':appPath);
      return;
    }
    console.error('Revisão solicitada: '+build.apiRevision.slice(0,7)+' · porta 8876 já ocupada.');
    if(status?.edition==='Central-API'){
      const active=await fetch(origin+'/api-build.json',{signal:AbortSignal.timeout(1500)}).then(res=>res.json()).catch(()=>null);
      console.error('Revisão em execução: '+(active?.apiRevision?.slice(0,7)||'indisponível')+'. Use 03_ATUALIZAR_CENTRAL_API.cmd.');
    }
  }
  console.error('Falha ao iniciar a Central API na porta 8876 · '+error.code);
  process.exitCode=1;
});
server.listen(port,host,async()=>{
  try{
    if(windowsDirectory){
      const extensionDirectory=await readFile(join(windowsDirectory,'extension-directory.json'),'utf8').then(JSON.parse).catch(()=>null);
      const owner={pid:process.pid,directory,revision:build.apiRevision,token:stopToken,extensionDirectory,
        serveHash:createHash('sha256').update(await readFile(scriptFile)).digest('hex')};
      const pending=join(windowsDirectory,'runtime-owner-'+stopToken+'.tmp');
      await writeFile(pending,JSON.stringify(owner),{mode:0o600,flag:'wx'});
      try{await rename(pending,join(windowsDirectory,'runtime-owner.json'));}
      finally{await rm(pending,{force:true});}
    }
    console.log('Central API '+build.apiRevision.slice(0,7)+' · '+origin+appPath);
    if(wantsSetup||process.argv.includes('--edge'))void openEdge(wantsSetup?'/configurar/':appPath);
  }catch(error){console.error('Identidade local indisponível. '+error.message);process.exitCode=1;server.close();}
});
