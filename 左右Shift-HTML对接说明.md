# HTML 接入左右 Shift / Alt

> 线上 HTML 接入请使用 [浏览器扩展安装与对接](./左右Shift-Native-Messaging安装与对接.md)。本文记录本地 HTTP 桥接方案。

适用于运行在 Windows 上的本地 HTML 页面。桥接服务通过 Windows Raw Input 区分左右 Shift 和左右 Alt，把四键状态推送给网页。多个键同时按住时，先松开的键会单独更新。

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

`render(states, status)` 接收四个键的布尔状态。需要连续控制时，在这里更新业务状态。将原来处理这四个键的逻辑移到 `render()`。

```html
<section aria-label="按键状态">
  <p id="shift-connection" role="status">连接中</p>
  <div>左 Shift <span id="shift-left">已松开</span></div>
  <div>右 Shift <span id="shift-right">已松开</span></div>
  <div>左 Alt <span id="alt-left">已松开</span></div>
  <div>右 Alt <span id="alt-right">已松开</span></div>
</section>

<script>
(() => {
  const connection = document.getElementById('shift-connection');
  const keys = ['shift-left', 'shift-right', 'alt-left', 'alt-right']
    .map(id => document.getElementById(id));
  const released = [false, false, false, false];
  let stream;

  function render(states, status) {
    keys.forEach((key, index) => {
      key.textContent = states[index] ? '按下中' : '已松开';
    });
    if (connection.textContent !== status) connection.textContent = status;
  }

  function stop(status) {
    stream?.close();
    stream = undefined;
    render(released, status);
  }

  function syncFocus() {
    if (document.hidden || !document.hasFocus()) {
      stop('页面未聚焦');
      return;
    }
    if (stream) return;

    render(released, '连接中');
    const source = new EventSource(new URL('./events', window.location.href));
    stream = source;

    source.onmessage = event => {
      if (stream !== source || document.hidden || !document.hasFocus()) return;
      const states = JSON.parse(event.data).map(value => value === 1);
      render(states, '已连接');
    };
    source.addEventListener('unfocused', () => {
      if (stream === source) render(released, '请点击页面');
    });
    source.onerror = () => {
      if (stream === source) render(released, '重连中');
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

每条 SSE `message` 的 `data` 是 JSON 数组 `[左 Shift, 右 Shift, 左 Alt, 右 Alt]`。`0` 表示松开，`1` 表示按下。旧接入页可以继续读取数组前两项。

| `event.data` | 左 Shift | 右 Shift | 左 Alt | 右 Alt |
| --- | --- | --- | --- | --- |
| `[0,0,0,0]` | 松开 | 松开 | 松开 | 松开 |
| `[0,0,1,1]` | 松开 | 松开 | 按下 | 按下 |
| `[0,0,0,1]` | 松开 | 松开 | 松开 | 按下 |
| `[1,0,0,1]` | 按下 | 松开 | 松开 | 按下 |

- 每次建立输入会话时，从 `[0,0,0,0]` 开始。焦点恢复前已经按住的键，需要松开后重新按下。
- `unfocused` 表示原生端检测到窗口失焦。收到该事件或连接出错时，将四键置为松开。页面失焦或隐藏时关闭连接，回到页面后重新连接。
- 单个桥接实例只保留一条活动事件流。测试时保留一个接入页，避免其它窗口抢占连接。

## 5. 验收

1. 同时按住左 Alt 和右 Alt。先松左侧，再交换顺序测试，确认每次只更新松开的键。
2. 对左右 Shift 重复上述测试，再交叉按住 Shift 和 Alt，确认四个键独立更新。
3. 按住任意一个键 后切换到其它窗口，确认网页清零。回到网页，松开后重新按键，确认恢复控制。
4. 在页面打开时停止桥接，确认按键状态清零。重启桥接后，使用终端打印的新网址。
