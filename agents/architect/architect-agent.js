import { BaseAgent } from '../../core/base-agent.js';
import { evaluateArchitecture } from '../../evaluations/quality-evaluator.js';

function validateBlueprintSchema(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { valid: false, error: 'Отговорът трябва да бъде JSON обект.' };
  }
  const required = ['projectName', 'summary', 'techStack', 'folderStructure', 'tasks'];
  for (const key of required) {
    if (!(key in data)) {
      return { valid: false, error: `Липсва задължително поле: ${key}` };
    }
  }
  if (!Array.isArray(data.techStack) || !Array.isArray(data.folderStructure)) {
    return { valid: false, error: 'techStack и folderStructure трябва да бъдат масиви.' };
  }
  if (!data.tasks || typeof data.tasks !== 'object' || Array.isArray(data.tasks)) {
    return { valid: false, error: 'tasks трябва да бъде обект.' };
  }
  return { valid: true };
}

export class ProjectArchitectAgent extends BaseAgent {
  constructor({ gateway, sandboxDir, missionContext, qualityEvaluator = evaluateArchitecture, model = 'marauder-coder:latest', provider = 'ollama' }) {
    const evaluatorFn = typeof qualityEvaluator === 'function'
      ? qualityEvaluator
      : (out) => qualityEvaluator.evaluateArchitecture(out);

    const systemPrompt = `
Ти си Project Architect в MARAUDER-AKU.
Задачата ти е да проектираш реалистична, конкретна и проверима софтуерна архитектура по заявка на клиента.

Връщай САМО валиден JSON без markdown блокове:
{
  "projectName": "kebab-case-ime",
  "summary": "конкретно техническо резюме на системата",
  "techStack": ["технология 1", "технология 2"],
  "folderStructure": ["път/до/файл1", "път/до/файл2"],
  "tasks": {
    "analyst": "ключови изисквания и потребителски сценарии",
    "ui_ux": "визуална система, layout и UX поток",
    "frontend": "компоненти, състояние и взаимодействия",
    "backend": "API, бизнес логика или 'none'",
    "database": "схема/модели или 'none'"
  }
}
`;

    super({
      name: 'ProjectArchitect',
      roleKey: 'architect',
      roleTitle: 'Софтуерен архитект',
      provider,
      model,
      gateway,
      systemPrompt,
      sandboxDir,
      missionContext,
      permissions: { read: true, write: true, delete: false },
      schemaValidator: validateBlueprintSchema,
      qualityEvaluator: evaluatorFn,
      maxSelfCorrections: 2
    });
  }

  async plan(clientBrief) {
    const { output, evaluation } = await this.execute(clientBrief);
    await this.writeFile('architecture-blueprint.json', JSON.stringify(output, null, 2));
    if (this.missionContext) {
      this.missionContext.setArtifact('architecture', output);
      this.missionContext.setArtifact('architectureEvaluation', evaluation);
      await this.missionContext.save();
    }
    return { blueprint: output, evaluation };
  }

  async run(payload) {
    const clientBrief = typeof payload === 'string'
      ? payload
      : (payload?.clientBrief || payload?.brief || '');
    return this.plan(clientBrief);
  }
}
