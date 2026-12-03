import http from 'http';
import fs from 'fs/promises';
import path from 'path';

const PORT = Number(process.env.PORT) || 3000;
const START_TIME = Date.now();
const OLLAMA_URL = process.env.OLLAMA_HOST || 'http://127.0.0.1:11434';
const CLOUD_AI_URL = process.env.CLOUD_AI_URL || 'https://api.groq.com/openai/v1/chat/completions';
const CLOUD_AI_KEY = process.env.CLOUD_AI_KEY || '';
const CLOUD_AI_MODEL = process.env.CLOUD_AI_MODEL || 'llama-3.3-70b-versatile';
const PUBLIC_DIR = path.join(process.cwd(), 'public');

const metrics = {
  totalRequests: 0,
  healthChecks: 0,
  chatRequests: 0,
  lastCheckAt: null
};

const MODE_PROMPTS = {
  general: 'Ti si MARAUDER-AKU AI — burz, direkten i praktichen AI asistent na RED SOFTWARE TEAM. Otgovarqsh qsno, tochno i na ezika na potrebitelq.',
  coding: 'Ti si MARAUDER-AKU Coding Engine — senior full-stack arhitekt (Node.js, Python, Bash, Linux, Web). Davash chist, rabotesht kod bez izlishni prikazki.',
  web: 'Ti si MARAUDER-AKU Web & SEO Builder — suzdavash moderni HTML/CSS/JS interfeisi, SEO strukturi i API arhitekturi.',
  security: 'Ti si MARAUDER-AKU Cyber Security Advisor — fokusirash se vurhu defanzivna sigurnost, hardening na survari, mreji, OWASP i analiz na logove.',
  agent: 'Ti si MARAUDER-AKU Autonomous Agent — razbivash zadachata na plan, arhitektura, izpulnenie, verifikaciq i sledvashti stupki.'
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

function readJsonBody(req, maxBytes = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

async function generateAiReply({ message, mode, history, attachment }) {
  const systemPrompt = MODE_PROMPTS[mode] || MODE_PROMPTS.general;
  const cleanHistory = Array.isArray(history) ? history.slice(-10) : [];
  const attachmentNote = attachment && attachment.name
    ? `\n[Prikachen fail/kadur: ${attachment.name} (${attachment.type || 'media'})]`
    : '';
  const userContent = `${message || ''}${attachmentNote}`.trim();

  const ollama = await checkOllamaStatus();
  if (ollama.online && ollama.models.length > 0) {
    const chosenModel = ollama.models.find((m) => m.includes('llama3.2')) || ollama.models[0];
    const messages = [
      { role: 'system', content: systemPrompt },
      ...cleanHistory.map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || '')
      })),
      { role: 'user', content: userContent }
    ];
    try {
      const res = await fetch(`${OLLAMA_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: chosenModel, messages, stream: false })
      });
      if (res.ok) {
        const data = await res.json();
        return {
          reply: data?.message?.content || 'Nqma otgovor ot modela.',
          engine: `Ollama (${chosenModel})`
        };
      }
    } catch {}
  }

  if (CLOUD_AI_KEY) {
    const userPayload = attachment && attachment.dataUrl && String(attachment.type || '').startsWith('image/')
      ? [
          { type: 'text', text: userContent || 'Analizirai tozi izobrajenie/kadur.' },
          { type: 'image_url', image_url: { url: attachment.dataUrl } }
        ]
      : userContent;

    const messages = [
      { role: 'system', content: systemPrompt },
      ...cleanHistory.map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || '')
      })),
      { role: 'user', content: userPayload }
    ];

    try {
      const res = await fetch(CLOUD_AI_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${CLOUD_AI_KEY}`
        },
        body: JSON.stringify({
          model: CLOUD_AI_MODEL,
          messages,
          temperature: 0.5
        })
      });
      if (res.ok) {
        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content;
        if (text) return { reply: text, engine: `Cloud LLM (${CLOUD_AI_MODEL})` };
      }
    } catch {}
  }

  const modeLabel = (mode || 'general').toUpperCase();
  const mediaInfo = attachment && attachment.name
    ? `Priet e medien fail "${attachment.name}" (${attachment.type || 'media'}). `
    : '';
  return {
    reply: `[MARAUDER-AKU • ${modeLabel}] ${mediaInfo}Saobshtenieto "${userContent}" e obraboteno ot Cloud Gateway.\n\nZa pulen LLM intelekt v Render dobavi Environment Variable CLOUD_AI_KEY (napr. ot Groq ili OpenRouter) v Render -> Environment. Lokalno v WSL avtomatichno se svurzva s Ollama.`,
    engine: 'MARAUDER Cloud Gateway'
  };
}

function writeSse(res, event, data) {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

async function streamAiReply({ message, mode, history, attachment }, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive'
  });

  const result = await generateAiReply({ message, mode, history, attachment });
  writeSse(res, 'meta', { engine: result.engine });
  const chunks = String(result.reply || '').match(/.{1,14}/gs) || [String(result.reply || '')];
  for (const part of chunks) {
    if (res.writableEnded) return;
    writeSse(res, 'token', { text: part });
    await new Promise((r) => setTimeout(r, 14));
  }
  writeSse(res, 'done', { ok: true });
  res.end();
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
    const [ollama, memory] = await Promise.all([checkOllamaStatus(), readMemorySummary()]);
    return sendJson(res, 200, {
      service: 'MARAUDER-AKU',
      version: '3.1.0-studio',
      uptimeSec: Math.floor((Date.now() - START_TIME) / 1000),
      memoryUsageMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      cloudAiConfigured: Boolean(CLOUD_AI_KEY),
      metrics,
      ollama,
      engineeringMemory: memory
    });
  }

  if (pathname === '/api/chat' && req.method === 'POST') {
    metrics.chatRequests += 1;
    try {
      const body = await readJsonBody(req);
      const result = await generateAiReply({
        message: body.message,
        mode: body.mode,
        history: body.history,
        attachment: body.attachment
      });
      return sendJson(res, 200, { ok: true, ...result });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message || 'Chat error' });
    }
  }

  if (pathname === '/api/chat/stream' && req.method === 'POST') {
    metrics.chatRequests += 1;
    try {
      const body = await readJsonBody(req);
      await streamAiReply(
        {
          message: body.message,
          mode: body.mode,
          history: body.history,
          attachment: body.attachment
        },
        res
      );
      return;
    } catch (err) {
      if (!res.headersSent) {
        return sendJson(res, 400, { ok: false, error: err.message || 'Stream error' });
      }
      res.end();
      return;
    }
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
  console.log(`MARAUDER-AKU server listening on port ${PORT}`);
});
