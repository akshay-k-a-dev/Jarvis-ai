import chalk from 'chalk';
import { createWriteStream } from 'fs';
import { appendFile } from 'fs/promises';

class Logger {
  constructor() {
    this.logLevel = process.env.LOG_LEVEL || 'info';
    this.logLevels = {
      error: 0,
      warn: 1,
      info: 2,
      debug: 3
    };
  }

  shouldLog(level) {
    return this.logLevels[level] <= this.logLevels[this.logLevel];
  }

  formatTimestamp() {
    return new Date().toISOString();
  }

  async logToFile(level, message) {
    try {
      const logEntry = `[${this.formatTimestamp()}] ${level.toUpperCase()}: ${message}\n`;
      await appendFile('jarvis.log', logEntry);
    } catch (error) {
      console.error('Failed to write to log file:', error.message);
    }
  }

  error(message, error = null) {
    if (!this.shouldLog('error')) return;
    
    const timestamp = this.formatTimestamp();
    const logMessage = `[${timestamp}] ERROR: ${message}`;
    
    console.error(chalk.red('❌ ERROR:'), message);
    if (error) {
      console.error(chalk.red('Details:'), error.message);
    }
    
    this.logToFile('error', message);
  }

  warn(message) {
    if (!this.shouldLog('warn')) return;
    
    const timestamp = this.formatTimestamp();
    const logMessage = `[${timestamp}] WARN: ${message}`;
    
    console.warn(chalk.yellow('⚠️  WARNING:'), message);
    this.logToFile('warn', message);
  }

  info(message) {
    if (!this.shouldLog('info')) return;
    
    const timestamp = this.formatTimestamp();
    const logMessage = `[${timestamp}] INFO: ${message}`;
    
    console.log(chalk.blue('ℹ️  INFO:'), message);
    this.logToFile('info', message);
  }

  success(message) {
    if (!this.shouldLog('info')) return;
    
    const timestamp = this.formatTimestamp();
    const logMessage = `[${timestamp}] SUCCESS: ${message}`;
    
    console.log(chalk.green('✅ SUCCESS:'), message);
    this.logToFile('info', `SUCCESS: ${message}`);
  }

  debug(message) {
    if (!this.shouldLog('debug')) return;
    
    const timestamp = this.formatTimestamp();
    const logMessage = `[${timestamp}] DEBUG: ${message}`;
    
    console.log(chalk.gray('🔍 DEBUG:'), message);
    this.logToFile('debug', message);
  }

  // Special logging for user commands
  command(command) {
    const timestamp = this.formatTimestamp();
    console.log(chalk.cyan('🤖 JARVIS:'), `Processing command: "${command}"`);
    this.logToFile('info', `COMMAND: ${command}`);
  }

  // Log system actions
  action(action, details = '') {
    const timestamp = this.formatTimestamp();
    const message = details ? `${action} - ${details}` : action;
    
    console.log(chalk.magenta('⚡ ACTION:'), message);
    this.logToFile('info', `ACTION: ${message}`);
  }
}

export default new Logger();
