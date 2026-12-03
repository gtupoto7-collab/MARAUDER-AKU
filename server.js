import http from 'http';
import fs from 'fs/promises';
import path from 'path';

const PORT = Number(process.env.PORT) || 3000;
const START_TIME = Date.now();
const DIRECT_LLM_URL = process.env.DIRECT_LLM_URL || '';
const DIRECT_LLM_KEY = process.env.DIRECT_LLM_KEY || '';
const DIRECT_LLM_MODEL = process.env.DIRECT_LLM_MODEL || 'gpt-4o-mini';
const PUBLIC_DIR = path.join(process.cwd(), 'public');

const metrics = {
  totalRequests: 0,
  healthChecks: 0,
  chatRequests: 0,
  lastCheckAt: null
};

const MODE_PROMPTS = {
  general: 'Ти си MARAUDER-AKU — автономен AI агент и инженерно ядро на RED SOFTWARE TEAM. Отговаряш ясно, директно и практично.',
  coding: 'Ти си MARAUDER-AKU Coding Engine — пишеш чист, работещ код (Node.js, Python, Bash, JS, HTML/CSS) с ясна структура.',
  web: 'Ти си MARAUDER-AKU Web & SEO Builder — създаваш модерни уеб страници, мета тагове, schema.org и SEO структури.',
  security: 'Ти си MARAUDER-AKU Security Core — анализираш уязвимости, hardening на сървъри, защити и логове.',
  agent: 'Ти си MARAUDER-AKU Autonomous Core — планираш, изпълняваш, верифицираш и подобряваш решения стъпка по стъпка.'
};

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

function runMarauderAutonomousCore({ message, mode, history, attachment }) {
  const rawMsg = String(message || '').trim();
  const lower = rawMsg.toLowerCase();
  const turns = Array.isArray(history) ? history.length : 0;
  const mediaNote = attachment && attachment.name
    ? `\n• Прикачен обект: ${attachment.name} (${attachment.type || 'media'})`
    : '';

  if (!rawMsg && attachment && attachment.name) {
    return {
      reply: `MARAUDER-AKU Vision & Media Core прие "${attachment.name}" (${attachment.type || 'файл'}).\n\n1. Провери резолюцията, контраста и ключовите елементи на кадъра/файла.\n2. Ако е снимка от екран или код — опиши точната грешка или целта, за да генерирам директен фикс или скрипт.\n3. Ако е аудио/видео материал — посочи какво да извлека (резюме, ключови точки или структура).`,
      engine: 'MARAUDER Autonomous Core'
    };
  }

  if (lower.includes('html') || lower.includes('сайт') || lower.includes('landing') || mode === 'web') {
    return {
      reply: `MARAUDER-AKU Web & SEO Core генерира готов базов шаблон за: "${rawMsg}"${mediaNote}\n\n\`\`\`html\n<!DOCTYPE html>\n<html lang="bg">\n<head>\n  <meta charset="UTF-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n  <title>MARAUDER-AKU | ${rawMsg.slice(0, 48).replace(/</g, '')}</title>\n  <meta name="description" content="Автономна платформа и уеб решение от RED SOFTWARE TEAM." />\n  <style>\n    body { font-family: system-ui, sans-serif; background: #090d16; color: #f1f5f9; margin: 0; padding: 40px; }\n    .box { max-width: 780px; margin: 0 auto; background: #111827; border: 1px solid #263248; border-radius: 14px; padding: 28px; }\n    h1 { color: #ff4d5e; margin-bottom: 12px; }\n    .btn { display: inline-block; margin-top: 16px; padding: 10px 18px; border-radius: 8px; background: #ff4d5e; color: #fff; text-decoration: none; font-weight: 700; }\n  </style>\n</head>\n<body>\n  <div class="box">\n    <h1>MARAUDER-AKU</h1>\n    <p>${rawMsg.replace(/</g, '&lt;')}</p>\n    <a class="btn" href="#action">Стартирай</a>\n  </div>\n</body>\n</html>\n\`\`\``,
      engine: 'MARAUDER Autonomous Core'
    };
  }

  if (lower.includes('код') || lower.includes('скрипт') || lower.includes('node') || lower.includes('bash') || mode === 'coding') {
    return {
      reply: `MARAUDER-AKU Coding Core изготви стартов модул за: "${rawMsg}"${mediaNote}\n\n\`\`\`javascript\nexport async function runTask(input) {\n  const started = Date.now();\n  const normalized = String(input || '').trim();\n  if (!normalized) {\n    return { ok: false, error: 'Empty input' };\n  }\n  return {\n    ok: true,\n    engine: 'MARAUDER Autonomous Core',\n    input: normalized,\n    durationMs: Date.now() - started\n  };\n}\n\`\`\`\n\n• Следваща стъпка: кажи какъв вход/изход и формат на грешките искаш, за да го разширя.`,
      engine: 'MARAUDER Autonomous Core'
    };
  }

  if (mode === 'security' || lower.includes('сигурност') || lower.includes('audit') || lower.includes('защита')) {
    return {
      reply: `MARAUDER-AKU Security Core — план за защита на "${rawMsg}":${mediaNote}\n\n1. Вход и валидация: ограничавай размера на тялото (JSON/файлове), валидирай типовете и избягвай нефилтриран HTML/SQL вход.\n2. Сървър и хедъри: задавай сигурни HTTP хедъри, скривай чувствителни версии и дръж тайните само в Environment Variables.\n3. Мониторинг и логове: следи /health, аномалии в заявките и грешките в реално време.`,
      engine: 'MARAUDER Autonomous Core'
    };
  }

  return {
    reply: `MARAUDER-AKU Autonomous Core обработи заявката (${mode || 'general'}, история: ${turns} стъпки): "${rawMsg}"${mediaNote}\n\n• Анализ: задачата е приета от автономното ядро на MARAUDER-AKU без външни локални демони.\n• План: уточняваме целта → изграждаме работещия модул/отговор → проверяваме за грешки и edge cases.\n• Кажи ми какво точно да изградим или автоматизираме по "${rawMsg}".`,
    engine: 'MARAUDER Autonomous Core'
  };
}

async function generateAiReply({ message, mode, history, attachment }) {
  if (DIRECT_LLM_URL) {
    const systemPrompt = MODE_PROMPTS[mode] || MODE_PROMPTS.general;
    const cleanHistory = Array.isArray(history) ? history.slice(-10) : [];
    const attachmentNote = attachment && attachment.name
      ? `\n[Прикачен файл/кадър: ${attachment.name} (${attachment.type || 'media'})]`
      : '';
    const userContent = `${message || ''}${attachmentNote}`.trim();

    const messages = [
      { role: 'system', content: systemPrompt },
      ...cleanHistory.map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || '')
      })),
      { role: 'user', content: userContent }
    ];

    const headers = { 'Content-Type': 'application/json' };
    if (DIRECT_LLM_KEY) headers.Authorization = `Bearer ${DIRECT_LLM_KEY}`;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(DIRECT_LLM_URL, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model: DIRECT_LLM_MODEL,
          messages,
          temperature: 0.6
        })
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content;
        if (text) {
          return { reply: text, engine: `MARAUDER Neural Link (${DIRECT_LLM_MODEL})` };
        }
      }
    } catch {}
  }

  return runMarauderAutonomousCore({ message, mode, history, attachment });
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
  const chunks = String(result.reply || '').match(/.{1,16}/gs) || [String(result.reply || '')];
  for (const part of chunks) {
    if (res.writableEnded) return;
    writeSse(res, 'token', { text: part });
    await new Promise((r) => setTimeout(r, 12));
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
      autonomousEngine: true,
      uptimeSec: Math.floor((Date.now() - START_TIME) / 1000),
      timestamp: metrics.lastCheckAt
    });
  }

  if (pathname === '/api/status') {
    const memory = await readMemorySummary();
    return sendJson(res, 200, {
      service: 'MARAUDER-AKU',
      version: '4.0.0-autonomous',
      autonomousEngine: 'MARAUDER Autonomous Core',
      neuralLinkConfigured: Boolean(DIRECT_LLM_URL),
      uptimeSec: Math.floor((Date.now() - START_TIME) / 1000),
      memoryUsageMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      metrics,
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
  console.log(`MARAUDER-AKU Autonomous Engine listening on port ${PORT}`);
});
