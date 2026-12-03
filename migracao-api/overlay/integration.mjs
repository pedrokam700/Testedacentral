import {createAgentClient} from '../agent-client.mjs';
import {createAgentFetch} from './agent-fetch.mjs';
import {openStorage} from './storage.mjs';
import {registerProofStorage} from './proof.mjs';

export function createMesIntegration(store, _remote, {changed=()=>{}}={}) {
  let active;
  let storage;
  const connected = () => {
    if (!storage) throw Error('Sessão da Central API encerrada.');
    return storage;
  };
  registerProofStorage(store,connected);
  const client = createAgentClient(store, {
    fetcher:createAgentFetch(connected),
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
    storage?.then(db => db.close(),()=>{});
    storage = undefined;
  };
  return {
    sync, client,
    start(uid) {
      if (active === uid) return;
      stop();
      active = uid;
      storage = openStorage(uid);
      void client.connect().catch(()=>{});
    },
    async verify() {
      if (!active) return;
      if (store.agent().status === 'connected') await client.refresh();
      else await client.connect();
    },
    stop
  };
}
