import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import cors from 'cors';
import logger from '../utils/logger.js';
import { handleInput } from '../core/agent.js';
import { webSearch } from '../core/ai.js';
import { chat } from '../core/ai.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));
// simple request logging
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const ms = Date.now() - start;
    logger.info(`${req.method} ${req.url} -> ${res.statusCode} in ${ms}ms`);
  });
  next();
});

app.get('/api/ping', (req, res) => res.json({ ok: true }));

app.post('/api/command', async (req, res) => {
  try {
    const { input, confirm = false } = req.body || {};
    if (!input) return res.status(400).json({ error: 'Missing input' });
    logger.command(input);
    const result = await handleInput(input, { confirm, origin: 'web' });
    res.json({ ok: true, result });
  } catch (error) {
    logger.error('Command API failed', error);
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.post('/api/ai', async (req, res) => {
  try {
    const { messages } = req.body || {};
    if (!Array.isArray(messages)) return res.status(400).json({ error: 'messages must be an array' });
    const data = await chat(messages);
    res.json({ ok: true, data });
  } catch (error) {
    logger.error('AI API failed', error);
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.post('/api/ask', async (req, res) => {
  try {
    const { question } = req.body || {};
    if (!question) return res.status(400).json({ error: 'Missing question' });
    const answer = await webSearch(question);
    res.json({ ok: true, answer });
  } catch (error) {
    logger.error('Ask API failed', error);
    res.status(500).json({ ok: false, error: error.message });
  }
});

// Serve static frontend if present
app.use(express.static(path.join(__dirname, 'src')));

const port = process.env.PORT || 3000;
app.listen(port, () => {
  logger.info(`Web server listening on http://localhost:${port}`);
});


