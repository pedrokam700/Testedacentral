import {cp,mkdir,mkdtemp,readdir,readFile,realpath,rm,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {validatePackageExtension} from './windows-extension.mjs';

const here=dirname(fileURLToPath(import.meta.url));
const runtime=resolve(process.argv[2]);
const archive=resolve(process.argv[3]);
const contractUpdate=process.argv[4];
if(process.argv.length>5)throw Error('Informe, opcionalmente, um único arquivo privado de atualização de contrato.');
const output=join(here,'dist');
const build=JSON.parse(await readFile(join(output,'api-build.json')));
if(build.workingCopyModified)throw Error('Compile a partir de um commit limpo.');
const expectedRuntime='1a86b01b32f129527aaf4226c334a8f75a0d318fd021c9f05112f3b8bac08c25';
const binary=await readFile(join(runtime,'node.exe'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
if(sha(binary)!==expectedRuntime)throw Error('O Node Windows não corresponde ao SHA oficial.');
const stage=await mkdtemp(join(await realpath(tmpdir()),'central-api-win-'));
async function files(path=''){
  const list=[];
  for(const entry of await readdir(join(stage,path),{withFileTypes:true})){
    const name=(path?path+'/':'')+entry.name;
    if(entry.isDirectory())list.push(...await files(name));
    else if(entry.isFile())list.push(name);
    else throw Error('Entrada inesperada no pacote.');
  }
  return list.sort();
}
try {
  await cp(output,join(stage,'dist'),{recursive:true});
  if(contractUpdate){
    const data=await readFile(resolve(contractUpdate));
    if(data.length>72000)throw Error('A atualização privada do contrato excede o tamanho permitido.');
    const candidate=JSON.parse(data);
    if(!candidate?.bundle || !['key','data','signature'].every(key=>typeof candidate.bundle[key]==='string') ||
        Object.keys(candidate).some(key=>!['bundle','native3028','native3012'].includes(key)))
      throw Error('A atualização privada exige um contrato assinado.');
    await writeFile(join(stage,'dist','conector-api','contract-update.json'),data,{flag:'wx'});
  }
  for(const name of ['serve.mjs','firebase-setup.mjs','windows-runtime.mjs','windows-network.mjs','windows-extension.mjs','windows-task.mjs','scheduled.mjs','update-runtime.mjs',
    'README.md','HOMOLOGACAO.md','HANDOFF.md','CONTRATOS.md','EQUIVALENCIA.md','ADR-001.md','ADR-002.md'])
    await cp(join(here,name),join(stage,name));
  for(const entry of await readdir(join(here,'windows')))
    await cp(join(here,'windows',entry),join(stage,entry));
  await cp(join(here,'network'),join(stage,'network'),{recursive:true});
  await mkdir(join(stage,'runtime'));
  await cp(join(runtime,'LICENSE'),join(stage,'runtime','LICENSE-Node.txt'));
  await writeFile(join(stage,'runtime','node.exe'),binary);
  const names=await files();
  const manifest=[];
  for(const name of names){
    const bytes=await readFile(join(stage,name));
    if(/\.(?:m?js|html|json|css|ps1|cmd)$/i.test(name) &&
       /(?:172\.(?:1[6-9]|2\d|3[01])\.[\d.]+|AIzaSy[A-Za-z0-9_-]{10,})/.test(bytes.toString('utf8')))
      throw Error('Endereço interno ou chave encontrada no pacote: '+name);
    manifest.push({name,bytes:bytes.length,sha256:sha(bytes)});
  }
  await writeFile(join(stage,'MANIFEST.json'),JSON.stringify({build,runtime:'Node.js v24.23.0 win-x64',files:manifest},null,2));
  await validatePackageExtension(stage,build);
  await rm(archive,{force:true});
  if(process.platform==='win32'){
    const entries=(await readdir(stage)).sort();
    execFileSync('tar.exe',['-a','-cf',archive,...entries],{cwd:stage});
    execFileSync('tar.exe',['-tf',archive],{stdio:'ignore'});
  }else{
    execFileSync('zip',['-q','-r','-X',archive,'.'],{cwd:stage});
    execFileSync('unzip',['-tq',archive],{stdio:'inherit'});
  }
  console.log(JSON.stringify({archive,sha256:sha(await readFile(archive)),files:names.length+1}));
} finally {await rm(stage,{recursive:true,force:true});}
