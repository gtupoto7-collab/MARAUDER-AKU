import fs from 'fs/promises';
import path from 'path';

export class BaseAgent {
  constructor({
    name,
    roleKey,
    roleTitle,
    provider = 'ollama',
    model,
    gateway,
    systemPrompt,
    sandboxDir,
    missionContext = null,
    permissions = { read: true, write: true, delete: false },
    schemaValidator = null,
    qualityEvaluator = null,
    maxSelfCorrections = 2
  }) {
    if (!name || !roleKey || !gateway || !systemPrompt || !sandboxDir) {
      throw new Error('BaseAgent изисква name, roleKey, gateway, systemPrompt и sandboxDir.');
    }

    this.name = name;
    this.roleKey = roleKey;
    this.roleTitle = roleTitle || roleKey;
    this.provider = provider;
    this.model = model;
    this.gateway = gateway;
    this.systemPrompt = systemPrompt;
    this.sandboxDir = path.resolve(sandboxDir);
    this.missionContext = missionContext;
    this.permissions = {
      read: Boolean(permissions.read),
      write: Boolean(permissions.write),
      delete: Boolean(permissions.delete)
    };
    this.schemaValidator = schemaValidator;
    this.qualityEvaluator = qualityEvaluator;
    this.maxSelfCorrections = maxSelfCorrections;
    this.memory = [];
  }

  _resolveSafePath(relativePath) {
    if (!relativePath || typeof relativePath !== 'string') {
      throw new Error(`[SECURITY] Невалиден файлов път от ${this.name}`);
    }
    const targetPath = path.resolve(this.sandboxDir, relativePath);
    const relativeToSandbox = path.relative(this.sandboxDir, targetPath);

    if (relativeToSandbox.startsWith('..') || path.isAbsolute(relativeToSandbox)) {
      throw new Error(`🚨 [SANDBOX VIOLATION] ${this.name} опита достъп извън sandbox: "${relativePath}"`);
    }
    return targetPath;
  }

  async _auditLog(action, target, status, details = '') {
    try {
      const logDir = path.resolve(process.cwd(), 'logs');
      await fs.mkdir(logDir, { recursive: true });
      const auditFile = path.join(logDir, 'audit.jsonl');
      const record = {
        timestamp: new Date().toISOString(),
        missionId: this.missionContext?.missionId || null,
        agent: this.name,
        roleKey: this.roleKey,
        model: this.model,
        action,
        target,
        status,
        details
      };
      await fs.appendFile(auditFile, JSON.stringify(record) + '\n', 'utf-8');
    } catch (err) {
      console.error(`[${this.name}] Audit log error:`, err.message);
    }
  }

  async writeFile(relativePath, content) {
    if (!this.permissions.write) {
      await this._auditLog('writeFile', relativePath, 'DENIED', 'No write permission');
      throw new Error(`⛔ [PERMISSION DENIED] ${this.name} няма право да записва файлове.`);
    }
    const safePath = this._resolveSafePath(relativePath);
    await fs.mkdir(path.dirname(safePath), { recursive: true });
    await fs.writeFile(safePath, content, 'utf-8');
    await this._auditLog('writeFile', relativePath, 'OK', `bytes=${Buffer.byteLength(content, 'utf-8')}`);
    return safePath;
  }

  async readFile(relativePath) {
    if (!this.permissions.read) {
      await this._auditLog('readFile', relativePath, 'DENIED', 'No read permission');
      throw new Error(`⛔ [PERMISSION DENIED] ${this.name} няма право да чете файлове.`);
    }
    const safePath = this._resolveSafePath(relativePath);
    const content = await fs.readFile(safePath, 'utf-8');
    await this._auditLog('readFile', relativePath, 'OK');
    return content;
  }

  async execute(taskInput) {
    const startTime = Date.now();
    let currentPrompt = typeof taskInput === 'string'
      ? taskInput
      : JSON.stringify(taskInput, null, 2);

    let lastEvaluation = null;

    for (let cycle = 0; cycle <= this.maxSelfCorrections; cycle++) {
      const output = await this.gateway.generate({
        provider: this.provider,
        model: this.model,
        systemPrompt: this.systemPrompt,
        userPrompt: currentPrompt,
        jsonMode: true,
        schemaValidator: this.schemaValidator
      });

      if (!this.qualityEvaluator) {
        const durationMs = Date.now() - startTime;
        this.memory.push({ timestamp: new Date().toISOString(), input: taskInput, output, evaluation: null });
        if (this.missionContext) {
          this.missionContext.recordStep({ roleKey: this.roleKey, agentName: this.name, durationMs });
          await this.missionContext.save();
        }
        await this._auditLog('execute', this.roleKey, 'OK', `durationMs=${durationMs}`);
        return { output, evaluation: null };
      }

      const evaluation = await this.qualityEvaluator(output);
      lastEvaluation = evaluation;

      if (evaluation.passed) {
        const durationMs = Date.now() - startTime;
        this.memory.push({ timestamp: new Date().toISOString(), input: taskInput, output, evaluation });
        if (this.missionContext) {
          this.missionContext.recordStep({
            roleKey: this.roleKey,
            agentName: this.name,
            durationMs,
            score: evaluation.score,
            summary: `Approved (${evaluation.score}/100)`
          });
          await this.missionContext.save();
        }
        await this._auditLog('execute', this.roleKey, 'APPROVED', `score=${evaluation.score}, durationMs=${durationMs}`);
        return { output, evaluation };
      }

      await this._auditLog(
        'selfCorrect',
        this.roleKey,
        'RETRY',
        `attempt=${cycle + 1}/${this.maxSelfCorrections}, score=${evaluation.score}, issues=${evaluation.issues.join(' | ')}`
      );

      if (cycle < this.maxSelfCorrections) {
        currentPrompt = [
          'ПЪРВОНАЧАЛНА ЗАДАЧА:',
          typeof taskInput === 'string' ? taskInput : JSON.stringify(taskInput, null, 2),
          '',
          'ПРЕДИШНИЯТ ТИ ОТГОВОР НЕ МИНА QUALITY GATE:',
          `Оценка: ${evaluation.score}/${evaluation.minRequired}`,
          `Проблеми за поправка: ${evaluation.issues.join('; ')}`,
          '',
          'Генерирай КОРИГИРАН и ПЪЛЕН JSON отговор, който отстранява всички изброени проблеми.'
        ].join('\n');
      }
    }

    await this._auditLog('execute', this.roleKey, 'REJECTED', `finalScore=${lastEvaluation?.score ?? 0}`);
    throw new Error(
      `[${this.name}] Провали Quality Gate след ${this.maxSelfCorrections + 1} опита (Score: ${lastEvaluation?.score ?? 0}/${lastEvaluation?.minRequired ?? 80}): ${(lastEvaluation?.issues || []).join(' | ')}`
    );
  }

  // Единен интерфейс за всички агенти в конвейера
  async run(payload) {
    throw new Error(`Агент ${this.name} трябва да имплементира метода run(payload).`);
  }
}
