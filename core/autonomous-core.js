export class AutonomousCore {
  constructor({
    gateway,
    selector,
    missionContext,
    agentRegistry = {},
    verifier = null,
    repairHandlers = {},
    maxRepairs = 2
  }) {
    this.gateway = gateway;
    this.selector = selector;
    this.missionContext = missionContext;
    this.agentRegistry = agentRegistry;
    this.verifier = verifier;
    this.repairHandlers = repairHandlers;
    this.maxRepairs = maxRepairs;
  }

  _defaultOrderedSteps(goal) {
    const allowed = Object.keys(this.agentRegistry);
    const preferredOrder = ['architect', 'analyst', 'ui_ux', 'frontend', 'backend', 'database', 'security', 'qa'];
    const steps = preferredOrder
      .filter((role) => allowed.includes(role))
      .map((role) => ({
        agent: role,
        reason: `Стандартна стъпка за целта: ${goal}`
      }));

    return steps.length > 0
      ? steps
      : allowed.map((role) => ({ agent: role, reason: 'Регистриран агент' }));
  }

  _sanitizeAndOrderPlan(proposedSteps, goal) {
    const allowedSet = new Set(Object.keys(this.agentRegistry));
    const canonicalOrder = ['architect', 'analyst', 'ui_ux', 'frontend', 'backend', 'database', 'security', 'qa'];

    if (!Array.isArray(proposedSteps) || proposedSteps.length === 0) {
      return this._defaultOrderedSteps(goal);
    }

    const validMap = new Map();
    for (const item of proposedSteps) {
      const role = String(item?.agent || '').trim();
      if (allowedSet.has(role) && !validMap.has(role)) {
        validMap.set(role, {
          agent: role,
          reason: String(item?.reason || `Изпълнение на роля ${role}`).trim()
        });
      }
    }

    if (validMap.size === 0) {
      return this._defaultOrderedSteps(goal);
    }

    const ordered = [];
    for (const role of canonicalOrder) {
      if (validMap.has(role)) {
        ordered.push(validMap.get(role));
        validMap.delete(role);
      }
    }
    for (const remaining of validMap.values()) {
      ordered.push(remaining);
    }

    return ordered;
  }

  _groupIssuesByCategory(issues = [], failures = []) {
    const grouped = {
      architect: [],
      frontend: [],
      backend: [],
      database: [],
      security: []
    };

    if (Array.isArray(issues) && issues.length > 0) {
      for (const issue of issues) {
        const cat = String(issue?.category || 'frontend').toLowerCase();
        if (cat === 'architecture') {
          grouped.architect.push(issue);
        } else if (grouped[cat]) {
          grouped[cat].push(issue);
        } else {
          grouped.frontend.push(issue);
        }
      }
      return grouped;
    }

    for (const f of failures) {
      const lower = String(f).toLowerCase();
      if (lower.includes('backend') || lower.includes('api') || lower.includes('сървър')) {
        grouped.backend.push({ category: 'backend', severity: 'medium', file: '.', error: f });
      } else if (lower.includes('architect') || lower.includes('kebab-case-ime')) {
        grouped.architect.push({ category: 'architecture', severity: 'high', file: '.', error: f });
      } else {
        grouped.frontend.push({ category: 'frontend', severity: 'medium', file: '.', error: f });
      }
    }

    return grouped;
  }

  async planGoal(goal) {
    this.missionContext.setStatus('planning');
    this.missionContext.recordObservation('core', `Получена цел: "${goal}"`);

    const availableRoles = Object.keys(this.agentRegistry);
    let planSteps = this._defaultOrderedSteps(goal);

    if (this.gateway && availableRoles.length > 0) {
      try {
        const model = this.selector?.getModelForRole
          ? this.selector.getModelForRole('analyst')
          : 'llama3.2:latest';

        const response = await this.gateway.generate({
          provider: 'ollama',
          model,
          systemPrompt: `
Ти си Autonomous Planner в MARAUDER-AKU.
Избери кои агенти да се изпълнят за постигане на целта.
Разрешени агенти: ${availableRoles.join(', ')}.
Върни САМО валиден JSON във формата:
{
  "steps": [
    { "agent": "architect", "reason": "кратка причина" }
  ]
}
`,
          userPrompt: `Цел: ${goal}`,
          jsonMode: true
        });

        planSteps = this._sanitizeAndOrderPlan(response?.steps, goal);
        this.missionContext.recordDecision(
          `Избран план (${planSteps.map((s) => s.agent).join(' -> ')})`,
          'LLM планът е валидиран и подреден по зависимости'
        );
      } catch (err) {
        this.missionContext.recordError('planning', err.message);
        this.missionContext.recordDecision(
          `Резервен план (${planSteps.map((s) => s.agent).join(' -> ')})`,
          'Използван детерминистичен план след грешка при планиране'
        );
      }
    }

    this.missionContext.setPlan(planSteps);
    await this.missionContext.save();
    return planSteps;
  }

  async run({ goal }) {
    const finalGoal = String(goal || this.missionContext.clientBrief || '').trim();
    if (!finalGoal) {
      throw new Error('Липсва цел (goal) за автономно изпълнение.');
    }

    const plan = await this.planGoal(finalGoal);
    this.missionContext.setStatus('executing');
    await this.missionContext.save();

    for (let i = 0; i < plan.length; i++) {
      this.missionContext.setCurrentStep(i);
      const step = plan[i];
      const handler = this.agentRegistry[step.agent];

      if (typeof handler !== 'function') {
        this.missionContext.recordError('execute', `Липсва handler за агент "${step.agent}"`);
        continue;
      }

      this.missionContext.recordObservation('executor', `Стартиране на агент "${step.agent}": ${step.reason}`);
      await this.missionContext.save();

      try {
        await handler({
          goal: finalGoal,
          missionContext: this.missionContext
        });
        this.missionContext.recordObservation('executor', `Завърши успешно агент "${step.agent}"`);
      } catch (err) {
        this.missionContext.recordError(step.agent, err.message);
        this.missionContext.recordObservation('executor', `Грешка в агент "${step.agent}": ${err.message}`);
      }

      await this.missionContext.save();
    }

    let verificationResult = { passed: true, score: 100, issues: [], failures: [] };

    if (typeof this.verifier === 'function') {
      this.missionContext.setStatus('verifying');
      await this.missionContext.save();

      for (let attempt = 0; attempt <= this.maxRepairs; attempt++) {
        verificationResult = await this.verifier({
          goal: finalGoal,
          missionContext: this.missionContext
        });

        this.missionContext.recordObservation(
          'verifier',
          `Проверка #${attempt + 1}: ${verificationResult?.passed ? 'PASS' : 'FAIL'} (score: ${verificationResult?.score ?? 'n/a'}, issues: ${(verificationResult?.issues || []).length})`
        );

        if (verificationResult?.passed) {
          break;
        }

        if (attempt >= this.maxRepairs) {
          this.missionContext.recordError(
            'repair',
            `Достигнат лимит от ${this.maxRepairs} repair цикъла без пълен PASS.`
          );
          break;
        }

        this.missionContext.setStatus('repairing');
        const allIssues = verificationResult?.issues || [];
        const failures = verificationResult?.failures || [];
        const grouped = this._groupIssuesByCategory(allIssues, failures);

        let repairedAny = false;
        const repairOrder = ['architect', 'frontend', 'backend', 'database', 'security'];

        for (const targetRole of repairOrder) {
          const roleIssues = grouped[targetRole] || [];
          const repairFn = this.repairHandlers[targetRole];

          if (roleIssues.length > 0 && typeof repairFn === 'function') {
            const roleFailures = roleIssues.map(
              (iss) => `[${iss.category}/${iss.severity}] ${iss.file}: ${iss.error}`
            );

            this.missionContext.recordDecision(
              `Насочен Repair #${attempt + 1} за "${targetRole}" (${roleIssues.length} проблема)`,
              roleFailures.join(' | ')
            );

            await repairFn({
              goal: finalGoal,
              issues: roleIssues,
              failures: roleFailures,
              allIssues,
              attempt: attempt + 1,
              missionContext: this.missionContext
            });

            this.missionContext.recordRepair(
              targetRole,
              `Поправени ${roleIssues.length} проблема в ${targetRole}`,
              attempt + 1
            );
            repairedAny = true;
          }
        }

        if (!repairedAny && typeof this.repairHandlers.frontend === 'function') {
          this.missionContext.recordDecision(
            `Fallback Repair #${attempt + 1} за "frontend"`,
            failures.join(' | ') || 'Общ ремонт след неуспешна проверка'
          );
          await this.repairHandlers.frontend({
            goal: finalGoal,
            issues: allIssues,
            failures,
            allIssues,
            attempt: attempt + 1,
            missionContext: this.missionContext
          });
          this.missionContext.recordRepair(
            'frontend',
            `Изпълнен fallback repair след ${failures.length} забележки`,
            attempt + 1
          );
          repairedAny = true;
        }

        if (!repairedAny) {
          break;
        }

        this.missionContext.setStatus('verifying');
        await this.missionContext.save();
      }
    }

    this.missionContext.setStatus(verificationResult?.passed ? 'done' : 'completed_with_issues');
    await this.missionContext.save();

    return {
      status: this.missionContext.status,
      plan,
      verification: verificationResult,
      missionContext: this.missionContext
    };
  }
}
