import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
dotenv.config({ path: path.join(ROOT, '.env'), quiet: true });

const env = process.env;

export const config = {
  production: env.NODE_ENV === 'production',
  port: Number(env.PORT) || 4000,
  mongoUri: env.MONGODB_URI || '',
  geminiKey: env.GEMINI_FDE_TALENT_HUNT_KEY || '',
  geminiBaseUrl: env.GEMINI_BASE_URL || 'https://fde-talent-hunt-geminikeys.onrender.com',
  mcpUrl: env.ALUMNX_MCP_URL || '',
  dashboardPassword: env.DASHBOARD_PASSWORD || '',
  chatModel: env.CHAT_MODEL || 'gemini-3.1-flash-lite',
  embedModel: env.EMBED_MODEL || 'gemini-embedding-001',

  messagesPerDay: Number(env.MESSAGES_PER_DAY) || 50,
  matchesPerDay: Number(env.MATCHES_PER_DAY) || 10, // resume matching costs about ten times more than a question
  dailyBudgetUsd: Number(env.DAILY_BUDGET_USD) || 0.25,
  requestsPerMinute: 28, // the Alumnx key allows 30
  historyMessages: 6,
  passages: 5,
  passagesInChat: 6, // follow-ups are searched alone and with the question before
  toolRounds: 3,
  jobsToRead: 25,
  jobsPerRequest: 7,
  maxMessageChars: 1500,
};

// USD per million tokens, from Google's price page on 30 December 2026.
export const PRICES = {
  'gemini-3.1-flash-lite': { input: 0.25, output: 1.5 },
  'gemini-3.5-flash-lite': { input: 0.3, output: 2.5 },
  'gemini-embedding-001': { input: 0.15, output: 0 },
};

export function costOf(model, input, output) {
  const price = PRICES[model];
  if (!price) throw new Error(`No price set for model ${model}`);
  return (input * price.input + output * price.output) / 1e6;
}
