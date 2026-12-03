import http from 'http';
import fs from 'fs/promises';
import path from 'path';

const PORT = Number(process.env.PORT) || 3000;
const START_TIME = Date.now();
const OLLAMA_URL = process.env.OLLAMA_HOST || 'http://127.0.0.1:11434';

const metrics = {
  totalRequests: 0,
  healthChecks: 0,
  chatRequests: 0,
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
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function renderDashboardHtml(baseUrl) {
  return `<!DOCTYPE html>
<html lang="bg">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>MARAUDER-AKU | Autonomous AI Orchestrator &amp; Web Builder</title>
  <meta name="description" content="MARAUDER-AKU — автономна AI платформа за оркестрация, уеб разработка, строга верификация и инженерна памет от RED SOFTWARE TEAM." />
  <meta name="robots" content="index, follow" />
  <link rel="canonical" href="${baseUrl}/" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="MARAUDER-AKU | Autonomous AI Platform" />
  <meta property="og:description" content="Автономна система с Strict Verifier, Targeted Repair, Engineering Memory и мониторинг в реално време." />
  <meta property="og:url" content="${baseUrl}/" />
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "name": "MARAUDER-AKU",
    "applicationCategory": "DeveloperApplication",
    "operatingSystem": "Linux, Web",
    "description": "Автономна AI платформа за разработка, верификация и мониторинг."
  }
  </script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: #0b0e14;
      color: #e6edf3;
      line-height: 1.6;
      padding: 24px;
    }
    .wrap { max-width: 960px; margin: 0 auto; }
    header {
      border: 1px solid #263042;
      background: #121722;
      border-radius: 12px;
      padding: 24px;
      margin-bottom: 20px;
    }
    .badge {
      display: inline-block;
      background: #1f6feb22;
      color: #58a6ff;
      border: 1px solid #1f6feb66;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      margin-bottom: 10px;
    }
    h1 { font-size: 28px; color: #ff4d4d; margin-bottom: 8px; }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 16px;
      margin-bottom: 20px;
    }
    .card {
      background: #121722;
      border: 1px solid #263042;
      border-radius: 12px;
      padding: 18px;
    }
    .card h2 { font-size: 16px; color: #ff6b6b; margin-bottom: 8px; }
    .ok { color: #3fb950; font-weight: 700; }
    .warn { color: #d29922; font-weight: 700; }
    code {
      background: #0d1117;
      padding: 2px 6px;
      border-radius: 6px;
      color: #79c0ff;
    }
    footer { color: #8b949e; font-size: 13px; text-align: center; margin-top: 24px; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <span class="badge">LIVE CLOUD NODE • RENDER READY</span>
      <h1>MARAUDER-AKU</h1>
      <p>Автономна AI платформа за оркестрация, генерация на проекти, детерминистична верификация и мониторинг.</p>
    </header>

    <section class="grid">
      <article class="card">
        <h2>Статус на ядрото</h2>
        <p id="coreStatus">Зареждане...</p>
        <p style="margin-top:8px;">Health endpoint: <code>GET /health</code></p>
      </article>

      <article class="card">
        <h2>Архитектурни модули</h2>
        <p>Strict Verifier • Targeted Repair • Engineering Memory • BG Quality Guard</p>
      </article>

      <article class="card">
        <h2>LLM Runtime</h2>
        <p id="llmStatus">Проверка на Ollama / Cloud bridge...</p>
      </article>
    </section>

    <footer>
      MARAUDER-AKU • RED SOFTWARE TEAM • Monitoring &amp; SEO Ready
    </footer>
  </div>

  <script>
    fetch('/api/status')
      .then((r) => r.json())
      .then((data) => {
        document.getElementById('coreStatus').innerHTML =
          '<span class="ok">ONLINE</span> • Uptime: ' + data.uptimeSec + 's';
        document.getElementById('llmStatus').innerHTML = data.ollama.online
          ? '<span class="ok">Ollama Connected</span> (' + data.ollama.models.length + ' модела)'
          : '<span class="warn">Cloud Gateway Mode</span> (без локален Ollama демон)';
      })
      .catch(() => {
        document.getElementById('coreStatus').textContent = 'Грешка при връзка със статуса.';
      });
  </script>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  metrics.totalRequests += 1;
  const host = req.headers.host || `localhost:${PORT}`;
  const proto = req.headers['x-forwarded-proto'] || 'http';
  const baseUrl = `${proto}://${host}`;
  const urlObj = new URL(req.url || '/', baseUrl);
  const pathname = urlObj.pathname;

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

  if (pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(renderDashboardHtml(baseUrl));
    return;
  }

  sendJson(res, 404, { error: 'Not Found', path: pathname });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 MARAUDER-AKU web & monitoring server listening on port ${PORT}`);
});
