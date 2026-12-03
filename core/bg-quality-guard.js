import fs from 'fs/promises';
import path from 'path';

const FORBIDDEN_PLACEHOLDERS = [
  { regex: /kebab-case-ime/i, category: 'architecture', severity: 'high', msg: 'Открит шаблон "kebab-case-ime"' },
  { regex: /lorem ipsum/i, category: 'frontend', severity: 'medium', msg: 'Открит placeholder текст "Lorem ipsum"' },
  { regex: /\bwelcome to\b/i, category: 'frontend', severity: 'medium', msg: 'Открит английски шаблонен текст "Welcome to..."' },
  { regex: /\bclient\s*1\b/i, category: 'frontend', severity: 'medium', msg: 'Открит placeholder "Client 1"' },
  { regex: /\b(tbd|todo)\b/i, category: 'frontend', severity: 'low', msg: 'Открит незавършен маркер TODO/TBD' },
  { regex: /\bexample\.com\b/i, category: 'frontend', severity: 'low', msg: 'Открит шаблонен домейн example.com' }
];

const CYRILLIC_RE = /[\u0400-\u04FF]/g;

async function listProjectFiles(dir, baseDir = dir, acc = []) {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return acc;
  }

  for (const entry of entries) {
    if (['node_modules', '.git', 'mission-context.json'].includes(entry.name)) {
      continue;
    }
    const full = path.join(dir, entry.name);
    const rel = path.relative(baseDir, full).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      await listProjectFiles(full, baseDir, acc);
    } else if (entry.isFile()) {
      acc.push({ full, rel });
    }
  }
  return acc;
}

export function buildBulgarianBriefContext(goal = '') {
  const lower = String(goal).toLowerCase();
  const isRedSoftwareTeam = /red\s*software\s*team/i.test(goal);
  const mentionsBg = /[а-яА-Я]/.test(goal) || lower.includes('българ') || lower.includes('bg');

  return {
    language: mentionsBg ? 'bg' : 'en',
    brand: isRedSoftwareTeam ? 'RED SOFTWARE TEAM' : null,
    expectedSections: isRedSoftwareTeam
      ? ['Услуги', 'AI решения', 'Web Development', 'Mobile Development', 'Портфолио', 'Свържете се с нас']
      : [],
    rules: [
      'Използвай естествен български език за текстовете, бутоните, услугите, портфолиото и формата за контакт.',
      'Никога не използвай "kebab-case-ime", "Lorem ipsum", "Welcome to..." или "Client 1".',
      'Посочвай реални и смислени секции и описания за клиента.'
    ]
  };
}

export async function checkBulgarianAndPlaceholders({ sandboxDir, goal = '' }) {
  const issues = [];
  const files = await listProjectFiles(sandboxDir);
  const bgCtx = buildBulgarianBriefContext(goal);

  let totalCyrillicChars = 0;
  let inspectedTextFiles = 0;

  for (const file of files) {
    const ext = path.extname(file.rel).toLowerCase();
    if (!['.html', '.css', '.js', '.json', '.md', '.txt'].includes(ext)) {
      continue;
    }

    let content = '';
    try {
      content = await fs.readFile(file.full, 'utf8');
    } catch {
      continue;
    }

    inspectedTextFiles += 1;
    const cyrMatches = content.match(CYRILLIC_RE);
    if (cyrMatches) {
      totalCyrillicChars += cyrMatches.length;
    }

    for (const rule of FORBIDDEN_PLACEHOLDERS) {
      if (rule.regex.test(content)) {
        issues.push({
          category: rule.category,
          severity: rule.severity,
          file: file.rel,
          error: rule.msg
        });
      }
    }
  }

  if (bgCtx.language === 'bg' && inspectedTextFiles > 0 && totalCyrillicChars < 40) {
    issues.push({
      category: 'frontend',
      severity: 'medium',
      file: 'index.html',
      error: 'Заявката е на български, но в генерираните текстови файлове почти липсва кирилица/българско съдържание.'
    });
  }

  return {
    issues,
    stats: {
      inspectedTextFiles,
      totalCyrillicChars,
      expectedBrand: bgCtx.brand
    }
  };
}
