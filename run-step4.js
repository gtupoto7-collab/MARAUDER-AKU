import path from 'path';
import { ModelGateway } from './llm/model-gateway.js';
import { ModelSelector } from './llm/model-selector.js';
import { QualityEvaluator } from './evaluations/quality-evaluator.js';
import { MissionContext } from './core/mission-context.js';
import { ProjectArchitectAgent } from './agents/architect/architect-agent.js';
import { ProductAnalystAgent } from './agents/product-analyst/analyst-agent.js';
import { UiUxDesignerAgent } from './agents/ui-ux/uiux-agent.js';
import { FrontendEngineerAgent } from './agents/frontend/frontend-agent.js';

async function main() {
  const missionId = `mission_${Date.now()}`;
  const sandboxDir = path.join(process.cwd(), 'sandbox', missionId);
  const clientBrief = process.argv.slice(2).join(' ') ||
    'Уеб приложение за управление на заявки и оферти за малък сервиз с форма за контакт и списък с услуги.';

  const missionContext = new MissionContext({ missionId, clientBrief, sandboxDir });
  await missionContext.init();

  const gateway = new ModelGateway({ timeoutMs: 240000 });
  const selector = new ModelSelector();
  const evaluator = new QualityEvaluator(80);

  const architect = new ProjectArchitectAgent({
    gateway, sandboxDir, missionContext, qualityEvaluator: evaluator,
    model: selector.getModelForRole('architect')
  });
  const analyst = new ProductAnalystAgent({
    gateway, sandboxDir, missionContext,
    model: selector.getModelForRole('analyst')
  });
  const uiux = new UiUxDesignerAgent({
    gateway, sandboxDir, missionContext,
    model: selector.getModelForRole('ui_ux')
  });
  const frontend = new FrontendEngineerAgent({
    gateway, sandboxDir, missionContext,
    model: selector.getModelForRole('frontend')
  });

  const { blueprint } = await architect.plan(clientBrief);
  const { requirements } = await analyst.analyze(clientBrief, blueprint);
  const { data: designSystem } = await uiux.design(clientBrief, blueprint, requirements);
  const feResult = await frontend.run({ clientBrief, architecture: blueprint, requirements, designSystem });

  console.log(`\n✅ Frontend Code Gate: ${feResult.evaluation.score}/100`);
  console.log(`📁 Files: ${feResult.filesWritten.join(', ')}`);
  console.log(`📂 Sandbox: ${sandboxDir}`);
}

main().catch((err) => {
  console.error('❌ ERROR:', err.message);
  process.exit(1);
});
