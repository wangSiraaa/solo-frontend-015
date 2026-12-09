/**
 * 手语公开课静态服务器（零依赖）。
 *  - 默认只绑定 127.0.0.1：教室本机地址可访问，本机之外不可达
 *  - 支持 --root、--port、--base=/前缀、--log=访问日志.jsonl
 *  - 支持 Range（视频拖动/分段加载）与 HEAD
 *  - /downloads/*.zip 附带下载响应头；所有响应带 nosniff
 * 用法：node src/server/static-server.mjs --root site --port 8080 [--base /slc] [--log /path/access.jsonl]
 */
import http from 'node:http';
import { createReadStream, statSync, existsSync } from 'node:fs';
import { stat, open } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendFileSync } from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');

function parseArgs(argv) {
  const args = { root: 'site', port: process.env.PORT ? Number(process.env.PORT) : 8080, host: '127.0.0.1', base: process.env.BASE_PREFIX || '', log: '' };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--root=')) args.root = a.slice(7);
    else if (a === '--root') args.root = argv[++i];
    else if (a.startsWith('--port=')) args.port = Number(a.slice(7));
    else if (a === '--port') args.port = Number(argv[++i]);
    else if (a.startsWith('--host=')) args.host = a.slice(7);
    else if (a === '--host') args.host = argv[++i];
    else if (a.startsWith('--base=')) args.base = a.slice(6);
    else if (a === '--base') args.base = argv[++i];
    else if (a.startsWith('--log=')) args.log = a.slice(6);
    else if (a === '--log') args.log = argv[++i];
  }
  if (args.base && !args.base.startsWith('/')) args.base = '/' + args.base;
  if (args.base.endsWith('/') && args.base.length > 1) args.base = args.base.slice(0, -1);
  args.root = path.resolve(process.cwd(), args.root);
  return args;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.vtt': 'text/vtt; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.zip': 'application/zip',
  '.map': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

const args = parseArgs(process.argv);
if (!existsSync(args.root)) {
  console.error(`[server] root 不存在: ${args.root}`);
  process.exit(1);
}

function logLine(entry) {
  if (!args.log) return;
  try { appendFileSync(args.log, JSON.stringify({ ts: new Date().toISOString(), ...entry }) + '\n'); } catch { /* 日志失败不影响服务 */ }
}

function sendError(res, status, message, extraHeaders = {}) {
  const body = Buffer.from(`${status} ${message}\n`, 'utf8');
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': body.length, 'X-Content-Type-Options': 'nosniff', ...extraHeaders });
  if (res.method !== 'HEAD') res.end(body);
  else res.end();
}

/** 把 URL pathname 映射到 root 内的安全文件路径；返回 null 表示越界。 */
function resolveFile(pathname) {
  let rel = decodeURIComponent(pathname.split('?')[0]);
  if (args.base) {
    if (rel === args.base) return { redirect: args.base + '/' };
    if (rel.startsWith(args.base + '/')) rel = rel.slice(args.base.length);
    else return { outsidePrefix: true };
  }
  rel = rel.replace(/^\/+/, '');
  const target = path.normalize(path.join(args.root, rel));
  if (target !== args.root && !target.startsWith(args.root + path.sep)) return { traversal: true };
  return { rel, target };
}

const server = http.createServer(async (req, res) => {
  const started = Date.now();
  const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const mapped = resolveFile(reqUrl.pathname);

  const finishLog = (status, bytes, extra = {}) => {
    logLine({
      method: req.method,
      path: reqUrl.pathname,
      status,
      bytes,
      ms: Date.now() - started,
      ua: req.headers['user-agent'] || '',
      ...extra,
    });
  };

  if (mapped.redirect) {
    res.writeHead(301, { Location: mapped.redirect });
    res.end();
    finishLog(301, 0);
    return;
  }
  if (mapped.outsidePrefix) { sendError(res, 404, 'Not Found'); finishLog(404, 0); return; }
  if (mapped.traversal) { sendError(res, 403, 'Forbidden'); finishLog(403, 0); return; }

  let filePath = mapped.target;
  try {
    const st = await stat(filePath);
    if (st.isDirectory()) {
      // 目录优先 index.html
      const index = path.join(filePath, 'index.html');
      if (existsSync(index)) filePath = index;
      else { sendError(res, 404, 'Not Found'); finishLog(404, 0, { reason: 'directory-no-index' }); return; }
    }
  } catch {
    sendError(res, 404, 'Not Found');
    finishLog(404, 0, { reason: 'missing' });
    return;
  }

  let st;
  try { st = await stat(filePath); } catch { sendError(res, 404, 'Not Found'); finishLog(404, 0); return; }
  const ext = path.extname(filePath).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const baseHeaders = {
    'Content-Type': type,
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache',
  };
  if (ext === '.zip') {
    baseHeaders['Content-Disposition'] = `attachment; filename="${path.basename(filePath)}"`;
    baseHeaders['X-Package-File'] = path.basename(filePath);
  }
  // 排障/源码映射材料绝不应从公开服务器读出（即使误放进 root）
  if (ext === '.map' || /(^|\/)(src|internal|diagnostics|verify|tools)(\/|$)/.test(path.relative(args.root, filePath))) {
    sendError(res, 404, 'Not Found');
    finishLog(404, 0, { reason: 'forbidden-material' });
    return;
  }

  const range = req.headers.range;
  if (range && /^bytes=\d*-\d*$/.test(range)) {
    const m = range.match(/^bytes=(\d*)-(\d*)$/);
    let start = m[1] ? Number(m[1]) : 0;
    let end = m[2] ? Number(m[2]) : st.size - 1;
    if (m[1] === '' ) start = Math.max(0, st.size - Number(m[2])); // bytes=-N
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= st.size) {
      res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
      res.end();
      finishLog(416, 0);
      return;
    }
    end = Math.min(end, st.size - 1);
    const chunk = end - start + 1;
    res.writeHead(206, {
      ...baseHeaders,
      'Content-Range': `bytes ${start}-${end}/${st.size}`,
      'Content-Length': chunk,
    });
    if (req.method === 'HEAD') { res.end(); finishLog(206, chunk, { range }); return; }
    const stream = createReadStream(filePath, { start, end });
    stream.on('error', () => { try { res.destroy(); } catch { /* noop */ } });
    stream.pipe(res);
    res.on('close', () => finishLog(206, chunk, { range }));
    return;
  }

  res.writeHead(200, { ...baseHeaders, 'Content-Length': st.size });
  if (req.method === 'HEAD') { res.end(); finishLog(200, st.size); return; }
  const stream = createReadStream(filePath);
  stream.on('error', () => { try { res.destroy(); } catch { /* noop */ } });
  stream.pipe(res);
  res.on('close', () => finishLog(200, st.size));
});

server.listen(args.port, args.host, () => {
  console.log(`[server] static root=${args.root} base=${args.base || '/'} on http://${args.host}:${args.port}${args.base || ''} log=${args.log || 'none'}`);
  console.log(`READY http://${args.host}:${args.port}${args.base || '/'}`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => server.close(() => process.exit(0)));
}
