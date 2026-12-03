import path from 'path';
import { ModelGateway } from './llm/model-gateway.js';
import { ModelSelector } from './llm/model-selector.js';
import { MissionContext } from './core/mission-context.js';
import { QaValidatorAgent } from './agents/qa/qa-agent.js';

async function main() {
  const missionId = 'mission_1796314218776';
  const sandboxDir = path.join(process.cwd(), 'sandbox', missionId);
  const ctx = new MissionContext({
    missionId,
    clientBrief: 'QA verification on existing frontend bundle',
    sandboxDir
  });
  await ctx.init();

  const gateway = new ModelGateway({ timeoutMs: 120000 });
  const selector = new ModelSelector();
  const qa = new QaValidatorAgent({
    gateway,
    sandboxDir,
    missionContext: ctx,
    model: selector.getModelForRole('qa')
  });

  const report = await qa.run();
  console.log('\n=== QA REPORT ===');
  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error('❌ QA ERROR:', err.message);
  process.exit(1);
});
