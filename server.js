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
  general: 'Ti si MARAUDER-AKU — avtonomen AI agent i injenerno qdro na RED SOFTWARE TEAM. Otvorqsh qsno, direktno i praktichno.',
  coding: 'Ti si MARAUDER-AKU Coding Engine — pishesh chist, rabotesht kod (Node.js, Python, Bash, JS, HTML/CSS) s qsna struktura.',
  web: 'Ti si MARAUDER-AKU Web & SEO Builder — suzdavash moderni ueb stranici, meta tagove, schema.org i SEO strukturi.',
  security: 'Ti si MARAUDER-AKU Security Core — analizirash uqzvomosti, hardening na survuri, zashtiti i logove v bezopasen sandbox rejim.',
  agent: 'Ti si MARAUDER-AKU Autonomous Core — planirash, izpulnqvash, verifikirash i podobrqvash resheniq stupka po stupka.'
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

async function runMarauderAutonomousCore({ message, mode, history, attachment, permissions, baseUrl }) {
  const rawMsg = String(message || '').trim();
  const lower = rawMsg.toLowerCase();
  const turns = Array.isArray(history) ? history.length : 0;
  const mediaNote = attachment && attachment.name
    ? `\n• Prikachen obekt: ${escapeHtml(attachment.name)} (${escapeHtml(attachment.type || 'media')})`
    : '';

  if (mode === 'security' || lower.includes('сигурност') || lower.includes('audit') || lower.includes('защита') || lower.includes('лог') || lower.includes('sigurnost')) {
    metrics.securityAudits += 1;
    const audit = await securityEngine.analyze({
      target: attachment?.name || 'web-app',
      prompt: rawMsg,
      missionId: `req_${metrics.chatRequests}`,
      permissions: permissions || {}
    });

    const blockedText = audit.blockedActions.length
      ? `\n• Ogranicheniq/blokirani deistviq:\n  - ${audit.blockedActions.map(escapeHtml).join('\n  - ')}`
      : '\n• Ogranicheniq/blokirani deistviq: nqma narusheni politiki.';

    const findingsText = audit.findings
      .map((f, idx) => `${idx + 1}. ${escapeHtml(f)}`)
      .join('\n');

    return {
      reply:
        `MARAUDER Sandboxed Security Engine — audit za "${escapeHtml(rawMsg || 'web-app')}"${mediaNote}\n` +
        `• Sandbox izolaciq: ${escapeHtml(audit.sandbox.sandboxDir)} (isolated: ${audit.sandbox.isolated})\n` +
        `• Prava: readOnlyAudit=${audit.permissions.readOnlyAudit}, staticAnalysis=${audit.permissions.staticAnalysis}, activeExecution=${audit.permissions.activeExecution}, externalNetwork=${audit.permissions.externalNetworkActions}` +
        `${blockedText}\n\n` +
        `Preporuki i proverki:\n${findingsText}`,
      engine: 'MARAUDER Sandboxed Security Engine'
    };
  }

  if (!rawMsg && attachment && attachment.name) {
    const isImg = String(attachment.type || '').startsWith('image/');
    return {
      reply:
        `MARAUDER-AKU Vision & Media Core prie "${escapeHtml(attachment.name)}" (${escapeHtml(attachment.type || 'fail')}).\n\n` +
        (isImg
          ? `1. Vizualen pregled: proveri qsnotata na teksta, kontrasta, butonitte/elementite v kadura i eventualni greshki ili preduprejdeniq.\n`
          : `1. Medien/failov pregled: proveri formata, strukturata i kluchovite danni v "${escapeHtml(attachment.name)}".\n`) +
        `2. Deistvie: kaji mi kakvo tochno da izvleka, popravq ili avtomatiziram ot tozi obekt.\n` +
        `3. Verifikaciq: sled promqna testvai otnovo na jivo i sravni rezultata.`,
      engine: 'MARAUDER Autonomous Core'
    };
  }

  if (
    lower.includes('wordpress') ||
    lower.includes('word pres') ||
    lower.includes('wp') ||
    lower.includes('functions.php') ||
    lower.includes('boq')
  ) {
    const brandName = escapeHtml(rawMsg.slice(0, 65) || 'WordPress SEO');
    const siteBase = escapeHtml(baseUrl || 'https://example.com');
    const phpSnippet = [
      '<?php',
      "add_action('wp_head', function () {",
      '  if (is_admin()) return;',
      '  $title = wp_get_document_title();',
      `  $desc = is_singular() ? wp_strip_all_tags(get_the_excerpt() ?: '${brandName}') : '${brandName}';`,
      '  $desc = mb_substr(trim($desc), 0, 155);',
      '  echo \'<meta name="description" content="\' . esc_attr($desc) . \'" />\\n\';',
      '  echo \'<meta property="og:title" content="\' . esc_attr($title) . \'" />\\n\';',
      '  echo \'<meta property="og:description" content="\' . esc_attr($desc) . \'" />\\n\';',
      '  echo \'<meta property="og:type" content="website" />\\n\';',
      '}, 5);',
      '',
      "add_action('wp_footer', function () {",
      '  $schema = [',
      "    '@context' => 'https://schema.org',",
      "    '@type' => 'Organization',",
      `    'name' => '${brandName}',`,
      "    'url' => home_url('/')",
      '  ];',
      '  echo \'<script type="application/ld+json">\' . wp_json_encode($schema, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . \'</script>\\n\';',
      '});'
    ].join('\n');

    const robotsSnippet = [
      'User-agent: *',
      'Allow: /',
      'Allow: /wp-admin/admin-ajax.php',
      'Disallow: /wp-admin/',
      'Disallow: /wp-login.php',
      `Sitemap: ${siteBase}/sitemap_index.xml`
    ].join('\n');

    return {
      reply:
        `MARAUDER-AKU WordPress SEO Core podgotvi specializirani failove/snipeti za: "${brandName}"${mediaNote}\n\n` +
        `1. functions.php (dobavi v child temata ili chrez code snippet plug-in):\n` +
        `\`\`\`php\n${phpSnippet}\n\`\`\`\n\n` +
        `2. robots.txt (v korena na WordPress saita):\n` +
        `\`\`\`text\n${robotsSnippet}\n\`\`\`\n\n` +
        `• Prakticheski suvet za WordPress: izbqgvai dublirani zaglaviq/tagove, druj postoqnnite vruzkii na "Ime na publikaciq" i podadi kartata na saita v Google Search Console.`,
      engine: 'MARAUDER WordPress SEO Core'
    };
  }

  if (lower.includes('seo') || lower.includes('мета') || lower.includes('sitemap') || lower.includes('индекс')) {
    const topic = escapeHtml(rawMsg.slice(0, 70) || 'MARAUDER-AKU AI Platform');
    return {
      reply:
        `MARAUDER-AKU SEO Core izgotvi gotov SEO paket za: "${topic}"${mediaNote}\n\n` +
        `• Title & Meta: unikalen <title> do ~60 simvola, qsen <meta name="description"> do ~155 simvola i <link rel="canonical">.\n` +
        `• Strukturirani danni: JSON-LD (SoftwareApplication / Organization) + validen /robots.txt i /sitemap.xml.\n` +
        `• Tehnicheski SEO: burz otgovor (< 200ms), mobilna adaptaciq, qsna H1 -> H2 -> H3 ierarhiq i podavane v Google Search Console.\n\n` +
        `\`\`\`html\n<title>${topic} | RED SOFTWARE TEAM</title>\n<meta name="description" content="${topic} — avtonomni resheniq, ueb arhitektura i monitoring." />\n<meta name="robots" content="index, follow" />\n<meta property="og:title" content="${topic}" />\n<meta property="og:type" content="website" />\n\`\`\``,
      engine: 'MARAUDER Autonomous Core'
    };
  }

  if (lower.includes('бот') || lower.includes('bot') || lower.includes('telegram') || lower.includes('автоматиз')) {
    return {
      reply:
        `MARAUDER-AKU Automation & Bot Core podgotvi gotov modul za avtomatizaciq/bot za: "${escapeHtml(rawMsg)}"${mediaNote}\n\n` +
        `\`\`\`javascript\nexport function createCommandRouter() {\n  const commands = new Map();\n  return {\n    on(cmd, handler) {\n      commands.set(cmd, handler);\n    },\n    async dispatch(cmd, ctx) {\n      const fn = commands.get(cmd);\n      if (!fn) return { ok: false, message: 'Nepoznata komanda. Napishi /help.' };\n      return { ok: true, ...(await fn(ctx)) };\n    }\n  };\n}\n\`\`\`\n\n• Sledvashta stupka: kaji kakvi komandi, sustoqniq ili izvestiqa iskash da dobavim.`,
      engine: 'MARAUDER Autonomous Core'
    };
  }

  if (lower.includes('html') || lower.includes('сайт') || lower.includes('landing') || lower.includes('страница') || lower.includes('sait') || lower.includes('stranica') || mode === 'web') {
    const safeTitle = escapeHtml(rawMsg.slice(0, 52) || 'MARAUDER-AKU Studio');
    const safeBody = escapeHtml(rawMsg || 'Avtonomna ueb platforma ot RED SOFTWARE TEAM.');
    return {
      reply:
        `MARAUDER-AKU Web Builder generira gotov HTML shablon za: "${safeTitle}"${mediaNote}\n\n` +
        `\`\`\`html\n<!DOCTYPE html>\n<html lang="bg">\n<head>\n  <meta charset="UTF-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n  <title>${safeTitle}</title>\n  <meta name="description" content="${safeBody.slice(0, 140)}" />\n  <style>\n    * { box-sizing: border-box; margin: 0; padding: 0; }\n    body { font-family: system-ui, sans-serif; background: #070b12; color: #eef2ff; padding: 36px; }\n    .card { max-width: 820px; margin: 0 auto; background: #101726; border: 1px solid #24324d; border-radius: 16px; padding: 28px; }\n    .tag { display: inline-block; font-size: 12px; padding: 4px 10px; border-radius: 999px; background: rgba(255,59,78,0.18); color: #ff6b7a; margin-bottom: 12px; }\n    h1 { font-size: 28px; margin-bottom: 10px; color: #22d3ee; }\n    p { color: #cbd5e1; line-height: 1.6; margin-bottom: 18px; }\n    button { background: #ff3b4e; color: #fff; border: none; padding: 10px 18px; border-radius: 10px; font-weight: 700; cursor: pointer; }\n  </style>\n</head>\n<body>\n  <div class="card">\n    <span class="tag">MARAUDER-AKU</span>\n    <h1>${safeTitle}</h1>\n    <p>${safeBody}</p>\n    <button id="demoBtn">Proveri status</button>\n    <div id="out" style="margin-top:12px;color:#4ade80;"></div>\n  </div>\n  <script>\n    document.getElementById('demoBtn').onclick = () => {\n      document.getElementById('out').textContent = 'Sistemata e aktivna • ' + new Date().toLocaleTimeString('bg-BG');\n    };\n  </script>\n</body>\n</html>\n\`\`\``,
      engine: 'MARAUDER Autonomous Core'
    };
  }

  if (lower.includes('код') || lower.includes('скрипт') || lower.includes('node') || lower.includes('bash') || lower.includes('api') || lower.includes('kod') || mode === 'coding') {
    return {
      reply:
        `MARAUDER-AKU Coding Engine generira startov modul za: "${escapeHtml(rawMsg)}"${mediaNote}\n\n` +
        `\`\`\`javascript\nexport async function executeModule(payload = {}) {\n  const startedAt = Date.now();\n  try {\n    const normalized = typeof payload === 'string' ? payload.trim() : JSON.stringify(payload);\n    if (!normalized) {\n      return { ok: false, error: 'Empty payload' };\n    }\n    return {\n      ok: true,\n      engine: 'MARAUDER Autonomous Core',\n      processedLength: normalized.length,\n      elapsedMs: Date.now() - startedAt\n    };\n  } catch (err) {\n    return { ok: false, error: err.message || 'Execution error' };\n  }\n}\n\`\`\`\n\n• Verifikaciq: proveri vhodnite danni, limitite i obrabotkata na greshki predi puskane v produkciq.`,
      engine: 'MARAUDER Autonomous Core'
    };
  }

  return {
    reply:
      `MARAUDER-AKU Autonomous Core obraboti zaqvKata (${escapeHtml(mode || 'general')}, kontekst: ${turns} stupki): "${escapeHtml(rawMsg)}"${mediaNote}\n\n` +
      `1. Cel: izqsnqvame tochniq rezultat za "${escapeHtml(rawMsg)}".\n` +
      `2. Izpulnenie: generirame kod, konfiguraciq, ueb shablon ili plan za deistvie direktno ot avtonomnoto qdro.\n` +
      `3. Verifikaciq: proverqvame sintaksis, granichni sluchai i realno povedenie.\n\n` +
      `Kaji mi koq chast da detailizirame sledvashta: kod, ueb stranica/SEO, bot/avtomatizaciq ili plan za sigurnost.`,
    engine: 'MARAUDER Autonomous Core'
  };
}

async function generateAiReply({ message, mode, history, attachment, permissions, baseUrl }) {
  if (DIRECT_LLM_URL) {
    const systemPrompt = MODE_PROMPTS[mode] || MODE_PROMPTS.general;
    const cleanHistory = Array.isArray(history) ? history.slice(-10) : [];
    const attachmentNote = attachment && attachment.name
      ? `\n[Prikachen fail/kadur: ${attachment.name} (${attachment.type || 'media'})]`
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

  return runMarauderAutonomousCore({ message, mode, history, attachment, permissions, baseUrl });
}

function writeSse(res, event, data) {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

async function streamAiReply({ message, mode, history, attachment, permissions, baseUrl }, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive'
  });

  const result = await generateAiReply({ message, mode, history, attachment, permissions, baseUrl });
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
      version: '4.2.1-wired',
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
        permissions: body.permissions,
        baseUrl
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
          permissions: body.permissions,
          baseUrl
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
