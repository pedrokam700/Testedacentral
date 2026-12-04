import {createAgentClient} from '../agent-client.mjs';
import {createAgentFetch} from './agent-fetch.mjs';
import {openStorage} from './storage.mjs';
import {setLocalTransport} from './local-client.mjs';
import {createJobEngine} from './jobs.mjs';
import {browserQuery} from './connector.mjs';
import {registerProofStorage} from './proof.mjs';

export function createMesIntegration(store, _remote, {changed=()=>{}, checkAccount}={}) {
  let active;
  let storage,jobs;
  const connected = () => {
    if (!storage) throw Error('Sessão da Central API encerrada.');
    return storage;
  };
  registerProofStorage(store,connected,async()=>{
    if(!active || !checkAccount)throw Error('Sessão indisponível.');
    const uid=active;
    await checkAccount(uid);
    if(uid!==active)throw Error('Sessão encerrada.');
  });
  const api=createAgentFetch(connected,{getJobs:()=>jobs});
  const client = createAgentClient(store, {
    fetcher:api,
    changed(kind) {
      if (!active) return;
      changed(kind);

    }
  });
  const sync = Object.freeze({
    retry:async()=>false,
    listHistory:async()=>[],
    openHistory:async()=>{throw Error('Publicação A-MES está suspensa nesta edição.');}
  });
  const stop = () => {
    active = null;
    client.clear();
    setLocalTransport(undefined);
    jobs?.stop();
    jobs=undefined;
    storage?.then(db => db.close(),()=>{});
    storage = undefined;
  };
  return {
    sync, client,
    start(uid) {
      if (active === uid) return;
      stop();
      active = uid;
      const pending=storage=openStorage(uid);
      void pending.then(db=>{
        if(storage!==pending)return;
        jobs=createJobEngine(db,browserQuery,{updated(){
          if(storage===pending && store.agent().status==='connected'){
            void client.refresh().catch(()=>{});
          }
        }});
        setLocalTransport(api);
        jobs.start();
        return client.connect();
      }).catch(()=>{});
    },
    async verify() {
      if (!active) return;
      if (store.agent().status === 'connected') await client.refresh();
      else await client.connect();
    },
    stop
  };
}
