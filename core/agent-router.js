export class AgentRouter {
  constructor(registry) {
    this.registry = registry;
  }

  async dispatch(roleKey, payload) {
    const agent = this.registry.get(roleKey);
    return await agent.execute(payload);
  }

  // Последователно прехвърляне на щафетата между специалисти
  async runPipeline(steps, initialPayload) {
    let currentData = initialPayload;
    const history = [];

    for (const step of steps) {
      const agent = this.registry.get(step.roleKey);
      const input = step.transformInput ? step.transformInput(currentData, history) : currentData;
      const output = await agent.execute(input);

      if (step.onComplete) {
        await step.onComplete(agent, output);
      }

      history.push({ roleKey: step.roleKey, output });
      currentData = output;
    }

    return { finalOutput: currentData, history };
  }
}
