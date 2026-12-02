let queue = Promise.resolve();
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || message?.type !== 'query-mes' ||
      location.pathname !== '/asymes/home') return;
  const readProfile = async () => {
    const {profile} = await chrome.storage.local.get('profile');
    if (!profile || profile.origin !== location.origin) throw Error('Conexão não configurada para este MES.');
    return createMesClient({profile});
  };
  const job = queue.then(async () => (await readProfile()).query(message.operation, message.filters));
  queue = job.catch(() => {});
  job.then(rows => reply({rows}), error => reply({error: error instanceof TypeError
    ? 'Sem conexão com o A-MES. Confira a rede e a sessão na aba do MES.' : error.message}));
  return true;
});
