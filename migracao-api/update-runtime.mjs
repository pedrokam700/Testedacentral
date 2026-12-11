import {execFileSync,spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,rename,rm,writeFile} from 'node:fs/promises';
import {dirname,join,basename} from 'node:path';
import {createInterface} from 'node:readline/promises';
import {fileURLToPath} from 'node:url';
import {origin,windowsDirectory} from './windows-runtime.mjs';
import {scheduleEnabled,setSchedule} from './windows-task.mjs';
import {findEdgeExtension,refreshExtension,validatePackageExtension} from './windows-extension.mjs';
import {requirePublishedManifest} from './release-verification.mjs';

const currentDir=dirname(fileURLToPath(import.meta.url));
const legacy={
  '38c05f3110992fe59dc93bec0e2711102b79cbc4':'e46fa075679ce95458b84638823a4430f19cf7556c57731ea7267a5b05224541',
  'b7fc05e46c4d5a5c8ce9bdf17f889efa6bf6553a':'cfd804839f87aa2d953248e6c3edf76a12607355f87f519ae32d57793ade99c8',
  '0a939cc66485198e3137ed2f97bf69867b34b4cf':'da2c7b4cc2bc957e7d8cebac4dddeefe31ad184c2205ab57b90de04336b4e21c'
};
const runtimeDigest='1a86b01b32f129527aaf4226c334a8f75a0d318fd021c9f05112f3b8bac08c25';
const json=async file=>JSON.parse(await readFile(file,'utf8'));
const digest=async file=>createHash('sha256').update(await readFile(file)).digest('hex');
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const sameBuild=(a,b)=>!!a&&!!b&&a.apiRevision===b.apiRevision&&a.baseline===b.baseline&&
  a.edition==='API'&&b.edition==='API'&&a.mesPublication===false&&b.mesPublication===false;
const remote=path=>fetch(origin+path,{redirect:'error',signal:AbortSignal.timeout(1700)})
  .then(res=>res.ok?res.json():null).catch(()=>null);
const listenerScript=`
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$port=@(Get-NetTCPConnection -State Listen -LocalPort 8876 -ErrorAction SilentlyContinue)
if($port.Count -eq 0){'null';exit}
if($port.Count -ne 1 -or $port[0].LocalAddress -ne '127.0.0.1'){throw 'Ocupação de porta sem identidade exclusiva.'}
$idPort=[int]$port[0].OwningProcess
$proc=Get-CimInstance Win32_Process -Filter "ProcessId=$idPort"
if(!$proc -or !$proc.ExecutablePath){throw 'Identidade do processo indisponível.'}
$procSid=(Invoke-CimMethod -InputObject $proc -MethodName GetOwnerSid).Sid
$current=[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
if(!$procSid -or $procSid -ne $current){throw 'O processo pertence a outro usuário.'}
$owner=[ordered]@{pid=$idPort; executable=$proc.ExecutablePath; command=$proc.CommandLine; birth=$proc.CreationDate.ToUniversalTime().Ticks.ToString()}
if($env:CENTRAL_API_STOP_PID){
 if($owner.pid.ToString() -ne $env:CENTRAL_API_STOP_PID -or $owner.birth -ne $env:CENTRAL_API_STOP_BIRTH -or
    $owner.executable -ne $env:CENTRAL_API_STOP_EXE -or $owner.command -ne $env:CENTRAL_API_STOP_COMMAND){throw 'O serviço mudou antes do encerramento.'}
 $handle=[System.Diagnostics.Process]::GetProcessById($idPort)
 if([Math]::Abs($handle.StartTime.ToUniversalTime().Ticks - [long]$owner.birth) -gt 10000000 -or
    $handle.MainModule.FileName -ne $owner.executable){throw 'O processo foi substituído antes do encerramento.'}
 $handle.Kill()
 if(!$handle.WaitForExit(9000)){throw 'Encerramento sem confirmação.'}
}
$owner | ConvertTo-Json -Compress
`;
function windowsListener(stop){
  const extra=stop?{CENTRAL_API_STOP_PID:String(stop.pid),CENTRAL_API_STOP_BIRTH:stop.birth,
    CENTRAL_API_STOP_EXE:stop.executable,CENTRAL_API_STOP_COMMAND:stop.command}:{};
  try{
    const output=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',
      Buffer.from(listenerScript,'utf16le').toString('base64')],{
      env:{...process.env,CENTRAL_API_STOP_PID:'',...extra},encoding:'utf8',windowsHide:true,timeout:55000
    }).trim();
    return JSON.parse(output);
  }catch(error){
    if(error.code==='ETIMEDOUT')throw Error('O Windows excedeu o prazo para verificar a identidade do serviço local.',{cause:error});
    throw error;
  }
}

async function verifyInstallation(listener,shown,localOwner){
  if(!shown || !/^[a-f0-9]{40}$/.test(shown.apiRevision||'') || !sameBuild(shown,shown))
    throw Error('A porta 8876 está ocupada sem uma instalação Central API reconhecida.');
  const dir=dirname(dirname(listener.executable));
  if(!same(basename(listener.executable),'node.exe')||!same(basename(dirname(listener.executable)),'runtime'))
    throw Error('O executável da porta 8876 não pertence ao pacote portátil.');
  const args=[...String(listener.command||'').matchAll(/"([^"]*)"|([^\s"]+)/g)].map(m=>m[1]??m[2]);
  if(!(same(args[0],listener.executable)||same(args[0],join('runtime','node.exe')))||!(same(args[1],'serve.mjs')||same(args[1],join(dir,'serve.mjs')))||
      args.slice(2).some(arg=>!['--edge','--setup'].includes(arg)))
    throw Error('O processo não foi iniciado pela Central API.');
  const packaged=await json(join(dir,'dist','api-build.json'));
  const hash=await digest(join(dir,'serve.mjs'));
  const isLegacy=Object.hasOwn(legacy,shown.apiRevision)&&legacy[shown.apiRevision]===hash;
  const isModern=localOwner?.pid===listener.pid&&same(localOwner.directory,dir)&&localOwner.revision===shown.apiRevision
    && localOwner.serveHash===hash && /^[a-f0-9-]{36}$/.test(localOwner.token||'');
  if(!sameBuild(shown,packaged)||!(isLegacy||isModern)||await digest(listener.executable)!==runtimeDigest)
    throw Error('Revisão, diretório ou arquivos do serviço em execução não conferem.');
  return {dir,modern:isModern};
}

async function prepareConnector(extension,fallback,incoming){
  const directory=extension?.directory||fallback;
  if(!directory){
    console.log('Conector ainda não registrado no perfil dedicado. Abra o guia de instalação da Central API.');
    return;
  }
  const changed=await refreshExtension(directory,incoming);
  const file=join(windowsDirectory,'extension-directory.json');
  const pending=file+'.'+randomUUID()+'.tmp';
  await mkdir(windowsDirectory,{recursive:true});
  try{
    await writeFile(pending,JSON.stringify(directory),{mode:0o600,flag:'wx'});
    await rename(pending,file);
  }finally{await rm(pending,{force:true});}
  console.log(extension?'Pasta e ID registrados no Edge foram preservados.':'Arquivos do conector atualizados. O Edge ainda precisa confirmar a identidade.');
  if(changed)console.log('Se a Central solicitar, use Recarregar na extensão em edge://extensions e atualize as abas do MES e da Central.');
}
async function update(){
  if(!windowsDirectory)throw Error('Execute a atualização no Windows do posto.');
  const next=await json(join(currentDir,'dist','api-build.json'));
  const incoming=await validatePackageExtension(currentDir,next);
  if(incoming.entries.has('protocol-release.json'))await requirePublishedManifest(currentDir,next.apiRevision);
  const listener=windowsListener();
  const shown=await remote('/api-build.json');
  if(!listener){
    console.log('Porta 8876 disponível.');
    const extension=await findEdgeExtension(join(windowsDirectory,'EdgeProfile'));
    await prepareConnector(extension,null,incoming);
    if(await scheduleEnabled())await setSchedule(true);
  }
  if(listener){
    const owner=await json(join(windowsDirectory,'runtime-owner.json')).catch(()=>null);
    const previous=await verifyInstallation(listener,shown,owner);
    if(!same(previous.dir,currentDir)){
      console.log('Em execução: '+shown.apiRevision.slice(0,7)+' · '+previous.dir);
      console.log('Nova revisão: '+next.apiRevision.slice(0,7)+' · '+currentDir);
      const prompt=createInterface({input:process.stdin,output:process.stdout});
      const answer=await prompt.question('Após terminar a coleta atual, digite ATUALIZAR para confirmar: ');
      prompt.close();
      if(answer.trim().toUpperCase()!=='ATUALIZAR'){console.log('Atualização cancelada.');return;}
      const live=windowsListener();
      if(live?.pid!==listener.pid||live?.birth!==listener.birth||!same(live?.executable,listener.executable))
        throw Error('A porta 8876 mudou durante a atualização.');
      const extension=await findEdgeExtension(join(windowsDirectory,'EdgeProfile'));
      const fallback=previous.modern&&owner.extensionDirectory||join(previous.dir,'dist','conector-api');
      await prepareConnector(extension,fallback,incoming);
      if(previous.modern){
        const stopped=await fetch(origin+'/central-api-stop',{method:'POST',redirect:'error',
          headers:{'X-Central-Stop':owner.token},signal:AbortSignal.timeout(10000)});
        if(!stopped.ok)throw Error('O serviço anterior recusou o encerramento.');
        for(let attempt=0;attempt<20 && await remote('/central-api-runtime.json');attempt++)
          await new Promise(resolve=>setTimeout(resolve,250));
      }else windowsListener(listener);
      if(windowsListener())throw Error('A porta 8876 não foi liberada pelo serviço anterior.');
      if(await scheduleEnabled())await setSchedule(true);
    }else{
      if(!sameBuild(next,shown))throw Error('O diretório foi alterado enquanto a Central estava em execução.');
      const extension=await findEdgeExtension(join(windowsDirectory,'EdgeProfile'));
      await prepareConnector(extension,previous.modern?owner.extensionDirectory:null,incoming);
    }
  }
  console.log('Iniciando a revisão '+next.apiRevision.slice(0,7)+'.');
  const options=process.argv.includes('--service-only')?[]:['--edge'];
  const child=spawn(process.execPath,[join(currentDir,'serve.mjs'),...options],{cwd:currentDir,stdio:'inherit'});
  process.exitCode=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',code=>resolve(code??1));});
}

try{await update();}
catch(error){console.error('Atualização interrompida. '+error.message);process.exitCode=1;}
