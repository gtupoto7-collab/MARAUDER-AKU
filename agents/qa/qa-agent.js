import fs from 'fs/promises';
import http from 'http';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { BaseAgent } from '../../core/base-agent.js';

const execFileAsync = promisify(execFile);

export class QaValidatorAgent extends BaseAgent {
  constructor({ gateway, sandboxDir, missionContext, model = 'llama3.2:latest', provider = 'ollama' }) {
    const systemPrompt = `
Ти си строг QA и Quality Auditor в MARAUDER-AKU.
Получаваш обективните резултати от статични, синтактични, asset, runtime/HTTP и compliance проверки на генерирания проект.
Не прикривай грешките — ако има критични проблеми или липсваща функционалност, вердиктът трябва да бъде "FAIL".

Връщай САМО валиден JSON:
{
  "verdict": "PASS или FAIL",
  "summary": "обективно обобщение на качеството и готовността",
  "criticalIssues": ["конкретни критични проблеми"],
  "recommendations": ["конкретни стъпки за поправка"]
}
`;
    super({
      name: 'QaValidator',
      roleKey: 'qa',
      roleTitle: 'QA и Build валидатор',
      provider,
      model,
      gateway,
      systemPrompt,
      sandboxDir,
      missionContext,
      permissions: { read: true, write: true, delete: false },
      schemaValidator: null,
      qualityEvaluator: null,
      maxSelfCorrections: 0
    });
  }

  async _checkLocalHttpServer(htmlContent, cssContent, jsContent) {
    return new Promise((resolve) => {
      const server = http.createServer((req, res) => {
        const cleanUrl = (req.url || '/').split('?')[0];
        if (cleanUrl === '/' || cleanUrl === '/index.html') {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(htmlContent);
          return;
        }
        if (cleanUrl === '/styles.css') {
          res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
          res.end(cssContent);
          return;
        }
        if (cleanUrl === '/app.js') {
          res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
          res.end(jsContent);
          return;
        }
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
      });

      server.listen(0, '127.0.0.1', async () => {
        const addr = server.address();
        const baseUrl = `http://127.0.0.1:${addr.port}`;
        try {
          const [htmlRes, cssRes, jsRes] = await Promise.all([
            fetch(`${baseUrl}/`),
            fetch(`${baseUrl}/styles.css`),
            fetch(`${baseUrl}/app.js`)
          ]);
          const htmlBody = await htmlRes.text();
          server.close(() => {
            resolve({
              ok: htmlRes.status === 200 && cssRes.status === 200 && jsRes.status === 200 && htmlBody.length > 0,
              htmlStatus: htmlRes.status,
              cssStatus: cssRes.status,
              jsStatus: jsRes.status,
              bytes: Buffer.byteLength(htmlBody, 'utf-8')
            });
          });
        } catch (err) {
          server.close(() => {
            resolve({ ok: false, error: err.message });
          });
        }
      });

      server.on('error', (err) => {
        resolve({ ok: false, error: err.message });
      });
    });
  }

  async _collectMissingLocalAssets(html, css) {
    const refs = new Set();
    const assetRegex = /(?:src|href)=["']([^"']+)["']|url\(["']?([^"')]+)["']?\)/gi;
    const combined = `${html}\n${css}`;

    let match;
    while ((match = assetRegex.exec(combined)) !== null) {
      const raw = (match[1] || match[2] || '').trim();
      if (!raw || raw.startsWith('#') || raw.startsWith('data:') || raw.startsWith('blob:') || /^https?:\/\//i.test(raw)) {
        continue;
      }
      const cleanPath = raw.split('?')[0].replace(/^\.\//, '').replace(/^\//, '');
      if (cleanPath) refs.add(cleanPath);
    }

    const missing = [];
    for (const rel of refs) {
      try {
        const safe = this._resolveSafePath(rel);
        await fs.access(safe);
      } catch {
        missing.push(rel);
      }
    }
    return missing;
  }

  async runVerification() {
    const startTime = Date.now();
    const checks = [];
    const failures = [];

    const htmlPath = this._resolveSafePath('index.html');
    const cssPath = this._resolveSafePath('styles.css');
    const jsPath = this._resolveSafePath('app.js');

    let html = '';
    let css = '';
    let js = '';

    // 1. Filesystem & content checks
    try {
      html = await fs.readFile(htmlPath, 'utf-8');
      const htmlOk = html.trim().length >= 120 && /<html[\s>]/i.test(html) && /<body[\s>]/i.test(html);
      checks.push({ name: 'index.html valid & complete', passed: htmlOk });
      if (!htmlOk) failures.push('index.html липсва, твърде е кратък или няма пълна HTML/body структура.');
    } catch {
      checks.push({ name: 'index.html valid & complete', passed: false });
      failures.push('Липсва index.html.');
    }

    try {
      css = await fs.readFile(cssPath, 'utf-8');
      const openB = (css.match(/\{/g) || []).length;
      const closeB = (css.match(/\}/g) || []).length;
      const cssOk = css.trim().length >= 80 && openB > 0 && openB === closeB;
      checks.push({ name: 'styles.css valid & balanced', passed: cssOk });
      if (!cssOk) failures.push(`styles.css невалиден или с небалансирани скоби ({:${openB}, }:${closeB}).`);
    } catch {
      checks.push({ name: 'styles.css valid & balanced', passed: false });
      failures.push('Липсва styles.css.');
    }

    try {
      js = await fs.readFile(jsPath, 'utf-8');
      await execFileAsync(process.execPath, ['--check', jsPath]);
      checks.push({ name: 'app.js syntax (node --check)', passed: true });
    } catch (err) {
      checks.push({ name: 'app.js syntax (node --check)', passed: false });
      failures.push(`JS синтактична грешка в app.js: ${err.stderr || err.message}`);
    }

    // 2. Browser vs Server JS check
    const isServerCodeInBrowser = /\brequire\s*\(\s*['"]express['"]\s*\)|\bapp\.listen\s*\(|\bres\.sendFile\s*\(|\bprocess\.env\b/i.test(js);
    checks.push({ name: 'app.js is browser script (not server code)', passed: !isServerCodeInBrowser });
    if (isServerCodeInBrowser) {
      failures.push('app.js съдържа сървърен/Express код вместо браузърен JavaScript.');
    }

    // 3. DOM interactivity & form check
    const hasDomInteraction = /\b(document\.|addEventListener|querySelector|getElementById)\b/.test(js);
    const hasInteractiveFormOrControls = /<form\b/i.test(html) && /<(button|input|select|textarea)\b/i.test(html);
    checks.push({ name: 'interactive UI & form present', passed: hasDomInteraction && hasInteractiveFormOrControls });
    if (!hasInteractiveFormOrControls) {
      failures.push('Липсва реална <form> форма с контроли в index.html.');
    }
    if (!hasDomInteraction) {
      failures.push('app.js няма реална браузърска DOM интерактивност.');
    }

    // 4. Placeholder & generic content check
    const hasPlaceholder = /kebab-case-ime|lorem ipsum|\bclient\s*[123]\b|todo\b/i.test(`${html}\n${js}`);
    checks.push({ name: 'no obvious placeholder content', passed: !hasPlaceholder });
    if (hasPlaceholder) {
      failures.push('Открито е шаблонно/placeholder съдържание (напр. Kebab-Case-Ime, Lorem ipsum или Client 1/2/3).');
    }

    // 5. Missing local assets check
    const missingAssets = await this._collectMissingLocalAssets(html, css);
    checks.push({ name: 'all local assets exist', passed: missingAssets.length === 0, details: { missingAssets } });
    if (missingAssets.length > 0) {
      failures.push(`Липсващи локални ресурси, реферирани в кода: ${missingAssets.join(', ')}.`);
    }

    // 6. Basic security check
    const hasDangerousCode = /\beval\s*\(|\bnew\s+Function\s*\(|\binnerHTML\s*=\s*`[^`]*\$\{/i.test(js);
    checks.push({ name: 'basic frontend security hygiene', passed: !hasDangerousCode });
    if (hasDangerousCode) {
      failures.push('Открит е потенциален небезопасен код в app.js (eval / Function / несаниран innerHTML шаблон).');
    }

    // 7. Requirements alignment check (if available in missionContext)
    const reqs = this.missionContext?.getArtifact?.('requirements');
    const reqText = JSON.stringify(reqs || '').toLowerCase();
    if (/калкулатор|calculator/.test(reqText)) {
      const hasCalc = /calc|калкулатор|calculate|оферта|quote/i.test(`${html}\n${js}`);
      checks.push({ name: 'requirements feature check (calculator/quote)', passed: hasCalc });
      if (!hasCalc) {
        failures.push('Изискванията споменават калкулатор/оферта, но липсва такава логика в интерфейса.');
      }
    }

    // 8. Local HTTP bundle check
    if (html && css && js) {
      const httpCheck = await this._checkLocalHttpServer(html, css, js);
      checks.push({ name: 'local HTTP assets serve 200 OK', passed: httpCheck.ok, details: httpCheck });
      if (!httpCheck.ok) {
        failures.push(`Локалният HTTP тест се провали: ${httpCheck.error || JSON.stringify(httpCheck)}`);
      }
    }

    const passed = failures.length === 0;
    const score = Math.round((checks.filter((c) => c.passed).length / Math.max(checks.length, 1)) * 100);

    let llmReview = null;
    try {
      const { output } = await this.execute({ passed, score, checks, failures });
      llmReview = {
        ...output,
        verdict: passed ? 'PASS' : 'FAIL'
      };
    } catch {
      llmReview = {
        verdict: passed ? 'PASS' : 'FAIL',
        summary: passed ? 'Всички проверки минаха успешно.' : failures.join(' '),
        criticalIssues: failures,
        recommendations: []
      };
    }

    const report = {
      status: passed ? 'PASS' : 'FAIL',
      score,
      checks,
      failures,
      llmReview,
      durationMs: Date.now() - startTime
    };

    await this.writeFile('qa-report.json', JSON.stringify(report, null, 2));
    if (this.missionContext) {
      this.missionContext.recordStep({
        roleKey: this.roleKey,
        agentName: this.name,
        durationMs: report.durationMs,
        score,
        summary: `QA ${report.status} (${score}/100)`
      });
      this.missionContext.setArtifact('qaReport', report);
      await this.missionContext.save();
    }

    return report;
  }

  async run() {
    return this.runVerification();
  }
}
