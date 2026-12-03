import fs from 'fs/promises';
import path from 'path';

export class MissionContext {
  constructor({ missionId, clientBrief, sandboxDir }) {
    this.missionId = missionId;
    this.clientBrief = clientBrief;
    this.sandboxDir = path.resolve(sandboxDir);
    this.createdAt = new Date().toISOString();
    this.status = 'planning';
    this.currentStep = 0;
    this.plan = [];
    this.decisions = [];
    this.observations = [];
    this.errors = [];
    this.successfulRepairs = [];
    this.artifacts = {};
    this.history = [];
    this.metrics = {};
  }

  async init() {
    await fs.mkdir(this.sandboxDir, { recursive: true });
    await this.save();
  }

  setStatus(status) {
    this.status = status;
  }

  setPlan(steps = []) {
    this.plan = Array.isArray(steps) ? steps : [];
    this.currentStep = 0;
  }

  setCurrentStep(index) {
    this.currentStep = index;
  }

  recordDecision(decision, reason = '') {
    this.decisions.push({
      timestamp: new Date().toISOString(),
      decision,
      reason
    });
  }

  recordObservation(source, detail) {
    this.observations.push({
      timestamp: new Date().toISOString(),
      source,
      detail
    });
  }

  recordError(stage, message, meta = null) {
    this.errors.push({
      timestamp: new Date().toISOString(),
      stage,
      message,
      meta
    });
  }

  recordRepair(target, fixSummary, attempt = 1) {
    this.successfulRepairs.push({
      timestamp: new Date().toISOString(),
      target,
      fixSummary,
      attempt
    });
  }

  recordStep({ roleKey, agentName, durationMs, score = null, summary = '' }) {
    const entry = {
      timestamp: new Date().toISOString(),
      roleKey,
      agentName,
      durationMs,
      score,
      summary
    };
    this.history.push(entry);

    if (!this.metrics[roleKey]) {
      this.metrics[roleKey] = { runs: 0, totalDurationMs: 0, lastScore: null };
    }
    this.metrics[roleKey].runs += 1;
    this.metrics[roleKey].totalDurationMs += durationMs;
    this.metrics[roleKey].lastScore = score;
  }

  setArtifact(key, value) {
    this.artifacts[key] = value;
  }

  getArtifact(key, fallback = null) {
    return Object.prototype.hasOwnProperty.call(this.artifacts, key)
      ? this.artifacts[key]
      : fallback;
  }

  async save() {
    const statePath = path.join(this.sandboxDir, 'mission-context.json');
    const payload = {
      missionId: this.missionId,
      clientBrief: this.clientBrief,
      createdAt: this.createdAt,
      updatedAt: new Date().toISOString(),
      status: this.status,
      currentStep: this.currentStep,
      plan: this.plan,
      decisions: this.decisions,
      observations: this.observations,
      errors: this.errors,
      successfulRepairs: this.successfulRepairs,
      metrics: this.metrics,
      history: this.history,
      artifacts: this.artifacts
    };
    await fs.writeFile(statePath, JSON.stringify(payload, null, 2), 'utf-8');
  }
}
