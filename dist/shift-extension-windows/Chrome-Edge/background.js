const diagnosticUrl = extensionApi.runtime.getURL('shift-diagnostic-v4.html');

extensionApi.runtime.onInstalled.addListener(async () => {
  try {
    if (await shiftSiteAllowed(shiftSite(myo2Origin))) await registerMyo2Shift();
  } catch {
    // Authorization can change while the extension is being updated.
  }
});

extensionApi.tabs.onUpdated.addListener(async (tabId, changes, tab) => {
  if (changes.status !== 'complete') return;
  const site = shiftSite(tab.url);
  if (!site) return;
  try {
    if (await shiftSiteAllowed(site)) await injectShiftContent(tabId);
  } catch {
    // The tab can close or navigate between the permission check and injection.
  }
});

extensionApi.runtime.onConnect.addListener(port => {
  const isMyo2 = port.name === myo2Port;
  if (!isMyo2 && port.name !== shiftPort) return;
  const sender = port.sender;
  const isDiagnostic = !isMyo2 && sender?.url === diagnosticUrl;
  const site = shiftSite(sender?.url);
  if (sender?.id !== extensionApi.runtime.id || (!isMyo2 && sender.frameId !== 0) ||
      (isMyo2 && site?.origin !== myo2Origin) ||
      (!isDiagnostic && (!site || !sender.tab || sender.tab.incognito ||
        (sender.origin && sender.origin !== site.origin)))) {
    port.disconnect();
    return;
  }

  let open = true;
  let native;
  let starting = false;
  let lastState;

  function stopNative() {
    const current = native;
    native = undefined;
    lastState = undefined;
    current?.disconnect();
  }

  function close() {
    if (!open) return;
    open = false;
    stopNative();
    if (!isDiagnostic) {
      extensionApi.storage.onChanged.removeListener(onStorageChanged);
      extensionApi.permissions.onRemoved.removeListener(checkPermission);
    }
  }

  function send(message) {
    if (!open) return;
    try { port.postMessage(message); }
    catch { close(); }
  }

  async function checkPermission() {
    if (!open || await shiftSiteAllowed(site).catch(() => false) || !open) return;
    stopNative();
    send({ type: 'unauthorized' });
    close();
    port.disconnect();
  }

  function onStorageChanged(changes, area) {
    if (area === 'local' && Object.hasOwn(changes, site.key)) void checkPermission();
  }

  if (!isDiagnostic) {
    extensionApi.storage.onChanged.addListener(onStorageChanged);
    extensionApi.permissions.onRemoved.addListener(checkPermission);
  }
  port.onDisconnect.addListener(close);
  port.onMessage.addListener(async request => {
    if (!open || starting || native || request?.type !== 'start') return;
    starting = true;
    try {
      if (!isDiagnostic && !await shiftSiteAllowed(site)) {
        send({ type: 'unauthorized' });
        return;
      }
      if (!open) return;
      if (sender.tab) {
        const tab = await extensionApi.tabs.get(sender.tab.id);
        const window = await extensionApi.windows.get(tab.windowId);
        if (!open) return;
        if (!tab.active || !window.focused || (isMyo2 && shiftSite(tab.url)?.origin !== myo2Origin)) {
          send({ type: 'inactive' });
          return;
        }
      }
      const connection = extensionApi.runtime.connectNative(shiftHost);
      native = connection;
      connection.onMessage.addListener(message => {
        if (native !== connection) return;
        if (message?.type === 'inactive') {
          stopNative();
          send({ type: 'inactive' });
        }
        if (message?.type === 'state' && typeof message.left === 'boolean' && typeof message.right === 'boolean') {
          const { left, right, altLeft, altRight } = message;
          const hasAlt = typeof altLeft === 'boolean' && typeof altRight === 'boolean';
          const state = { type: 'state', left, right, ...(hasAlt ? { altLeft, altRight } : {}) };
          if (lastState?.left === left && lastState?.right === right &&
              lastState.altLeft === state.altLeft && lastState.altRight === state.altRight) return;
          lastState = state;
          send(lastState);
        }
      });
      connection.onDisconnect.addListener(() => {
        const error = extensionApi.runtime.lastError || connection.error;
        if (native !== connection) return;
        native = undefined;
        send({ type: lastState || !error ? 'disconnected' : 'host-unavailable' });
        lastState = undefined;
      });
    } catch {
      send({ type: 'host-unavailable' });
    } finally {
      starting = false;
    }
  });
});
