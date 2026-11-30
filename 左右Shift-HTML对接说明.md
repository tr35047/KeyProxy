# HTML 接入左右 Shift

> 线上 HTML 接入请使用 [浏览器扩展安装与对接](./左右Shift-Native-Messaging安装与对接.md)。本文记录本地 HTTP 桥接方案。

适用于运行在 Windows 上的本地 HTML 页面。桥接服务通过 Windows Raw Input 区分左右 Shift，把两侧的当前状态推送给网页。两个键同时按住时，先松开的那侧会单独更新。

## 1. 启动本地服务

将以下文件放在同一目录。启动需要 Node.js 和 Windows PowerShell，无需安装 npm 依赖。

| 文件 | 职责 |
| --- | --- |
| [`shift-diagnostic-bridge.js`](./shift-diagnostic-bridge.js) | 提供页面和 SSE 事件地址 |
| [`shift-diagnostic-windows.ps1`](./shift-diagnostic-windows.ps1) | 读取 Windows 原始键盘输入，由桥接服务启动 |
| [`shift-diagnostic-v4.html`](./shift-diagnostic-v4.html) | 演示页，可换成自己的 HTML |
| `shift-diagnostic-page.js`、`shift-native-page.js` | 演示页脚本 |

在该目录运行以下命令，再打开终端打印的完整网址。点击页面，等到显示「已连接」。调试期间保持终端运行，按 `Ctrl+C` 停止服务。

```powershell
node .\shift-diagnostic-bridge.js
```

每次启动都会生成新的会话路径。服务从 `43187` 起尝试端口，遇到占用会自动换下一个。始终使用本次启动打印的网址。

## 2. 换成自己的 HTML

1. 将业务页面（例如 `index.html`）放到这两个脚本所在的目录。
2. 在 `shift-diagnostic-bridge.js` 中，把读取演示页的 `const page = ...` 整段替换为下面这行。示例直接连接原始输入，无需演示页的 `<meta name="shift-input">`。

   ```js
   const page = readFileSync(path.join(__dirname, 'index.html'), 'utf8');
   ```

3. 将下一节示例放在业务页面的 `</body>` 前。已有界面时，使用自己的元素，并修改 `render()` 中的更新逻辑。
4. 重启桥接，再打开新网址。服务在启动时读取 HTML，修改页面后也要重启。

用桥接网址打开页面，`./events` 才会解析到当前会话的事件地址。当前服务仅绑定 `127.0.0.1`，提供入口 HTML、演示脚本和事件流。双击本地 HTML、用 Live Server 打开、从公网网页访问，都无法按本说明直接接入。若业务页使用外部 JS、CSS 或图片，需要为所需资源增加同源路由，并为这些资源配置相应的 CSP 指令。现有策略允许示例中的内联脚本。

## 3. 页面示例

`render(leftPressed, rightPressed, status)` 接收两个独立的布尔值。需要持续控制时，在这里更新业务状态。已有全局 `keydown` / `keyup` 处理时，将 Shift 的业务逻辑从这些处理器移到 `render()`，避免两套输入源同时写入状态。其它按键可沿用原逻辑。

```html
<section aria-label="Shift 状态">
  <p id="shift-connection" role="status">连接中</p>
  <div>左 Shift <span id="shift-left">已松开</span></div>
  <div>右 Shift <span id="shift-right">已松开</span></div>
</section>

<script>
(() => {
  const connection = document.getElementById('shift-connection');
  const left = document.getElementById('shift-left');
  const right = document.getElementById('shift-right');
  let stream;

  function render(leftPressed, rightPressed, status) {
    left.textContent = leftPressed ? '按下中' : '已松开';
    right.textContent = rightPressed ? '按下中' : '已松开';
    if (connection.textContent !== status) connection.textContent = status;
  }

  function stop(status) {
    stream?.close();
    stream = undefined;
    render(false, false, status);
  }

  function syncFocus() {
    if (document.hidden || !document.hasFocus()) {
      stop('页面未聚焦');
      return;
    }
    if (stream) return;

    render(false, false, '连接中');
    const source = new EventSource(new URL('./events', window.location.href));
    stream = source;

    source.onmessage = event => {
      if (stream !== source || document.hidden || !document.hasFocus()) return;
      const [leftState, rightState] = JSON.parse(event.data);
      render(leftState === 1, rightState === 1, '已连接');
    };
    source.addEventListener('unfocused', () => {
      if (stream === source) render(false, false, '请点击页面');
    });
    source.onerror = () => {
      if (stream === source) render(false, false, '重连中');
    };
  }

  window.addEventListener('focus', syncFocus);
  window.addEventListener('blur', syncFocus);
  document.addEventListener('visibilitychange', syncFocus);
  window.addEventListener('pagehide', () => stop('请点击页面'));
  window.addEventListener('pageshow', syncFocus);
  syncFocus();
})();
</script>
```

## 4. 事件格式

浏览器通过 `EventSource` 请求当前会话的 `./events`。每条 `message` 的 `data` 是 JSON 数组 `[左 Shift, 右 Shift]`，`0` 表示松开，`1` 表示按下。直接用这两个值更新状态即可。

| `event.data` | 左 Shift | 右 Shift |
| --- | --- | --- |
| `[0,0]` | 松开 | 松开 |
| `[1,0]` | 按下 | 松开 |
| `[0,1]` | 松开 | 按下 |
| `[1,1]` | 按下 | 按下 |

- 每次建立输入会话时，从 `[0,0]` 开始。焦点恢复前已经按住的键，需要松开后重新按下。
- `unfocused` 表示原生端检测到窗口失焦。收到该事件或连接出错时，将两侧置为松开。页面失焦或隐藏时关闭连接，回到页面后重新连接。
- 单个桥接实例只保留一条活动事件流。测试时保留一个接入页，避免其它窗口抢占连接。

## 5. 验收

1. 按住左 Shift，再按住右 Shift。松开左 Shift，确认左侧变为「已松开」，右侧保持「按下中」。
2. 先按住右 Shift，再按住左 Shift。松开右 Shift，确认只有右侧变为「已松开」。
3. 按住任意 Shift 后切换到其它窗口，确认网页清零。回到网页，松开后重新按键，确认恢复控制。
4. 在页面打开时停止桥接，确认按键状态清零。重启桥接后，使用终端打印的新网址。
