import path from 'path';
import os from 'os';
import logger from '../utils/logger.js';
import * as tasks from './tasks.js';
import { suggestActions, webSearch, planTasks } from './ai.js';
import { generateProject } from './codegen.js';
import { scaffoldReactMinimal, startDevServer, postScaffoldActions } from './tasks.js';

const createFolderRegex = /^create\s+folder\s+(.+)$/i;
const createFileRegex = /^create\s+file\s+(.+)$/i;
const deleteFileRegex = /^delete\s+file\s+(.+)$/i;
const deleteFolderRegex = /^delete\s+(folder|dir|directory)\s+(.+)$/i;
const runCommandRegex = /^run\s+(.+)$/i;
const openTargetRegex = /^open\s+(.+)$/i;
const createReactRegex = /^create\s+react\s+app\s+(?:in\s+)?(.+)$/i;
const questionRegex = /^(who|what|when|where|why|how)\b[\s\S]*\?*$/i;
const generateProjectRegex = /^(?:create|generate)\s+(?:a\s+)?(.+?)(?:\s+project|\s+app)?(?:\s+in\s+(.+))?$/i;
const installAppRegex = /^install\s+(?:app(?:lication)?\s+)?(.+)$/i;
const greetingRegex = /^(hi|hello|hey|yo|sup|hola)\b/i;

function normalizePath(targetPath, options = {}) {
  const { origin = 'cli' } = options;
  const trimmed = String(targetPath).trim().replace(/^['"]|['"]$/g, '');
  const cleaned = trimmed
    .replace(/\b(folder|directory|dir)\b/gi, '')
    .replace(/[.,]$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  // If absolute or explicit relative, resolve normally
  if (path.isAbsolute(cleaned) || /^[.]{1,2}\//.test(cleaned)) {
    return path.resolve(process.cwd(), cleaned);
  }
  // If contains path separators, resolve from CWD
  if (cleaned.includes('/')) {
    return path.resolve(process.cwd(), cleaned);
  }
  // Web default: base at home directory for bare names
  if (origin === 'web') {
    return path.join(os.homedir(), cleaned);
  }
  // CLI default: CWD
  return path.resolve(process.cwd(), cleaned);
}

export async function handleInput(input, options = {}) {
  const trimmed = String(input || '').trim();
  const { confirm = false, origin = 'cli' } = options;

  // create folder X
  let match = trimmed.match(createFolderRegex);
  if (match) {
    const abs = normalizePath(match[1], { origin });
    await tasks.createFolder(abs);
    return { message: `Folder '${abs}' created` };
  }

  // create file X
  match = trimmed.match(createFileRegex);
  if (match) {
    const abs = normalizePath(match[1], { origin });
    await tasks.createFile(abs, '');
    return { message: `File '${abs}' created` };
  }

  // delete file Y
  match = trimmed.match(deleteFileRegex);
  if (match) {
    const abs = normalizePath(match[1], { origin });
    await tasks.deleteFile(abs, { confirm });
    return { message: `File '${abs}' deleted` };
  }

  // delete folder Y
  match = trimmed.match(deleteFolderRegex);
  if (match) {
    const abs = normalizePath(match[2], { origin });
    await tasks.deleteFolder(abs, { confirm });
    return { message: `Folder '${abs}' deleted` };
  }

  // run <cmd>
  match = trimmed.match(runCommandRegex);
  if (match) {
    const cmd = match[1];
    const result = await tasks.runCommand(cmd, { validate: true });
    if (result?.ok) return { message: `Command executed`, stdout: result.stdout };
    if (result?.requiresConfirmation) return { message: result.prompt, action: 'confirm', command: result.command };
    if (result?.suggestions?.length) return { message: `Command not found: ${cmd}. Did you mean: ${result.suggestions.join(', ')}?`, suggestions: result.suggestions };
    if (result?.error) return { message: result.error };
    return { message: 'Command handling finished' };
  }

  // open <url|app>
  match = trimmed.match(openTargetRegex);
  if (match) {
    const target = match[1].trim();
    const result = await tasks.openTarget(target);
    if (result?.ok) return { message: `Open triggered for '${match[1]}'` };
    if (result?.requiresConfirmation && result?.suggestion) {
      return { message: result.prompt, suggestion: result.suggestion, action: 'open' };
    }
    if (result?.action === 'install') {
      return { message: result.prompt || `"${target}" is not installed. Install now?`, action: 'install', package: result.package || target };
    }
    if (result?.requiresConfirmation) {
      return { message: result.prompt, action: 'confirm' };
    }
    if (result?.error) return { message: result.error };
    return { message: `Could not open '${match[1]}'` };
  }

  // create react app in <path>
  match = trimmed.match(createReactRegex);
  if (match) {
    const abs = normalizePath(match[1], { origin });
    try {
      await tasks.createReactApp(abs);
    } catch (e) {
      // fallback
      await scaffoldReactMinimal(abs);
    }
    await startDevServer(abs);
    return { message: `React app ready at '${abs}'. Dev server starting.` };
  }

  // generate project via AI codegen
  match = trimmed.match(generateProjectRegex);
  if (match) {
    const desc = match[1];
    const loc = match[2] ? normalizePath(match[2], { origin }) : normalizePath('ai-project', { origin });
    const written = await generateProject(desc, loc);
    await postScaffoldActions(loc);
    return { message: `Generated ${written.length} files at '${loc}'` };
  }

  // Q&A via AI (web search fallback skipped per request)
  if (questionRegex.test(trimmed)) {
    const answer = await webSearch(trimmed);
    return { message: answer || 'I am not sure.' };
  }

  // install app flow
  match = trimmed.match(installAppRegex);
  if (match) {
    const appName = match[1].trim();
    const res = await tasks.installApplication(appName);
    if (res?.ok) return { message: `Installed ${appName}` };
    return { message: res?.error || `Failed to install ${appName}` };
  }

  // greetings
  if (greetingRegex.test(trimmed)) {
    return { message: 'Hello! How can I help you today?' };
  }

  // Planning-based multi-step execution
  const plan = await planTasks(trimmed);
  if (plan?.steps?.length) {
    for (const step of plan.steps) {
      const { tool, args = {} } = step || {};
      try {
        switch (tool) {
          case 'create_folder': await tasks.createFolder(args.path); break;
          case 'create_file': await tasks.createFile(args.path, args.content || ''); break;
          case 'write_file': await tasks.writeFileOverwrite(args.path, args.content || ''); break;
          case 'append_file': await tasks.writeFileAppend(args.path, args.content || ''); break;
          case 'delete_file': await tasks.deleteFile(args.path, { confirm: true }); break;
          case 'delete_folder': await tasks.deleteFolder(args.path, { confirm: true }); break;
          case 'move': await tasks.movePath(args.src, args.dest); break;
          case 'copy': await tasks.copyPath(args.src, args.dest); break;
          case 'open_target': await tasks.openTarget(args.target); break;
          case 'open_path': await tasks.openPath(args.path); break;
          case 'run_command': await tasks.runCommand(args.command, { validate: true }); break;
          case 'download': await tasks.downloadFile(args.url, args.path); break;
          case 'create_react_app': await tasks.createReactApp(args.path); break;
          case 'generate_project': await generateProject(args.prompt || '', args.path); break;
          case 'install_application': await tasks.installApplication(args.name); break;
          case 'start_dev_server': await tasks.startDevServer(args.path); break;
          case 'speak': break; // TTS handled at UI
          default: logger.warn(`Unknown tool in plan: ${tool}`);
        }
      } catch (e) {
        logger.warn(`Step failed for tool ${tool}: ${e.message}`);
      }
    }
    return { message: 'Plan executed' };
  }

  // Fallback to single-command suggestions
  const ai = await suggestActions(trimmed);
  if (ai?.commands?.length) {
    logger.info(`AI suggested commands: ${ai.commands.join(' && ')}`);
    for (const command of ai.commands) {
      await tasks.runCommand(command, { validate: true });
    }
    return { message: 'AI-suggested actions executed' };
  }

  return { message: 'No matching action found' };
}


