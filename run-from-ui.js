import fs from 'fs/promises';
import path from 'path';
import { ModelGateway } from './llm/model-gateway.js';
import { ModelSelector } from './llm/model-selector.js';
import { MissionContext } from './core/mission-context.js';
import { UiUxDesignerAgent } from './agents/ui-ux/uiux-agent.js';
import { FrontendEngineerAgent } from './agents/frontend/frontend-agent.js';
import { BackendEngineerAgent } from './agents/backend/backend-agent.js';

async function main() {
  const missionId = process.argv[2] || 'mission_1796317130100';
  const sandboxDir = path.join(process.cwd(), 'sandbox', missionId);

  const blueprint = JSON.parse(
    await fs.readFile(path.join(sandboxDir, 'architecture-blueprint.json'), 'utf-8')
  );
  const requirements = JSON.parse(
    await fs.readFile(path.join(sandboxDir, 'requirements.json'), 'utf-8')
  );

  const missionContext = new MissionContext({
    missionId,
    clientBrief: 'Уеб приложение за управление на заявки, услуги и оферти с форма за контакт, списък с услуги и REST API.',
    sandboxDir
  });
  await missionContext.init();

  const gateway = new ModelGateway({ timeoutMs: 180000 });
  const selector = new ModelSelector();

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

  const { data: designSystem } = await uiux.run({
    clientBrief: missionContext.clientBrief,
    architecture: blueprint,
    requirements
  });
  const feRes = await frontend.run({
    clientBrief: missionContext.clientBrief,
    architecture: blueprint,
    requirements,
    designSystem
  });
  const beRes = await backend.run({
    clientBrief: missionContext.clientBrief,
    architecture: blueprint,
    requirements,
    designSystem,
    frontendFiles: feRes.filesWritten
  });

  console.log(`\n✅ Frontend files: ${feRes.filesWritten?.join(', ') || 'none'}`);
  console.log(`✅ Backend Quality Gate: ${beRes.evaluation.score}/100`);
  console.log(`📁 Backend files: ${beRes.filesWritten.join(', ')}`);
  console.log(`📂 Mission dir: ${sandboxDir}`);
}

main().catch((err) => {
  console.error('❌ RUN-FROM-UI ERROR:', err.message);
  process.exit(1);
});
