// Pixlane static server: zero dependencies, Node.js ESM.
// Serves the browser studio from public/. Image processing happens in the
// browser; this server never receives image data.
import { createServer as createHttpServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';

const gzipAsync = promisify(gzip);

export const VERSION = '1.0.0';

const ROOT = resolve(fileURLToPath(new URL('./public/', import.meta.url)));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8',
};

const COMPRESSIBLE = new Set([
  '.html', '.css', '.js', '.mjs', '.json', '.webmanifest',
  '.svg', '.txt', '.md', '.map', '.wasm',
]);

const SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    "connect-src 'self' blob:",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

function cacheControlFor(ext, pathname) {
  const base = pathname.split('/').pop() || '';
  if (ext === '.html' || base === 'sw.js' || base === 'service-worker.js' || ext === '.webmanifest') {
    return 'no-cache';
  }
  if (['.css', '.js', '.mjs', '.png', '.jpg', '.jpeg', '.webp', '.avif', '.svg', '.ico', '.woff', '.woff2'].includes(ext)) {
    return 'public, max-age=31536000, immutable';
  }
  return 'public, max-age=3600';
}

function send(res, status, headers, body) {
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
  res.end(body);
}

function sendJson(res, status, payload) {
  send(res, status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  }, JSON.stringify(payload));
}

/**
 * Create the Pixlane HTTP server.
 * @param {{ root?: string }} [options] - Static root override (mainly for tests).
 * @returns {import('node:http').Server}
 */
export function createServer(options = {}) {
  const root = resolve(options.root || ROOT);

  return createHttpServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const pathname = decodeURIComponent(url.pathname);

      if (pathname === '/api/health') {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          return sendJson(res, 405, { ok: false, error: 'method not allowed' });
        }
        return sendJson(res, 200, { ok: true, name: 'pixlane', version: VERSION });
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return sendJson(res, 405, { ok: false, error: 'method not allowed' });
      }

      // Path traversal guard: the resolved path must stay inside root.
      const relative = normalize(pathname).replace(/^(\.\.[/\\])+/, '');
      let filePath = join(root, relative);
      if (filePath !== root && !filePath.startsWith(root + sep)) {
        return sendJson(res, 403, { ok: false, error: 'forbidden' });
      }

      let info = null;
      try {
        info = await stat(filePath);
        if (info.isDirectory()) {
          filePath = join(filePath, 'index.html');
          info = await stat(filePath);
        }
      } catch {
        info = null;
      }

      if (!info || !info.isFile()) {
        // SPA fallback: extensionless routes get index.html; missing files 404.
        if (!extname(pathname)) {
          filePath = join(root, 'index.html');
          try {
            info = await stat(filePath);
          } catch {
            return sendJson(res, 404, { ok: false, error: 'not found' });
          }
        } else {
          return sendJson(res, 404, { ok: false, error: 'not found' });
        }
      }

      const ext = extname(filePath).toLowerCase();
      const headers = {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': cacheControlFor(ext, pathname),
        'ETag': `"${info.size}-${Math.floor(info.mtimeMs)}"`,
        'Last-Modified': info.mtime.toUTCString(),
      };

      if (req.headers['if-none-match'] === headers.ETag) {
        res.writeHead(304, { ...SECURITY_HEADERS, ...headers });
        return res.end();
      }

      const acceptsGzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
      if (acceptsGzip && COMPRESSIBLE.has(ext) && info.size > 512) {
        const raw = await readFile(filePath);
        const body = await gzipAsync(raw);
        headers['Content-Encoding'] = 'gzip';
        headers['Content-Length'] = body.length;
        headers['Vary'] = 'Accept-Encoding';
        res.writeHead(200, { ...SECURITY_HEADERS, ...headers });
        return res.end(req.method === 'HEAD' ? undefined : body);
      }

      headers['Content-Length'] = info.size;
      res.writeHead(200, { ...SECURITY_HEADERS, ...headers });
      if (req.method === 'HEAD') return res.end();
      createReadStream(filePath).pipe(res);
    } catch (error) {
      if (!res.headersSent) {
        sendJson(res, 500, { ok: false, error: 'internal server error' });
      } else {
        res.end();
      }
      console.error('pixlane: request failed:', error.message);
    }
  });
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT || 4173);
  const host = process.env.HOST || '0.0.0.0';
  const server = createServer();
  server.listen(port, host, () => {
    console.log(`Pixlane ${VERSION} listening on http://${host}:${port}`);
  });
  const shutdown = (signal) => {
    console.log(`Pixlane: ${signal} received, shutting down.`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
