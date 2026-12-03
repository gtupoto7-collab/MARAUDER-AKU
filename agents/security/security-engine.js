import path from 'path';

export class SecurityEngine {
  constructor({
    sandboxRoot = path.join(process.cwd(), 'sandbox'),
    defaultPermissions = {
      readOnlyAudit: true,
      staticAnalysis: true,
      activeExecution: false,
      externalNetworkActions: false
    }
  } = {}) {
    this.sandboxRoot = path.resolve(sandboxRoot);
    this.defaultPermissions = { ...defaultPermissions };
  }

  resolvePermissions(requested = {}) {
    const perms = {
      readOnlyAudit: requested.readOnlyAudit ?? this.defaultPermissions.readOnlyAudit,
      staticAnalysis: requested.staticAnalysis ?? this.defaultPermissions.staticAnalysis,
      activeExecution: Boolean(requested.activeExecution) && Boolean(this.defaultPermissions.activeExecution),
      externalNetworkActions:
        Boolean(requested.externalNetworkActions) && Boolean(this.defaultPermissions.externalNetworkActions)
    };

    const allowDangerousOverride = Boolean(requested.explicitOverride === true);
    if (allowDangerousOverride) {
      perms.activeExecution = Boolean(requested.activeExecution);
      perms.externalNetworkActions = Boolean(requested.externalNetworkActions);
    }

    return perms;
  }

  createSandboxContext(missionId = 'advisory') {
    const safeId = String(missionId).replace(/[^a-zA-Z0-9_-]/g, '_');
    const targetDir = path.resolve(this.sandboxRoot, `sec_${safeId}`);
    const insideSandbox =
      targetDir === this.sandboxRoot || targetDir.startsWith(this.sandboxRoot + path.sep);

    return {
      sandboxRoot: this.sandboxRoot,
      sandboxDir: insideSandbox ? targetDir : path.join(this.sandboxRoot, 'sec_default'),
      isolated: true
    };
  }

  async analyze({ target = '', prompt = '', missionId = 'advisory', permissions = {} }) {
    const resolvedPerms = this.resolvePermissions(permissions);
    const sandbox = this.createSandboxContext(missionId);
    const text = `${target} ${prompt}`.toLowerCase();

    const blockedActions = [];
    if (!resolvedPerms.activeExecution && /exec|spawn|rm\s+-rf|shell|exploit|attack|scan|brute/i.test(text)) {
      blockedActions.push('Блокирано активно/опасно изпълнение извън sandbox или без изрично разрешение.');
    }
    if (!resolvedPerms.externalNetworkActions && /http:\/\/|https:\/\/|ip|port|dns|ssh|ftp/i.test(text)) {
      blockedActions.push('Външни мрежови действия са ограничени по подразбиране — само безопасен анализ и препоръки.');
    }

    const findings = [
      'Проверявай и ограничавай размера на входящите заявки (JSON / файлове) и типовете на данните.',
      'Дръж API ключове, токени и чувствителни настройки само в Environment Variables, а не в кода или репозитория.',
      'Изолирай задачите и тестовете в отделен sandbox контекст и логвай грешките без изтичане на вътрешни пътища.'
    ];

    return {
      ok: true,
      engine: 'MARAUDER Sandboxed Security Engine',
      permissions: resolvedPerms,
      sandbox,
      blockedActions,
      findings
    };
  }
}
