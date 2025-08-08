import axios from 'axios';
import logger from '../utils/logger.js';

const PROVIDER = (process.env.AI_PROVIDER || 'openrouter').toLowerCase();

// OpenRouter/OpenAI-style defaults
const OR_MODEL = process.env.AI_MODEL || 'gpt-3.5-turbo';
const OR_URL = process.env.AI_API_URL || 'https://openrouter.ai/api/v1/chat/completions';

// Google Gemini defaults
const GEMINI_MODEL = process.env.AI_MODEL || 'gemini-1.5-flash';
const GEMINI_BASE_URL = process.env.AI_API_URL || `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

function normalizeToTextFromOpenRouter(data) {
  return data?.choices?.[0]?.message?.content ?? '';
}

function normalizeToTextFromGemini(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.map((p) => p.text || '').join('');
}

export async function chat(messages) {
  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) {
    logger.warn('No AI_API_KEY set. Returning null response.');
    return { text: '', raw: null };
  }

  if (PROVIDER === 'google' || PROVIDER === 'gemini') {
    // Translate OpenAI-style messages to Gemini format
    const systemMessage = messages.find((m) => m.role === 'system');
    const nonSystem = messages.filter((m) => m.role !== 'system');
    const contents = nonSystem.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.content ?? '') }]
    }));
    const body = {
      contents,
      ...(systemMessage
        ? { systemInstruction: { role: 'user', parts: [{ text: String(systemMessage.content ?? '') }] } }
        : {})
    };
    const url = `${GEMINI_BASE_URL}?key=${encodeURIComponent(apiKey)}`;
    const { data } = await axios.post(url, body, {
      headers: { 'Content-Type': 'application/json' }
    });
    return { text: normalizeToTextFromGemini(data) || '', raw: data };
  }

  // Default to OpenRouter/Together-style Chat Completions
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${apiKey}`
  };
  const body = { model: OR_MODEL, messages };
  const { data } = await axios.post(OR_URL, body, { headers });
  return { text: normalizeToTextFromOpenRouter(data) || '', raw: data };
}

export async function suggestActions(userPrompt) {
  try {
    const system = {
      role: 'system',
      content: 'Output ONLY a JSON object {"commands":[string,...]} of safe shell commands to accomplish the user request. Prefer npx/npm when needed. No explanations.'
    };
    const user = { role: 'user', content: userPrompt };
    const res = await chat([system, user]);
    const text = res?.text?.trim();
    if (!text) return null;
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      const match = text.match(/\{[\s\S]*\}/);
      if (match) parsed = JSON.parse(match[0]);
    }
    if (!parsed) return null;
    if (!Array.isArray(parsed.commands)) return null;
    return { commands: parsed.commands };
  } catch (error) {
    logger.warn(`AI suggestion failed: ${error.message}`);
    return null;
  }
}

export async function webSearch(question) {
  // Placeholder: skip DuckDuckGo by request; use Gemini to answer directly
  try {
    const sys = { role: 'system', content: 'Answer concisely. If you are not sure, say you are not sure. Add a short sources section if you cite facts.' };
    const user = { role: 'user', content: question };
    const res = await chat([sys, user]);
    return res?.text || '';
  } catch (e) {
    logger.warn(`Web search via AI failed: ${e.message}`);
    return '';
  }
}

export async function planTasks(userPrompt) {
  try {
    const system = {
      role: 'system',
      content: [
        'You are a planner that outputs ONLY JSON with a sequence of tool calls.',
        'Schema: {"steps":[{"tool":string,"args":object}]}',
        'Allowed tools: create_folder, create_file, write_file, append_file, delete_file, delete_folder, move, copy, open_target, open_path, run_command, download, create_react_app, generate_project, install_application, start_dev_server, speak',
        'Rules:',
        '- Use generate_project for arbitrary stacks (HTML/CSS/JS, Next.js, Svelte, Express, Python, etc.).',
        '- For React boilerplate, prefer create_react_app; if not suitable, use generate_project.',
        '- Confirm deletions assumed handled by caller; just emit delete_* if needed.',
        '- Keep args minimal and absolute or user-provided relative paths.'
      ].join('\n')
    };
    const user = { role: 'user', content: userPrompt };
    const res = await chat([system, user]);
    const text = res?.text?.trim();
    if (!text) return null;
    let parsed = null;
    try { parsed = JSON.parse(text); } catch (_) {
      const m = text.match(/\{[\s\S]*\}/); if (m) parsed = JSON.parse(m[0]);
    }
    if (!parsed?.steps || !Array.isArray(parsed.steps)) return null;
    return parsed;
  } catch (e) {
    logger.warn(`Planning failed: ${e.message}`);
    return null;
  }
}

