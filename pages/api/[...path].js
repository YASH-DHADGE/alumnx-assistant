import { app, ready } from '../../server/src/app.js';

// Express reads the request itself, including resume uploads.
export const config = { api: { bodyParser: false, externalResolver: true } };

/** Hands every /api request to the Express app in server/src/app.js. */
export default async function handler(req, res) {
  try {
    await ready();
  } catch (error) {
    console.error('Could not start:', error.message);
    return res.status(503).json({ error: 'The assistant is starting. Please try again in a minute.' });
  }
  // Next.js adds its own versions of these. Express should use its own.
  for (const name of ['status', 'send', 'json', 'redirect']) delete res[name];
  for (const name of ['query', 'cookies', 'body']) delete req[name];
  await new Promise((resolve) => {
    res.once('finish', resolve);
    res.once('close', resolve);
    app(req, res);
  });
}
