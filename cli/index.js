#!/usr/bin/env node
import 'dotenv/config';
import readline from 'readline';
import path from 'path';
import { fileURLToPath } from 'url';
import logger from '../utils/logger.js';
import { handleInput } from '../core/agent.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function createInterface() {
  return readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: 'jarvis> '
  });
}

async function promptYesNo(question) {
  const rl = createInterface();
  return new Promise((resolve) => {
    rl.question(`${question} (y/N) `, (answer) => {
      rl.close();
      const normalized = String(answer || '').trim().toLowerCase();
      resolve(normalized === 'y' || normalized === 'yes');
    });
  });
}

async function main() {
  logger.info('Jarvis CLI starting...');
  const rl = createInterface();
  rl.prompt();

  rl.on('line', async (line) => {
    const input = line.trim();
    if (!input) {
      rl.prompt();
      return;
    }

    if (['exit', 'quit', 'q'].includes(input.toLowerCase())) {
      logger.info('Goodbye!');
      rl.close();
      return;
    }

    try {
      logger.command(input);

      let confirm = false;
      if (/^delete\s+(file|folder|dir|directory)\b/i.test(input)) {
        const isConfirmed = await promptYesNo('Are you sure you want to delete?');
        confirm = isConfirmed;
        if (!confirm) {
          logger.warn('Deletion cancelled by user.');
          rl.prompt();
          return;
        }
      }

      const result = await handleInput(input, { confirm });
      if (result?.message) {
        logger.success(result.message);
      } else if (typeof result === 'string') {
        logger.success(result);
      } else {
        logger.info('Done.');
      }
    } catch (error) {
      logger.error('Command failed', error);
    }

    rl.prompt();
  });

  rl.on('close', () => {
    process.exit(0);
  });
}

main().catch((err) => {
  logger.error('Fatal error', err);
  process.exit(1);
});


