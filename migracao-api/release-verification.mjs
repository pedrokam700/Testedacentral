import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

const releases='https://raw.githubusercontent.com/pedrokam700/Testedacentral/refs/heads/api/migracao-integral/migracao-api/releases/windows/';

export async function requirePublishedManifest(directory,revision,request=fetch){
  if(!/^[a-f0-9]{40}$/.test(revision))throw Error('Revisão de distribuição inválida.');
  const response=await request(releases+revision+'.json',{redirect:'error',signal:AbortSignal.timeout(10000)})
    .catch(()=>null);
  if(!response?.ok)throw Error('A revisão privada ainda não está publicada no canal oficial da Central.');
  const released=await response.json();
  const manifest=createHash('sha256').update(await readFile(join(directory,'MANIFEST.json'))).digest('hex');
  if(released?.revision!==revision || released.manifestSha256!==manifest)
    throw Error('O pacote não corresponde ao manifesto publicado no canal oficial da Central.');
}
