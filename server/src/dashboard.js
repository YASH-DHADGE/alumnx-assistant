import crypto from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import mongoose from 'mongoose';
import { config } from './config.js';
import { Call, Chat, Message, Unanswered } from './db.js';
import { DAY, dayOf, startOfToday } from './time.js';
import { addUp, usageOf } from './usage.js';

export const dashboard = Router();

const COOKIE = 'alumnx_dashboard';
const hash = (text) => crypto.createHash('sha256').update(text).digest();
const pass = () => crypto.createHmac('sha256', config.dashboardPassword).update('dashboard').digest('base64url');
const same = (a, b) => crypto.timingSafeEqual(hash(a), hash(b));

const loginLimit = rateLimit({ windowMs: 15 * 60_000, limit: 10, skipSuccessfulRequests: true, legacyHeaders: false, message: { error: 'Too many tries. Please wait 15 minutes.' } });

dashboard.post('/login', loginLimit, (req, res) => {
  const { password } = req.body ?? {};
  if (!config.dashboardPassword || typeof password !== 'string' || !same(password, config.dashboardPassword)) {
    return res.status(401).json({ error: 'That password is not right.' });
  }
  res.cookie(COOKIE, pass(), { httpOnly: true, sameSite: 'strict', secure: config.production, maxAge: 7 * DAY });
  res.status(204).end();
});

dashboard.use((req, res, next) => {
  const cookie = req.cookies[COOKIE];
  if (!config.dashboardPassword || !cookie || !same(cookie, pass())) return res.status(401).json({ error: 'Please log in.' });
  next();
});

const MOODS = ['happy', 'neutral', 'unhappy'];
const countMoods = (list) => Object.fromEntries(MOODS.map((mood) => [mood, list.filter((item) => item === mood).length]));
const last = (list) => list.filter(Boolean).at(-1) ?? null;

dashboard.get('/', async (req, res) => {
  const days = [1, 7, 30].includes(Number(req.query.days)) ? Number(req.query.days) : 7;
  const since = new Date(startOfToday().getTime() - (days - 1) * DAY);
  const inRange = { createdAt: { $gte: since } };
  const [messages, calls, unanswered] = await Promise.all([
    Message.find(inRange, 'chatId userId role createdAt rating aiMood questionType matched').sort({ _id: 1 }).lean(),
    Call.find(inRange, 'chatId stage model inputTokens outputTokens costUsd createdAt').sort({ _id: 1 }).lean(),
    Unanswered.aggregate([
      { $match: inRange },
      { $sort: { _id: 1 } },
      { $group: { _id: { $toLower: '$question' }, question: { $last: '$question' }, at: { $last: '$createdAt' }, times: { $sum: 1 } } },
      { $sort: { times: -1, at: -1 } },
      { $limit: 20 },
    ]),
  ]);
  const questions = messages.filter((message) => message.role === 'user');
  const replies = messages.filter((message) => message.role === 'assistant');

  const types = Map.groupBy(replies.filter((reply) => reply.questionType), (reply) => reply.questionType);
  const byDay = {
    questions: Map.groupBy(questions, (message) => dayOf(message.createdAt)),
    calls: Map.groupBy(calls, (call) => dayOf(call.createdAt)),
  };
  const daily = Array.from({ length: days }, (_, i) => {
    const day = dayOf(since.getTime() + i * DAY);
    return { day, questions: byDay.questions.get(day)?.length ?? 0, costUsd: addUp(byDay.calls.get(day) ?? []).costUsd };
  });

  const messagesByChat = Map.groupBy(messages, (message) => String(message.chatId));
  const callsByChat = Map.groupBy(calls, (call) => String(call.chatId));
  const chats = await Chat.find({ _id: { $in: [...messagesByChat.keys()] } }).sort({ updatedAt: -1 }).limit(100).lean();

  res.json({
    days,
    totals: {
      questions: questions.length,
      chats: messagesByChat.size,
      visitors: new Set(messages.map((message) => message.userId)).size,
      matches: replies.filter((reply) => reply.matched).length,
      ...addUp(calls),
    },
    types: [...types].map(([name, list]) => ({ name, count: list.length })).sort((a, b) => b.count - a.count),
    human: countMoods(replies.map((reply) => reply.rating)),
    ai: countMoods(replies.map((reply) => reply.aiMood)),
    stages: usageOf(calls).stages.sort((a, b) => b.costUsd - a.costUsd),
    daily,
    unanswered: unanswered.map(({ _id, question, at, times }) => ({ id: _id, question, at, times })),
    conversations: chats.map((chat) => {
      const list = messagesByChat.get(String(chat._id));
      return {
        id: chat._id,
        title: chat.title,
        at: chat.updatedAt,
        questions: list.filter((message) => message.role === 'user').length,
        human: last(list.map((message) => message.rating)),
        ai: last(list.map((message) => message.aiMood)),
        types: [...new Set(list.map((message) => message.questionType).filter(Boolean))],
        ...addUp(callsByChat.get(String(chat._id)) ?? []),
      };
    }),
  });
});

// One conversation, message by message. Resume profiles are never shown here.
dashboard.get('/chats/:id', async (req, res) => {
  const { id } = req.params;
  const chat = mongoose.isValidObjectId(id) && (await Chat.findById(id).lean());
  if (!chat) return res.status(404).json({ error: 'This chat was not found.' });
  const [messages, calls] = await Promise.all([
    Message.find({ chatId: id }, 'role text createdAt rating aiMood questionType tools').sort({ _id: 1 }).lean(),
    Call.find({ chatId: id }).sort({ _id: 1 }).lean(),
  ]);
  const byQuestion = Map.groupBy(calls, (call) => String(call.messageId));
  let questionId;
  res.json({
    id,
    title: chat.title,
    usage: usageOf(calls),
    messages: messages.map((message) => {
      if (message.role === 'user') questionId = String(message._id);
      const { _id, role, text, createdAt, rating, aiMood, questionType, tools } = message;
      return { id: _id, role, text, at: createdAt, ...(role === 'assistant' && { rating, aiMood, questionType, tools, ...addUp(byQuestion.get(questionId) ?? []) }) };
    }),
  });
});
