const app = chrome.runtime.getURL('app/index.html');

chrome.action.onClicked.addListener(async tab => {
  const pages = await chrome.runtime.getContexts({contextTypes: ['TAB'], windowIds: [tab.windowId]});
  const existing = pages.find(page => page.documentUrl?.split('#')[0] === app);
  if (existing) await chrome.tabs.update(existing.tabId, {active: true});
  else await chrome.tabs.create({url: app, windowId: tab.windowId});
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.url?.split('#')[0] !== app || sender.frameId !== 0 || !sender.tab ||
      !['open-mes', 'query-mes'].includes(message?.type)) return;
  async function handle() {
    const {profile} = await chrome.storage.local.get('profile');
    if (!profile) throw Error('Conecte o catálogo em Conexão com o A-MES.');
    const home = profile.origin + '/asymes/home';
    const tabs = await chrome.tabs.query({url: profile.origin + '/asymes/*', windowId: sender.tab.windowId});
    const mes = tabs.filter(tab => new URL(tab.url).pathname === '/asymes/home')
      .sort((left, right) => (right.lastAccessed ?? 0) - (left.lastAccessed ?? 0))[0];
    if (message.type === 'open-mes') {
      if (mes) await chrome.tabs.update(mes.id, {active: true});
      else await chrome.tabs.create({url: home, windowId: sender.tab.windowId});
      return {ok: true};
    }
    if (!mes || mes.discarded) throw Error('Abra o A-MES nesta janela e entre com sua conta.');
    try {
      return await chrome.tabs.sendMessage(mes.id, message, {frameId: 0});
    } catch {
      throw Error('Recarregue a aba do A-MES uma vez para conectar a Central API.');
    }
  }
  handle().then(reply, error => reply({error: error.message}));
  return true;
});
