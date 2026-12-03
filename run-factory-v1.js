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
    'Уеб приложение за управление на заявки и оферти за автосервиз в Перник с тъмен модерен дизайн, списък с услуги, цени и интерактивна форма за записване на час.';

  console.log('🔥 MARAUDER-AKU SOFTWARE FACTORY STARTING...');
  console.log(`📁 Sandbox: ${sandboxDir}\n`);

  const missionContext = new MissionContext({ missionId, clientBrief, sandboxDir });
  await missionContext.init();

  const gateway = new ModelGateway({ timeoutMs: 120000 }); // 120 сек. за по-дълъг код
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

  // Стъпка 01: Project Architect
  const { blueprint, evaluation: archEval } = await architect.plan(clientBrief);
  console.log(`✅ [01 Architect] Score: ${archEval.score}/100`);

  // Стъпка 02: Product Analyst
  const { requirements, evaluation: reqEval } = await analyst.analyze(clientBrief, blueprint);
  console.log(`✅ [02 Analyst]   Score: ${reqEval.score}/100`);

  // Стъпка 03: UI/UX Designer
  const { evaluation: uiEval, data: designSystem } = await uiux.run({
    clientBrief, architecture: blueprint, requirements
  });
  console.log(`✅ [03 UI/UX]     Score: ${uiEval.score}/100`);

  // Стъпка 04: Frontend Engineer -> пише реални HTML/CSS/JS файлове!
  const { evaluation: feEval, filesWritten } = await frontend.run({
    clientBrief, architecture: blueprint, requirements, designSystem
  });
  console.log(`✅ [04 Frontend]  Score: ${feEval.score}/100 | Файлове: ${filesWritten.join(', ')}`);

  console.log(`\n🎉 ГОТОВ ПРОТОТИП В: ${path.join(sandboxDir, 'public', 'index.html')}`);
}

main().catch((err) => {
  console.error('\n❌ FACTORY ERROR:', err.message);
  process.exit(1);
});
