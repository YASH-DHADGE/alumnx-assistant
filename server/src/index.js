import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { chats, profile } from './chats.js';
import { config, ROOT } from './config.js';
import { dashboard } from './dashboard.js';
import { closeDb, connectDb } from './db.js';
import { chunks, loadKnowledge } from './knowledge.js';
import { session } from './session.js';

if (!config.geminiKey) throw new Error('GEMINI_FDE_TALENT_HUNT_KEY is missing. Copy .env.example to .env and fill it in.');
if (!config.mcpUrl) throw new Error('ALUMNX_MCP_URL is missing. Copy your link from alumnx.com/jobs into .env.');
if (config.production && !config.dashboardPassword) throw new Error('DASHBOARD_PASSWORD is required in production');

const app = express();
app.disable('x-powered-by');
if (config.production) app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' });
  next();
});
app.get('/api/health', (req, res) => res.json({ ok: true }));

// The per-user limit resets with a new cookie, so requests are limited by address too.
app.use('/api', rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please wait a minute.' } }));
app.use(express.json({ limit: '20kb' }), cookieParser());
app.use('/api/dashboard', dashboard);
const perDay = rateLimit({ windowMs: 24 * 60 * 60_000, limit: 120, legacyHeaders: false, skip: (req) => req.method !== 'POST', message: { error: 'Too many messages from this network today. Please come back tomorrow.' } });
app.use('/api/chats', perDay, session, chats);
app.use('/api/profile', session, profile);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

const dist = path.join(ROOT, 'client/dist');
app.use(express.static(dist));
app.get('/{*path}', (req, res) => res.sendFile(path.join(dist, 'index.html')));

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'This file is over 5 MB. Please upload a smaller one.' });
  if (error.name === 'MulterError') return res.status(400).json({ error: 'Please upload one PDF or Word file.' });
  const status = error.status >= 400 && error.status < 500 ? error.status : 500;
  if (status === 500) console.error(error);
  res.status(status).json({ error: status === 500 ? 'Something went wrong. Please try again.' : 'That request could not be read.' });
});

await connectDb();
await loadKnowledge();
const server = app.listen(config.port, () => console.log(`Ready on http://localhost:${config.port} with ${chunks.length} Knowledge Base chunks`));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(async () => {
    await closeDb();
    process.exit(0);
  }));
}
