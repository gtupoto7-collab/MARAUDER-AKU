export class ModelGateway {
  constructor(config = {}) {
    this.ollamaUrl = config.ollamaUrl || process.env.OLLAMA_URL || 'http://127.0.0.1:11434';
    this.openaiBaseUrl = config.openaiBaseUrl || process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
    this.openaiApiKey = config.openaiApiKey || process.env.OPENAI_API_KEY || '';
    this.timeoutMs = config.timeoutMs || 180000;
    this.maxRetries = config.maxRetries || 2;
    this.keepAlive = config.keepAlive || process.env.OLLAMA_KEEP_ALIVE || '15m';
    this.defaultFallbacks = config.defaultFallbacks || ['llama3.2:latest', 'phi3:mini'];
    this.modelTimeouts = config.modelTimeouts || {
      'marauder-coder:latest': config.heavyTimeoutMs || 150000,
      'dark-mega:latest': config.heavyTimeoutMs || 150000,
      'llama3.2:latest': config.fastTimeoutMs || 90000,
      'phi3:mini': config.fastTimeoutMs || 75000
    };
  }

  _getTimeoutForModel(model) {
    if (this.modelTimeouts[model]) return this.modelTimeouts[model];
    if (model.includes('coder') || model.includes('mega') || model.includes('7b') || model.includes('14b')) {
      return Math.min(this.timeoutMs, 150000);
    }
    return Math.min(this.timeoutMs, 90000);
  }

  _buildCandidateModels(model, fallbacks = []) {
    const candidates = [];
    const seen = new Set();
    const add = (m) => {
      if (typeof m === 'string' && m.trim() && !seen.has(m.trim())) {
        seen.add(m.trim());
        candidates.push(m.trim());
      }
    };
    add(model);
    for (const fb of fallbacks) add(fb);
    for (const df of this.defaultFallbacks) add(df);
    return candidates;
  }

  async generate({
    provider = 'ollama',
    model = 'qwen2.5:latest',
    fallbacks = [],
    systemPrompt,
    userPrompt,
    jsonMode = true,
    schemaValidator = null
  }) {
    const candidates = provider === 'ollama'
      ? this._buildCandidateModels(model, fallbacks)
      : [model];

    let lastError = null;

    for (let cIdx = 0; cIdx < candidates.length; cIdx++) {
      const currentModel = candidates[cIdx];
      const modelTimeoutMs = this._getTimeoutForModel(currentModel);

      if (cIdx > 0) {
        console.warn(`🔄 [ModelGateway] Превключване към fallback модел: ${currentModel} (след грешка: ${lastError?.message})`);
      }

      for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), modelTimeoutMs);

        try {
          const rawText = provider === 'openai'
            ? await this._callOpenAICompatible({ model: currentModel, systemPrompt, userPrompt, jsonMode, signal: controller.signal })
            : await this._callOllama({ model: currentModel, systemPrompt, userPrompt, jsonMode, signal: controller.signal });

          clearTimeout(timer);

          if (!jsonMode) {
            if (cIdx > 0 || attempt > 1) {
              console.log(`✅ [ModelGateway] Успех с модел ${currentModel} (опит ${attempt}/${this.maxRetries})`);
            }
            return rawText;
          }

          const cleaned = rawText
            .replace(/^```(?:json)?\s*/i, '')
            .replace(/\s*```$/i, '')
            .trim();

          if (!cleaned) {
            throw new Error('Празен отговор при очакван JSON');
          }

          let parsed;
          try {
            parsed = JSON.parse(cleaned);
          } catch (parseErr) {
            throw new Error(`Invalid JSON output: ${parseErr.message}`);
          }

          if (schemaValidator) {
            const validation = schemaValidator(parsed);
            if (!validation || !validation.valid) {
              throw new Error(`Schema Validation Failed: ${validation?.error || 'невалидна схема'}`);
            }
          }

          if (cIdx > 0 || attempt > 1) {
            console.log(`✅ [ModelGateway] Валиден JSON от модел ${currentModel} (опит ${attempt}/${this.maxRetries})`);
          }

          return parsed;
        } catch (err) {
          clearTimeout(timer);
          const isAbort = err?.name === 'AbortError' || /aborted/i.test(err?.message || '');
          const normalizedErr = isAbort
            ? new Error(`Timeout след ${Math.round(modelTimeoutMs / 1000)}s при модел ${currentModel}`)
            : err;

          lastError = normalizedErr;
          console.warn(
            `⚠️ [ModelGateway] Опит ${attempt}/${this.maxRetries} неуспешен (${currentModel}): ${normalizedErr.message}`
          );

          if (attempt < this.maxRetries) {
            await new Promise((r) => setTimeout(r, 1200 * attempt));
          }
        }
      }
    }

    throw new Error(
      `[ModelGateway FATAL] Всички модели (${candidates.join(' -> ')}) се провалиха. Последна грешка: ${lastError?.message || 'неизвестна грешка'}`
    );
  }

  async _callOllama({ model, systemPrompt, userPrompt, jsonMode, signal }) {
    const payload = {
      model,
      keep_alive: this.keepAlive,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      stream: false,
      options: { temperature: 0.2 }
    };
    if (jsonMode) payload.format = 'json';

    const res = await fetch(`${this.ollamaUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal
    });

    if (!res.ok) {
      const bodyText = await res.text().catch(() => '');
      throw new Error(`Ollama HTTP ${res.status}: ${bodyText}`);
    }
    const data = await res.json();
    return data.message?.content || '';
  }

  async _callOpenAICompatible({ model, systemPrompt, userPrompt, jsonMode, signal }) {
    if (!this.openaiApiKey) throw new Error('Липсва OPENAI_API_KEY за външен доставчик.');

    const payload = {
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      temperature: 0.2
    };
    if (jsonMode) payload.response_format = { type: 'json_object' };

    const res = await fetch(`${this.openaiBaseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.openaiApiKey}`
      },
      body: JSON.stringify(payload),
      signal
    });

    if (!res.ok) {
      const bodyText = await res.text().catch(() => '');
      throw new Error(`OpenAI-API HTTP ${res.status}: ${bodyText}`);
    }
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '';
  }
}
