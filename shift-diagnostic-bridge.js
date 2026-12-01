'use strict';

const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { createInterface } = require('node:readline');

const page = readFileSync(path.join(__dirname, 'shift-diagnostic-v4.html'), 'utf8').replace(
  '<meta name="shift-input" content="browser">',
  '<meta name="shift-input" content="windows">',
);
const pageScript = readFileSync(path.join(__dirname, 'shift-diagnostic-page.js'));
const nativePageScript = readFileSync(path.join(__dirname, 'shift-native-page.js'));
const sessionPath = `/${randomBytes(16).toString('hex')}/`;
const headers = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
};
const helper = spawn('powershell.exe', [
  '-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File',
  path.join(__dirname, 'shift-diagnostic-windows.ps1'), '-Bridge',
], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
let stream;
let nextId = 0;
let stopping = false;
// An OS-assigned port can be on the browser's restricted list, such as 6566.
let port = 43187;
const lastPort = 43196;

const server = http.createServer((request, response) => {
  const address = server.address();
  if (request.headers.host !== `127.0.0.1:${address.port}` || request.method !== 'GET' ||
      request.headers['sec-fetch-site'] === 'cross-site') {
    response.writeHead(403, headers).end();
    return;
  }

  if (request.url === sessionPath.slice(0, -1)) {
    response.writeHead(308, { ...headers, Location: sessionPath }).end();
    return;
  }

  if (request.url === sessionPath) {
    response.writeHead(200, { ...headers, 'Content-Type': 'text/html; charset=utf-8' }).end(page);
    return;
  }

  if (request.url === `${sessionPath}shift-diagnostic-page.js` || request.url === `${sessionPath}shift-native-page.js`) {
    const script = request.url.endsWith('shift-diagnostic-page.js') ? pageScript : nativePageScript;
    response.writeHead(200, { ...headers, 'Content-Type': 'text/javascript; charset=utf-8' }).end(script);
    return;
  }

  if (request.url !== `${sessionPath}events`) {
    response.writeHead(404, headers).end();
    return;
  }

  if (stream) stream.response.end();
  const id = ++nextId;
  stream = { id, response };
  response.writeHead(200, { ...headers, 'Content-Type': 'text/event-stream; charset=utf-8' });
  response.write('retry: 500\n\n');
  response.on('close', () => {
    if (stream?.id !== id) return;
    stream = undefined;
    sendCommand(0);
  });
  sendCommand(id);
});

function sendCommand(id) {
  if (!stopping && helper.stdin.writable) helper.stdin.write(`${id}\n`);
}

function stop(code, reason) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  if (reason) console.error(reason);
  clearTimeout(startupTimeout);
  clearInterval(heartbeat);
  stream?.response.end();
  if (server.listening) server.close();
  helper.stdin.end();
}

const lines = createInterface({ input: helper.stdout });
lines.on('line', line => {
  if (line === 'ready') {
    clearTimeout(startupTimeout);
    if (!stopping) server.listen(port, '127.0.0.1');
    return;
  }

  const [type, id, left, right, altLeft, altRight] = line.split(' ');
  if (stream?.id !== Number(id)) return;
  if (type === 'state') stream.response.write(`data: [${left},${right},${altLeft},${altRight}]\n\n`);
  if (type === 'unfocused') stream.response.end('event: unfocused\ndata: 0\n\n');
});

const startupTimeout = setTimeout(() => {
  stop(1, '原生输入启动超时');
  helper.kill();
}, 5000);
const heartbeat = setInterval(() => stream?.response.write(': keepalive\n\n'), 10000);
helper.stdin.on('error', error => stop(1, `原生输入连接失败 · ${error.message}`));
helper.on('error', error => stop(1, `原生输入启动失败 · ${error.message}`));
helper.on('close', code => stop(1, `原生输入已退出 · ${code}`));
server.once('listening', () => {
  console.log(`打开网页 http://127.0.0.1:${port}${sessionPath}`);
});
server.on('error', error => {
  if (stopping) return;
  if ((error.code === 'EADDRINUSE' || error.code === 'EACCES') && port < lastPort) {
    port += 1;
    server.listen(port, '127.0.0.1');
    return;
  }
  stop(1, `本地服务启动失败 · ${error.message}`);
});
process.on('SIGINT', () => stop(0));
