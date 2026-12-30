import { GoogleGenAI } from '@google/genai';
import { config, costOf } from './config.js';
import { Call } from './db.js';

const ai = new GoogleGenAI({
  apiKey: config.geminiKey,
  httpOptions: { baseUrl: config.geminiBaseUrl, timeout: 40_000 },
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The key allows 30 requests a minute. Wait for a free slot instead of failing.
const sent = [];
async function waitForSlot() {
  for (;;) {
    const now = Date.now();
    while (sent.length && now - sent[0] > 60_000) sent.shift();
    if (sent.length < config.requestsPerMinute) return sent.push(now);
    const wait = 60_000 - (now - sent[0]) + 50;
    // A request may run for 60 seconds on Amplify, so a long wait ends in a clear message instead.
    if (wait > 20_000) throw new Error('Too many requests to Gemini this minute');
    await sleep(wait);
  }
}

async function send(request) {
  for (let attempt = 1; ; attempt++) {
    await waitForSlot();
    try {
      return await request();
    } catch (error) {
      const budgetUsed = /budget/i.test(error.message);
      const temporary = [429, 500, 502, 503, 504].includes(error.status);
      if (budgetUsed || !temporary || attempt === 3) throw error;
      await sleep(error.status === 429 ? 8_000 : attempt * 2_000);
    }
  }
}

async function record(meta, model, inputTokens, outputTokens, startedAt, estimated = false) {
  await Call.create({
    ...meta,
    model,
    inputTokens,
    outputTokens,
    costUsd: costOf(model, inputTokens, outputTokens),
    estimated,
    ms: Date.now() - startedAt,
  });
}

/** One Gemini request. `meta` says which chat, message and stage to charge it to. */
export async function generate(meta, { contents, ...options }) {
  const model = config.chatModel;
  const startedAt = Date.now();
  const response = await send(() =>
    ai.models.generateContent({
      model,
      contents,
      config: { temperature: 0.2, maxOutputTokens: 2000, thinkingConfig: { thinkingLevel: 'MINIMAL' }, ...options },
    }),
  );
  const use = response.usageMetadata ?? {};
  const input = (use.promptTokenCount ?? 0) + (use.toolUsePromptTokenCount ?? 0);
  const output = (use.candidatesTokenCount ?? 0) + (use.thoughtsTokenCount ?? 0);
  await record(meta, model, input, output, startedAt);
  return response;
}

/** Turns texts into vectors. The API gives no token count here, so it is estimated at 4 characters per token. */
export async function embed(meta, texts, taskType) {
  const model = config.embedModel;
  const startedAt = Date.now();
  const response = await send(() =>
    ai.models.embedContent({ model, contents: texts, config: { taskType, outputDimensionality: 768 } }),
  );
  const tokens = Math.ceil(texts.reduce((sum, text) => sum + text.length, 0) / 4);
  await record(meta, model, tokens, 0, startedAt, true);
  return response.embeddings.map((item) => item.values);
}
