import {initializeApp} from '../../vendor/browser/firebase/10.8.0/firebase-app.js';
import {initializeAuth,browserLocalPersistence,onAuthStateChanged} from '../../vendor/browser/firebase/10.8.0/firebase-auth.js';
import {doc,getFirestore,getDocFromServer} from '../../vendor/browser/firebase/10.8.0/firebase-firestore.js';
import {createJobEngine} from './jobs.mjs';
import {openStorage} from './storage.mjs';
import {browserQuery} from './connector.mjs';

const status=document.querySelector('[role=status]');
const now=()=>Date.now();
const pulse=()=>fetch('/coleta/pulso',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
  .then(res=>res.json());
async function run(){
  let engine,db,stopAuth;
  let user,nextCheck=0,allowedUid='';
  try{
    const {firebaseConfig}=await import('./experimental-firebase.mjs');
    const app=initializeApp(firebaseConfig);
    const firestore=getFirestore(app);
    const auth=initializeAuth(app,{persistence:browserLocalPersistence});
    stopAuth=onAuthStateChanged(auth,newUser=>{
      if(user?.uid!==newUser?.uid){engine?.stop();db?.close();engine=null;db=null;allowedUid='';nextCheck=0;}
      user=newUser;
    });
    while((await pulse()).enabled){
      if(user && now()>=nextCheck){
        const expected=user.uid;
        nextCheck=now()+60000;
        try{
          const profile=await getDocFromServer(doc(firestore,'users',expected));
          allowedUid=profile.exists() && profile.data().disabled===false && user?.uid===expected &&
            profile.data().email===user.email?.toLowerCase() ? expected : '';
        }catch{allowedUid='';}
      }
      if(user && user.uid===allowedUid){
        if(!engine){
          try{
            const capability=await browserQuery('capabilities',{},{signal:AbortSignal.timeout(5000)});
            if(!capability.production)throw Error('Confira se a versão da Central inclui as definições revisadas da 3028.');
            await browserQuery('open-mes',{},{signal:AbortSignal.timeout(5000)});
            const opened=await openStorage(allowedUid);
            if(user?.uid!==opened.uid){opened.close();continue;}
            db=opened;
            engine=createJobEngine(db,browserQuery,{background:true,scheduledOnly:true});
            engine.start();
          }catch(error){status.textContent=error.message;}
        }
        if(engine){
          const monitor=await db.localGet('setting','monitor');
          status.textContent=!monitor?.enabled?'Ative o Monitoramento na Central API para coletar.':
            monitor.last_state==='action_required'?'Confira a sessão no MES. O coletor aumentou o intervalo de tentativa.':
            monitor.failure_streak?'Última coleta incompleta. Consulte o estado na Central API.':
            'Monitor agendado. Consulte os jobs na Central API.';
        }
      }else{
        engine?.stop();engine=null;db?.close();db=null;
        status.textContent='Entre na Central API com a conta autorizada para ativar a coleta.';
      }
      await new Promise(resolve=>setTimeout(resolve,24000));
    }
    status.textContent='Agendamento do posto desativado.';
  }catch(error){status.textContent=error.message;}
  finally{stopAuth?.();engine?.stop();db?.close();}
}
await navigator.locks.request('central-api-background',{ifAvailable:true},lock=>lock?run():undefined);
