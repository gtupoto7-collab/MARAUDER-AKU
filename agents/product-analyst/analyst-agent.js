import { BaseAgent } from '../../core/base-agent.js';

function validateRequirementsSchema(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { valid: false, error: 'Отговорът трябва да бъде JSON обект.' };
  }
  if (!Array.isArray(data.userStories) || data.userStories.length < 2) {
    return { valid: false, error: 'userStories трябва да съдържа поне 2 потребителски сценария.' };
  }
  if (!Array.isArray(data.acceptanceCriteria) || data.acceptanceCriteria.length < 2) {
    return { valid: false, error: 'acceptanceCriteria трябва да съдържа поне 2 измерими критерия.' };
  }
  return { valid: true };
}

export function evaluateRequirements(spec) {
  let score = 0;
  const issues = [];

  if (Array.isArray(spec.userStories) && spec.userStories.length >= 3) {
    score += 35;
  } else {
    issues.push('Нужни са поне 3 ясни потребителски сценария (userStories).');
  }

  if (Array.isArray(spec.coreFeatures) && spec.coreFeatures.length >= 3) {
    score += 30;
  } else {
    issues.push('Нужни са поне 3 ключови функционалности (coreFeatures).');
  }

  if (Array.isArray(spec.acceptanceCriteria) && spec.acceptanceCriteria.length >= 3) {
    score += 35;
  } else {
    issues.push('Нужни са поне 3 проверими критерия за приемане (acceptanceCriteria).');
  }

  return { passed: score >= 80, score, minRequired: 80, issues };
}

export class ProductAnalystAgent extends BaseAgent {
  constructor({ gateway, sandboxDir, missionContext, model = 'llama3.2:latest', provider = 'ollama' }) {
    const systemPrompt = `
Ти си Product Analyst в MARAUDER-AKU.
Задачата ти е да превърнеш клиентската идея и архитектурния план в ясни продуктови изисквания, потребителски истории и проверими критерии за приемане.

Връщай САМО валиден JSON без markdown блокове:
{
  "productGoal": "кратка бизнес цел",
  "targetUsers": ["тип потребител 1", "тип потребител 2"],
  "coreFeatures": ["функционалност 1", "функционалност 2", "функционалност 3"],
  "userStories": ["Като [роля], искам [действие], за да [полза]."],
  "acceptanceCriteria": ["Конкретен проверим критерий."]
}
`;

    super({
      name: 'ProductAnalyst',
      roleKey: 'analyst',
      roleTitle: 'Продуктов анализатор',
      provider,
      model,
      gateway,
      systemPrompt,
      sandboxDir,
      missionContext,
      permissions: { read: true, write: true, delete: false },
      schemaValidator: validateRequirementsSchema,
      qualityEvaluator: evaluateRequirements,
      maxSelfCorrections: 2
    });
  }

  async analyze(clientBrief, architectureBlueprint) {
    const { output, evaluation } = await this.execute({ clientBrief, architecture: architectureBlueprint });
    await this.writeFile('requirements.json', JSON.stringify(output, null, 2));
    if (this.missionContext) {
      this.missionContext.setArtifact('requirements', output);
      this.missionContext.setArtifact('requirementsEvaluation', evaluation);
      await this.missionContext.save();
    }
    return { requirements: output, evaluation };
  }

  async run(payload) {
    return this.analyze(payload?.clientBrief, payload?.architecture);
  }
}
