// Zero-dependency local dev server for Samuel's Seattle List
// Serves static files + proxies Google Places API (New) using your private .env key.
// Run: node server.js

const http = require('http');
const https = require('https');
const tls = require('tls');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;

// Minimal .env loader (no npm packages needed)
function loadEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (key && !(key in process.env)) process.env[key] = val;
  }
}
loadEnv();

const PORT = Number(process.env.PORT || 5173);
const MAPS_JS_KEY = (process.env.GOOGLE_MAPS_JS_KEY || process.env.GOOGLE_MAPS_API_KEY || '').trim();
const API_KEY = (process.env.GOOGLE_PLACES_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '').trim();
const PROXY_URL = (
  process.env.HTTPS_PROXY ||
  process.env.https_proxy ||
  process.env.HTTP_PROXY ||
  process.env.http_proxy ||
  ''
).trim();
const PLACES_TIMEOUT_MS = 8000;

function decodeChunkedBody(buf) {
  const parts = [];
  let offset = 0;
  while (offset < buf.length) {
    const lineEnd = buf.indexOf('\r\n', offset);
    if (lineEnd === -1) break;
    const sizeHex = buf.subarray(offset, lineEnd).toString('ascii').split(';')[0].trim();
    const size = parseInt(sizeHex, 16);
    if (!Number.isFinite(size) || size === 0) break;
    const start = lineEnd + 2;
    parts.push(buf.subarray(start, start + size));
    offset = start + size + 2;
  }
  return Buffer.concat(parts);
}

function googlePlacesRequest(targetUrl, { method = 'GET', headers = {}, body } = {}) {
  const reqHeaders = { ...headers };
  const bodyBuf = body != null ? Buffer.from(body, 'utf8') : null;
  if (bodyBuf && reqHeaders['Content-Length'] == null) {
    reqHeaders['Content-Length'] = bodyBuf.length;
  }

  if (!PROXY_URL) {
    return (async () => {
      const resp = await fetch(targetUrl, {
        method,
        headers: reqHeaders,
        body: bodyBuf || undefined,
        signal: AbortSignal.timeout(PLACES_TIMEOUT_MS)
      });
      const data = await resp.json().catch(() => ({}));
      return { ok: resp.ok, status: resp.status, data };
    })();
  }

  return new Promise((resolve, reject) => {
    const proxy = new URL(PROXY_URL);
    const target = new URL(targetUrl);
    const targetPort = Number(target.port || 443);
    let settled = false;
    let connectReq = null;
    let tlsSocket = null;

    const finish = (fn, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(val);
    };

    const timer = setTimeout(() => {
      const err = new Error('Places API request timed out');
      err.name = 'TimeoutError';
      if (tlsSocket) tlsSocket.destroy();
      if (connectReq) connectReq.destroy();
      finish(reject, err);
    }, PLACES_TIMEOUT_MS);

    const connectHeaders = { Host: `${target.hostname}:${targetPort}` };
    if (proxy.username || proxy.password) {
      const creds = `${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`;
      connectHeaders['Proxy-Authorization'] = `Basic ${Buffer.from(creds).toString('base64')}`;
    }

    const proxyTransport = proxy.protocol === 'https:' ? https : http;
    connectReq = proxyTransport.request({
      host: proxy.hostname,
      port: Number(proxy.port || (proxy.protocol === 'https:' ? 443 : 80)),
      method: 'CONNECT',
      path: `${target.hostname}:${targetPort}`,
      headers: connectHeaders
    });

    connectReq.on('connect', (connectRes, socket, head) => {
      if (connectRes.statusCode !== 200) {
        socket.destroy();
        return finish(reject, new Error(`Proxy CONNECT failed (${connectRes.statusCode})`));
      }
      if (head && head.length) socket.unshift(head);

      const chunks = [];
      tlsSocket = tls.connect({
        socket,
        servername: target.hostname,
        ALPNProtocols: ['http/1.1']
      }, () => {
        const lines = [
          `${method} ${target.pathname}${target.search} HTTP/1.1`,
          `Host: ${target.hostname}`,
          'Accept: application/json',
          'Connection: close'
        ];
        for (const [k, v] of Object.entries(reqHeaders)) {
          if (k.toLowerCase() === 'host' || k.toLowerCase() === 'connection') continue;
          lines.push(`${k}: ${v}`);
        }
        tlsSocket.write(lines.join('\r\n') + '\r\n\r\n');
        if (bodyBuf) tlsSocket.write(bodyBuf);
      });

      tlsSocket.on('data', chunk => chunks.push(chunk));
      tlsSocket.on('error', err => finish(reject, err));
      tlsSocket.on('end', () => {
        const raw = Buffer.concat(chunks);
        const sep = raw.indexOf('\r\n\r\n');
        if (sep === -1) return finish(reject, new Error('Invalid HTTP response from Places API'));
        const headText = raw.subarray(0, sep).toString('ascii');
        const headLines = headText.split('\r\n');
        const statusMatch = (headLines[0] || '').match(/^HTTP\/\d\.\d\s+(\d{3})/);
        const status = statusMatch ? Number(statusMatch[1]) : 500;
        const isChunked = headLines.some(l => /^transfer-encoding:\s*chunked/i.test(l));
        const bodyRaw = raw.subarray(sep + 4);
        const decoded = isChunked ? decodeChunkedBody(bodyRaw) : bodyRaw;
        let data = {};
        try { data = JSON.parse(decoded.toString('utf8')); } catch { data = {}; }
        finish(resolve, { ok: status >= 200 && status < 300, status, data });
      });
    });

    connectReq.on('error', err => finish(reject, err));
    connectReq.end();
  });
}

// Short-lived in-memory cache (dev only — protects your 30/day free quota on refreshes)
// Not persisted to disk, cleared when server restarts.
const CACHE_TTL_MS = 30 * 60 * 1000;
const cache = new Map();
function getCached(k) {
  const hit = cache.get(k);
  if (!hit) return null;
  if (Date.now() > hit.exp) { cache.delete(k); return null; }
  return hit.data;
}
function setCached(k, data) {
  cache.set(k, { data, exp: Date.now() + CACHE_TTL_MS });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.ico': 'image/x-icon'
};

function sendJson(res, code, obj) {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(obj));
}

async function handleApiPlace(url, res) {
  if (!API_KEY) return sendJson(res, 503, { error: 'GOOGLE_MAPS_API_KEY not set in .env' });
  const id = (url.searchParams.get('id') || '').trim();
  if (!id || !/^[A-Za-z0-9_-]{8,}$/.test(id)) {
    return sendJson(res, 400, { error: 'Invalid or missing place id' });
  }

  const cacheKey = `place:${id}`;
  const cached = getCached(cacheKey);
  if (cached) return sendJson(res, 200, { ...cached, _cached: true });

  const fields = [
    'id',
    'displayName',
    'formattedAddress',
    'location',
    'priceLevel',
    'businessStatus',
    'currentOpeningHours.openNow',
    'currentOpeningHours.weekdayDescriptions',
    'nationalPhoneNumber',
    'websiteUri',
    'googleMapsUri'
  ].join(',');

  try {
    const { ok, status, data } = await googlePlacesRequest(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(id)}`,
      {
        headers: {
          'X-Goog-Api-Key': API_KEY,
          'X-Goog-FieldMask': fields
        }
      }
    );
    if (!ok) return sendJson(res, status, { error: data.error?.message || 'Places API error' });
    setCached(cacheKey, data);
    return sendJson(res, 200, data);
  } catch (err) {
    const code = err.name === 'TimeoutError' || err.name === 'AbortError' ? 504 : 500;
    return sendJson(res, code, { error: err.message });
  }
}

async function handleApiSearch(url, res) {
  if (!API_KEY) return sendJson(res, 503, { error: 'GOOGLE_MAPS_API_KEY not set in .env' });
  const q = (url.searchParams.get('q') || '').trim();
  if (!q) return sendJson(res, 400, { error: 'Missing q parameter' });

  const cacheKey = `search:${q.toLowerCase()}`;
  const cached = getCached(cacheKey);
  if (cached) return sendJson(res, 200, { ...cached, _cached: true });

  const fields = [
    'places.id',
    'places.displayName',
    'places.formattedAddress',
    'places.location',
    'places.priceLevel',
    'places.currentOpeningHours.openNow',
    'places.currentOpeningHours.weekdayDescriptions',
    'places.nationalPhoneNumber',
    'places.websiteUri',
    'places.googleMapsUri'
  ].join(',');

  try {
    const { ok, status, data } = await googlePlacesRequest(
      'https://places.googleapis.com/v1/places:searchText',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': API_KEY,
          'X-Goog-FieldMask': fields
        },
        body: JSON.stringify({
          textQuery: q,
          pageSize: 1,
          locationBias: {
            circle: {
              center: { latitude: 47.6101, longitude: -122.2015 },
              radius: 30000
            }
          }
        })
      }
    );
    if (!ok) return sendJson(res, status, { error: data.error?.message || 'Places Search error' });
    const first = data.places?.[0] || null;
    if (!first) return sendJson(res, 404, { error: 'No matching place found' });
    setCached(cacheKey, first);
    return sendJson(res, 200, first);
  } catch (err) {
    const code = err.name === 'TimeoutError' || err.name === 'AbortError' ? 504 : 500;
    return sendJson(res, code, { error: err.message });
  }
}

function serveStatic(url, res) {
  let reqPath = decodeURIComponent(url.pathname);
  if (reqPath === '/') reqPath = '/app.html';
  const filePath = path.resolve(ROOT, '.' + reqPath);

  // Prevent path traversal and never serve .env
  if (!filePath.startsWith(ROOT) || path.basename(filePath).startsWith('.env')) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);

  if (url.pathname === '/api/config') {
    return sendJson(res, 200, {
      hasKey: Boolean(MAPS_JS_KEY || API_KEY),
      mapsKey: MAPS_JS_KEY || null
    });
  }
  if (url.pathname === '/api/place') return handleApiPlace(url, res);
  if (url.pathname === '/api/search') return handleApiSearch(url, res);

  serveStatic(url, res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\nSamuel's Seattle List running at http://127.0.0.1:${PORT}/`);
  if (!API_KEY) {
    console.log('NOTE: GOOGLE_MAPS_API_KEY is empty in .env — running in static fallback mode.');
  } else {
    console.log('Google Maps & Places API (New) proxy: READY (30-min RAM cache enabled).');
    if (PROXY_URL) {
      console.log('Outbound proxy: enabled.');
    }
  }
});
