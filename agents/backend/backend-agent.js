import fs from 'fs/promises';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { BaseAgent } from '../../core/base-agent.js';

const execFileAsync = promisify(execFile);

const ALLOWED_BACKEND_FILES = new Set([
  'server.js',
  'routes/api.js',
  'package.json',
  '.env.example'
]);

function safeBackendPath(filename) {
  const normalized = String(filename || '').replace(/^\/+/, '');
  if (!ALLOWED_BACKEND_FILES.has(normalized)) {
    throw new Error(`Неразрешен backend файл: ${filename}`);
  }
  return normalized;
}

function validateBackendSchema(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { valid: false, error: 'Отговорът трябва да бъде JSON обект.' };
  }

  const endpoints = Array.isArray(data.api?.endpoints)
    ? data.api.endpoints
    : Array.isArray(data.endpoints)
    ? data.endpoints
    : null;

  if (!endpoints || endpoints.length < 2) {
    return { valid: false, error: 'Трябва да има поне 2 endpoint-а (в api.endpoints или endpoints).' };
  }

  if (!data.files || typeof data.files !== 'object' || Array.isArray(data.files)) {
    return { valid: false, error: 'Липсва обект data.files.' };
  }

  for (const filename of Object.keys(data.files)) {
    safeBackendPath(filename);
  }

  if (typeof data.files['server.js'] !== 'string' || data.files['server.js'].trim().length < 80) {
    return { valid: false, error: 'files["server.js"] липсва или е твърде кратък.' };
  }

  return { valid: true };
}

export class BackendEngineerAgent extends BaseAgent {
  constructor({ gateway, sandboxDir, missionContext, model = 'marauder-coder:latest', provider = 'ollama' }) {
    const systemPrompt = `
Ти си Backend Engineer в MARAUDER-AKU.
Получаваш продуктовия бриф, архитектурата, изискванията, дизайн системата и генерираните frontend файлове и изграждаш сървърния слой.

РАЗРЕШЕНИ ФАЙЛОВЕ В "files":
- server.js (HTTP API сървър на Node.js, порт от process.env.PORT || 3000, JSON endpoints за здраве и основните ресурси на проекта, коректни HTTP статуси и обработка на грешки)
- routes/api.js (модул с REST маршрути и валидация на входните данни)
- package.json (валиден JSON с метаданни и скриптове)
- .env.example (примерни променливи на средата, напр. PORT=3000)

ПРАВИЛА:
1. Връщай САМО валиден JSON без markdown блокове.
2. Не използвай външни библиотеки, които не са описани — предпочитай стандартни Node.js модули (http, fs, path, url) и чист CommonJS/ESM съвместим код.
3. Всеки .js файл трябва да бъде синтактично валиден (минава node --check).
4. Използвай безопасни пътища и валидация при POST/PUT/DELETE заявки.

ФОРМАТ:
{
  "api": {
    "basePath": "/api",
    "endpoints": [
      { "method": "GET", "path": "/api/health", "description": "Проверка на статуса" },
      { "method": "POST", "path": "/api/requests", "description": "Създаване на заявка" }
    ]
  },
  "files": {
    "server.js": "...",
    "routes/api.js": "...",
    "package.json": "...",
    ".env.example": "..."
  },
  "summary": "кратко описание на backend логиката"
}
`;

    super({
      name: 'BackendEngineer',
      roleKey: 'backend',
      roleTitle: 'Backend инженер',
      provider,
      model,
      gateway,
      systemPrompt,
      sandboxDir,
      missionContext,
      permissions: { read: true, write: true, delete: false },
      schemaValidator: validateBackendSchema,
      qualityEvaluator: null,
      maxSelfCorrections: 0
    });
  }

  async _runBackendQualityGate(writtenFiles) {
    const issues = [];
    let score = 0;

    let serverCode = '';
    try {
      const serverPath = this._resolveSafePath('server.js');
      serverCode = await fs.readFile(serverPath, 'utf-8');
      if (serverCode.trim().length >= 80) {
        score += 25;
      } else {
        issues.push('server.js е твърде кратък.');
      }
    } catch {
      issues.push('Липсва server.js.');
    }

    const jsFiles = writtenFiles.filter((f) => f.endsWith('.js'));
    if (jsFiles.length >= 1) {
      let allSyntaxOk = true;
      for (const relJs of jsFiles) {
        try {
          const fullJsPath = this._resolveSafePath(relJs);
          await execFileAsync(process.execPath, ['--check', fullJsPath]);
        } catch (err) {
          allSyntaxOk = false;
          issues.push(`Синтактична грешка в ${relJs}: ${err.stderr || err.message}`);
        }
      }
      if (allSyntaxOk) {
        score += 35;
      }
    } else {
      issues.push('Няма генерирани .js backend файлове за проверка.');
    }

    if (/createServer|express\(|listen\(/i.test(serverCode)) {
      score += 20;
    } else {
      issues.push('server.js не инициализира HTTP сървър или listener.');
    }

    if (/\/api\//i.test(serverCode) || writtenFiles.includes('routes/api.js')) {
      score += 20;
    } else {
      issues.push('Липсват дефинирани /api маршрути или routes/api.js.');
    }

    return {
      passed: issues.length === 0 && score >= 80,
      score,
      minRequired: 80,
      issues
    };
  }

  async run({ clientBrief, architecture, requirements, designSystem, frontendFiles }) {
    const startTime = Date.now();
    const { output } = await this.execute({
      mode: 'BUILD',
      clientBrief,
      architecture,
      requirements,
      designSystem,
      frontendFiles
    });

    const endpoints = Array.isArray(output.api?.endpoints)
      ? output.api.endpoints
      : Array.isArray(output.endpoints)
      ? output.endpoints
      : [];

    const filesWritten = [];
    for (const [filename, content] of Object.entries(output.files || {})) {
      const safeRel = safeBackendPath(filename);
      const serialized = typeof content === 'string' ? content : JSON.stringify(content, null, 2);
      await this.writeFile(safeRel, serialized);
      filesWritten.push(safeRel);
    }

    const gateReport = await this._runBackendQualityGate(filesWritten);
    const durationMs = Date.now() - startTime;

    if (this.missionContext) {
      this.missionContext.recordStep({
        roleKey: this.roleKey,
        agentName: this.name,
        durationMs,
        score: gateReport.score,
        summary: `Backend BUILD ${gateReport.passed ? 'OK' : 'WARN'} (${gateReport.score}/100)`
      });
      this.missionContext.setArtifact('backendFiles', filesWritten);
      this.missionContext.setArtifact('backendEndpoints', endpoints);
      this.missionContext.setArtifact('backendQualityGate', gateReport);
      await this.missionContext.save();
    }

    return {
      artifactName: 'backendFiles',
      data: output,
      evaluation: gateReport,
      filesWritten
    };
  }
}
