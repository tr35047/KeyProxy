(() => {
  const channel = 'bms-z:shift-raw-input:v1';
  const packaged = location.protocol === 'chrome-extension:' || location.protocol === 'moz-extension:';
  const api = packaged ? (globalThis.browser ?? globalThis.chrome) : undefined;

  window.connectShiftRawInput = function connectShiftRawInput(notify) {
    const origin = location.origin;
    const listeners = new AbortController();
    const options = { signal: listeners.signal };
    let available = Boolean(api);
    let suspended = false;
    let session = 0;
    let port;
    let timeout;
    let lastStatus;

    function focused() {
      return !suspended && !document.hidden && document.hasFocus();
    }

    function send(type, id) {
      window.postMessage({ channel, from: 'page', type, session: id }, origin);
    }

    function stop() {
      clearTimeout(timeout);
      if (port) {
        const current = port;
        port = undefined;
        current.disconnect();
      } else if (session && !packaged) {
        send('stop', session);
      }
      session = 0;
    }

    function status(type) {
      if (lastStatus === type) return;
      lastStatus = type;
      notify({ type, left: false, right: false, altLeft: false, altRight: false });
    }

    function receive(message) {
      if (!session || !focused()) return;
      if (message?.type === 'state' && typeof message.left === 'boolean' && typeof message.right === 'boolean') {
        clearTimeout(timeout);
        lastStatus = 'state';
        notify({
          type: 'state', left: message.left, right: message.right,
          altLeft: message.altLeft === true, altRight: message.altRight === true,
        });
        return;
      }
      if (['inactive', 'unauthorized', 'disconnected', 'host-unavailable'].includes(message?.type)) {
        stop();
        status(message.type);
      }
    }

    function sync() {
      if (!focused()) {
        stop();
        status('inactive');
        return;
      }
      if (session) return;
      if (!available) {
        status('waiting');
        send('probe', 0);
        return;
      }
      session = crypto.randomUUID();
      status('connecting');
      if (!session || !focused()) return;
      timeout = setTimeout(() => receive({ type: 'disconnected' }), 5000);
      if (!api) {
        send('start', session);
        return;
      }
      try {
        const connection = api.runtime.connect({ name: 'shift-raw-input-v1' });
        port = connection;
        connection.onMessage.addListener(message => { if (port === connection) receive(message); });
        connection.onDisconnect.addListener(() => {
          void api.runtime.lastError;
          if (port === connection) {
            port = undefined;
            receive({ type: 'disconnected' });
          }
        });
        connection.postMessage({ type: 'start' });
      } catch {
        receive({ type: 'disconnected' });
      }
    }

    if (!packaged) {
      window.addEventListener('message', event => {
        const message = event.data;
        if (event.source !== window || event.origin !== origin || message?.channel !== channel ||
            message.from !== 'extension') return;
        if (message.type === 'hello' && !available) {
          available = true;
          sync();
        }
        if (message.session === session) receive(message);
      }, options);
    }
    window.addEventListener('focus', sync, options);
    window.addEventListener('blur', sync, options);
    document.addEventListener('visibilitychange', sync, options);
    window.addEventListener('pagehide', () => { suspended = true; sync(); }, options);
    window.addEventListener('pageshow', () => { suspended = false; sync(); }, options);
    sync();
    return () => {
      listeners.abort();
      stop();
      status('disconnected');
    };
  };
})();
