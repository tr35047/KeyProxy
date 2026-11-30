# 左右 Shift 浏览器扩展

对应 Windows 10 / 11 桌面端。安装浏览器扩展和 Windows 本机程序后，线上页面可分别接收左、右 Shift 的按下与松开状态。扩展通过 Native Messaging 连接本机程序，网页端无需监听本地端口。

## 安装

1. 完整解压 `shift-extension-windows.zip`，运行包内 `Windows\install.cmd`。窗口显示 `Installed.` 即注册成功，按任意键关闭。安装写入当前 Windows 用户，无需管理员权限。浏览器会在网页建立会话时启动本机程序。
2. 按浏览器加载扩展。

   | 浏览器 | 操作 |
   | --- | --- |
   | Chrome | 打开 `chrome://extensions`，开启开发者模式，点「加载已解压的扩展程序」，选择 `Chrome-Edge` 文件夹。 |
   | Edge | 打开 `edge://extensions`，开启开发人员模式，点「加载解压缩的扩展」，选择 `Chrome-Edge` 文件夹。 |
   | Firefox 142+ | 打开 `about:debugging#/runtime/this-firefox`，点「临时载入附加组件」，选择 `Firefox\manifest.json`。关闭浏览器后需重新加载。 |

3. 打开扩展工具栏菜单，点「测试」。点一下测试页，等待状态显示「已连接」。

卸载时先关闭测试页或移除浏览器扩展，再运行 `Windows\uninstall.cmd`。

## MyO2

打开 `https://myo2.cc/`，在扩展菜单点「授权」，再点「确认」并同意站点访问。扩展会自动刷新页面。已授权旧版的用户重载扩展后，刷新 MyO2 即可。

扩展在 MyO2 的前台页面和同源内嵌页面接管左右 Shift。Windows 本机程序连接后，扩展拦截浏览器发往网页的 Shift 按键事件，按 Raw Input 补发 `ShiftLeft` 和 `ShiftRight`。网页无需修改。失焦、撤销授权或本机程序断开时，扩展释放已按下的 Shift，浏览器恢复向网页发送原生按键事件。重新聚焦后，已按住的 Shift 需松开再按。

在 MyO2 的设置中打开8B 模式的「测试键位」。按住左 Shift，再按住右 Shift，先松左侧，确认右侧仍显示按下。然后交换顺序再测一次。也可以在键位设置中分别绑定两侧。

## 线上 HTML 接入

将安装包 `Chrome-Edge` 目录中的 `shift-native-page.js` 部署到站点。页面使用 HTTPS。本地开发也支持 `http://localhost` 和 `http://127.0.0.1`。

1. 打开接入页面，点扩展菜单的「授权」。在打开的标签页点「确认」，接受浏览器的站点访问权限请求后回到接入页。站点授权按 Origin 保存，协议、主机名和端口均参与匹配。
2. 页面调用 `connectShiftRawInput`。每次传回完整状态，可直接替换业务中的左右键状态。一个页面建立一个订阅即可。

```html
<p id="shift-status" role="status"></p>
<div>左 Shift <span id="shift-left">已松开</span></div>
<div>右 Shift <span id="shift-right">已松开</span></div>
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
  const disconnectShift = window.connectShiftRawInput(event => {
    const label = labels[event.type];
    if (status.textContent !== label) status.textContent = label;
    left.textContent = event.left ? '按下中' : '已松开';
    right.textContent = event.right ? '按下中' : '已松开';
  });
</script>
```

SPA 在卸载使用 Shift 的视图时调用 `disconnectShift()`。站点启用了禁止行内脚本的 CSP 时，把示例中的业务代码移到自己的 JS 文件。

页面失焦、隐藏、撤销站点授权或断开时，左右值归零。连接恢复时，已按住的 Shift 需松开后重新按下。两侧状态由同一订阅提供，接入页应移除原来处理 Shift 的 DOM 键盘监听，以免同时写入状态。网站通过同源页面消息收到左右 Shift 状态，不接收扫描码、设备 ID 或其它按键。

项目的 `shift-diagnostic-v4.html` 可直接用于线上验证。把 `<meta name="shift-input" content="browser">` 改为 `content="extension"`，并将 HTML、`shift-native-page.js`、`shift-diagnostic-page.js` 一起部署。安装包内的测试页已切换到扩展模式。

## 验收

1. 按住左 Shift，再按住右 Shift。松开左 Shift，确认右侧仍显示按下。
2. 按住右 Shift，再按住左 Shift。松开右 Shift，确认左侧仍显示按下。
3. 按住一侧并切换标签页或窗口，确认回到页面时状态归零。重新按键，确认恢复。
4. 在接入页打开扩展并点「撤销」。页面重新聚焦后应显示「未授权」。重新授权后再测一次。

## 重新打包与分发

在项目根目录执行以下命令。打包复用 Windows 自带的 .NET Framework C# 编译器，无需 npm 构建。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\package-extension.ps1
```

输出为 `dist\shift-extension-windows.zip`，解压后的目录 `dist\shift-extension-windows` 也可直接用于开发加载。

Chrome 和 Edge 的开发加载版共享固定 ID `nebokcikpkebaklhkdoimcopakdjanio`。上架获得新的 ID 时，在 Windows 安装步骤把商店 ID 加入 `install.ps1 -ChromiumExtensionId`，原生主机清单按 ID 放行。Firefox 使用 `shift-raw-input@bms-z.local`，正式分发前需获得 Mozilla 签名。安装包另提供 `shift-chrome-edge.zip` 和 `shift-firefox-unsigned.xpi` 作为商店提交产物。扩展商店审核和 Windows 程序签名需要发行方账号或证书。
