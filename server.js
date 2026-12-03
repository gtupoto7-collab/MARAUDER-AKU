import http from 'http';
import fs from 'fs/promises';
import path from 'path';

const PORT = Number(process.env.PORT) || 3000;
const START_TIME = Date.now();
const OLLAMA_URL = process.env.OLLAMA_HOST || 'http://127.0.0.1:11434';
const PUBLIC_DIR = path.join(process.cwd(), 'public');

const metrics = {
  totalRequests: 0,
  healthChecks: 0,
  lastCheckAt: null
};

async function checkOllamaStatus() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(`${OLLAMA_URL}/api/tags`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { online: false, models: [] };
    const data = await res.json();
    return {
      online: true,
      models: Array.isArray(data.models) ? data.models.map((m) => m.name) : []
    };
  } catch {
    clearTimeout(timer);
    return { online: false, models: [] };
  }
}

async function readMemorySummary() {
  const memDir = path.join(process.cwd(), 'memory');
  const readSafe = async (file, fallback) => {
    try {
      return JSON.parse(await fs.readFile(path.join(memDir, file), 'utf8'));
    } catch {
      return fallback;
    }
  };

  const [errors, repairs, models] = await Promise.all([
    readSafe('errors.json', []),
    readSafe('repairs.json', []),
    readSafe('model-performance.json', {})
  ]);

  return {
    trackedErrors: Array.isArray(errors) ? errors.length : 0,
    trackedRepairs: Array.isArray(repairs) ? repairs.length : 0,
    trackedModels: Object.keys(models || {}).length
  };
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload, null, 2));
}

const server = http.createServer(async (req, res) => {
  metrics.totalRequests += 1;
  const host = req.headers.host || `localhost:${PORT}`;
  const proto = req.headers['x-forwarded-proto'] || 'http';
  const baseUrl = `${proto}://${host}`;
  const pathname = new URL(req.url || '/', baseUrl).pathname;

  if (pathname === '/health') {
    metrics.healthChecks += 1;
    metrics.lastCheckAt = new Date().toISOString();
    return sendJson(res, 200, {
      status: 'ok',
      service: 'MARAUDER-AKU',
      uptimeSec: Math.floor((Date.now() - START_TIME) / 1000),
      timestamp: metrics.lastCheckAt
    });
  }

  if (pathname === '/api/status') {
    const [ollama, memory] = await Promise.all([
      checkOllamaStatus(),
      readMemorySummary()
    ]);
    return sendJson(res, 200, {
      service: 'MARAUDER-AKU',
      version: '1.0.0',
      uptimeSec: Math.floor((Date.now() - START_TIME) / 1000),
      memoryUsageMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      metrics,
      ollama,
      engineeringMemory: memory
    });
  }

  if (pathname === '/robots.txt') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`User-agent: *\nAllow: /\nSitemap: ${baseUrl}/sitemap.xml\n`);
    return;
  }

  if (pathname === '/sitemap.xml') {
    res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8' });
    res.end(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${baseUrl}/</loc>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>`);
    return;
  }

  if (pathname === '/' || pathname === '/index.html') {
    try {
      const html = await fs.readFile(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    } catch {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Missing public/index.html');
      return;
    }
  }

  sendJson(res, 404, { error: 'Not Found', path: pathname });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 MARAUDER-AKU server running on port ${PORT}`);
});
