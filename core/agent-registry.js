export class AgentRegistry {
  constructor() {
    this.agents = new Map();
  }

  register(agent) {
    if (!agent || !agent.roleKey) {
      throw new Error('Невалиден агент за регистрация.');
    }
    this.agents.set(agent.roleKey, agent);
    console.log(`📋 [Registry] Регистриран специалист: ${agent.name} (${agent.roleKey})`);
  }

  get(roleKey) {
    const agent = this.agents.get(roleKey);
    if (!agent) throw new Error(`Агент с роля "${roleKey}" не е намерен в регистъра.`);
    return agent;
  }

  listAll() {
    return Array.from(this.agents.values()).map(a => ({
      name: a.name,
      roleKey: a.roleKey,
      roleTitle: a.roleTitle,
      model: a.model,
      permissions: a.permissions
    }));
  }
}
