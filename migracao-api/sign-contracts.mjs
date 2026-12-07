import {readFile,writeFile} from 'node:fs/promises';
import {encode,fingerprint,validateContracts} from './bridge/contracts.mjs';

const [mode,keyPath,input,output,expectedFingerprint]=process.argv.slice(2);
if(mode==='init' && keyPath && !input){
  const key=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const privateKey=await crypto.subtle.exportKey('jwk',key.privateKey);
  const publicKey=encode(new Uint8Array(await crypto.subtle.exportKey('raw',key.publicKey)));
  await writeFile(keyPath,JSON.stringify({privateKey,publicKey}),{flag:'wx',mode:0o600});
  console.log(await fingerprint(publicKey));
}else if(mode==='sign' && keyPath && input && output){
  const data=JSON.parse(await readFile(input,'utf8'));
  validateContracts(data);
  const bytes=new TextEncoder().encode(JSON.stringify(data));
  if(bytes.length>23000)throw Error('Pacote de contrato demasiado grande.');
  const {privateKey,publicKey}=JSON.parse(await readFile(keyPath,'utf8'));
  if(expectedFingerprint!==undefined && await fingerprint(publicKey)!==expectedFingerprint)
    throw Error('A chave informada difere da chave aprovada para o posto.');
  const key=await crypto.subtle.importKey('jwk',privateKey,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
  const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,bytes);
  const publicBytes=Buffer.from(publicKey,'base64url');
  const verifier=await crypto.subtle.importKey('raw',publicBytes,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},verifier,signature,bytes))
    throw Error('As chaves pública e privada não formam o mesmo par.');
  await writeFile(output,JSON.stringify({key:publicKey,data:encode(bytes),signature:encode(new Uint8Array(signature))}),{flag:'wx'});
  console.log('Contrato assinado. Distribua somente o arquivo de saída.');
}else{
  console.error('Use init <chave-privada> ou sign <chave-privada> <contrato-revisado> <pacote-assinado> [impressão-digital-esperada].');
  process.exitCode=2;
}
