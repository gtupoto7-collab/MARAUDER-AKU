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
  general: 'Ти си MARAUDER-AKU AI — бърз, директен и практичен AI асистент на RED SOFTWARE TEAM. Отговаряш ясно, структурирано и на езика на потребителя.',
  coding: 'Ти си MARAUDER-AKU Coding Engine — senior full-stack архитект (Node.js, Python, Bash, Linux, Web). Даваш чист, работещ код в markdown блокове без излишни приказки.',
  web: 'Ти си MARAUDER-AKU Web & SEO Builder — когато потребителят иска сайт, интерфейс или страница, връщай пълен, завършен единичен ```html блок с вграден модерен CSS и интерактивен JavaScript, готов за Live Preview.',
  security: 'Ти си MARAUDER-AKU Cyber Security Advisor — фокусираш се върху дефанзивна сигурност, hardening на сървъри, мрежи, OWASP и анализ на логове.',
  agent: 'Ти си MARAUDER-AKU Autonomous Agent — разбиваш задачата на: 1) Цел и архитектура, 2) Изпълнение / код, 3) Строга верификация (edge cases), 4) Следващи стъпки.'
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

function writeSse(res, event, data) {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

async function streamAiReply({ message, mode, history, attachment }, res) {
  const systemPrompt = MODE_PROMPTS[mode] || MODE_PROMPTS.general;
  const cleanHistory = Array.isArray(history) ? history.slice(-10) : [];
  const attachmentNote = attachment && attachment.name
    ? `\n[Прикачен файл/кадър: ${attachment.name} (${attachment.type || 'media'})]`
    : '';
  const userContent = `${message || ''}${attachmentNote}`.trim();

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive'
  });

  // 1. Локален Ollama със streaming
  const ollama = await checkOllamaStatus();
  if (ollama.online && ollama.models.length > 0) {
    const chosenModel = ollama.models.find((m) => m.includes('llama3.2')) || ollama.models[0];
    writeSse(res, 'meta', { engine: `Ollama (${chosenModel})` });

    const messages = [
      { role: 'system', content: systemPrompt },
      ...cleanHistory.map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || '')
      })),
      { role: 'user', content: userContent }
    ];

    try {
      const upstream = await fetch(`${OLLAMA_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: chosenModel, messages, stream: true })
      });

      if (upstream.ok && upstream.body) {
        const reader = upstream.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const line of lines) {
            if (!line.trim()) continue;
            try {
              const parsed = JSON.parse(line);
              const token = parsed?.message?.content;
              if (token) writeSse(res, 'token', { text: token });
            } catch {}
          }
        }
        writeSse(res, 'done', { ok: true });
        res.end();
        return;
      }
    } catch {}
  }

  // 2. Cloud LLM API със streaming (Groq / OpenRouter / OpenAI-compatible)
  if (CLOUD_AI_KEY) {
    writeSse(res, 'meta', { engine: `Cloud LLM (${CLOUD_AI_MODEL})` });
    const userPayload = attachment && attachment.dataUrl && String(attachment.type || '').startsWith('image/')
      ? [
          { type: 'text', text: userContent || 'Анализирай този кадър / изображение подробно.' },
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
      const upstream = await fetch(CLOUD_AI_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${CLOUD_AI_KEY}`
        },
        body: JSON.stringify({
          model: CLOUD_AI_MODEL,
          messages,
          temperature: 0.5,
          stream: true
        })
      });

      if (upstream.ok && upstream.body) {
        const reader = upstream.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const payload = trimmed.slice(5).trim();
            if (payload === '[DONE]') continue;
            try {
              const parsed = JSON.parse(payload);
              const token = parsed?.choices?.[0]?.delta?.content;
              if (token) writeSse(res, 'token', { text: token });
            } catch {}
          }
        }
        writeSse(res, 'done', { ok: true });
        res.end();
        return;
      }
    } catch {}
  }

  // 3. Вграден симулиран стрийминг в Cloud Gateway Mode (винаги активен без ключове)
  writeSse(res, 'meta', { engine: 'MARAUDER Cloud Gateway' });
  const modeLabel = (mode || 'general').toUpperCase();
  const mediaInfo = attachment && attachment.name
    ? `Приет е медиен вход: ${attachment.name} (${attachment.type || 'media'}). `
    : '';
  const demoReply = `[MARAUDER-AKU • ${modeLabel}]\n${mediaInfo}Заявката "${userContent}" е приета от MARAUDER Cloud Gateway.\n\n• За жив облачен интелект в Render добави Environment Variable CLOUD_AI_KEY (от Groq или OpenRouter) в Render -> Environment.\n• Локално в WSL системата автоматично се свързва с твоя Ollama сървър и стриймва токен по токен.`;

  const chunks = demoReply.match(/.{1,12}/gs) || [demoReply];
  for (const part of chunks) {
    if (res.writableEnded) return;
    writeSse(res, 'token', { text: part });
    await new Promise((r) => setTimeout(r, 18));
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
      version: '3.0.0-studio',
      uptimeSec: Math.floor((Date.now() - START_TIME) / 1000),
      memoryUsageMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      cloudAiConfigured: Boolean(CLOUD_AI_KEY),
      metrics,
      ollama,
      engineeringMemory: memory
    });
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
<urlset xmlns="[http://www.sitemaps.org/schemas/sitemap/0.9](http://www.sitemaps.org/schemas/sitemap/0.9)">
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
  console.log(`MARAUDER-AKU AI Studio v3 listening on port ${PORT}`);
});
