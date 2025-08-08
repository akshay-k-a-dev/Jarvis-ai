// Simple placeholder that triggers on a button or keyword match
export function detectWakeWord(text, word = 'hey jarvis') {
  return String(text || '').toLowerCase().includes(word);
}


