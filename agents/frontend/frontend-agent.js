import fs from 'fs/promises';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { BaseAgent } from '../../core/base-agent.js';

const execFileAsync = promisify(execFile);

const ALLOWED_FRONTEND_FILES = new Set([
  'index.html',
  'styles.css',
  'app.js'
]);

function safeFrontendPath(filename) {
  if (!ALLOWED_FRONTEND_FILES.has(filename)) {
    throw new Error(`Неразрешен frontend файл: ${filename}`);
  }
  return filename;
}

function validateFrontendSchema(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { valid: false, error: 'Отговорът трябва да бъде JSON обект.' };
  }
  if (!data.files || typeof data.files !== 'object' || Array.isArray(data.files)) {
    return { valid: false, error: 'Липсва обект data.files.' };
  }
  for (const filename of Object.keys(data.files)) {
    if (!ALLOWED_FRONTEND_FILES.has(filename)) {
      return { valid: false, error: `Неразрешен файл: ${filename}` };
    }
  }
  if (typeof data.files['index.html'] !== 'string' || data.files['index.html'].trim().length < 80) {
    return { valid: false, error: 'files["index.html"] липсва или е твърде кратък.' };
  }
  return { valid: true };
}

export class FrontendEngineerAgent extends BaseAgent {
  constructor({ gateway, sandboxDir, missionContext, model = 'marauder-coder:latest', provider = 'ollama' }) {
    const systemPrompt = `
Ти си Frontend Engineer в MARAUDER-AKU.
Получаваш архитектура, продуктови изисквания и дизайн система и създаваш реален уеб проект в корена на мисията:
- index.html
- styles.css
- app.js

ПРАВИЛА:
1. Връщай САМО валиден JSON без markdown блокове.
2. Ключовете в "files" трябва да бъдат само "index.html", "styles.css" и "app.js".
3. index.html трябва да има пълна HTML структура, <form> или интерактивен елемент и да свързва styles.css и app.js.
4. app.js трябва да бъде валиден JavaScript (минава node --check) с реална DOM логика (querySelector / getElementById / addEventListener).

АКО mode == "REPAIR":
- Получаваш qaReport от реални проверки.
- Не променяй работещи части без причина.
- Поправи конкретно проблемите от qaReport.failures.
- Върни отново ПЪЛНИТЕ index.html, styles.css и app.js.
- Не връщай markdown.

ФОРМАТ:
{
  "files": {
    "index.html": "<!DOCTYPE html>...",
    "styles.css": "...",
    "app.js": "..."
  },
  "summary": "кратко описание на реализирания интерфейс"
}
`;
    super({
      name: 'FrontendEngineer',
      roleKey: 'frontend',
      roleTitle: 'Frontend инженер',
      provider,
      model,
      gateway,
      systemPrompt,
      sandboxDir,
      missionContext,
      permissions: { read: true, write: true, delete: false },
      schemaValidator: validateFrontendSchema,
      qualityEvaluator: null,
      maxSelfCorrections: 0
    });
  }

  async _runCodeQualityGate() {
    const issues = [];
    let score = 0;

    const htmlPath = this._resolveSafePath('index.html');
    const cssPath = this._resolveSafePath('styles.css');
    const jsPath = this._resolveSafePath('app.js');

    let html = '';
    let css = '';
    let js = '';

    try { html = await fs.readFile(htmlPath, 'utf-8'); } catch { issues.push('Липсва index.html'); }
    try { css = await fs.readFile(cssPath, 'utf-8'); } catch { issues.push('Липсва styles.css'); }
    try { js = await fs.readFile(jsPath, 'utf-8'); } catch { issues.push('Липсва app.js'); }

    // 1. HTML структура + връзки към CSS/JS (30 т.)
    if (html && /<html[\s>]/i.test(html) && /<body[\s>]/i.test(html) && /<\/body>/i.test(html)) {
      score += 18;
      if (/styles\.css/.test(html) && /app\.js/.test(html)) {
        score += 12;
      } else {
        issues.push('index.html не свързва коректно styles.css и app.js.');
      }
    } else if (html) {
      issues.push('index.html няма пълна HTML/body структура.');
    }

    // 2. Интерактивен елемент / форма в HTML (10 т.)
    if (/<form\b|<button\b|<input\b/i.test(html)) {
      score += 10;
    } else {
      issues.push('Липсва форма или интерактивен потребителски елемент.');
    }

    // 3. CSS проверка за съдържание и баланс на скоби (25 т.)
    if (css && css.trim().length >= 50) {
      const openBraces = (css.match(/\{/g) || []).length;
      const closeBraces = (css.match(/\}/g) || []).length;
      if (openBraces > 0 && openBraces === closeBraces) {
        score += 25;
      } else {
        issues.push(`Небалансирани скоби в styles.css ({:${openBraces}, }:${closeBraces})`);
      }
    } else {
      issues.push('styles.css е твърде кратък или липсва.');
    }

    // 4. Синтактична проверка на app.js чрез node --check (25 т.)
    if (js && js.trim().length >= 30) {
      try {
        await execFileAsync(process.execPath, ['--check', jsPath]);
        score += 25;
      } catch (err) {
        issues.push(`JS синтактична грешка в app.js: ${err.stderr || err.message}`);
      }
    } else {
      issues.push('app.js е твърде кратък или липсва.');
    }

    // 5. Реална DOM интерактивност в app.js (10 т.)
    if (/addEventListener|querySelector|getElementById/.test(js)) {
      score += 10;
    } else {
      issues.push('app.js не показва реална DOM интерактивност.');
    }

    return {
      passed: issues.length === 0 && score >= 80,
      score,
      minRequired: 80,
      issues
    };
  }

  async run({ clientBrief, architecture, requirements, designSystem }) {
    const startTime = Date.now();
    const { output } = await this.execute({
      mode: 'BUILD',
      clientBrief,
      architecture,
      requirements,
      designSystem
    });

    const filesWritten = [];
    for (const [filename, content] of Object.entries(output.files || {})) {
      const target = safeFrontendPath(filename);
      await this.writeFile(target, content);
      filesWritten.push(target);
    }

    const gateReport = await this._runCodeQualityGate();
    const durationMs = Date.now() - startTime;

    if (this.missionContext) {
      this.missionContext.recordStep({
        roleKey: this.roleKey,
        agentName: this.name,
        durationMs,
        score: gateReport.score,
        summary: `Frontend BUILD ${gateReport.passed ? 'OK' : 'WARN'} (${gateReport.score}/100)`
      });
      this.missionContext.setArtifact('frontendFiles', filesWritten);
      this.missionContext.setArtifact('frontendQualityGate', gateReport);
      await this.missionContext.save();
    }

    return {
      artifactName: 'frontendFiles',
      data: output,
      evaluation: gateReport,
      filesWritten
    };
  }

  async repair({ clientBrief, architecture, requirements, designSystem, qaReport }) {
    const startTime = Date.now();
    const { output } = await this.execute({
      mode: 'REPAIR',
      clientBrief,
      architecture,
      requirements,
      designSystem,
      qaReport
    });

    const filesWritten = [];
    for (const [filename, content] of Object.entries(output.files || {})) {
      const target = safeFrontendPath(filename);
      await this.writeFile(target, content);
      filesWritten.push(target);
    }

    const gateReport = await this._runCodeQualityGate();
    const durationMs = Date.now() - startTime;

    if (this.missionContext) {
      this.missionContext.recordStep({
        roleKey: this.roleKey,
        agentName: this.name,
        durationMs,
        score: gateReport.score,
        summary: `Frontend REPAIR ${gateReport.passed ? 'OK' : 'WARN'} (${gateReport.score}/100)`
      });

      this.missionContext.setArtifact('frontendFiles', filesWritten);
      this.missionContext.setArtifact('frontendQualityGate', gateReport);
      this.missionContext.setArtifact('frontendLastRepair', {
        durationMs,
        filesWritten,
        gateReport
      });

      await this.missionContext.save();
    }

    return {
      artifactName: 'frontendFiles',
      data: output,
      evaluation: gateReport,
      filesWritten,
      repair: true
    };
  }
}
