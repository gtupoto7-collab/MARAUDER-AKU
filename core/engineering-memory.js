import fs from 'fs/promises';
import path from 'path';

export class EngineeringMemory {
  constructor({ memoryDir = path.join(process.cwd(), 'memory') } = {}) {
    this.memoryDir = path.resolve(memoryDir);
    this.errorsPath = path.join(this.memoryDir, 'errors.json');
    this.repairsPath = path.join(this.memoryDir, 'repairs.json');
    this.modelsPath = path.join(this.memoryDir, 'model-performance.json');

    this.errors = [];
    this.repairs = [];
    this.models = {};
  }

  async _readJsonSafe(filePath, fallback) {
    try {
      const raw = await fs.readFile(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed ?? fallback;
    } catch {
      return fallback;
    }
  }

  async init() {
    await fs.mkdir(this.memoryDir, { recursive: true });
    this.errors = await this._readJsonSafe(this.errorsPath, []);
    this.repairs = await this._readJsonSafe(this.repairsPath, []);
    this.models = await this._readJsonSafe(this.modelsPath, {});
    await this.save();
  }

  _normalizeProblemKey(category = 'general', error = '') {
    const clean = String(error)
      .toLowerCase()
      .replace(/\[[^\]]+\]/g, '')
      .replace(/[^a-zа-я0-9]+/gi, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60);
    return `${String(category).toLowerCase()}:${clean || 'unknown_issue'}`;
  }

  async recordIssues(issues = [], missionId = null) {
    if (!Array.isArray(issues) || issues.length === 0) return;

    for (const issue of issues) {
      const category = String(issue?.category || 'general').toLowerCase();
      const severity = String(issue?.severity || 'medium').toLowerCase();
      const file = String(issue?.file || '.');
      const message = String(issue?.error || 'Неуточнена грешка');
      const problemKey = this._normalizeProblemKey(category, message);

      let existing = this.errors.find((e) => e.problemKey === problemKey);
      if (!existing) {
        existing = {
          problemKey,
          category,
          severity,
          sampleError: message,
          files: [],
          occurrences: 0,
          lastSeenMission: missionId,
          lastSeenAt: null
        };
        this.errors.push(existing);
      }

      existing.occurrences += 1;
      existing.severity = severity;
      existing.lastSeenMission = missionId || existing.lastSeenMission;
      existing.lastSeenAt = new Date().toISOString();
      if (file && !existing.files.includes(file)) {
        existing.files.push(file);
      }
    }

    await this.save();
  }

  async recordRepairOutcome({ targetRole, issues = [], solution = '', succeeded = false, missionId = null }) {
    const primaryIssue = issues[0]?.error || 'Поправка след неуспешна верификация';
    const category = issues[0]?.category || targetRole || 'general';
    const problemKey = this._normalizeProblemKey(category, primaryIssue);
    const fixSummary = solution || `Насочен ремонт чрез ${targetRole}`;

    let entry = this.repairs.find(
      (r) => r.problemKey === problemKey && r.targetRole === targetRole
    );

    if (!entry) {
      entry = {
        problemKey,
        problem: primaryIssue,
        targetRole,
        solution: fixSummary,
        attempts: 0,
        successes: 0,
        successRate: 0,
        lastMission: missionId,
        updatedAt: null
      };
      this.repairs.push(entry);
    }

    entry.attempts += 1;
    if (succeeded) {
      entry.successes += 1;
    }
    entry.solution = fixSummary;
    entry.successRate = Number((entry.successes / Math.max(1, entry.attempts)).toFixed(2));
    entry.lastMission = missionId || entry.lastMission;
    entry.updatedAt = new Date().toISOString();

    await this.save();
  }

  async recordModelResult({ model, role = 'default', durationMs = 0, ok = false, timedOut = false }) {
    if (!model) return;
    const key = String(model);
    if (!this.models[key]) {
      this.models[key] = {
        model: key,
        roles: {},
        runs: 0,
        successes: 0,
        failures: 0,
        timeouts: 0,
        totalDurationMs: 0,
        avgDurationMs: 0,
        successRate: 0,
        updatedAt: null
      };
    }

    const m = this.models[key];
    m.runs += 1;
    if (ok) m.successes += 1;
    else m.failures += 1;
    if (timedOut) m.timeouts += 1;

    const safeDuration = Math.max(0, Number(durationMs) || 0);
    m.totalDurationMs += safeDuration;
    m.avgDurationMs = Math.round(m.totalDurationMs / Math.max(1, m.runs));
    m.successRate = Number((m.successes / Math.max(1, m.runs)).toFixed(2));
    m.updatedAt = new Date().toISOString();

    if (!m.roles[role]) {
      m.roles[role] = { runs: 0, successes: 0, failures: 0 };
    }
    m.roles[role].runs += 1;
    if (ok) m.roles[role].successes += 1;
    else m.roles[role].failures += 1;

    await this.save();
  }

  getHintsForGoal(limit = 5) {
    const topRepairs = [...this.repairs]
      .sort((a, b) => b.successRate - a.successRate || b.successes - a.successes)
      .slice(0, limit)
      .map((r) => ({
        problem: r.problem,
        targetRole: r.targetRole,
        solution: r.solution,
        successRate: r.successRate
      }));

    const topErrors = [...this.errors]
      .sort((a, b) => b.occurrences - a.occurrences)
      .slice(0, limit)
      .map((e) => ({
        category: e.category,
        error: e.sampleError,
        occurrences: e.occurrences
      }));

    return { topErrors, topRepairs };
  }

  async save() {
    await Promise.all([
      fs.writeFile(this.errorsPath, JSON.stringify(this.errors, null, 2), 'utf8'),
      fs.writeFile(this.repairsPath, JSON.stringify(this.repairs, null, 2), 'utf8'),
      fs.writeFile(this.modelsPath, JSON.stringify(this.models, null, 2), 'utf8')
    ]);
  }
}
