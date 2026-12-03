# MARAUDER-AKU

Autonomous AI orchestration and project builder platform for 8 GB RAM / WSL environments with deterministic verification, targeted repair, and engineering memory.

## Core Modules

- marauder.js - Main entry point and mission runner
- core/autonomous-core.js - Execution loop, verification gate, and targeted repair dispatch
- core/strict-verifier.js - File, syntax, frontend/backend separation, HTTP/route, and placeholder checks
- core/bg-quality-guard.js - Bulgarian language and anti-placeholder quality checks
- core/engineering-memory.js - Persistent memory tracking for errors, repairs, and model performance
- llm/model-gateway.js & llm/model-selector.js - Model routing, timeouts, keep_alive, and fallback handling

## Local Run (8 GB RAM / WSL)

MODEL_FRONTEND=llama3.2:latest MODEL_TIMEOUT_MS=240000 OLLAMA_NUM_PARALLEL=1 OLLAMA_MAX_LOADED_MODELS=1 node marauder.js "Направи ми професионален сайт за RED SOFTWARE TEAM"
