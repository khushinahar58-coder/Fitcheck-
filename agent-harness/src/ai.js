// One small adapter so the rest of the code doesn't care which AI you use.
//
//   OPENAI_API_KEY     -> OpenAI   (model: AI_MODEL, default below)
//   ANTHROPIC_API_KEY  -> Anthropic (model: AI_MODEL, default below)
//   neither            -> no AI: the test page still works (you
//                         write every reply), and evals are graded by hand.
//
//   OPENROUTER_API_KEY -> OpenRouter (OpenAI-compatible), FREE models only:
//                         the model id must end in ":free" (default below).
//
// AI_PROVIDER=openai|anthropic|openrouter|none forces a choice. AI_PROVIDER=script
// is for the automated tests: it replays canned responses from the file in AI_SCRIPT.
//
// OPENAI_BASE_URL points the OpenAI adapter at any OpenAI-compatible server. If it
// is an openrouter.ai URL, OPENROUTER_API_KEY is used and the free-only rule applies.
// GRADER_MODEL (optional) picks a different model, same provider, for the LLM judge.
//
// Every request retries on 429 and 5xx with backoff, and calls are spaced at least
// AI_MIN_INTERVAL_MS apart (default 3500 on OpenRouter, 0 elsewhere), because free
// models are rate-limited. On OpenRouter, a response that reports a cost above zero
// stops the run: these evals must never spend money.

import fs from 'node:fs';

const DEFAULT_MODEL = {
  openai: 'gpt-5-mini',
  anthropic: 'claude-haiku-5-5',
  openrouter: 'nvidia/nemotron-3-ultra-550b-a55b:free',
};
const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';

// model (optional) overrides AI_MODEL, e.g. getProvider({ model: process.env.GRADER_MODEL }).
export function getProvider({ model } = {}) {
  const forced = (process.env.AI_PROVIDER || '').toLowerCase();
  const name = forced || (process.env.OPENAI_API_KEY ? 'openai' : process.env.ANTHROPIC_API_KEY ? 'anthropic'
    : process.env.OPENROUTER_API_KEY ? 'openrouter' : 'none');
  if (name === 'openai') return openai({ model });
  if (name === 'openrouter') return openai({ model, base: OPENROUTER_BASE });
  if (name === 'anthropic') return anthropic({ model });
  if (name === 'script') return script();
  return { name: 'none', model: null, chat: null };
}

// Neutral message format used everywhere else:
//   { role: 'user', text }
//   { role: 'assistant', text, toolCalls: [{ id, name, input }] }
//   { role: 'tool', results: [{ id, name, output }] }
// chat() returns { text, toolCalls }.

function openai({ model: override, base: forcedBase } = {}) {
  const base = (forcedBase || process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const isOpenRouter = /(^|\.|\/\/)openrouter\.ai(\/|$)/.test(base);
  const model = override || process.env.AI_MODEL || DEFAULT_MODEL[isOpenRouter ? 'openrouter' : 'openai'];
  const key = isOpenRouter ? process.env.OPENROUTER_API_KEY : process.env.OPENAI_API_KEY;
  if (isOpenRouter && !model.endsWith(':free')) {
    throw new Error(`OpenRouter model "${model}" is not a free model. This harness only runs ":free" models on OpenRouter.`);
  }
  const pace = pacer(base, Number(process.env.AI_MIN_INTERVAL_MS ?? (isOpenRouter ? 3500 : 0)));
  return {
    name: isOpenRouter ? 'openrouter' : 'openai',
    model,
    free: isOpenRouter,
    async chat({ system, messages, tools = [] }) {
      const msgs = [{ role: 'system', content: system }];
      for (const m of messages) {
        if (m.role === 'user') msgs.push({ role: 'user', content: m.text });
        else if (m.role === 'assistant') {
          msgs.push({
            role: 'assistant',
            content: m.text || null,
            ...(m.toolCalls?.length ? {
              tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.input) } })),
            } : {}),
          });
        } else if (m.role === 'tool') {
          for (const r of m.results) msgs.push({ role: 'tool', tool_call_id: r.id, content: JSON.stringify(r.output) });
        }
      }
      const body = { model, messages: msgs };
      if (tools.length) body.tools = tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));
      await pace();
      const data = await post(`${base}/chat/completions`, body, { Authorization: `Bearer ${key}` });
      if (isOpenRouter && Number(data.usage?.cost) > 0) {
        throw new Error(`OpenRouter reported a cost of ${data.usage.cost} for ${data.model}. Stopping: evals must stay free.`);
      }
      if (data.error) throw new Error(`AI request failed: ${JSON.stringify(data.error).slice(0, 300)}`);
      if (!data.choices?.[0]?.message) throw new Error(`AI reply had no message: ${JSON.stringify(data).slice(0, 300)}`);
      const msg = data.choices[0].message;
      return {
        text: msg.content || '',
        toolCalls: (msg.tool_calls || []).map((c) => ({ id: c.id, name: c.function.name, input: safeParse(c.function.arguments) })),
      };
    },
  };
}

function anthropic({ model: override } = {}) {
  const model = override || process.env.AI_MODEL || DEFAULT_MODEL.anthropic;
  return {
    name: 'anthropic',
    model,
    async chat({ system, messages, tools = [] }) {
      const msgs = [];
      for (const m of messages) {
        if (m.role === 'user') msgs.push({ role: 'user', content: m.text });
        else if (m.role === 'assistant') {
          const content = [];
          if (m.text) content.push({ type: 'text', text: m.text });
          for (const c of m.toolCalls || []) content.push({ type: 'tool_use', id: c.id, name: c.name, input: c.input });
          msgs.push({ role: 'assistant', content });
        } else if (m.role === 'tool') {
          msgs.push({ role: 'user', content: m.results.map((r) => ({ type: 'tool_result', tool_use_id: r.id, content: JSON.stringify(r.output) })) });
        }
      }
      const body = { model, max_tokens: 2000, system, messages: msgs };
      if (tools.length) body.tools = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
      const data = await post('https://api.anthropic.com/v1/messages', body, {
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      });
      return {
        text: data.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n'),
        toolCalls: data.content.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, name: b.name, input: b.input })),
      };
    },
  };
}

// Test double: replays responses in order from a JSON file.
function script() {
  const steps = JSON.parse(fs.readFileSync(process.env.AI_SCRIPT, 'utf8'));
  let i = 0;
  return {
    name: 'script',
    model: 'script',
    async chat() {
      const step = steps[i++ % steps.length];
      return { text: step.text || '', toolCalls: (step.toolCalls || []).map((c, n) => ({ id: `t${i}-${n}`, ...c })) };
    },
  };
}

// Retries rate limits (429) and server errors (5xx) with exponential backoff,
// honoring Retry-After when the server sends one. Other errors fail at once.
async function post(url, body, headers, { tries = Number(process.env.AI_RETRIES || 6) } = {}) {
  for (let attempt = 1; ; attempt++) {
    let res, text;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(Number(process.env.AI_TIMEOUT_MS || 240000)),
      });
      text = await res.text();
    } catch (err) {
      if (attempt >= tries) throw err;
      await sleep(backoff(attempt));
      continue;
    }
    const retryable = res.status === 429 || res.status >= 500;
    if (res.ok) {
      try { return JSON.parse(text); } catch { if (attempt >= tries) throw new Error(`AI reply was not JSON: ${text.slice(0, 200)}`); }
    } else if (!retryable || attempt >= tries) {
      throw new Error(`AI request failed (${res.status}): ${text.slice(0, 500)}`);
    }
    const after = Number(res.headers.get('retry-after'));
    const wait = Number.isFinite(after) && after > 0 ? after * 1000 : backoff(attempt);
    if (process.env.AI_DEBUG) console.error(`  (retry ${attempt}: HTTP ${res.status}, waiting ${Math.round(wait / 1000)}s)`);
    await sleep(wait);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const backoff = (attempt) => Math.min(60000, 2000 * 2 ** (attempt - 1)) + Math.floor(Math.random() * 1000);

// Spaces calls to one server at least `ms` apart, shared by every provider that
// uses it (the agent and the judge hit the same rate limit).
const lastCall = new Map();
function pacer(base, ms) {
  return async () => {
    const wait = (lastCall.get(base) || 0) + ms - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall.set(base, Date.now());
  };
}

function safeParse(s) {
  try { return JSON.parse(s || '{}'); } catch { return {}; }
}
