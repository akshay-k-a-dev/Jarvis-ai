// Optional CLI Text-to-Speech (placeholder)
// Implementations may use `say` or other TTS libraries. For now, log only.
import logger from '../utils/logger.js';

export async function speak(text) {
  logger.info(`[TTS] ${text}`);
}


