import path from 'path';
import { ModelGateway } from './llm/model-gateway.js';
import { ModelSelector } from './llm/model-selector.js';
import { QualityEvaluator } from './evaluations/quality-evaluator.js';
import { MissionContext } from './core/mission-context.js';

import { ProjectArchitectAgent } from './agents/architect/architect-agent.js';
import { ProductAnalystAgent } from './agents/product-analyst/analyst-agent.js';
import { UiUxDesignerAgent } from './agents/ui-ux/uiux-agent.js';
import { FrontendEngineerAgent } from './agents/frontend/frontend-agent.js';
import { QaValidatorAgent } from './agents/qa/qa-agent.js';

async function main() {
  const missionId = `mission_${Date.now()}`;
  const sandboxDir = path.join(process.cwd(), 'sandbox', missionId);

  const clientBrief =
    process.argv.slice(2).join(' ') ||
    'Модерен професионален уебсайт за софтуерна компания с услуги, проекти, контакти и responsive дизайн.';

  console.log('\n🔥 MARAUDER-AKU SOFTWARE FACTORY v2');
  console.log('====================================');
  console.log(`Mission: ${missionId}`);
  console.log(`Sandbox: ${sandboxDir}\n`);

  const missionContext = new MissionContext({
    missionId,
    clientBrief,
    sandboxDir
  });

  await missionContext.init();

  const gateway = new ModelGateway({
    timeoutMs: 120000
  });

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

  const frontend = new FrontendEngineerAgent({
    gateway,
    sandboxDir,
    missionContext,
    model: selector.getModelForRole('frontend')
  });

  const qa = new QaValidatorAgent({
    gateway,
    sandboxDir,
    missionContext,
    model: selector.getModelForRole('qa')
  });

  // 01 ARCHITECT
  const { blueprint, evaluation: archEval } = await architect.plan(clientBrief);
  console.log(`✅ [01 Architect] ${archEval.score}/100`);

  // 02 PRODUCT ANALYST
  const { requirements, evaluation: reqEval } = await analyst.analyze(clientBrief, blueprint);
  console.log(`✅ [02 Analyst]   ${reqEval.score}/100`);

  // 03 UI/UX
  const uiResult = await uiux.run({
    clientBrief,
    architecture: blueprint,
    requirements
  });
  const designSystem = uiResult.data;
  console.log(`✅ [03 UI/UX]     ${uiResult.evaluation.score}/100`);

  // 04 FRONTEND
  let frontendResult = await frontend.run({
    clientBrief,
    architecture: blueprint,
    requirements,
    designSystem
  });
  console.log(`✅ [04 Frontend]  ${frontendResult.evaluation.score}/100`);

  // 05 QA + AUTOMATIC REPAIR LOOP
  const MAX_REPAIRS = 2;
  let repairCycles = 0;
  let qaReport = await qa.run();

  console.log(`🔎 [05 QA]        ${qaReport.status} ${qaReport.score}/100`);

  for (let repair = 1; repair <= MAX_REPAIRS && qaReport.status !== 'PASS'; repair++) {
    repairCycles = repair;
    console.log(`\n🔧 [REPAIR ${repair}/${MAX_REPAIRS}]`);
    console.log('Problems:');
    for (const failure of qaReport.failures) {
      console.log(`  - ${failure}`);
    }

    frontendResult = await frontend.repair({
      clientBrief,
      architecture: blueprint,
      requirements,
      designSystem,
      qaReport
    });

    console.log(`🛠️ [Frontend Repair] ${frontendResult.filesWritten.join(', ')}`);

    qaReport = await qa.run();
    console.log(`🔎 [QA after repair ${repair}] ${qaReport.status} ${qaReport.score}/100`);
  }

  missionContext.setArtifact('factoryV2Summary', {
    status: qaReport.status === 'PASS' ? 'PROJECT READY' : 'FAILED QA',
    repairCycles,
    scores: {
      architect: archEval.score,
      analyst: reqEval.score,
      ui_ux: uiResult.evaluation.score,
      frontend: frontendResult.evaluation.score,
      qa: qaReport.score
    },
    qaStatus: qaReport.status
  });
  await missionContext.save();

  if (qaReport.status !== 'PASS') {
    console.error('\n❌ FACTORY FAILED QA');
    console.error(`Final score: ${qaReport.score}/100`);
    process.exitCode = 1;
    return;
  }

  console.log('\n🎯 SOFTWARE FACTORY\n');
  console.log(`[01] Architect       ${archEval.score}/100 ✓`);
  console.log(`[02] Product Analyst ${reqEval.score}/100 ✓`);
  console.log(`[03] UI/UX           ${uiResult.evaluation.score}/100 ✓`);
  console.log(`[04] Frontend        ${frontendResult.evaluation.score}/100 ✓`);
  console.log(`[05] QA              ${qaReport.status} (${qaReport.score}/100) ✓`);
  console.log(`[06] Repair cycles   ${repairCycles}\n`);

  console.log('📦 GENERATED PROJECT');
  console.log(`├── ${path.relative(sandboxDir, path.join(sandboxDir, 'index.html'))}`);
  console.log(`├── ${path.relative(sandboxDir, path.join(sandboxDir, 'styles.css'))}`);
  console.log(`└── ${path.relative(sandboxDir, path.join(sandboxDir, 'app.js'))}\n`);

  console.log('PROJECT READY');
  console.log(`📁 Project: ${sandboxDir}`);
  console.log(`🌐 Entry:   ${path.join(sandboxDir, 'index.html')}`);
  console.log('🚀 Ready for Backend Engineer (Agent 06) and next stages.');
}

main().catch((err) => {
  console.error('\n❌ FACTORY ERROR:', err);
  process.exit(1);
});
