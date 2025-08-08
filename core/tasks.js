import { exec as execCb } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import os from 'os';
import logger from '../utils/logger.js';

const exec = promisify(execCb);

function isInsideCwd(targetPath) {
  const resolved = path.resolve(targetPath);
  const cwd = process.cwd();
  return resolved.startsWith(cwd);
}

function assertSafeDeletion(targetPath) {
  const resolved = path.resolve(targetPath);
  const riskyRoots = ['/', os.homedir()];
  if (riskyRoots.includes(resolved)) {
    throw new Error(`Refusing to delete risky path: ${resolved}`);
  }
  if (!isInsideCwd(resolved)) {
    throw new Error(`Refusing to delete outside current directory: ${resolved}`);
  }
}

export async function createFolder(dirPath) {
  const abs = path.resolve(dirPath);
  await fsp.mkdir(abs, { recursive: true });
  logger.action('Create folder', abs);
}

export async function createFile(filePath, content = '') {
  const abs = path.resolve(filePath);
  await fsp.mkdir(path.dirname(abs), { recursive: true });
  await fsp.writeFile(abs, content, 'utf8');
  logger.action('Create file', abs);
}

export async function deleteFile(filePath, options = {}) {
  const { confirm = false } = options;
  if (!confirm && process.env.CONFIRM_DELETIONS !== 'false') {
    throw new Error('Deletion requires confirmation. Pass { confirm: true }');
  }
  const abs = path.resolve(filePath);
  assertSafeDeletion(abs);
  await fsp.rm(abs, { force: true });
  logger.action('Delete file', abs);
}

export async function deleteFolder(dirPath, options = {}) {
  const { confirm = false } = options;
  if (!confirm && process.env.CONFIRM_DELETIONS !== 'false') {
    throw new Error('Deletion requires confirmation. Pass { confirm: true }');
  }
  const abs = path.resolve(dirPath);
  assertSafeDeletion(abs);
  await fsp.rm(abs, { recursive: true, force: true });
  logger.action('Delete folder', abs);
}

export async function copyPath(src, dest) {
  const a = path.resolve(src);
  const b = path.resolve(dest);
  logger.action('Copy', `${a} -> ${b}`);
  await fsp.mkdir(path.dirname(b), { recursive: true });
  await fsp.cp(a, b, { recursive: true, force: true });
  return { ok: true };
}

export async function movePath(src, dest) {
  const a = path.resolve(src);
  const b = path.resolve(dest);
  logger.action('Move', `${a} -> ${b}`);
  await fsp.mkdir(path.dirname(b), { recursive: true });
  await fsp.rename(a, b);
  return { ok: true };
}

export async function openPath(fileOrDir) {
  const abs = path.resolve(fileOrDir);
  const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
  return runCommand(`${opener} ${abs}`, { validate: false });
}

export async function writeFileAppend(filePath, content) {
  const abs = path.resolve(filePath);
  await fsp.mkdir(path.dirname(abs), { recursive: true });
  await fsp.appendFile(abs, content, 'utf8');
  logger.action('Append file', abs);
}

export async function writeFileOverwrite(filePath, content) {
  const abs = path.resolve(filePath);
  await fsp.mkdir(path.dirname(abs), { recursive: true });
  await fsp.writeFile(abs, content, 'utf8');
  logger.action('Write file', abs);
}

export async function downloadFile(url, targetPath) {
  const abs = path.resolve(targetPath);
  const axios = (await import('axios')).default;
  logger.action('Download', `${url} -> ${abs}`);
  const res = await axios.get(url, { responseType: 'arraybuffer' });
  await fsp.mkdir(path.dirname(abs), { recursive: true });
  await fsp.writeFile(abs, res.data);
  return { ok: true };
}

export async function systemInfo() {
  return {
    platform: process.platform,
    node: process.version,
    cwd: process.cwd(),
    home: os.homedir()
  };
}
function levenshtein(a, b) {
  const an = a.length;
  const bn = b.length;
  if (an === 0) return bn;
  if (bn === 0) return an;
  const matrix = Array.from({ length: an + 1 }, () => new Array(bn + 1).fill(0));
  for (let i = 0; i <= an; i++) matrix[i][0] = i;
  for (let j = 0; j <= bn; j++) matrix[0][j] = j;
  for (let i = 1; i <= an; i++) {
    for (let j = 1; j <= bn; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1, // deletion
        matrix[i][j - 1] + 1, // insertion
        matrix[i - 1][j - 1] + cost // substitution
      );
    }
  }
  return matrix[an][bn];
}

function similarity(a, b) {
  const d = levenshtein(a, b);
  const maxLen = Math.max(a.length, b.length) || 1;
  return 1 - d / maxLen;
}

async function resolveViaWhich(binaryName) {
  try {
    const { stdout } = await exec(`command -v ${binaryName}`);
    const resolved = stdout.trim();
    return resolved || null;
  } catch (_) {
    return null;
  }
}

async function listExecutablesInPath() {
  const pathDirs = String(process.env.PATH || '')
    .split(path.delimiter)
    .filter(Boolean);
  const names = new Set();
  await Promise.all(
    pathDirs.map(async (dir) => {
      try {
        const entries = await fsp.readdir(dir, { withFileTypes: true });
        for (const ent of entries) {
          if (ent.isFile() || ent.isSymbolicLink()) names.add(ent.name);
        }
      } catch (_) {
        // ignore unreadable dirs
      }
    })
  );
  return Array.from(names);
}

async function suggestClosestBinaries(name, limit = 3) {
  const all = await listExecutablesInPath();
  const rated = all
    .map((n) => ({ name: n, score: similarity(name, n) }))
    .sort((a, b) => b.score - a.score)
    .filter((r) => r.score >= 0.5);
  return rated.slice(0, limit).map((r) => r.name);
}

function isDangerous(command) {
  const token = String(command).trim().split(/\s+/)[0];
  const dangerous = new Set(['rm', 'shutdown', 'reboot', 'poweroff', 'halt', 'mkfs', 'dd']);
  return dangerous.has(token);
}

export async function runCommand(command, options = {}) {
  const { validate = true, cwd = process.cwd(), confirmDanger = false } = options;
  const firstToken = String(command).trim().split(/\s+/)[0];

  if (validate) {
    const resolved = await resolveViaWhich(firstToken);
    if (!resolved) {
      const suggestions = await suggestClosestBinaries(firstToken);
      return {
        ok: false,
        error: `Command not found: ${firstToken}`,
        suggestions
      };
    }
    if (isDangerous(command) && !confirmDanger) {
      return {
        ok: false,
        requiresConfirmation: true,
        prompt: `The command '${command}' may be dangerous. Proceed?`,
        command
      };
    }
  }

  logger.action('Run command', command);
  const result = await exec(command, { cwd });
  if (result.stdout?.trim()) logger.info(result.stdout.trim());
  if (result.stderr?.trim()) logger.warn(result.stderr.trim());
  return { ok: true, ...result };
}

export async function openTarget(target) {
  const value = String(target).trim();
  if (/^https?:\/\//i.test(value)) {
    const opener = process.platform === 'darwin' ? 'open' : 'xdg-open';
    return runCommand(`${opener} ${value}`, { validate: false });
  }
  // Try resolving application dynamically across platforms
  return openApplicationDynamic(value);
}

async function openApplicationDynamic(request) {
  const name = String(request).trim();
  // macOS: use open -a "App Name"
  if (process.platform === 'darwin') {
    // Try direct app name first
    const attempt = await runCommand(`open -a "${name}"`, { validate: false });
    if (attempt?.ok) return attempt;
    // fallback: suggest
    return { ok: false, error: `Application not found: ${name}` };
  }
  // Windows (best-effort)
  if (process.platform === 'win32') {
    return runCommand(`start "" "${name}"`, { validate: false });
  }
  // Linux: resolve via PATH, then via .desktop files
  const appToken = name.split(/\s+/)[0];
  const resolved = await resolveViaWhich(appToken);
  if (resolved) return runCommand(name, { validate: true });

  const found = await findDesktopAppLinux(name);
  if (found?.exec) {
    return runCommand(found.exec, { validate: false });
  }
  const suggestions = await suggestClosestBinaries(appToken);
  if (found?.suggestions?.length) suggestions.unshift(...found.suggestions);
  if (suggestions.length) {
    return {
      ok: false,
      requiresConfirmation: true,
      prompt: `"${name}" not found. Did you mean "${suggestions[0]}"?`,
      suggestion: suggestions[0],
      action: 'open'
    };
  }
  return { ok: false, error: `Application not found: ${name}` };
}

async function findDesktopAppLinux(query) {
  try {
    const dirs = [
      '/usr/share/applications',
      path.join(os.homedir(), '.local/share/applications')
    ];
    const candidates = [];
    for (const dir of dirs) {
      try {
        const files = await fsp.readdir(dir);
        for (const file of files) {
          if (!file.endsWith('.desktop')) continue;
          const full = path.join(dir, file);
          const content = await fsp.readFile(full, 'utf8');
          const nameMatch = content.match(/^Name=(.*)$/m);
          const execMatch = content.match(/^Exec=(.*)$/m);
          if (nameMatch && execMatch) {
            const appName = nameMatch[1].trim();
            // Exec may include args; take first token
            const execCmd = execMatch[1].trim().split(/\s+/)[0];
            candidates.push({ appName, exec: execCmd });
          }
        }
      } catch (_) {
        // ignore dir errors
      }
    }
    if (!candidates.length) return null;
    // Exact or similar match on appName and exec
    const lower = query.toLowerCase();
    const exact = candidates.find(c => c.appName.toLowerCase() === lower);
    if (exact) return exact;
    let best = null;
    let bestScore = 0;
    for (const c of candidates) {
      const s1 = similarity(lower, c.appName.toLowerCase());
      const s2 = similarity(lower, c.exec.toLowerCase());
      const s = Math.max(s1, s2);
      if (s > bestScore) { bestScore = s; best = c; }
    }
    if (bestScore >= 0.6) return best;
    const suggestions = candidates
      .map(c => ({ name: c.appName, score: similarity(lower, c.appName.toLowerCase()) }))
      .sort((a,b)=>b.score-a.score)
      .slice(0,3)
      .map(x=>x.name);
    return { suggestions };
  } catch (e) {
    return null;
  }
}

export async function createReactApp(targetDir) {
  const abs = path.resolve(targetDir);
  await fsp.mkdir(path.dirname(abs), { recursive: true });
  // Using CRA for simplicity per spec
  const parent = path.dirname(abs);
  const appName = path.basename(abs);
  logger.info(`Attempting CRA at ${abs}`);
  const result = await runCommand(`npx create-react-app ${appName} --use-npm`, { validate: true, cwd: parent });
  if (result?.ok === false) {
    throw new Error(result.error || 'CRA failed');
  }
  logger.action('Create React app', abs);
}


export async function scaffoldReactMinimal(targetDir) {
  const abs = path.resolve(targetDir);
  logger.info(`Scaffolding minimal React (Vite-like) at ${abs}`);
  await fsp.mkdir(abs, { recursive: true });
  const files = new Map([
    [path.join(abs, 'package.json'), JSON.stringify({
      name: path.basename(abs),
      private: true,
      version: '0.1.0',
      type: 'module',
      scripts: {
        dev: 'vite',
        build: 'vite build',
        preview: 'vite preview --port 5173'
      },
      dependencies: {
        react: '^18.2.0',
        'react-dom': '^18.2.0'
      },
      devDependencies: {
        vite: '^5.0.0',
        '@vitejs/plugin-react': '^4.0.0'
      }
    }, null, 2)],
    [path.join(abs, 'index.html'), `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${path.basename(abs)}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
`],
    [path.join(abs, 'vite.config.js'), `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
});
`],
    [path.join(abs, 'src', 'main.jsx'), `import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';

const root = createRoot(document.getElementById('root'));
root.render(<App />);
`],
    [path.join(abs, 'src', 'App.jsx'), `import { useState } from 'react';

export default function App() {
  const [count, setCount] = useState(0);
  return (
    <div style={{ fontFamily: 'system-ui, sans-serif', padding: 24 }}>
      <h1>React App: ${path.basename(abs)}</h1>
      <p>Hello from Jarvis! Clicked {count} times.</p>
      <button onClick={() => setCount((c) => c + 1)}>Increment</button>
    </div>
  );
}
`],
  ]);
  for (const [file, content] of files) {
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(file, content, 'utf8');
    logger.action('Write file', file);
  }
  logger.success(`Minimal React scaffold created at ${abs}`);
  return abs;
}

export async function startDevServer(projectDir) {
  const abs = path.resolve(projectDir);
  logger.info(`Starting dev server in ${abs}`);
  // Install deps then start dev detached
  await runCommand('npm install', { validate: true, cwd: abs });
  // Start dev server detached
  const spawn = (await import('child_process')).spawn;
  const proc = spawn('npm', ['run', 'dev'], { cwd: abs, stdio: 'ignore', detached: true });
  proc.unref();
  logger.success('Dev server started (detached)');
  return { ok: true };
}

export async function postScaffoldActions(projectDir) {
  const abs = path.resolve(projectDir);
  logger.info(`Post-scaffold checks at ${abs}`);

  // Node/JS: package.json
  const pkgPath = path.join(abs, 'package.json');
  try {
    const pkgRaw = await fsp.readFile(pkgPath, 'utf8');
    const pkg = JSON.parse(pkgRaw);
    logger.info(`Detected Node project: ${pkg.name || '(unnamed)'}`);
    await runCommand('npm install', { validate: true, cwd: abs });
    const scripts = pkg.scripts || {};
    if (scripts.dev) {
      const spawn = (await import('child_process')).spawn;
      const proc = spawn('npm', ['run', 'dev'], { cwd: abs, stdio: 'ignore', detached: true });
      proc.unref();
      logger.success('Started npm run dev (detached)');
      return { ok: true, started: 'dev' };
    }
    if (scripts.start) {
      const spawn = (await import('child_process')).spawn;
      const proc = spawn('npm', ['start'], { cwd: abs, stdio: 'ignore', detached: true });
      proc.unref();
      logger.success('Started npm start (detached)');
      return { ok: true, started: 'start' };
    }
    logger.info('No runnable scripts found');
    return { ok: true };
  } catch (_) {
    // not a Node project or failed to parse
  }

  // Python: requirements.txt
  try {
    const reqPath = path.join(abs, 'requirements.txt');
    await fsp.access(reqPath);
    logger.info('Detected Python project (requirements.txt)');
    await runCommand('python3 -m venv .venv', { validate: false, cwd: abs });
    const pipCmd = process.platform === 'win32' ? '.venv\\Scripts\\pip install -r requirements.txt' : '.venv/bin/pip install -r requirements.txt';
    await runCommand(pipCmd, { validate: false, cwd: abs });
    logger.info('Installed Python requirements');
    // Autostart not attempted for Python in MVP
    return { ok: true };
  } catch (_) {
    // ignore
  }

  logger.info('No post-scaffold actions applicable');
  return { ok: true };
}
export async function installApplication(appName) {
  const name = String(appName).trim();
  if (!name) return { ok: false, error: 'Missing application name' };
  if (process.platform !== 'linux') {
    return { ok: false, error: 'Auto-install supported only on Linux (apt) in this MVP' };
  }
  const apt = await resolveViaWhich('apt');
  if (!apt) return { ok: false, error: 'apt is not available. Install manually.' };
  try {
    await runCommand(`sudo apt update`, { validate: false });
    const res = await runCommand(`sudo apt install -y ${name}`, { validate: false });
    return { ok: true, ...res };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}


