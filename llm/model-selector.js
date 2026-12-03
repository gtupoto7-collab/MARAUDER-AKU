export class ModelSelector {
  constructor(overrides = {}) {
    this.profiles = {
      architect: overrides.architect || process.env.MODEL_ARCHITECT || 'marauder-coder:latest',
      analyst:   overrides.analyst   || process.env.MODEL_ANALYST   || 'llama3.2:latest',
      ui_ux:     overrides.ui_ux     || process.env.MODEL_UI        || 'dark-mega:latest',
      frontend:  overrides.frontend  || process.env.MODEL_FRONTEND  || 'marauder-coder:latest',
      backend:   overrides.backend   || process.env.MODEL_BACKEND   || 'marauder-coder:latest',
      database:  overrides.database  || process.env.MODEL_DB        || 'marauder-coder:latest',
      qa:        overrides.qa        || process.env.MODEL_QA        || 'llama3.2:latest',
      security:  overrides.security  || process.env.MODEL_SECURITY  || 'marauder-coder:latest',
      perf:      overrides.perf      || process.env.MODEL_PERF      || 'phi3:mini',
      devops:    overrides.devops    || process.env.MODEL_DEVOPS    || 'llama3.2:latest',
      default:   overrides.default   || process.env.MODEL_DEFAULT   || 'llama3.2:latest'
    };

    const envFallbacks = (process.env.MODEL_FALLBACK_CHAIN || 'llama3.2:latest,phi3:mini')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    this.fallbackChains = {
      architect: overrides.fallbacks?.architect || ['llama3.2:latest', 'phi3:mini'],
      analyst:   overrides.fallbacks?.analyst   || ['phi3:mini', 'llama3.2:latest'],
      ui_ux:     overrides.fallbacks?.ui_ux     || ['llama3.2:latest', 'phi3:mini'],
      frontend:  overrides.fallbacks?.frontend  || ['llama3.2:latest', 'phi3:mini'],
      backend:   overrides.fallbacks?.backend   || ['llama3.2:latest', 'phi3:mini'],
      database:  overrides.fallbacks?.database  || ['llama3.2:latest', 'phi3:mini'],
      qa:        overrides.fallbacks?.qa        || ['phi3:mini', 'llama3.2:latest'],
      security:  overrides.fallbacks?.security  || ['llama3.2:latest', 'phi3:mini'],
      perf:      overrides.fallbacks?.perf      || ['llama3.2:latest'],
      devops:    overrides.fallbacks?.devops    || ['phi3:mini', 'llama3.2:latest'],
      default:   overrides.fallbacks?.default   || envFallbacks
    };
  }

  getModelForRole(roleKey) {
    return this.profiles[roleKey] || this.profiles.default;
  }

  getFallbackChain(roleKey, primaryModel = null) {
    const base = this.fallbackChains[roleKey] || this.fallbackChains.default || ['llama3.2:latest', 'phi3:mini'];
    const seen = new Set();
    if (primaryModel) seen.add(primaryModel);
    const chain = [];
    for (const m of base) {
      if (m && !seen.has(m)) {
        seen.add(m);
        chain.push(m);
      }
    }
    return chain;
  }
}
