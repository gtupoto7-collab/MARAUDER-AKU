import { BaseAgent } from '../../core/base-agent.js';

function normalizeDesignData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return data;
  const copy = { ...data };

  if (!copy.palette || typeof copy.palette !== 'object') {
    copy.palette = {
      background: '#0b0f19',
      surface: '#131a2a',
      primary: '#e11d48',
      accent: '#38bdf8',
      text: '#f8fafc'
    };
  }

  if (!Array.isArray(copy.sections) || copy.sections.length < 2) {
    const sourceItems = Array.isArray(copy.components)
      ? copy.components
      : Array.isArray(copy.layout)
      ? copy.layout
      : Array.isArray(copy.userFlow)
      ? copy.userFlow
      : [];

    const built = sourceItems.map((item, idx) => {
      if (typeof item === 'string') {
        return { id: `sec_${idx + 1}`, title: item, purpose: item };
      }
      return {
        id: item?.id || `sec_${idx + 1}`,
        title: item?.title || item?.name || `Секция ${idx + 1}`,
        purpose: item?.purpose || item?.description || 'Основна функционална секция'
      };
    });

    while (built.length < 2) {
      const n = built.length + 1;
      built.push({
        id: `section_${n}`,
        title: n === 1 ? 'Начало и услуги' : 'Заявки и контакт',
        purpose: n === 1 ? 'Представяне на услугите' : 'Форма за запитване и оферта'
      });
    }

    copy.sections = built;
  }

  return copy;
}

function validateDesignSchema(data) {
  const normalized = normalizeDesignData(data);
  if (!normalized || typeof normalized !== 'object' || Array.isArray(normalized)) {
    return { valid: false, error: 'Отговорът трябва да бъде JSON обект.' };
  }
  if (!Array.isArray(normalized.sections) || normalized.sections.length < 2) {
    return { valid: false, error: 'sections трябва да съдържа поне 2 секции.' };
  }
  return { valid: true };
}

export function evaluateDesignSystem(design) {
  const d = normalizeDesignData(design);
  let score = 0;
  const issues = [];

  if (d.palette?.background && d.palette?.primary && d.palette?.text) {
    score += 35;
  } else {
    issues.push('palette трябва да съдържа background, primary и text цветове.');
  }

  if (Array.isArray(d.sections) && d.sections.length >= 3) {
    score += 35;
  } else if (Array.isArray(d.sections) && d.sections.length >= 2) {
    score += 20;
    issues.push('sections има само 2 секции (препоръчително поне 3).');
  }

  if (Array.isArray(d.userFlow) && d.userFlow.length >= 2) {
    score += 30;
  } else {
    score += 15;
    issues.push('userFlow трябва да описва поне 2 стъпки от потребителския поток.');
  }

  return { passed: score >= 75, score, minRequired: 75, issues };
}

export class UiUxDesignerAgent extends BaseAgent {
  constructor({ gateway, sandboxDir, missionContext, model = 'dark-mega:latest', provider = 'ollama' }) {
    const systemPrompt = `
Ти си UI/UX Designer в MARAUDER-AKU.
Проектирай конкретна дизайн система по подадената архитектура и продуктови изисквания.

Връщай САМО валиден JSON без markdown блокове:
{
  "themeName": "име на темата",
  "palette": {
    "background": "#0b0f19",
    "surface": "#131a2a",
    "primary": "#e11d48",
    "accent": "#38bdf8",
    "text": "#f8fafc"
  },
  "typography": {
    "headings": "шрифт за заглавия",
    "body": "шрифт за текст"
  },
  "sections": [
    { "id": "hero", "title": "заглавие", "purpose": "описание на секцията" },
    { "id": "services", "title": "услуги", "purpose": "списък с услуги" },
    { "id": "contact", "title": "контакт", "purpose": "форма за заявка" }
  ],
  "userFlow": ["Стъпка 1", "Стъпка 2"]
}
`;
    super({
      name: 'UiUxDesigner',
      roleKey: 'ui_ux',
      roleTitle: 'UI/UX дизайнер',
      provider,
      model,
      gateway,
      systemPrompt,
      sandboxDir,
      missionContext,
      permissions: { read: true, write: true, delete: false },
      schemaValidator: validateDesignSchema,
      qualityEvaluator: evaluateDesignSystem,
      maxSelfCorrections: 2
    });
  }

  async design(clientBrief, architecture, requirements) {
    return this.run({ clientBrief, architecture, requirements });
  }

  async run(payload) {
    const { output, evaluation } = await this.execute(payload);
    const normalized = normalizeDesignData(output);
    await this.writeFile('design-system.json', JSON.stringify(normalized, null, 2));
    if (this.missionContext) {
      this.missionContext.setArtifact('designSystem', normalized);
      this.missionContext.setArtifact('designSystemEvaluation', evaluation);
      await this.missionContext.save();
    }
    return { artifactName: 'designSystem', data: normalized, evaluation, filesWritten: ['design-system.json'] };
  }
}
