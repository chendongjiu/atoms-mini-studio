const config = require('../config');

function resolveLlmConfig(override = {}) {
  const apiKey = (override.apiKey || config.llm.apiKey || '').trim();
  const baseUrl = (override.baseUrl || config.llm.baseUrl || 'https://api.deepseek.com/v1').replace(/\/+$/, '');
  const model = (override.model || config.llm.model || 'deepseek-chat').trim();
  return { apiKey, baseUrl, model, isByok: Boolean(override.apiKey && override.apiKey.trim()) };
}

async function chatCompletion({ messages, temperature = 0.4, maxTokens = 2000, llmOverride = {}, signal }) {
  const { apiKey, baseUrl, model } = resolveLlmConfig(llmOverride);
  if (!apiKey) {
    throw new Error('NO_API_KEY');
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: false,
    }),
    signal,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`LLM API Error (${res.status}): ${errText.slice(0, 300)}`);
  }

  const json = await res.json();
  return json.choices?.[0]?.message?.content || '';
}

async function streamChatCompletion({
  messages,
  temperature = 0.35,
  maxTokens = 6500,
  llmOverride = {},
  onDelta,
  signal,
}) {
  const { apiKey, baseUrl, model } = resolveLlmConfig(llmOverride);
  if (!apiKey) {
    throw new Error('NO_API_KEY');
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: true,
    }),
    signal,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`LLM API Error (${res.status}): ${errText.slice(0, 300)}`);
  }

  if (!res.body) {
    throw new Error('LLM API returned empty stream body');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || !line.startsWith('data:')) continue;
      const dataStr = line.slice(5).trim();
      if (dataStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(dataStr);
        const delta = parsed.choices?.[0]?.delta?.content || '';
        if (delta) {
          fullText += delta;
          if (onDelta) onDelta(delta, fullText);
        }
      } catch (_) {
        // Ignore partial non-JSON SSE chunks
      }
    }
  }

  return fullText;
}

module.exports = {
  resolveLlmConfig,
  chatCompletion,
  streamChatCompletion,
};
