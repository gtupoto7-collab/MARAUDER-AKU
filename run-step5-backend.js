import path from 'path';
import { ModelGateway } from './llm/model-gateway.js';
import { ModelSelector } from './llm/model-selector.js';
import { MissionContext } from './core/mission-context.js';
import { evaluateArchitecture } from './evaluations/quality-evaluator.js';
import { ProjectArchitectAgent } from './agents/architect/architect-agent.js';
import { ProductAnalystAgent } from './agents/product-analyst/analyst-agent.js';
import { UiUxDesignerAgent } from './agents/ui-ux/uiux-agent.js';
import { FrontendEngineerAgent } from './agents/frontend/frontend-agent.js';
import { BackendEngineerAgent } from './agents/backend/backend-agent.js';

async function main() {
  const missionId = `mission_${Date.now()}`;
  const sandboxDir = path.join(process.cwd(), 'sandbox', missionId);
  const clientBrief =
    process.argv.slice(2).join(' ') ||
    'Уеб приложение за управление на заявки, услуги и оферти с API endpoints и база данни.';

  const missionContext = new MissionContext({ missionId, clientBrief, sandboxDir });
  await missionContext.init();

  const gateway = new ModelGateway({ timeoutMs: 120000 });
  const selector = new ModelSelector();

  const architect = new ProjectArchitectAgent({
    gateway, sandboxDir, missionContext,
    qualityEvaluator: evaluateArchitecture,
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
  const backend = new BackendEngineerAgent({
    gateway, sandboxDir, missionContext,
    model: selector.getModelForRole('backend')
  });

  const { blueprint } = await architect.plan(clientBrief);
  const { requirements } = await analyst.analyze(clientBrief, blueprint);
  const { data: designSystem } = await uiux.run({ clientBrief, architecture: blueprint, requirements });
  const feRes = await frontend.run({ clientBrief, architecture: blueprint, requirements, designSystem });
  const beRes = await backend.run({
    clientBrief,
    architecture: blueprint,
    requirements,
    designSystem,
    frontendFiles: feRes.filesWritten
  });

  console.log(`\n✅ Backend Quality Gate: ${beRes.evaluation.score}/100`);
  console.log(`📁 Backend files: ${beRes.filesWritten.join(', ')}`);
  console.log(`📂 Mission dir: ${sandboxDir}`);
}

main().catch((err) => {
  console.error('❌ BACKEND STEP ERROR:', err.message);
  process.exit(1);
});
