import path from 'path';
import fsp from 'fs/promises';
import logger from '../utils/logger.js';
import { chat } from './ai.js';

export async function writeCodeFile(targetPath, code) {
  const abs = path.resolve(targetPath);
  await fsp.mkdir(path.dirname(abs), { recursive: true });
  await fsp.writeFile(abs, code, 'utf8');
  logger.action('Write code', abs);
  return abs;
}

export async function writeMultiple(filesMap) {
  // filesMap: { path: code }
  const results = [];
  for (const [filePath, code] of Object.entries(filesMap)) {
    const abs = await writeCodeFile(filePath, code);
    results.push(abs);
  }
  return results;
}

export async function generateProject(prompt, targetDir) {
  // Ask the model for a minimal file map to scaffold
  const system = {
    role: 'system',
    content: [
      'Return ONLY a JSON object of the form',
      '{"files": {"relative/path": "file contents"}}',
      'Do not include code fences or extra commentary.',
      'Rules:',
      '- Keep it runnable with minimal dependencies.',
      '- For Node/JS frameworks (Next.js, Svelte, Express, Vite, etc.), include package.json with scripts (dev/start/build).',
      '- For plain HTML/CSS/JS, include index.html, styles.css, and main.js as appropriate.',
      '- For Python, include requirements.txt and a README.md with run instructions.',
      '- Avoid adding large binary assets; inline small assets or omit.',
      '- Keep file count modest (<= 15) for MVP.'
    ].join('\n')
  };
  const user = { role: 'user', content: `Scaffold project at ${targetDir}. Requirements: ${prompt}` };
  const res = await chat([system, user]);
  logger.debug(`AI codegen response length: ${res?.text?.length || 0}`);
  let json = null;
  try {
    json = JSON.parse(res?.text || '{}');
  } catch (e) {
    const m = (res?.text || '').match(/\{[\s\S]*\}/);
    if (m) json = JSON.parse(m[0]);
  }
  if (!json?.files) return [];
  const writes = {};
  for (const [rel, content] of Object.entries(json.files)) {
    writes[`${targetDir}/${rel}`] = String(content);
  }
  const results = await writeMultiple(writes);
  logger.info(`Codegen wrote ${results.length} files to ${targetDir}`);
  return results;
}


