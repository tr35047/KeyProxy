const codes = ['ShiftLeft', 'ShiftRight', 'AltLeft', 'AltRight'];
const cards = new Map(codes.map(code => {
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

function handleKey(event) {
  let code = cards.has(event.code) ? event.code : null;
  const altGraph = event.key === 'AltGraph';
  const family = code ? (code.startsWith('Shift') ? 'Shift' : 'Alt') : (altGraph ? 'Alt' : event.key);
  const isModifier = family === 'Shift' || family === 'Alt';
  if (isModifier && !code) {
    if (event.location === KeyboardEvent.DOM_KEY_LOCATION_LEFT) code = `${family}Left`;
    if (event.location === KeyboardEvent.DOM_KEY_LOCATION_RIGHT || altGraph) code = `${family}Right`;
  }
  const isDown = event.type === 'keydown';
  if (code && isDown) down.add(code);
  if (code && !isDown) down.delete(code);

  // An aggregate flag can clear stale keys, but it cannot identify the first release.
  const corrected = [];
  for (const [name, active] of [['Shift', event.shiftKey], ['Alt', event.altKey || event.getModifierState('AltGraph')]]) {
    if (active || (family === name && isDown)) continue;
    for (const side of ['Left', 'Right']) {
      const stale = `${name}${side}`;
      if (down.delete(stale)) corrected.push(stale);
    }
  }
  if (!isModifier && !corrected.length) return;
  renderKeys();

  let entry = `${event.type} · key=${event.key || '∅'} · code=${event.code || '∅'} · location=${event.location} · shiftKey=${event.shiftKey} · altKey=${event.altKey} · repeat=${event.repeat}`;
  if (isModifier && !code) entry += ' · 侧别未知';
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

function renderNativeKeys(pressedKeys) {
  for (const [index, code] of codes.entries()) {
    const pressed = pressedKeys[index];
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
    if (event.type === 'state') renderNativeKeys([event.left, event.right, event.altLeft, event.altRight]);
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
      const raw = JSON.parse(event.data);
      renderNativeKeys(codes.map((_, index) => raw[index] === 1));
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
