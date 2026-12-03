const encoder=new TextEncoder();
const decoder=new TextDecoder();
const format='central-api-encrypted-backup-v1';
const iterations=310000;
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const fromHex=(value,size)=>{
  if(typeof value!=='string' || value.length!==size*2 || !/^[a-f0-9]+$/.test(value))throw Error('Backup inválido.');
  return Uint8Array.from(value.match(/../g),v=>parseInt(v,16));
};
async function key(password,salt){
  if(typeof password!=='string' || password.length<12)throw Error('Use uma frase secreta com pelo menos 12 caracteres.');
  const input=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations},input,
    {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
const base64=bytes=>{
  let text='';
  for(let start=0;start<bytes.length;start+=8192)text+=String.fromCharCode(...bytes.subarray(start,start+8192));
  return btoa(text);
};

export async function encryptBackup(data,password){
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const aes=await key(password,salt);
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(format)},
    aes,encoder.encode(JSON.stringify(data)));
  return {format,salt:hex(salt),iv:hex(iv),ciphertext:base64(new Uint8Array(cipher))};
}

export async function decryptBackup(data,password){
  if(data?.format!==format || typeof data.ciphertext!=='string' || data.ciphertext.length>240000000)
    throw Error('Formato ou tamanho de backup inválido.');
  const salt=fromHex(data.salt,16),iv=fromHex(data.iv,12);
  try {
    const aes=await key(password,salt);
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:encoder.encode(format)},
      aes,Uint8Array.from(atob(data.ciphertext),x=>x.charCodeAt(0)));
    return JSON.parse(decoder.decode(plain));
  } catch {throw Error('Frase secreta incorreta ou integridade do backup inválida.');}
}
