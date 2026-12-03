import {createHash} from 'node:crypto';

const production='central-de-controle-88962';
const fields=['apiKey','authDomain','projectId','appId','messagingSenderId','storageBucket'];
export function parseFirebaseSetup(source,deniedKey){
  const {webConfig,adminEmail,bootstrapUid}=source??{};
  if(typeof webConfig!=='string' || webConfig.length>16000)
    throw Error('Cole a configuração do aplicativo Web Firebase.');
  let contents;
  try{contents=JSON.parse(webConfig);}
  catch{
    contents=Object.fromEntries(fields.flatMap(key=>{
      const matches=[...webConfig.matchAll(new RegExp('\\b'+key+'\\s*:\\s*["\\x27]([^"\\x27]+)["\\x27]','g'))];
      if(matches.length>1)throw Error('Cole a configuração de um único aplicativo Web.');
      return matches.length?[[key,matches[0][1]]]:[];
    }));
  }
  if(!contents || typeof contents!=='object')throw Error('Configuração Web Firebase inválida.');
  const {projectId,apiKey,authDomain,appId,messagingSenderId,storageBucket}=contents;
  if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId||'') || projectId===production ||
      webConfig.includes(production) || authDomain!==projectId+'.firebaseapp.com' ||
      typeof apiKey!=='string' || !/^AIza[A-Za-z0-9_-]{25,70}$/.test(apiKey) ||
      createHash('sha256').update(apiKey).digest('hex')===deniedKey ||
      !/^\d{5,24}$/.test(messagingSenderId||'') ||
      typeof appId!=='string' || !appId.startsWith('1:'+messagingSenderId+':web:') ||
      !/^1:\d+:web:[a-f0-9]{8,64}$/i.test(appId) ||
      storageBucket && ![projectId+'.appspot.com',projectId+'.firebasestorage.app'].includes(storageBucket))
    throw Error('Use a configuração Web inteira de um projeto Firebase experimental separado.');
  const email=typeof adminEmail==='string'?adminEmail.trim().toLowerCase():'';
  if(!/^[a-z0-9.!#$%&*+=?^_{|}~-]{1,64}@[a-z0-9.-]{3,165}$/.test(email) ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(bootstrapUid||''))
    throw Error('Informe o e-mail e o UID da conta criada em Authentication no projeto de teste.');
  return {firebase:{apiKey,projectId,authDomain,appId,messagingSenderId,...(storageBucket?{storageBucket}:{})},
    adminEmail:email,bootstrapUid};
}

export function pilotRules(template,{adminEmail,bootstrapUid}){
  return template.replace('BOOTSTRAP_EMAIL',()=>JSON.stringify(adminEmail))
    .replace('BOOTSTRAP_UID',()=>JSON.stringify(bootstrapUid));
}
