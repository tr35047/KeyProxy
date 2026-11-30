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
  const codes = ['ShiftLeft', 'ShiftRight'];
  const held = [false, false];
  let port;
  let takingOver = false;
  let readyTimeout;
  let retryTimeout;
  let suspended = false;

  function focused() {
    const tag = document.activeElement?.tagName;
    return !suspended && !document.hidden && document.hasFocus() && tag !== 'IFRAME' && tag !== 'FRAME';
  }

  function applyState(left, right) {
    for (const [side, down] of [left, right].entries()) {
      if (held[side] === down || (down && (!takingOver || !focused()))) continue;
      held[side] = down;
      const event = new KeyboardEvent(down ? 'keydown' : 'keyup', {
        key: 'Shift',
        code: codes[side],
        location: side + 1,
        shiftKey: left || right,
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
    const wasTakingOver = takingOver;
    takingOver = false;
    if (wasTakingOver) applyState(false, false);
    else if (!focused()) held.fill(false);
  }

  function filterShift(event) {
    if (!event.isTrusted) return;
    let side = codes.indexOf(event.code);
    if (side === -1 && event.key !== 'Shift' && event.code !== 'Shift' &&
        ![16, 160, 161].includes(event.keyCode)) return;
    if (takingOver) {
      // Keep the browser default action while hiding its duplicate Shift event from the page.
      event.stopImmediatePropagation();
    } else if (focused()) {
      if (side === -1 && (event.location === 1 || event.keyCode === 160)) side = 0;
      if (side === -1 && (event.location === 2 || event.keyCode === 161)) side = 1;
      if (side !== -1) held[side] = event.type === 'keydown';
    }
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
        applyState(message.left, message.right);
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

  window.addEventListener('keydown', filterShift, true);
  window.addEventListener('keyup', filterShift, true);
  window.addEventListener('focus', sync);
  window.addEventListener('blur', stop);
  document.addEventListener('focusin', sync);
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('pageshow', () => { suspended = false; sync(); });
  window.addEventListener('pagehide', () => { suspended = true; stop(); });
  sync();
})();
