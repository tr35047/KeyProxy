const cards = new Map(['ShiftLeft', 'ShiftRight'].map(code => {
  const card = document.getElementById(code);
  return [code, { card, state: card.querySelector('.state') }];
}));
const down = new Set();
const entries = [];
const log = document.getElementById('log');

function renderKeys() {
  for (const [code, { card, state }] of cards) {
    const pressed = down.has(code);
    card.classList.toggle('on', pressed);
    state.textContent = pressed ? '按下中' : '已松开';
  }
}

function addEntry(text) {
  entries.unshift(`${new Date().toLocaleTimeString('zh-CN', { hour12: false })} ${text}`);
  if (entries.length > 150) entries.pop();
  log.textContent = entries.join('\n');
}

function shiftCode(event) {
  if (cards.has(event.code)) return event.code;
  if (event.key !== 'Shift') return null;
  if (event.location === KeyboardEvent.DOM_KEY_LOCATION_LEFT) return 'ShiftLeft';
  if (event.location === KeyboardEvent.DOM_KEY_LOCATION_RIGHT) return 'ShiftRight';
  return null;
}

function handleKey(event) {
  const code = shiftCode(event);
  const isShift = code !== null || event.key === 'Shift';
  const isDown = event.type === 'keydown';
  if (code && isDown) down.add(code);
  if (code && !isDown) down.delete(code);

  // The aggregate flag can clear stale keys, but it cannot identify the first release.
  const corrected = !event.shiftKey && !(isShift && isDown) ? [...down] : [];
  if (corrected.length) down.clear();
  if (!isShift && !corrected.length) return;
  renderKeys();

  let entry = `${event.type} · key=${event.key || '∅'} · code=${event.code || '∅'} · location=${event.location} · shiftKey=${event.shiftKey} · repeat=${event.repeat}`;
  if (isShift && !code) entry += ' · 侧别未知';
  if (code && code !== event.code) entry += ` · 识别为 ${code}`;
  if (corrected.length) entry += ` · 补记松开 ${corrected.join(', ')}`;
  addEntry(entry);
}

function reset(reason) {
  if (!down.size) return;
  down.clear();
  renderKeys();
  if (reason) addEntry(reason);
}

function renderNativeKeys(left, right) {
  for (const [code, pressed] of [['ShiftLeft', left], ['ShiftRight', right]]) {
    if (down.has(code) === pressed) continue;
    if (pressed) down.add(code);
    else down.delete(code);
    addEntry(`${code} · ${pressed ? '按下' : '松开'}`);
  }
  renderKeys();
}

function useExtensionInput() {
  const status = document.getElementById('input-status');
  const labels = {
    waiting: '未接通',
    connecting: '连接中',
    inactive: '页面未聚焦',
    state: '已连接',
    unauthorized: '未授权',
    disconnected: '连接断开',
    'host-unavailable': '本机程序不可用',
  };
  document.getElementById('log-title').textContent = '原始输入';
  status.hidden = false;
  window.connectShiftRawInput(event => {
    const label = labels[event.type];
    if (status.textContent !== label) status.textContent = label;
    if (event.type === 'state') renderNativeKeys(event.left, event.right);
    else {
      down.clear();
      renderKeys();
    }
  });
}

function useWindowsInput() {
  const status = document.getElementById('input-status');
  document.getElementById('log-title').textContent = '原始输入';
  status.hidden = false;
  let stream;

  function syncFocus() {
    if (document.hidden || !document.hasFocus()) {
      stream?.close();
      stream = undefined;
      reset();
      status.textContent = '页面未聚焦';
      return;
    }
    if (stream) return;

    status.textContent = '连接中';
    const source = new EventSource('./events');
    stream = source;
    source.onmessage = event => {
      if (stream !== source || document.hidden || !document.hasFocus()) return;
      status.textContent = '已连接';
      const [left, right] = JSON.parse(event.data);
      renderNativeKeys(left === 1, right === 1);
    };
    source.onerror = () => {
      if (stream !== source) return;
      reset();
      status.textContent = '重连中';
    };
    source.addEventListener('unfocused', () => {
      if (stream !== source) return;
      reset();
      status.textContent = '页面未聚焦';
    });
  }

  window.addEventListener('focus', syncFocus);
  window.addEventListener('blur', syncFocus);
  document.addEventListener('visibilitychange', syncFocus);
  window.addEventListener('pagehide', () => {
    stream?.close();
    stream = undefined;
    reset();
  });
  window.addEventListener('pageshow', syncFocus);
  syncFocus();
}

const input = document.querySelector('meta[name="shift-input"]').content;
if (input === 'extension') {
  useExtensionInput();
} else if (input === 'windows') {
  useWindowsInput();
} else {
  window.addEventListener('keydown', handleKey, true);
  window.addEventListener('keyup', handleKey, true);
  window.addEventListener('blur', () => reset('窗口失焦'));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) reset('页面隐藏');
  });
}
document.getElementById('clear').addEventListener('click', () => {
  entries.length = 0;
  log.textContent = '等待按键';
});
