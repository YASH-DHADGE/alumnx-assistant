import { answer } from '../src/agent.js';
import { Call, closeDb, connectDb, Unanswered } from '../src/db.js';
import { loadKnowledge, searchKnowledge } from '../src/knowledge.js';
import mongoose from 'mongoose';
import { questions } from './questions.js';

// npm run eval             search only: is the right section in the first 5?
// npm run eval -- answers  also asks the model (about $0.04)
// npm run eval -- unknown  asks only the questions that have no answer
const onlyUnknown = process.argv.includes('unknown');
const withAnswers = onlyUnknown || process.argv.includes('answers');
const list = questions.filter((question) => !onlyUnknown || question.unknown);

await connectDb();
await loadKnowledge();
const chatId = new mongoose.Types.ObjectId(); // one made-up chat, so its rows can be removed at the end
const score = { search: 0, searchTotal: 0, answers: 0 };

for (const { ask, section, expect, unknown, before = [] } of list) {
  const notes = [];
  if (section) {
    score.searchTotal++;
    const found = await searchKnowledge({ chatId, stage: 'Test' }, ask);
    const rank = found.findIndex((passage) => section.some((heading) => passage.heading.endsWith(heading))) + 1;
    if (rank) score.search++;
    notes.push(rank ? `found at ${rank}` : `NOT FOUND, got: ${found.map((passage) => passage.heading.split(' > ').at(-1)).join(' | ')}`);
  }
  if (withAnswers) {
    const meta = { chatId, messageId: new mongoose.Types.ObjectId() };
    const { text, tools } = await answer({ meta, userId: 'eval', history: before.map((text, i) => ({ role: i % 2 ? 'assistant' : 'user', text })), question: ask });
    const right = unknown ? /don't have|do not have|couldn't confirm/i.test(text) && tools.includes('log_unanswered') : expect.test(text);
    if (right) score.answers++;
    notes.push(`${right ? 'ok' : 'WRONG'} [${tools}] ${text.replace(/\s+/g, ' ')}`);
  }
  console.log(`- ${ask}\n    ${notes.join('\n    ')}`);
}

console.log(`\nRight section in the first 5: ${score.search} of ${score.searchTotal}`);
if (withAnswers) console.log(`Right answers: ${score.answers} of ${list.length}`);
// Tests should not show up on the dashboard.
await Promise.all([Call.deleteMany({ chatId }), Unanswered.deleteMany({ chatId })]);
await closeDb();
process.exit(0);
