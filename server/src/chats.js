import { Router } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { answer } from './agent.js';
import { config } from './config.js';
import { Call, Chat, Message, Profile } from './db.js';
import { label } from './labels.js';
import { matchJobs } from './matching.js';
import { PortalError } from './portal.js';
import { cleanProfile, readProfile, readResume, removeContacts, ResumeError } from './resume.js';
import { startOfToday } from './time.js';
import { canMatchToday } from './tools.js';
import { usageOf } from './usage.js';

export const chats = Router();
export const profile = Router();

const messageView = (message, usage) => ({
  id: message._id,
  role: message.role,
  kind: message.kind,
  text: message.text,
  at: message.createdAt,
  ...(message.role === 'assistant' && {
    sources: message.sources,
    jobs: message.jobs,
    profile: message.profile,
    rating: message.rating,
    usage,
  }),
});

const chatView = (chat) => ({ id: chat._id, title: chat.title, updatedAt: chat.updatedAt });

// ---- Checks that run before a request

async function findChat(req, res, next) {
  const { id } = req.params;
  if (id === 'new' && req.method === 'POST') return next();
  req.chat = mongoose.isValidObjectId(id) ? await Chat.findOne({ _id: id, userId: req.userId }) : null;
  if (!req.chat) return res.status(404).json({ error: 'This chat was not found.' });
  next();
}

const answering = new Set();
function oneAtATime(req, res, next) {
  if (answering.has(req.userId)) return res.status(409).json({ error: 'Please wait for the current reply.' });
  answering.add(req.userId);
  for (const event of ['finish', 'close']) res.once(event, () => answering.delete(req.userId));
  next();
}

async function checkLimits(req, res, next) {
  const since = startOfToday();
  const [sentToday, [spent]] = await Promise.all([
    Message.countDocuments({ userId: req.userId, role: 'user', createdAt: { $gte: since } }),
    Call.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: null, usd: { $sum: '$costUsd' } } }]),
  ]);
  if (sentToday >= config.messagesPerDay) {
    return res.status(429).json({ error: `You have reached today's limit of ${config.messagesPerDay} messages. Please come back tomorrow.` });
  }
  if ((spent?.usd ?? 0) >= config.dailyBudgetUsd) {
    return res.status(429).json({ error: 'The assistant has reached its limit for today. Please come back tomorrow.' });
  }
  next();
}

async function checkMatchLimit(req, res, next) {
  if (await canMatchToday(req.userId)) return next();
  res.status(429).json({ error: `You can match your resume ${config.matchesPerDay} times a day. Please come back tomorrow, or search jobs by role or skill.` });
}

// ---- Replying

/** Saves the user's message, gets a reply from `reply(meta, history)` and sends both back. */
async function respond(req, res, { kind = 'text', text, title = text }, reply) {
  const isNew = !req.chat;
  const chat = req.chat ?? (await Chat.create({ userId: req.userId, title: title.length > 48 ? `${title.slice(0, 47)}…` : title }));
  const recent = await Message.find({ chatId: chat._id }).sort({ _id: -1 }).limit(config.historyMessages).lean();
  const question = await Message.create({ chatId: chat._id, userId: req.userId, role: 'user', kind, text });

  try {
    const meta = { chatId: chat._id, messageId: question._id };
    const saved = await Message.create({ chatId: chat._id, userId: req.userId, role: 'assistant', ...(await reply(meta, recent.reverse())) });
    chat.updatedAt = new Date();
    await chat.save();
    const calls = await Call.find({ chatId: chat._id }).sort({ _id: 1 }).lean();
    const own = calls.filter((call) => String(call.messageId) === String(question._id));
    res.json({ chat: chatView(chat), question: messageView(question), reply: messageView(saved, usageOf(own)), usage: usageOf(calls) });
  } catch (error) {
    // Leave no unanswered message behind, so the user can simply send it again.
    await question.deleteOne();
    if (isNew) await chat.deleteOne();
    if (error instanceof ResumeError) return res.status(422).json({ error: error.message });
    console.error('Reply failed:', error.status ?? '', error.message);
    res.status(503).json({ error: 'The assistant is busy right now. Please try again in a minute.' });
  }
}

function matchText({ jobs, read }, start) {
  if (!jobs.length) return `${start} I checked ${read} jobs on the Alumnx portal, but none is a good fit today. Correct your profile below if something is wrong, or look at alumnx.com/jobs.`;
  const list = jobs.length === 1 ? 'This one fits' : `These ${jobs.length} fit`;
  const short = jobs.length < 3 ? ' The list is short because I left out jobs that did not suit you.' : '';
  return `${start} I checked ${read} jobs on the Alumnx portal. ${list} you best.${short} If I read anything wrong, correct your profile below and I will match again.`;
}

async function matchReply(meta, data, start) {
  const base = { profile: data, questionType: 'Jobs and resume', tools: ['match_resume_to_jobs'] };
  try {
    const result = await matchJobs(meta, data);
    return { ...base, matched: true, jobs: result.jobs, text: matchText(result, start) };
  } catch (error) {
    if (!(error instanceof PortalError)) throw error;
    return { ...base, text: `${start} The Alumnx jobs portal is not responding right now. Your profile is saved, so ask me to match your jobs again in a few minutes.` };
  }
}

const saveProfile = (userId, data) => Profile.updateOne({ userId }, { data }, { upsert: true });

// ---- Routes

chats.get('/', async (req, res) => {
  const list = await Chat.find({ userId: req.userId }).sort({ updatedAt: -1 }).limit(100).lean();
  res.json(list.map(chatView));
});

chats.get('/:id', findChat, async (req, res) => {
  const [messages, calls] = await Promise.all([
    Message.find({ chatId: req.chat._id }).sort({ _id: 1 }).lean(),
    Call.find({ chatId: req.chat._id }).sort({ _id: 1 }).lean(),
  ]);
  const byQuestion = Map.groupBy(calls, (call) => String(call.messageId));
  let questionId;
  const views = messages.map((message) => {
    if (message.role === 'user') questionId = String(message._id);
    return messageView(message, message.role === 'assistant' && usageOf(byQuestion.get(questionId) ?? []));
  });
  res.json({ ...chatView(req.chat), messages: views, usage: usageOf(calls) });
});

chats.delete('/:id', findChat, async (req, res) => {
  // Cost rows stay for the spend limit. They hold no message text.
  await Message.deleteMany({ chatId: req.chat._id });
  await req.chat.deleteOne();
  res.status(204).end();
});

// Send a message. Use "new" as the id to start a chat.
chats.post('/:id/messages', oneAtATime, findChat, checkLimits, async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text) return res.status(400).json({ error: 'Type a message first.' });
  if (text.length > config.maxMessageChars) {
    return res.status(400).json({ error: `Please keep messages under ${config.maxMessageChars} characters.` });
  }
  await respond(req, res, { text }, async (meta, history) => {
    const [saved, withJobs] = await Promise.all([
      Profile.findOne({ userId: req.userId }).lean(),
      Message.findOne({ chatId: meta.chatId, 'jobs.0': { $exists: true } }).sort({ _id: -1 }).lean(),
    ]);
    const [reply, labels] = await Promise.all([
      answer({ meta, userId: req.userId, history, question: text, profile: saved?.data, shownJobs: withJobs?.jobs }),
      label(meta, history, text),
    ]);
    return { ...reply, ...labels };
  });
});

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024, files: 1, fields: 0 } });

chats.post('/:id/resume', oneAtATime, findChat, checkLimits, checkMatchLimit, upload.single('resume'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose a PDF or Word file first.' });
  await respond(req, res, { kind: 'resume', text: 'I uploaded my resume.', title: 'Jobs for my resume' }, async (meta) => {
    const data = await readProfile(meta, removeContacts(await readResume(req.file.buffer)));
    await saveProfile(req.userId, data);
    return matchReply(meta, data, 'I read your resume.');
  });
});

// The user corrected what was read from the resume.
chats.post('/:id/profile', oneAtATime, findChat, checkLimits, checkMatchLimit, async (req, res) => {
  const old = await Profile.findOne({ userId: req.userId }).lean();
  if (!old) return res.status(404).json({ error: 'Upload your resume first.' });
  const data = cleanProfile({ ...old.data, ...req.body });
  if (!data.skills.length || !data.roles.length) return res.status(400).json({ error: 'Please keep at least one role and one skill.' });
  // New roles need new title searches and may not be the type of role the resume suggested.
  if (data.roles.join() !== old.data.roles.join()) {
    data.searchWords = data.roles.slice(0, 2);
    data.roleTypes = [];
  }
  await saveProfile(req.userId, data);
  await respond(req, res, { kind: 'profile', text: 'I corrected my profile. Please match jobs again.', title: 'Jobs for my resume' }, (meta) =>
    matchReply(meta, data, 'Your profile is updated.'),
  );
});

chats.put('/:id/messages/:messageId/rating', findChat, async (req, res) => {
  const rating = req.body?.rating ?? null;
  if (![null, 'happy', 'neutral', 'unhappy'].includes(rating)) return res.status(400).json({ error: 'Unknown rating.' });
  const { messageId } = req.params;
  const found =
    mongoose.isValidObjectId(messageId) &&
    (await Message.findOneAndUpdate({ _id: messageId, chatId: req.chat._id, role: 'assistant' }, { rating }));
  if (!found) return res.status(404).json({ error: 'This message was not found.' });
  res.json({ rating });
});

profile.get('/', async (req, res) => {
  const saved = await Profile.findOne({ userId: req.userId }).lean();
  res.json(saved ? saved.data : null);
});

// Removes the profile and the copies of it shown in old chats.
profile.delete('/', async (req, res) => {
  await Profile.deleteOne({ userId: req.userId });
  await Message.updateMany({ userId: req.userId, profile: { $exists: true } }, { $unset: { profile: 1 } });
  res.status(204).end();
});
