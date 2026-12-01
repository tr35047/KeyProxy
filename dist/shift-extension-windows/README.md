# 左右 Shift / Alt 浏览器扩展

对应 Windows 10 / 11 桌面端。安装浏览器扩展和 Windows 本机程序后，线上页面可分别接收左右 Shift 和左右 Alt 的按下与松开状态。扩展通过 Native Messaging 连接本机程序，网页端无需监听本地端口。

## 安装

1. 完整解压 `shift-extension-windows.zip`，运行包内 `Windows\install.cmd`。窗口显示 `Installed.` 即注册成功，按任意键关闭。安装写入当前 Windows 用户，无需管理员权限。浏览器会在网页建立会话时启动本机程序。
2. 按浏览器加载扩展。

   | 浏览器 | 操作 |
   | --- | --- |
   | Chrome | 打开 `chrome://extensions`，开启开发者模式，点「加载已解压的扩展程序」，选择 `Chrome-Edge` 文件夹。 |
   | Edge | 打开 `edge://extensions`，开启开发人员模式，点「加载解压缩的扩展」，选择 `Chrome-Edge` 文件夹。 |
   | Firefox 142+ | 打开 `about:debugging#/runtime/this-firefox`，点「临时载入附加组件」，选择 `Firefox\manifest.json`。关闭浏览器后需重新加载。 |

3. 打开扩展工具栏菜单，点「测试」。点一下测试页，等待状态显示「已连接」。

从旧版升级时，先关闭 MyO2 和扩展测试页，再运行新版包中的 `Windows\install.cmd`。用新包替换已加载的扩展目录后点「重新加载」。解压到新目录时，按上表加载新目录中的扩展。完成后重新打开 MyO2。

卸载时先关闭测试页或移除浏览器扩展，再运行 `Windows\uninstall.cmd`。

## MyO2

打开 `https://myo2.cc/`，在扩展菜单点「授权」，再点「确认」并同意站点访问。扩展会自动刷新页面。

扩展在 MyO2 的前台页面和同源内嵌页面接管四个键，按 Raw Input 补发相应的 `keydown` 和 `keyup`。站点可通过 `event.code` 区分 `ShiftLeft`、`ShiftRight`、`AltLeft` 和 `AltRight`。旧版 Windows 主机会接管 Shift，Alt 继续使用浏览器事件。失焦、撤销授权或本机程序断开时，扩展释放已接管的按键。重新聚焦后，已按住的键需松开再按。

在 MyO2 的键位设置中，将左 Alt、右 Alt 分别绑定到两条轨道。打开对应模式的「测试键位」，同时按住两侧，先松开一侧，确认另一侧仍显示按下，再交换顺序测试。

## 线上 HTML 接入

将安装包 `Chrome-Edge` 目录中的 `shift-native-page.js` 部署到站点。页面使用 HTTPS。本地开发也支持 `http://localhost` 和 `http://127.0.0.1`。

1. 打开接入页面，点扩展菜单的「授权」。在打开的标签页点「确认」，接受浏览器的站点访问权限请求后回到接入页。站点授权按 Origin 保存，协议、主机名和端口均参与匹配。
2. 页面调用 `connectShiftRawInput`。每次传回完整状态，可直接替换业务中的四键状态。一个页面建立一个订阅即可。`left`、`right` 对应左右 Shift，`altLeft`、`altRight` 对应左右 Alt。四个字段均为布尔值。旧版 Windows 主机的 Alt 字段在页面 API 中默认为 `false`。

```html
<p id="shift-status" role="status"></p>
<div>左 Shift <span id="shift-left">已松开</span></div>
<div>右 Shift <span id="shift-right">已松开</span></div>
<div>左 Alt <span id="alt-left">已松开</span></div>
<div>右 Alt <span id="alt-right">已松开</span></div>
<script src="./shift-native-page.js"></script>
<script>
  const labels = {
    waiting: '未接通',
    connecting: '连接中',
    state: '已连接',
    inactive: '页面未聚焦',
    unauthorized: '未授权',
    disconnected: '连接断开',
    'host-unavailable': '本机程序不可用',
  };
  const status = document.getElementById('shift-status');
  const left = document.getElementById('shift-left');
  const right = document.getElementById('shift-right');
  const altLeft = document.getElementById('alt-left');
  const altRight = document.getElementById('alt-right');
  const disconnectShift = window.connectShiftRawInput(event => {
    const label = labels[event.type];
    if (status.textContent !== label) status.textContent = label;
    left.textContent = event.left ? '按下中' : '已松开';
    right.textContent = event.right ? '按下中' : '已松开';
    altLeft.textContent = event.altLeft ? '按下中' : '已松开';
    altRight.textContent = event.altRight ? '按下中' : '已松开';
  });
</script>
```

SPA 在卸载订阅按键状态的视图时调用 `disconnectShift()`。站点启用了禁止行内脚本的 CSP 时，把示例中的业务代码移到自己的 JS 文件。

页面失焦、隐藏、撤销站点授权或断开时，四键状态归零。连接恢复后，已按住的键需松开再按。接入页应移除重复处理这四个键的 DOM 监听。网站通过同源页面消息接收四键状态。

项目的 `shift-diagnostic-v4.html` 可直接用于线上验证。把 `<meta name="shift-input" content="browser">` 改为 `content="extension"`，并将 HTML、`shift-native-page.js`、`shift-diagnostic-page.js` 一起部署。安装包内的测试页已切换到扩展模式。

## 验收

1. 对左右 Shift 和左右 Alt 各测一次。按住两侧，先松开左侧，确认右侧仍显示按下。
2. 交换松开顺序，再交叉按住 Shift 和 Alt，确认四个键独立更新。
3. 按住一侧并切换标签页或窗口，确认回到页面时状态归零。重新按键，确认恢复。
4. 在接入页打开扩展并点「撤销」。页面重新聚焦后应显示「未授权」。重新授权后再测一次。

## 重新打包与分发

在项目根目录执行以下命令。打包复用 Windows 自带的 .NET Framework C# 编译器，无需 npm 构建。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\package-extension.ps1
```

输出为 `dist\shift-extension-windows.zip`，解压后的目录 `dist\shift-extension-windows` 也可直接用于开发加载。

Chrome 和 Edge 的开发加载版共享固定 ID `nebokcikpkebaklhkdoimcopakdjanio`。上架获得新的 ID 时，在 Windows 安装步骤把商店 ID 加入 `install.ps1 -ChromiumExtensionId`，原生主机清单按 ID 放行。Firefox 使用 `shift-raw-input@bms-z.local`，正式分发前需获得 Mozilla 签名。安装包另提供 `shift-chrome-edge.zip` 和 `shift-firefox-unsigned.xpi` 作为商店提交产物。扩展商店审核和 Windows 程序签名需要发行方账号或证书。
