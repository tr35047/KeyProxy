const siteLabel = document.getElementById('site');
const statusLabel = document.getElementById('status');
const authorize = document.getElementById('authorize');
const revoke = document.getElementById('revoke');
const diagnostic = document.getElementById('diagnostic');
const confirm = document.getElementById('confirm');

function showSite(site) {
  siteLabel.textContent = site.origin;
  siteLabel.hidden = false;
}

function showConfirmation(parameters) {
  diagnostic.hidden = true;
  const site = shiftSite(parameters.get('site'));
  const targetId = Number(parameters.get('tab'));
  if (!site || !Number.isInteger(targetId) || targetId <= 0) {
    statusLabel.textContent = '当前页面不可授权';
    return;
  }
  showSite(site);
  confirm.hidden = false;
  confirm.addEventListener('click', async () => {
    confirm.disabled = true;
    try {
      if (!await extensionApi.permissions.request({ origins: [site.pattern] })) {
        statusLabel.textContent = '未授权';
        return;
      }
      const target = await extensionApi.tabs.get(targetId);
      if (target.incognito || shiftSite(target.url)?.origin !== site.origin) throw new Error('Page changed');
      const isMyo2 = site.origin === myo2Origin;
      if (isMyo2) await registerMyo2Shift();
      else await injectShiftContent(targetId);
      await extensionApi.storage.local.set({ [site.key]: site.pattern });
      const current = await extensionApi.tabs.getCurrent();
      await extensionApi.tabs.update(targetId, { active: true });
      if (isMyo2) await extensionApi.tabs.reload(targetId);
      await extensionApi.tabs.remove(current.id);
    } catch {
      statusLabel.textContent = '授权失败';
    } finally {
      confirm.disabled = false;
    }
  });
}

async function showPopup() {
  diagnostic.addEventListener('click', async () => {
    await extensionApi.tabs.create({ url: extensionApi.runtime.getURL('shift-diagnostic-v4.html') });
    window.close();
  });
  const [tab] = await extensionApi.tabs.query({ active: true, currentWindow: true });
  const site = !tab?.incognito && shiftSite(tab?.url);
  if (!site) {
    statusLabel.textContent = '当前页面不可授权';
    return;
  }
  showSite(site);

  async function render() {
    const allowed = await shiftSiteAllowed(site);
    statusLabel.textContent = allowed ? '已授权' : '未授权';
    authorize.hidden = allowed;
    revoke.hidden = !allowed;
  }

  authorize.addEventListener('click', async () => {
    const query = new URLSearchParams({ tab: tab.id, site: site.origin });
    const url = extensionApi.runtime.getURL(`popup.html?${query}`);
    await extensionApi.tabs.create({ url });
    window.close();
  });

  revoke.addEventListener('click', async () => {
    revoke.disabled = true;
    try {
      await extensionApi.storage.local.remove(site.key);
      if (site.origin === myo2Origin) await unregisterMyo2Shift();
      const remaining = await extensionApi.storage.local.get(null);
      if (!Object.entries(remaining).some(([key, value]) => key.startsWith('site:') && value === site.pattern)) {
        await extensionApi.permissions.remove({ origins: [site.pattern] });
      }
      await render();
    } catch {
      statusLabel.textContent = '撤销失败';
    } finally {
      revoke.disabled = false;
    }
  });
  await render();
}

const parameters = new URLSearchParams(location.search);
if (parameters.has('tab')) showConfirmation(parameters);
else void showPopup().catch(() => { statusLabel.textContent = '读取失败'; });
