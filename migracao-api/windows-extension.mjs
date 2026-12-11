import {createHash,randomUUID} from 'node:crypto';
import {cp,readFile,readdir,realpath,rename,rm} from 'node:fs/promises';
import {basename,isAbsolute,join,relative,resolve,sep} from 'node:path';

const profileName=/^(?:Default|Profile [1-9][0-9]*)$/;
const extensionId=/^[a-p]{32}$/;
const extensionName='Central de Trabalho · Conector API experimental';
const supportedVersion=value=>typeof value==='string'&&/^0\.[2-9]\.(?:0|[1-9]\d{0,4})$/.test(value)&&
  Number(value.split('.')[2])<=65535;
const json=async file=>JSON.parse(await readFile(file,'utf8'));
const same=(left,right)=>left.toLowerCase()===right.toLowerCase();
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

export async function findEdgeExtension(userData){
  const profiles=await readdir(userData,{withFileTypes:true}).catch(error=>{
    if(error.code==='ENOENT')return [];
    throw error;
  });
  const candidates=new Map();
  for(const profile of profiles.filter(entry=>entry.isDirectory()&&profileName.test(entry.name))){
    const root=join(userData,profile.name);
    for(const file of ['Preferences','Secure Preferences']){
      const preferences=await json(join(root,file)).catch(error=>{
        if(error.code==='ENOENT')return null;
        throw Error('Não foi possível ler as preferências do Edge dedicado. Tente após fechar a janela da Central API.');
      });
      for(const [id,entry] of Object.entries(preferences?.extensions?.settings||{})){
        if(!extensionId.test(id)||entry?.location!==4 || typeof entry.path!=='string' ||
            !isAbsolute(entry.path))continue;
        const expected=entry.manifest?.name===extensionName;
        const directory=await realpath(entry.path).catch(()=>null);
        if(!directory || !same(directory,resolve(entry.path))){
          if(expected)throw Error('A pasta registrada para o conector do Edge está indisponível.');
          continue;
        }
        const manifest=await json(join(directory,'manifest.json')).catch(()=>null);
        if(manifest?.name!==extensionName && !expected)continue;
        if(manifest?.name!==extensionName || manifest.manifest_version!==3 || !supportedVersion(manifest.version))
          throw Error('A pasta registrada para o conector contém arquivos inesperados.');
        const key=JSON.stringify([profile.name,id,directory.toLowerCase()]);
        candidates.set(key,{id,directory,profile:profile.name,version:manifest.version});
      }
    }
  }
  if(candidates.size>1)
    throw Error('Há mais de uma instalação do conector no Edge dedicado. Confira a extensão usada na Central API.');
  return candidates.values().next().value||null;
}

export async function validatePackageExtension(packageDirectory,build){
  const manifest=await json(join(packageDirectory,'MANIFEST.json'));
  const directory=join(packageDirectory,'dist','conector-api');
  const connector=await json(join(directory,'manifest.json'));
  if(!/^[a-f0-9]{40}$/.test(build?.apiRevision||'') || build.workingCopyModified!==false ||
      build.edition!=='API' || build.mesPublication!==false ||
      manifest?.build?.apiRevision!==build.apiRevision || manifest.build.extensionVersion!==build.extensionVersion ||
      connector.version!==build.extensionVersion || connector.name!==extensionName || !supportedVersion(connector.version))
    throw Error('Identidade do pacote de atualização inválida.');
  const paths=new Set();
  for(const record of manifest.files){
    if(typeof record?.name!=='string'||!record.name.split('/').every(part=>/^[\w. -]+$/u.test(part)&&!['.','..'].includes(part))||
       paths.has(record.name.toLowerCase()) || !/^[a-f0-9]{64}$/.test(record.sha256||'') ||
       !Number.isSafeInteger(record.bytes)||record.bytes<0)
      throw Error('Manifesto contém uma entrada inválida.');
    paths.add(record.name.toLowerCase());
    const file=join(packageDirectory,...record.name.split('/'));
    if(!same(file,await realpath(file)))throw Error('O arquivo do pacote não está na pasta declarada.');
    const bytes=await readFile(file);
    if(bytes.length!==record.bytes || sha(bytes)!==record.sha256)throw Error('A integridade dos arquivos do pacote não confere.');
  }
  const entries=new Map(manifest.files.filter(file=>/^dist\/conector-api\/[\w.-]+$/.test(file.name))
    .map(file=>[basename(file.name),file]));
  const files=await readdir(directory,{withFileTypes:true});
  if(files.length!==entries.size || !['manifest.json','worker.mjs','mes-tab.js'].every(name=>entries.has(name)))
    throw Error('O pacote não contém todos os arquivos esperados da extensão.');
  for(const file of files)if(!file.isFile() || !entries.has(file.name))
    throw Error('Arquivo inesperado no conector do pacote.');
  return {directory,manifest:connector,entries};
}

export async function refreshExtension(directory,incoming){
  if(!same(directory,await realpath(directory)))throw Error('A pasta do conector precisa ser física.');
  const installed=await json(join(directory,'manifest.json'));
  if(installed.name!==incoming.manifest.name || installed.manifest_version!==3 ||
     !supportedVersion(installed.version) || installed.key!==incoming.manifest.key)
    throw Error('Identidade da extensão anterior incompatível.');
  if(installed.version.localeCompare(incoming.manifest.version,undefined,{numeric:true})>0)
    throw Error('O conector em uso é de uma versão mais recente.');
  if(same(directory,incoming.directory))return false;
  const nested=(base,child)=>{
    const difference=relative(base,child);
    return difference && difference!=='..' && !difference.startsWith('..'+sep) && !isAbsolute(difference);
  };
  if(nested(incoming.directory,directory)||nested(directory,incoming.directory))
    throw Error('Pasta de atualização sobreposta à pasta do conector.');
  let unchanged=true;
  for(const [name,expected] of incoming.entries){
    const bytes=await readFile(join(directory,name)).catch(()=>null);
    if(!bytes||bytes.length!==expected.bytes||sha(bytes)!==expected.sha256)unchanged=false;
  }
  if(unchanged&&(await readdir(directory)).length===incoming.entries.size)return false;
  const marker=randomUUID();
  const pending=directory+'.atualizacao-'+marker;
  const backup=directory+'.anterior-'+marker;
  await cp(incoming.directory,pending,{recursive:true,errorOnExist:true,force:false});
  try{
    await rename(directory,backup);
    try{await rename(pending,directory);}
    catch(error){await rename(backup,directory);throw error;}
  }finally{await rm(pending,{recursive:true,force:true});}
  return true;
}
