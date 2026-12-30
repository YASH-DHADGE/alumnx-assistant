import cookieParser from 'cookie-parser';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { chats, profile } from './chats.js';
import { config } from './config.js';
import { dashboard } from './dashboard.js';
import { connectDb } from './db.js';
import { loadKnowledge } from './knowledge.js';
import { session } from './session.js';

/** The API. pages/api/[...path].js passes every /api request to it. */
export const app = express();
app.disable('x-powered-by');
if (config.production) app.set('trust proxy', 1);

// Replies are personal, so they must never be kept by a cache on the way.
app.use((req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});
app.get('/api/health', (req, res) => res.json({ ok: true }));

// The per-user limit resets with a new cookie, so requests are limited by address too. Many people can share one
// address, so this is loose. The daily budget in chats.js is the real limit on cost.
app.use('/api', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please wait a minute.' } }));
app.use(express.json({ limit: '20kb' }), cookieParser());
app.use('/api/dashboard', dashboard);
const perDay = rateLimit({ windowMs: 24 * 60 * 60_000, limit: 300, legacyHeaders: false, skip: (req) => req.method !== 'POST', message: { error: 'Too many messages from this network today. Please come back tomorrow.' } });
app.use('/api/chats', perDay, session, chats);
app.use('/api/profile', session, profile);
app.use((req, res) => res.status(404).json({ error: 'Not found.' }));

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'This file is over 4 MB. Please upload a smaller one.' });
  if (error.name === 'MulterError') return res.status(400).json({ error: 'Please upload one PDF or Word file.' });
  const status = error.status >= 400 && error.status < 500 ? error.status : 500;
  if (status === 500) console.error(error);
  res.status(status).json({ error: status === 500 ? 'Something went wrong. Please try again.' : 'That request could not be read.' });
});

let starting;
/** Connects and loads the Knowledge Base once. If it fails, the next request tries again. */
export function ready() {
  starting ??= start().catch((error) => {
    starting = undefined;
    throw error;
  });
  return starting;
}

async function start() {
  const names = { GEMINI_FDE_TALENT_HUNT_KEY: config.geminiKey, ALUMNX_MCP_URL: config.mcpUrl, ...(config.production && { DASHBOARD_PASSWORD: config.dashboardPassword }) };
  const missing = Object.keys(names).filter((name) => !names[name]);
  if (missing.length) throw new Error(`Set these environment variables: ${missing.join(', ')}`);
  await connectDb();
  await loadKnowledge();
}
