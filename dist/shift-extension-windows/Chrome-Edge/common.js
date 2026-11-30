const extensionApi = globalThis.browser ?? globalThis.chrome;
const shiftHost = 'com.bms_z.shift_raw_input';
const shiftPort = 'shift-raw-input-v1';
const myo2Port = 'shift-myo2-v1';
const myo2Origin = 'https://myo2.cc';
const myo2ScriptId = 'shift-myo2';
const shiftChannel = 'bms-z:shift-raw-input:v1';

function shiftSite(address) {
  try {
    const url = new URL(address);
    const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) return null;
    return {
      origin: url.origin,
      pattern: `${url.protocol}//${url.hostname}/*`,
      key: `site:${url.origin}`,
    };
  } catch {
    return null;
  }
}

async function shiftSiteAllowed(site) {
  const saved = await extensionApi.storage.local.get(site.key);
  return saved[site.key] === site.pattern && extensionApi.permissions.contains({ origins: [site.pattern] });
}

async function registerMyo2Shift() {
  const scripting = extensionApi.scripting;
  const scripts = await scripting.getRegisteredContentScripts({ ids: [myo2ScriptId] });
  if (scripts.length > 0) return;
  await scripting.registerContentScripts([{
    id: myo2ScriptId,
    matches: [`${myo2Origin}/*`],
    js: ['myo2-shift.js'],
    allFrames: true,
    runAt: 'document_start',
  }]);
}

async function unregisterMyo2Shift() {
  const scripting = extensionApi.scripting;
  const scripts = await scripting.getRegisteredContentScripts({ ids: [myo2ScriptId] });
  if (scripts.length > 0) await scripting.unregisterContentScripts({ ids: [myo2ScriptId] });
}

function injectShiftContent(tabId) {
  return extensionApi.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
}
