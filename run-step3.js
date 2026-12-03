import path from 'path';
import { ModelGateway } from './llm/model-gateway.js';
import { ModelSelector } from './llm/model-selector.js';
import { QualityEvaluator } from './evaluations/quality-evaluator.js';
import { MissionContext } from './core/mission-context.js';
import { ProjectArchitectAgent } from './agents/architect/architect-agent.js';
import { ProductAnalystAgent } from './agents/product-analyst/analyst-agent.js';
import { UiUxDesignerAgent } from './agents/ui-ux/uiux-agent.js';

async function main() {
  const missionId = `mission_${Date.now()}`;
  const sandboxDir = path.join(process.cwd(), 'sandbox', missionId);
  const clientBrief = process.argv.slice(2).join(' ') ||
    'Уеб приложение за управление на заявки и оферти за малък сервиз с форма за контакт и списък с услуги.';

  const missionContext = new MissionContext({ missionId, clientBrief, sandboxDir });
  await missionContext.init();

  const gateway = new ModelGateway();
  const selector = new ModelSelector();
  const evaluator = new QualityEvaluator(80);

  const architect = new ProjectArchitectAgent({
    gateway,
    sandboxDir,
    missionContext,
    qualityEvaluator: evaluator,
    model: selector.getModelForRole('architect')
  });

  const analyst = new ProductAnalystAgent({
    gateway,
    sandboxDir,
    missionContext,
    model: selector.getModelForRole('analyst')
  });

  const uiux = new UiUxDesignerAgent({
    gateway,
    sandboxDir,
    missionContext,
    model: selector.getModelForRole('ui_ux')
  });

  const { blueprint, evaluation: archEval } = await architect.plan(clientBrief);
  console.log('\n[1/3 ARCHITECT] Score:', archEval.score);

  const { requirements, evaluation: reqEval } = await analyst.analyze(clientBrief, blueprint);
  console.log('[2/3 ANALYST] Score:', reqEval.score);

  const { designSystem, evaluation: uiEval } = await uiux.design(clientBrief, blueprint, requirements);
  console.log('[3/3 UI/UX] Score:', uiEval.score);

  console.log('\n=== DESIGN SYSTEM ===');
  console.log(JSON.stringify(designSystem, null, 2));
  console.log(`\nMission artifacts saved in: ${sandboxDir}`);
}

main().catch((err) => {
  console.error('❌ ERROR:', err.message);
  process.exit(1);
});
