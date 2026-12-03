export function evaluateArchitecture(blueprint) {
  let score = 0;
  const issues = [];

  if (blueprint.projectName && /^[a-z0-9-]+$/.test(blueprint.projectName)) {
    score += 15;
  } else {
    issues.push('projectName трябва да бъде само с малки латински букви, цифри и тирета');
  }

  if (typeof blueprint.summary === 'string' && blueprint.summary.trim().length >= 25) {
    score += 15;
  } else {
    issues.push('summary трябва да описва ясно системата (поне 25 символа)');
  }

  if (Array.isArray(blueprint.techStack) && blueprint.techStack.length >= 2) {
    score += 20;
  } else {
    issues.push('techStack трябва да съдържа поне 2 технологии');
  }

  const files = Array.isArray(blueprint.folderStructure) ? blueprint.folderStructure : [];
  const hasEntrypoint = files.some(f =>
    typeof f === 'string' &&
    /(index\.html|app\.(js|ts|py)|server\.(js|ts)|main\.(js|ts|py|dart)|package\.json|requirements\.txt)$/i.test(f)
  );
  if (files.length >= 2 && hasEntrypoint) {
    score += 25;
  } else {
    issues.push('folderStructure трябва да съдържа поне 2 файла и реална входна точка');
  }

  const tasks = blueprint.tasks || {};
  const validTaskCount = Object.values(tasks).filter(v => typeof v === 'string' && v.trim().length >= 15).length;
  if (validTaskCount >= 2) {
    score += 25;
  } else {
    issues.push('tasks трябва да съдържа поне 2 детайлни задачи (поне 15 символа всяка)');
  }

  return {
    passed: score >= 80,
    score,
    minRequired: 80,
    issues
  };
}

export class QualityEvaluator {
  constructor(minPassingScore = 80) {
    this.minPassingScore = minPassingScore;
  }

  evaluateArchitecture(blueprint) {
    const res = evaluateArchitecture(blueprint);
    return {
      ...res,
      minRequired: this.minPassingScore,
      passed: res.score >= this.minPassingScore
    };
  }
}
