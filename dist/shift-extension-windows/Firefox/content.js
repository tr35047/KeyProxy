(() => {
  if (globalThis.shiftRawInputInstalled) return;
  globalThis.shiftRawInputInstalled = true;
  const api = globalThis.browser ?? globalThis.chrome;
  const channel = 'bms-z:shift-raw-input:v1';
  const origin = location.origin;
  let port;
  let session;

  function send(message) {
    window.postMessage({ channel, from: 'extension', ...message }, origin);
  }

  function stop() {
    const connection = port;
    port = undefined;
    connection?.disconnect();
  }

  window.addEventListener('message', event => {
    const message = event.data;
    if (event.source !== window || event.origin !== origin ||
        message?.channel !== channel || message.from !== 'page') return;
    if (message.type === 'probe') send({ type: 'hello' });
    if (message.type === 'stop' && message.session === session) stop();
    if (message.type !== 'start' || port || typeof message.session !== 'string' ||
        message.session.length !== 36 || document.hidden || !document.hasFocus()) return;

    session = message.session;
    try {
      const connection = api.runtime.connect({ name: 'shift-raw-input-v1' });
      port = connection;
      connection.onMessage.addListener(state => {
        if (port !== connection || document.hidden || !document.hasFocus()) return;
        send({ ...state, session });
        if (state.type !== 'state') stop();
      });
      connection.onDisconnect.addListener(() => {
        void api.runtime.lastError;
        if (port !== connection) return;
        port = undefined;
        send({ type: 'disconnected', session });
      });
      connection.postMessage({ type: 'start' });
    } catch {
      stop();
      send({ type: 'disconnected', session });
    }
  });
  window.addEventListener('blur', stop);
  window.addEventListener('pagehide', stop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  send({ type: 'hello' });
})();
