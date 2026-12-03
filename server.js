import http from 'http';
import fs from 'fs/promises';
import path from 'path';
import { EngineeringMemory } from './core/engineering-memory.js';
import { SecurityEngine } from './agents/security/security-engine.js';

const PORT = Number(process.env.PORT) || 3000;
const START_TIME = Date.now();
const DIRECT_LLM_URL = process.env.DIRECT_LLM_URL || '';
const DIRECT_LLM_KEY = process.env.DIRECT_LLM_KEY || '';
const DIRECT_LLM_MODEL = process.env.DIRECT_LLM_MODEL || 'gpt-4o-mini';
const PUBLIC_DIR = path.join(process.cwd(), 'public');

const memory = new EngineeringMemory({ memoryDir: path.join(process.cwd(), 'memory') });
const securityEngine = new SecurityEngine({
  sandboxRoot: path.join(process.cwd(), 'sandbox')
});

await memory.init();

const metrics = {
  totalRequests: 0,
  healthChecks: 0,
  chatRequests: 0,
  securityAudits: 0,
  lastCheckAt: null
};

const MODE_PROMPTS = {
  general: 'Ти си MARAUDER-AKU — автономен AI агент и инженерно ядро на RED SOFTWARE TEAM. Отговаряш ясно, директно и практично.',
  coding: 'Ти си MARAUDER-AKU Coding Engine — пишеш чист, работещ код (Node.js, Python, Bash, JS, HTML/CSS) с ясна структура.',
  web: 'Ти си MARAUDER-AKU Web & SEO Builder — създаваш модерни уеб страници, мета тагове, schema.org и SEO структури.',
  security: 'Ти си MARAUDER-AKU Security Core — анализираш уязвимости, hardening на сървъри, защити и логове в безопасен sandbox режим.',
  agent: 'Ти си MARAUDER-AKU Autonomous Core — планираш, изпълняваш, верифицираш и подобряваш решения стъпка по стъпка.'
};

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

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function runMarauderAutonomousCore({ message, mode, history, attachment, permissions }) {
  const rawMsg = String(message || '').trim();
  const lower = rawMsg.toLowerCase();
  const turns = Array.isArray(history) ? history.length : 0;
  const mediaNote = attachment && attachment.name
    ? `\n• Прикачен обект: ${escapeHtml(attachment.name)} (${escapeHtml(attachment.type || 'media')})`
    : '';

  if (mode === 'security' || lower.includes('сигурност') || lower.includes('audit') || lower.includes('защита') || lower.includes('лог')) {
    metrics.securityAudits += 1;
    const audit = await securityEngine.analyze({
      target: attachment?.name || 'web-app',
      prompt: rawMsg,
      missionId: `req_${metrics.chatRequests}`,
      permissions: permissions || {}
    });

    const blockedText = audit.blockedActions.length
      ? `\n• Ограничения/блокирани действия:\n  - ${audit.blockedActions.map(escapeHtml).join('\n  - ')}`
      : '\n• Ограничения/блокирани действия: няма нарушени политики.';

    const findingsText = audit.findings
      .map((f, idx) => `${idx + 1}. ${escapeHtml(f)}`)
      .join('\n');

    return {
      reply:
        `MARAUDER Sandboxed Security Engine — одит за "${escapeHtml(rawMsg || audit.target)}"${mediaNote}\n` +
        `• Sandbox изолация: ${escapeHtml(audit.sandbox.sandboxDir)} (isolated: ${audit.sandbox.isolated})\n` +
        `• Права: readOnlyAudit=${audit.permissions.readOnlyAudit}, staticAnalysis=${audit.permissions.staticAnalysis}, activeExecution=${audit.permissions.activeExecution}, externalNetwork=${audit.permissions.externalNetworkActions}` +
        `${blockedText}\n\n` +
        `Препоръки и проверки:\n${findingsText}`,
      engine: 'MARAUDER Sandboxed Security Engine'
    };
  }

  if (!rawMsg && attachment && attachment.name) {
    const isImg = String(attachment.type || '').startsWith('image/');
    return {
      reply:
        `MARAUDER-AKU Vision & Media Core прие "${escapeHtml(attachment.name)}" (${escapeHtml(attachment.type || 'файл')}).\n\n` +
        (isImg
          ? `1. Визуален преглед: провери яснотата на текста, контраста, бутоните/елементите в кадъра и евентуални грешки или предупреждения.\n`
          : `1. Медиен/файлов преглед: провери формата, структурата и ключовите данни в "${escapeHtml(attachment.name)}".\n`) +
        `2. Действие: кажи ми какво точно да извлека, поправя или автоматизирам от този обект.\n` +
        `3. Верификация: след промяна тествай отново на живо и сравни резултата.`,
      engine: 'MARAUDER Autonomous Core'
    };
  }

  if (lower.includes('wordpress') || lower.includes('word pres') || lower.includes('wp') || lower.includes('functions.php')) {
    const brandName = escapeHtml(rawMsg.slice(0, 65) || 'WordPress SEO');
    return {
      reply:
        `MARAUDER-AKU WordPress SEO Core подготви специализирани файлове/снипети за: "${brandName}"${mediaNote}\n\n` +
        `1. \`functions.php\` (добави в child темата или чрез code snippet плъгин):\n` +
        `\`\`\`php\n<?php\nadd_action('wp_head', function () {\n  if (is_admin()) return;\n  $title = wp_get_document_title();\n  $desc = is_singular() ? wp_strip_all_tags(get_the_excerpt() ?: '${brandName}') : '${brandName}';\n  $desc = mb_substr(trim($desc), 0, 155);\n  echo '<meta name="description" content="' . esc_attr($desc) . '" />\n';\n  echo '<meta property="og:title" content="' . esc_attr($title) . '" />\n';\n  echo '<meta property="og:description" content="' . esc_attr($desc) . '" />\n';\n  echo '<meta property="og:type" content="website" />\n';\n}, 5);\n\nadd_action('wp_footer', function () {\n  $schema = [\n    '@context' => 'https://schema.org',\n    '@type' => 'Organization',\n    'name' => '${brandName}',\n    'url' => home_url('/')\n  ];\n  echo '<script type="application/ld+json">' . wp_json_encode($schema, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . '</script>\n';\n});\n```\`\`\n\n` +
        `2. \`robots.txt\` (в корена на WordPress сайта):\n` +
        `\`\`\`text\nUser-agent: *\nAllow: /\nAllow: /wp-admin/admin-ajax.php\nDisallow: /wp-admin/\nDisallow: /wp-login.php\nSitemap: ${baseUrl}/sitemap_index.xml\n```\`\`\n\n` +
        `• Практически съвет за WordPress: избягвай дублирани заглавия/тагове, дръж постоянните връзки на „Име на публикация“ и подай картата на сайта в Google Search Console.`,
      engine: 'MARAUDER WordPress SEO Core'
    };
  }

  if (lower.includes('seo') || lower.includes('мета') || lower.includes('sitemap') || lower.includes('индекс')) {
    const topic = escapeHtml(rawMsg.slice(0, 70) || 'MARAUDER-AKU AI Platform');
    return {
      reply:
        `MARAUDER-AKU SEO Core изготви готов SEO пакет за: "${topic}"${mediaNote}\n\n` +
        `• Title & Meta: уникален <title> до ~60 символа, ясен <meta name="description"> до ~155 символа и <link rel="canonical">.\n` +
        `• Структурирани данни: JSON-LD (SoftwareApplication / Organization) + валиден /robots.txt и /sitemap.xml.\n` +
        `• Технически SEO: бърз отговор (< 200ms), мобилна адаптация, ясна H1 -> H2 -> H3 йерархия и подаване в Google Search Console.\n\n` +
        `\`\`\`html\n<title>${topic} | RED SOFTWARE TEAM</title>\n<meta name="description" content="${topic} — автономни решения, уеб архитектура и мониторинг." />\n<meta name="robots" content="index, follow" />\n<meta property="og:title" content="${topic}" />\n<meta property="og:type" content="website" />\n\`\`\``,
      engine: 'MARAUDER Autonomous Core'
    };
  }

  if (lower.includes('бот') || lower.includes('bot') || lower.includes('telegram') || lower.includes('автоматиз')) {
    return {
      reply:
        `MARAUDER-AKU Automation & Bot Core подготви готов модул за автоматизация/бот за: "${escapeHtml(rawMsg)}"${mediaNote}\n\n` +
        `\`\`\`javascript\nexport function createCommandRouter() {\n  const commands = new Map();\n  return {\n    on(cmd, handler) {\n      commands.set(cmd, handler);\n    },\n    async dispatch(cmd, ctx) {\n      const fn = commands.get(cmd);\n      if (!fn) return { ok: false, message: 'Непозната команда. Напиши /help.' };\n      return { ok: true, ...(await fn(ctx)) };\n    }\n  };\n}\n\`\`\`\n\n• Следваща стъпка: кажи какви команди, състояния или известия искаш да добавим.`,
      engine: 'MARAUDER Autonomous Core'
    };
  }

  if (lower.includes('html') || lower.includes('сайт') || lower.includes('landing') || lower.includes('страница') || mode === 'web') {
    const safeTitle = escapeHtml(rawMsg.slice(0, 52) || 'MARAUDER-AKU Studio');
    const safeBody = escapeHtml(rawMsg || 'Автономна уеб платформа от RED SOFTWARE TEAM.');
    return {
      reply:
        `MARAUDER-AKU Web Builder генерира готов HTML шаблон за: "${safeTitle}"${mediaNote}\n\n` +
        `\`\`\`html\n<!DOCTYPE html>\n<html lang="bg">\n<head>\n  <meta charset="UTF-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n  <title>${safeTitle}</title>\n  <meta name="description" content="${safeBody.slice(0, 140)}" />\n  <style>\n    * { box-sizing: border-box; margin: 0; padding: 0; }\n    body { font-family: system-ui, sans-serif; background: #070b12; color: #eef2ff; padding: 36px; }\n    .card { max-width: 820px; margin: 0 auto; background: #101726; border: 1px solid #24324d; border-radius: 16px; padding: 28px; }\n    .tag { display: inline-block; font-size: 12px; padding: 4px 10px; border-radius: 999px; background: rgba(255,59,78,0.18); color: #ff6b7a; margin-bottom: 12px; }\n    h1 { font-size: 28px; margin-bottom: 10px; color: #22d3ee; }\n    p { color: #cbd5e1; line-height: 1.6; margin-bottom: 18px; }\n    button { background: #ff3b4e; color: #fff; border: none; padding: 10px 18px; border-radius: 10px; font-weight: 700; cursor: pointer; }\n  </style>\n</head>\n<body>\n  <div class="card">\n    <span class="tag">MARAUDER-AKU</span>\n    <h1>${safeTitle}</h1>\n    <p>${safeBody}</p>\n    <button id="demoBtn">Провери статус</button>\n    <div id="out" style="margin-top:12px;color:#4ade80;"></div>\n  </div>\n  <script>\n    document.getElementById('demoBtn').onclick = () => {\n      document.getElementById('out').textContent = 'Системата е активна • ' + new Date().toLocaleTimeString('bg-BG');\n    };\n  </script>\n</body>\n</html>\n\`\`\``,
      engine: 'MARAUDER Autonomous Core'
    };
  }

  if (lower.includes('код') || lower.includes('скрипт') || lower.includes('node') || lower.includes('bash') || lower.includes('api') || mode === 'coding') {
    return {
      reply:
        `MARAUDER-AKU Coding Engine генерира стартов модул за: "${escapeHtml(rawMsg)}"${mediaNote}\n\n` +
        `\`\`\`javascript\nexport async function executeModule(payload = {}) {\n  const startedAt = Date.now();\n  try {\n    const normalized = typeof payload === 'string' ? payload.trim() : JSON.stringify(payload);\n    if (!normalized) {\n      return { ok: false, error: 'Empty payload' };\n    }\n    return {\n      ok: true,\n      engine: 'MARAUDER Autonomous Core',\n      processedLength: normalized.length,\n      elapsedMs: Date.now() - startedAt\n    };\n  } catch (err) {\n    return { ok: false, error: err.message || 'Execution error' };\n  }\n}\n\`\`\`\n\n• Верификация: провери входните данни, лимитите и обработката на грешки преди пускане в продукция.`,
      engine: 'MARAUDER Autonomous Core'
    };
  }

  return {
    reply:
      `MARAUDER-AKU Autonomous Core обработи заявката (${escapeHtml(mode || 'general')}, контекст: ${turns} стъпки): "${escapeHtml(rawMsg)}"${mediaNote}\n\n` +
      `1. Цел: изясняваме точния резултат за "${escapeHtml(rawMsg)}".\n` +
      `2. Изпълнение: генерираме код, конфигурация, уеб шаблон или план за действие директно от автономното ядро.\n` +
      `3. Верификация: проверяваме синтаксис, гранични случаи и реално поведение.\n\n` +
      `Кажи ми коя част да детайлизираме следваща: код, уеб страница/SEO, бот/автоматизация или план за сигурност.`,
    engine: 'MARAUDER Autonomous Core'
  };
}

async function generateAiReply({ message, mode, history, attachment, permissions }) {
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
    } catch (err) {
      await memory.recordIssues([{
        category: 'llm_gateway',
        severity: 'medium',
        file: 'server.js',
        error: err?.message || 'Direct LLM request failed'
      }], `chat_${metrics.chatRequests}`);
    }
  }

  return runMarauderAutonomousCore({ message, mode, history, attachment, permissions });
}

function writeSse(res, event, data) {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

async function streamAiReply({ message, mode, history, attachment, permissions }, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive'
  });

  const result = await generateAiReply({ message, mode, history, attachment, permissions });
  writeSse(res, 'meta', { engine: result.engine });
  const chunks = String(result.reply || '').match(/.{1,18}/gs) || [String(result.reply || '')];
  for (const part of chunks) {
    if (res.writableEnded) return;
    writeSse(res, 'token', { text: part });
    await new Promise((r) => setTimeout(r, 10));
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
      securityEngine: true,
      uptimeSec: Math.floor((Date.now() - START_TIME) / 1000),
      timestamp: metrics.lastCheckAt
    });
  }

  if (pathname === '/api/status') {
    return sendJson(res, 200, {
      service: 'MARAUDER-AKU',
      version: '4.2.0-wired',
      autonomousEngine: 'MARAUDER Autonomous Core',
      securityEngine: 'MARAUDER Sandboxed Security Engine',
      neuralLinkConfigured: Boolean(DIRECT_LLM_URL),
      uptimeSec: Math.floor((Date.now() - START_TIME) / 1000),
      memoryUsageMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      metrics,
      engineeringMemory: {
        trackedErrors: memory.errors.length,
        trackedRepairs: memory.repairs.length,
        trackedModels: Object.keys(memory.models || {}).length
      }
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
        attachment: body.attachment,
        permissions: body.permissions
      });
      return sendJson(res, 200, { ok: true, ...result });
    } catch (err) {
      await memory.recordIssues([{
        category: 'chat_api',
        severity: 'low',
        file: 'server.js',
        error: err.message || 'Chat error'
      }], `chat_${metrics.chatRequests}`);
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
          attachment: body.attachment,
          permissions: body.permissions
        },
        res
      );
      return;
    } catch (err) {
      await memory.recordIssues([{
        category: 'chat_stream',
        severity: 'low',
        file: 'server.js',
        error: err.message || 'Stream error'
      }], `stream_${metrics.chatRequests}`);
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
  console.log(`MARAUDER-AKU Autonomous Engine v4.2 listening on port ${PORT}`);
});
