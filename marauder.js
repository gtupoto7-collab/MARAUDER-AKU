import path from 'path';
import { ModelGateway } from './llm/model-gateway.js';
import { ModelSelector } from './llm/model-selector.js';
import { MissionContext } from './core/mission-context.js';
import { AutonomousCore } from './core/autonomous-core.js';
import { runStrictVerification } from './core/strict-verifier.js';
import { EngineeringMemory } from './core/engineering-memory.js';
import { evaluateArchitecture } from './evaluations/quality-evaluator.js';
import { ProjectArchitectAgent } from './agents/architect/architect-agent.js';
import { ProductAnalystAgent } from './agents/product-analyst/analyst-agent.js';
import { UiUxDesignerAgent } from './agents/ui-ux/uiux-agent.js';
import { FrontendEngineerAgent } from './agents/frontend/frontend-agent.js';
import { BackendEngineerAgent } from './agents/backend/backend-agent.js';
import { QaValidatorAgent } from './agents/qa/qa-agent.js';

async function main() {
  const goal =
    process.argv.slice(2).join(' ').trim() ||
    'Направи професионален сайт за RED SOFTWARE TEAM с AI, web, mobile, portfolio и контакт.';

  const missionId = `mission_${Date.now()}`;
  const sandboxDir = path.join(process.cwd(), 'sandbox', missionId);

  const memory = new EngineeringMemory();
  await memory.init();

  const missionContext = new MissionContext({
    missionId,
    clientBrief: goal,
    sandboxDir
  });
  await missionContext.init();
  missionContext.setArtifact('engineeringHints', memory.getHintsForGoal(5));

  const gateway = new ModelGateway({ timeoutMs: 180000, maxRetries: 2 });
  const selector = new ModelSelector();

  const architect = new ProjectArchitectAgent({
    gateway,
    sandboxDir,
    missionContext,
    qualityEvaluator: evaluateArchitecture,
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

  const backend = new BackendEngineerAgent({
    gateway,
    sandboxDir,
    missionContext,
    model: selector.getModelForRole('backend')
  });

  const qa = new QaValidatorAgent({
    gateway,
    sandboxDir,
    missionContext,
    model: selector.getModelForRole('qa')
  });

  const agentRegistry = {
    architect: async ({ goal: currentGoal, missionContext: ctx }) => {
      console.log('🏗️ [1/6] Architect планира структурата...');
      const { blueprint } = await architect.plan(currentGoal);
      ctx.setArtifact('architecture', blueprint);
    },

    analyst: async ({ goal: currentGoal, missionContext: ctx }) => {
      console.log('📋 [2/6] Analyst извлича изискванията...');
      const blueprint = ctx.getArtifact('architecture');
      const { requirements } = await analyst.analyze(currentGoal, blueprint);
      ctx.setArtifact('requirements', requirements);
    },

    ui_ux: async ({ goal: currentGoal, missionContext: ctx }) => {
      console.log('🎨 [3/6] UI/UX изгражда дизайн системата...');
      const blueprint = ctx.getArtifact('architecture');
      const requirements = ctx.getArtifact('requirements');
      const { data: designSystem } = await uiux.run({
        clientBrief: currentGoal,
        architecture: blueprint,
        requirements
      });
      ctx.setArtifact('designSystem', designSystem);
    },

    frontend: async ({ goal: currentGoal, missionContext: ctx }) => {
      console.log('💻 [4/6] Frontend генерира клиентския интерфейс...');
      const blueprint = ctx.getArtifact('architecture');
      const requirements = ctx.getArtifact('requirements');
      const designSystem = ctx.getArtifact('designSystem');
      const feRes = await frontend.run({
        clientBrief: currentGoal,
        architecture: blueprint,
        requirements,
        designSystem
      });
      ctx.setArtifact('frontendFiles', feRes.filesWritten || []);
    },

    backend: async ({ goal: currentGoal, missionContext: ctx }) => {
      console.log('⚙️ [5/6] Backend изгражда сървърния слой и API...');
      const blueprint = ctx.getArtifact('architecture');
      const requirements = ctx.getArtifact('requirements');
      const designSystem = ctx.getArtifact('designSystem');
      const frontendFiles = ctx.getArtifact('frontendFiles', []);
      const beRes = await backend.run({
        clientBrief: currentGoal,
        architecture: blueprint,
        requirements,
        designSystem,
        frontendFiles
      });
      ctx.setArtifact('backendFiles', beRes.filesWritten || []);
    },

    qa: async () => {
      console.log('🧪 [6/6] QA базова проверка...');
      await qa.runVerification();
    }
  };

  let lastRepairsApplied = [];

  const verifier = async ({ missionContext: ctx }) => {
    console.log('🛡️ Строга верификация на проекта (файлове, синтаксис, разделение на код, HTTP/routes)...');
    const strict = await runStrictVerification({ sandboxDir, missionContext: ctx });

    if (!strict.passed && Array.isArray(strict.issues) && strict.issues.length > 0) {
      await memory.recordIssues(strict.issues, missionId);
    }

    if (lastRepairsApplied.length > 0) {
      for (const rep of lastRepairsApplied) {
        await memory.recordRepairOutcome({
          targetRole: rep.targetRole,
          issues: rep.issues,
          solution: rep.solution,
          succeeded: strict.passed,
          missionId
        });
      }
      lastRepairsApplied = [];
    }

    return {
      passed: strict.passed,
      score: strict.score,
      issues: strict.issues,
      failures: strict.failures
    };
  };

  const repairHandlers = {
    architect: async ({ goal: currentGoal, issues = [], failures, attempt, missionContext: ctx }) => {
      console.log(`🏗️ Targeted Repair #${attempt} [ARCHITECT] (${failures.length} проблема)...`);
      const { blueprint } = await architect.plan(
        `${currentGoal}\n\nКоригирай следните архитектурни проблеми: ${failures.join('; ')}`
      );
      ctx.setArtifact('architecture', blueprint);
      lastRepairsApplied.push({
        targetRole: 'architect',
        issues,
        solution: 'Актуализирана архитектура след architectural verifier грешки'
      });
    },

    frontend: async ({ goal: currentGoal, issues = [], failures, attempt, missionContext: ctx }) => {
      console.log(`💻 Targeted Repair #${attempt} [FRONTEND] (${failures.length} проблема)...`);
      if (typeof frontend.repair === 'function') {
        const repRes = await frontend.repair({
          clientBrief: currentGoal,
          architecture: ctx.getArtifact('architecture'),
          requirements: ctx.getArtifact('requirements'),
          designSystem: ctx.getArtifact('designSystem'),
          failures
        });
        if (repRes?.filesWritten) {
          ctx.setArtifact('frontendFiles', repRes.filesWritten);
        }
      } else {
        const feRes = await frontend.run({
          clientBrief: currentGoal,
          architecture: ctx.getArtifact('architecture'),
          requirements: ctx.getArtifact('requirements'),
          designSystem: ctx.getArtifact('designSystem')
        });
        ctx.setArtifact('frontendFiles', feRes.filesWritten || []);
      }
      lastRepairsApplied.push({
        targetRole: 'frontend',
        issues,
        solution: 'Отделен браузърен frontend код и премахнати сървърни/placeholder шаблони'
      });
    },

    backend: async ({ goal: currentGoal, issues = [], failures, attempt, missionContext: ctx }) => {
      console.log(`⚙️ Targeted Repair #${attempt} [BACKEND] (${failures.length} проблема)...`);
      if (typeof backend.repair === 'function') {
        const repRes = await backend.repair({
          clientBrief: currentGoal,
          architecture: ctx.getArtifact('architecture'),
          requirements: ctx.getArtifact('requirements'),
          designSystem: ctx.getArtifact('designSystem'),
          frontendFiles: ctx.getArtifact('frontendFiles', []),
          failures
        });
        if (repRes?.filesWritten) {
          ctx.setArtifact('backendFiles', repRes.filesWritten);
        }
      } else {
        const beRes = await backend.run({
          clientBrief: currentGoal,
          architecture: ctx.getArtifact('architecture'),
          requirements: ctx.getArtifact('requirements'),
          designSystem: ctx.getArtifact('designSystem'),
          frontendFiles: ctx.getArtifact('frontendFiles', [])
        });
        ctx.setArtifact('backendFiles', beRes.filesWritten || []);
      }
      lastRepairsApplied.push({
        targetRole: 'backend',
        issues,
        solution: 'Подобрен сървърен вход и API/HTTP маршрути'
      });
    }
  };

  const core = new AutonomousCore({
    gateway,
    selector,
    missionContext,
    agentRegistry,
    verifier,
    repairHandlers,
    maxRepairs: 2
  });

  console.log(`🚀 Стартиране на MARAUDER AutonomousCore за мисия: ${missionId}`);
  console.log(`🎯 Цел: ${goal}\n`);

  const result = await core.run({ goal });

  console.log('\n====================================');
  console.log(`📌 Краен статус: ${result.status}`);
  console.log(`📊 Strict Verifier резултат: ${result.verification?.score ?? 'n/a'}/100 (${result.verification?.passed ? 'PASS' : 'FAIL'})`);
  if (result.verification?.failures?.length) {
    console.log('⚠️ Останали забележки:');
    for (const f of result.verification.failures) {
      console.log(`  - ${f}`);
    }
  }
  console.log(`🧠 Памет: ${path.join(process.cwd(), 'memory')}`);
  console.log(`📂 Директория на мисията: ${sandboxDir}`);
  console.log('====================================');
}

main().catch((err) => {
  console.error('❌ MARAUDER FATAL ERROR:', err.message);
  process.exit(1);
});
