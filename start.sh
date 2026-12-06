#!/bin/sh
set -eu
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo '请先安装 Node.js，再运行此脚本。' >&2
  exit 1
fi

exec node - "${PORT:-8080}" <<'JS'
const http = require('http');
const { readFile } = require('fs').promises;

const port = Number(process.argv[2]);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('PORT 必须是 1 到 65535 之间的整数。');
  process.exit(1);
}

const server = http.createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  let route;
  try {
    route = decodeURIComponent(req.url.split('?')[0]);
  } catch {
    res.writeHead(400).end();
    return;
  }
  const isPage = route === '/' || route === '/index.html';
  if (!isPage && !/^\/data\/(?:[\p{L}\p{N}_ -]+\/)*[\w-]+\.json$/u.test(route)) {
    res.writeHead(404).end();
    return;
  }

  try {
    const body = await readFile(isPage ? 'index.html' : route.slice(1));
    res.writeHead(200, {
      'Content-Type': (isPage ? 'text/html' : 'application/json') + '; charset=utf-8',
      'Content-Length': body.length,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch (err) {
    res.writeHead(err.code === 'ENOENT' ? 404 : 500).end();
  }
});

server.on('error', err => {
  console.error('启动失败：' + (err.code === 'EADDRINUSE'
    ? '端口 ' + port + ' 已被占用，可用 PORT 指定其他端口。'
    : err.message));
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
  console.log('阅读地址：http://127.0.0.1:' + port + '/ （按 Ctrl+C 停止）');
});
JS
