import fs from 'fs/promises';
import path from 'path';
import { execFile, spawn } from 'child_process';
import { promisify } from 'util';
import http from 'http';
import { checkBulgarianAndPlaceholders } from './bg-quality-guard.js';

const execFileAsync = promisify(execFile);

const FORBIDDEN_PATTERNS = [
  { regex: /kebab-case-ime/i, category: 'architecture', severity: 'high', msg: 'Намерен шаблон "kebab-case-ime"' },
  { regex: /lorem ipsum/i, category: 'frontend', severity: 'medium', msg: 'Намерен placeholder текст "Lorem ipsum"' },
  { regex: /\bwelcome to\b/i, category: 'frontend', severity: 'low', msg: 'Намерен шаблонен текст "Welcome to..."' },
  { regex: /\bclient\s*1\b/i, category: 'frontend', severity: 'low', msg: 'Намерен placeholder "Client 1"' },
  { regex: /\bchangeme\b/i, category: 'backend', severity: 'medium', msg: 'Намерен незапълнен "CHANGEME"' }
];

const SERVER_IN_FRONTEND_PATTERNS = [
  /\brequire\s*\(\s*['"]express['"]\s*\)/,
  /\bfrom\s+['"]express['"]/,
  /\brequire\s*\(\s*['"]node:http['"]\s*\)|\brequire\s*\(\s*['"]http['"]\s*\)/,
  /\bapp\s*\.\s*listen\s*\(/,
  /\bcreateServer\s*\(/
];

async function collectFiles(dir, baseDir = dir, acc = []) {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return acc;
  }

  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'mission-context.json') {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(baseDir, fullPath).replace(/\\/g, '/');

    if (entry.isDirectory()) {
      await collectFiles(fullPath, baseDir, acc);
    } else if (entry.isFile()) {
      acc.push({ fullPath, relPath });
    }
  }
  return acc;
}

function isFrontendFile(relPath) {
  const lower = relPath.toLowerCase();
  if (lower.startsWith('public/') || lower.startsWith('frontend/') || lower.startsWith('client/') || lower.startsWith('src/')) {
    return !lower.includes('server') && !lower.includes('api') && !lower.includes('backend');
  }
  return lower.endsWith('.html') || lower.endsWith('.css');
}

function httpGetJsonOrText(url, timeoutMs = 2500) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      let body = '';
      res.on('data', (chunk) => {
        body += chunk.toString('utf8');
      });
      res.on('end', () => {
        resolve({
          ok: res.statusCode >= 200 && res.statusCode < 500,
          statusCode: res.statusCode,
          body
        });
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, statusCode: 0, body: '', error: 'HTTP timeout' });
    });

    req.on('error', (err) => {
      resolve({ ok: false, statusCode: 0, body: '', error: err.message });
    });
  });
}

export async function runStrictVerification({ sandboxDir, missionContext, goal = '' }) {
  const issues = [];
  const files = await collectFiles(sandboxDir);

  if (files.length === 0) {
    issues.push({
      category: 'architecture',
      severity: 'high',
      file: '.',
      error: 'В sandbox директорията няма генерирани проектни файлове.'
    });
  }

  const htmlFiles = files.filter((f) => f.relPath.toLowerCase().endsWith('.html'));
  const cssFiles = files.filter((f) => f.relPath.toLowerCase().endsWith('.css'));
  const jsFiles = files.filter((f) => f.relPath.toLowerCase().endsWith('.js'));

  if (htmlFiles.length === 0) {
    issues.push({
      category: 'frontend',
      severity: 'high',
      file: 'index.html',
      error: 'Липсва HTML файл (например index.html).'
    });
  }

  const serverCandidates = jsFiles.filter((f) => {
    const l = f.relPath.toLowerCase();
    return l.includes('server') || l.includes('backend') || l.includes('api') || l === 'app.js';
  });

  if (serverCandidates.length === 0) {
    issues.push({
      category: 'backend',
      severity: 'medium',
      file: 'server.js',
      error: 'Липсва отделен сървърен/API файл (напр. server.js или routes/API модул).'
    });
  }

  for (const file of files) {
    let content = '';
    try {
      content = await fs.readFile(file.fullPath, 'utf8');
    } catch (err) {
      issues.push({
        category: 'architecture',
        severity: 'high',
        file: file.relPath,
        error: `Неуспешно четене на файл: ${err.message}`
      });
      continue;
    }

    if (content.trim().length === 0) {
      issues.push({
        category: isFrontendFile(file.relPath) ? 'frontend' : 'backend',
        severity: 'high',
        file: file.relPath,
        error: 'Файлът е напълно празен.'
      });
      continue;
    }

    for (const pat of FORBIDDEN_PATTERNS) {
      if (pat.regex.test(content)) {
        issues.push({
          category: pat.category,
          severity: pat.severity,
          file: file.relPath,
          error: pat.msg
        });
      }
    }

    if (file.relPath.toLowerCase().endsWith('.html')) {
      const hasHtmlOrBody = /<html[\s>]|<body[\s>]|<main[\s>]|<section[\s>]/i.test(content);
      if (!hasHtmlOrBody) {
        issues.push({
          category: 'frontend',
          severity: 'high',
          file: file.relPath,
          error: 'HTML файлът няма валидна структура (html/body/main/section).'
        });
      }
    }

    if (file.relPath.toLowerCase().endsWith('.css')) {
      const hasRule = /\{[\s\S]*?:[\s\S]*?\}/.test(content);
      if (!hasRule) {
        issues.push({
          category: 'frontend',
          severity: 'medium',
          file: file.relPath,
          error: 'CSS файлът не съдържа валидни стилови правила.'
        });
      }
    }

    if (file.relPath.toLowerCase().endsWith('.js')) {
      try {
        await execFileAsync(process.execPath, ['--check', file.fullPath], { timeout: 5000 });
      } catch (err) {
        issues.push({
          category: isFrontendFile(file.relPath) ? 'frontend' : 'backend',
          severity: 'high',
          file: file.relPath,
          error: `JS синтаксисна грешка: ${(err.stderr || err.message || '').trim().split('\n')[0]}`
        });
      }

      if (isFrontendFile(file.relPath)) {
        for (const srvPat of SERVER_IN_FRONTEND_PATTERNS) {
          if (srvPat.test(content)) {
            issues.push({
              category: 'frontend',
              severity: 'high',
              file: file.relPath,
              error: `Сървърен/Node/Express код е открит във frontend файл (${srvPat.source}).`
            });
            break;
          }
        }
      }
    }
  }

  // Проверка на български език и забранени placeholder-и
  const effectiveGoal = goal || missionContext?.clientBrief || '';
  const bgGuard = await checkBulgarianAndPlaceholders({ sandboxDir, goal: effectiveGoal });
  for (const bgIssue of bgGuard.issues) {
    const duplicate = issues.some(
      (existing) => existing.file === bgIssue.file && existing.error === bgIssue.error
    );
    if (!duplicate) {
      issues.push(bgIssue);
    }
  }

  // Проверка на реален HTTP server + routes, ако има сървърен файл с listen/createServer
  let serverEntry = null;
  for (const cand of serverCandidates) {
    try {
      const txt = await fs.readFile(cand.fullPath, 'utf8');
      if (/listen\s*\(|createServer\s*\(|express\s*\(/i.test(txt)) {
        serverEntry = cand;
        break;
      }
    } catch {
      // игнорираме
    }
  }

  if (serverEntry) {
    const testPort = 4100 + Math.floor(Math.random() * 700);
    const child = spawn(process.execPath, [serverEntry.fullPath], {
      cwd: sandboxDir,
      env: { ...process.env, PORT: String(testPort), NODE_ENV: 'test' },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let stderrBuf = '';
    child.stderr.on('data', (d) => {
      stderrBuf += d.toString('utf8');
    });

    await new Promise((r) => setTimeout(r, 900));

    if (child.exitCode !== null) {
      issues.push({
        category: 'backend',
        severity: 'high',
        file: serverEntry.relPath,
        error: `HTTP сървърът спря веднага с код ${child.exitCode}: ${stderrBuf.trim().slice(0, 200) || 'без stderr'}`
      });
    } else {
      const rootRes = await httpGetJsonOrText(`http://127.0.0.1:${testPort}/`);
      if (!rootRes.ok) {
        issues.push({
          category: 'backend',
          severity: 'high',
          file: serverEntry.relPath,
          error: `HTTP сървърът не върна валиден отговор на / (${rootRes.error || `HTTP ${rootRes.statusCode}`}).`
        });
      }

      const srvContent = await fs.readFile(serverEntry.fullPath, 'utf8').catch(() => '');
      const routeMatch = srvContent.match(/['"](\/api\/[a-zA-Z0-9_-]+|\/health|\/status)['"]/);
      if (routeMatch) {
        const apiPath = routeMatch[1];
        const apiRes = await httpGetJsonOrText(`http://127.0.0.1:${testPort}${apiPath}`);
        if (!apiRes.ok) {
          issues.push({
            category: 'backend',
            severity: 'medium',
            file: serverEntry.relPath,
            error: `Маршрутът ${apiPath} не върна валиден отговор (${apiRes.error || `HTTP ${apiRes.statusCode}`}).`
          });
        }
      } else {
        issues.push({
          category: 'backend',
          severity: 'medium',
          file: serverEntry.relPath,
          error: 'В сървърния файл не е открит явен API/health маршрут (напр. /api/... или /health).'
        });
      }

      child.kill('SIGTERM');
    }
  }

  let penalty = 0;
  for (const item of issues) {
    if (item.severity === 'high') penalty += 30;
    else if (item.severity === 'medium') penalty += 15;
    else penalty += 8;
  }

  const score = Math.max(0, 100 - penalty);
  const hasHigh = issues.some((i) => i.severity === 'high');
  const passed = issues.length === 0 || (!hasHigh && score >= 80);

  const failures = issues.map(
    (i) => `[${i.category}/${i.severity}] ${i.file}: ${i.error}`
  );

  if (missionContext && typeof missionContext.setArtifact === 'function') {
    missionContext.setArtifact('strictVerification', {
      passed,
      score,
      issues,
      failures,
      bgStats: bgGuard.stats,
      checkedFiles: files.map((f) => f.relPath)
    });
  }

  return {
    passed,
    score,
    issues,
    failures
  };
}
