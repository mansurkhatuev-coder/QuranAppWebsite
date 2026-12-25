(() => {
  'use strict';
  const query = new URLSearchParams(location.search);
  history.replaceState(null, '', location.pathname);
  const state = query.get('state');
  if (!/^[\w-]{43}$/.test(state || '')) return;
  const channel = new BroadcastChannel('metrika-' + state);
  channel.onmessage = event => {
    if (event.data === 'received') {
      channel.close();
      window.close();
    }
  };
  channel.postMessage({ state, code: query.get('code') });
})();
