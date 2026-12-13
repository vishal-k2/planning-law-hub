// Claude calls from the browser with the official SDK (the key never leaves this browser except to api.anthropic.com).
import Anthropic from '../lib/anthropic.mjs';

export const MODELS = {
  'claude-opus-5-5': { name: 'Claude Opus 5.5', inp: 4, out: 20, cr: 0.20, fallback: true, note: 'Best notes and answers (recommended)' },
  'claude-sonnet-5-5': { name: 'Claude Sonnet 5.5', inp: 2, out: 10, cr: 0.10, fallback: true, note: 'Good quality, about half the cost' },
  'claude-haiku-5-5': { name: 'Claude Haiku 5.5', inp: 0.10, out: 0.50, cr: 0.01, fallback: false, note: 'Cheapest; shorter, simpler notes' },
};
const SEARCH_PRICE = 0.01; // $10 per 1,000 web searches

// Cost of one request's usage. Haiku 5.5 costs more when one prompt is over 100k tokens; for totals over
// many requests pass longPrompt explicitly (sums of several prompts would trip the rule wrongly).
export function price(model, u, longPrompt) {
  const m = MODELS[model] || MODELS['claude-opus-5-5'];
  let inp = m.inp, out = m.out, cr = m.cr;
  const prompt = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
  if (longPrompt === undefined) longPrompt = prompt > 100000;
  if (model === 'claude-haiku-5-5' && longPrompt) { inp = 0.5; out = 2.5; cr = 0.05; }
  return ((u.input_tokens || 0) * inp + (u.cache_creation_input_tokens || 0) * inp * 1.25 + (u.cache_read_input_tokens || 0) * cr + (u.output_tokens || 0) * out) / 1e6
    + ((u.server_tool_use && u.server_tool_use.web_search_requests) || 0) * SEARCH_PRICE;
}
export function addUsage(a, u) {
  const out = { ...a };
  for (const k of ['input_tokens', 'output_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens']) out[k] = (out[k] || 0) + (u[k] || 0);
  const ws = (u.server_tool_use && u.server_tool_use.web_search_requests) || 0;
  out.server_tool_use = { web_search_requests: ((a.server_tool_use && a.server_tool_use.web_search_requests) || 0) + ws };
  out.cost = (a.cost || 0) + (u.cost || 0);
  return out;
}

export function client(settings) {
  return new Anthropic({
    apiKey: settings.apiKey,
    dangerouslyAllowBrowser: true,
    maxRetries: 4,
    ...(settings.baseURL ? { baseURL: settings.baseURL } : {}),
  });
}

export class StepError extends Error {
  constructor(msg, opts = {}) { super(msg); Object.assign(this, opts); }
}

export function friendly(e) {
  if (e instanceof StepError) return e.message;
  if (e && (e.name === 'AbortError' || e instanceof Anthropic.APIUserAbortError)) return 'Stopped.';
  if (e instanceof Anthropic.AuthenticationError) return 'Claude did not accept your API key. Open Settings and paste the key again (it starts with sk-ant-).';
  if (e instanceof Anthropic.PermissionDeniedError) return 'Your API key is not allowed to do this. ' + (e.message || '');
  if (e instanceof Anthropic.NotFoundError) return 'Claude could not find this model for your account. Pick another model in Settings. ' + (e.message || '');
  if (e instanceof Anthropic.RateLimitError) return 'Claude is limiting how fast your account can send work. Wait a minute, then press Generate again: finished steps are kept.';
  if (e instanceof Anthropic.BadRequestError) {
    const m = (e.error && e.error.error && e.error.error.message) || e.message || '';
    if (/credit balance/i.test(m)) return 'Your Anthropic account has no credit left. Add credit at platform.claude.com (Billing), then press Generate again.';
    return 'Claude refused the request: ' + m;
  }
  if (e instanceof Anthropic.InternalServerError) return 'Claude is overloaded or had an error. Wait a few minutes and press Generate again.';
  if (e instanceof Anthropic.APIConnectionError) return 'Could not reach Claude. Check your internet connection and try again.';
  return (e && e.message) || String(e);
}
export const isFormatError = e => e instanceof Anthropic.BadRequestError && /output_config|format|schema|json/i.test(e.message || '');

// One request. `docs` is the big document block (cached); `rules` the stable system text before it.
// Streams so long answers never hit HTTP timeouts. Returns { text, content, usage, stop }.
export async function call(settings, { rules, docs, messages, maxTokens = 32000, effort, schema, tools, signal, onText, model }) {
  const cl = client(settings);
  model = model || settings.model;
  const system = [{ type: 'text', text: rules }];
  if (docs) system.push({ type: 'text', text: docs, cache_control: { type: 'ephemeral' } });
  const params = {
    model,
    max_tokens: maxTokens,
    system,
    messages: messages.slice(),
    output_config: { effort: effort || settings.effort || 'medium', ...(schema ? { format: { type: 'json_schema', schema } } : {}) },
  };
  if (tools) params.tools = tools;
  if ((MODELS[model] || {}).fallback) { params.betas = ['server-side-fallback-2026-07-01']; params.fallbacks = 'default'; }
  let usage = {}, content = [], stop = '';
  for (let round = 0; round < 4; round++) {
    const stream = cl.beta.messages.stream(params, { signal });
    if (onText) stream.on('text', t => onText(t));
    const msg = await stream.finalMessage();
    usage = addUsage(usage, { ...(msg.usage || {}), cost: price(msg.model || model, msg.usage || {}) });
    content = content.concat(msg.content || []);
    stop = msg.stop_reason;
    if (stop !== 'pause_turn') break;
    params.messages = params.messages.concat([{ role: 'assistant', content: msg.content }]);
  }
  if (stop === 'refusal') throw new StepError('Claude declined this step (safety filter). Press Redo to try again, or remove the document that triggered it.', { usage });
  const text = content.filter(b => b.type === 'text').map(b => b.text).join('');
  return { text, content, usage, stop, model };
}

// JSON helper: structured output first; if the API rejects the schema, ask for plain JSON and parse it.
export async function callJSON(settings, opts) {
  try {
    const r = await call(settings, opts);
    return { ...r, data: parseJSON(r.text) };
  } catch (e) {
    if (!opts.schema || !isFormatError(e)) throw e;
    const r = await call(settings, { ...opts, schema: null, messages: opts.messages.map((m, i) => i === opts.messages.length - 1 ? { ...m, content: m.content + '\n\nReply with the JSON object only, no other text, no code fence.' } : m) });
    return { ...r, data: parseJSON(r.text) };
  }
}

export function parseJSON(t) {
  const s = String(t || '').trim();
  try { return JSON.parse(s); } catch (e) { /* fall through */ }
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(s);
  if (fence) { try { return JSON.parse(fence[1]); } catch (e) { /* fall through */ } }
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch (e) { /* fall through */ } }
  throw new StepError('Claude sent an answer that was not valid JSON. Press Redo on this step.');
}

// Quick key check: list models (no tokens used).
export async function testKey(settings) {
  const cl = client(settings);
  const page = await cl.models.list({ limit: 50 });
  return (page.data || []).map(m => m.id);
}
