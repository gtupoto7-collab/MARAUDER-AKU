import path from 'path';
import { ModelGateway } from './llm/model-gateway.js';
import { ModelSelector } from './llm/model-selector.js';
import { QualityEvaluator } from './evaluations/quality-evaluator.js';
import { MissionContext } from './core/mission-context.js';
import { ProjectArchitectAgent } from './agents/architect/architect-agent.js';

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

  const { blueprint, evaluation } = await architect.plan(clientBrief);

  console.log('\n=== QUALITY EVALUATION ===');
  console.log(JSON.stringify(evaluation, null, 2));

  console.log('\n=== ARCHITECTURE BLUEPRINT ===');
  console.log(JSON.stringify(blueprint, null, 2));

  console.log(`\nSaved in: ${sandboxDir}`);
}

main().catch((err) => {
  console.error('❌ ERROR:', err.message);
  process.exit(1);
});
