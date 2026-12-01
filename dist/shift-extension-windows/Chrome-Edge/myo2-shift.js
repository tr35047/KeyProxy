(() => {
  const origin = 'https://myo2.cc';
  if (location.origin !== origin || globalThis.myo2ShiftInstalled) return;
  try {
    if (window.top.location.origin !== origin) return;
  } catch {
    return;
  }
  globalThis.myo2ShiftInstalled = true;

  const api = globalThis.browser ?? globalThis.chrome;
  const codes = ['ShiftLeft', 'ShiftRight', 'AltLeft', 'AltRight'];
  const held = [false, false, false, false];
  let port;
  let takingOver = false;
  let takingOverAlt = false;
  let readyTimeout;
  let retryTimeout;
  let suspended = false;

  function focused() {
    const tag = document.activeElement?.tagName;
    return !suspended && !document.hidden && document.hasFocus() && tag !== 'IFRAME' && tag !== 'FRAME';
  }

  function applyState(next, count) {
    const shiftKey = next[0] || next[1];
    const altKey = next[2] || next[3];
    for (let index = 0; index < count; index++) {
      const down = next[index];
      if (held[index] === down || (down && (!takingOver || !focused()))) continue;
      held[index] = down;
      const event = new KeyboardEvent(down ? 'keydown' : 'keyup', {
        key: index < 2 ? 'Shift' : 'Alt',
        code: codes[index],
        location: index % 2 + 1,
        shiftKey,
        altKey,
        bubbles: true,
        cancelable: true,
        composed: true,
      });
      const target = document.activeElement ?? document.body ?? document.documentElement ?? window;
      target.dispatchEvent(event);
    }
  }

  function stop() {
    clearTimeout(readyTimeout);
    clearTimeout(retryTimeout);
    const connection = port;
    port = undefined;
    connection?.disconnect();
    const count = takingOverAlt ? codes.length : takingOver ? 2 : 0;
    takingOver = takingOverAlt = false;
    if (count) applyState([false, false, count === 2 && held[2], count === 2 && held[3]], count);
    if (!focused()) held.fill(false);
  }

  function filterKey(event) {
    if (!event.isTrusted) return;
    let index = codes.indexOf(event.code);
    const legacy = event.keyCode;
    const key = index >= 0 ? (index < 2 ? 'Shift' : 'Alt') : event.key || event.code;
    const isAlt = key === 'Alt' || key === 'AltGraph' || [18, 164, 165].includes(legacy);
    if (index < 0 && !isAlt && key !== 'Shift' && event.code !== 'Shift' &&
        ![16, 160, 161].includes(legacy)) return;
    if (isAlt ? takingOverAlt : takingOver) {
      // A bare Alt can focus the browser menu and interrupt the native stream.
      if (isAlt) event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (!focused()) return;
    if (index < 0) {
      const right = event.location === 2 || legacy === 161 || legacy === 165 || key === 'AltGraph';
      const left = event.location === 1 || legacy === 160 || legacy === 164;
      if (!left && !right) return;
      index = (isAlt ? 2 : 0) + (right ? 1 : 0);
    }
    held[index] = event.type === 'keydown';
  }

  function connect(canRetry) {
    if (port || !focused()) return;
    clearTimeout(retryTimeout);
    try {
      const connection = api.runtime.connect({ name: 'shift-myo2-v1' });
      port = connection;
      function ended(retry) {
        if (port !== connection) return;
        stop();
        if (retry && canRetry && focused()) retryTimeout = setTimeout(() => connect(false), 250);
      }
      connection.onMessage.addListener(message => {
        if (port !== connection) return;
        if (message.type !== 'state') {
          ended(message.type === 'inactive' || message.type === 'disconnected');
          return;
        }
        if (!focused()) {
          stop();
          return;
        }
        clearTimeout(readyTimeout);
        takingOver = true;
        const hasAlt = typeof message.altLeft === 'boolean' && typeof message.altRight === 'boolean';
        const count = hasAlt || takingOverAlt ? codes.length : 2;
        if (hasAlt) takingOverAlt = true;
        applyState([
          message.left, message.right,
          hasAlt ? message.altLeft : !takingOverAlt && held[2],
          hasAlt ? message.altRight : !takingOverAlt && held[3],
        ], count);
        takingOverAlt = hasAlt;
      });
      connection.onDisconnect.addListener(() => {
        void api.runtime.lastError;
        ended(true);
      });
      readyTimeout = setTimeout(() => ended(true), 5000);
      connection.postMessage({ type: 'start' });
    } catch {
      stop();
    }
  }

  function sync() {
    if (focused()) connect(true);
    else stop();
  }

  window.addEventListener('keydown', filterKey, true);
  window.addEventListener('keyup', filterKey, true);
  window.addEventListener('focus', sync);
  window.addEventListener('blur', stop);
  document.addEventListener('focusin', sync);
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('pageshow', () => { suspended = false; sync(); });
  window.addEventListener('pagehide', () => { suspended = true; stop(); });
  sync();
})();
