import { config } from './config.js';
import { Message, Profile, Unanswered } from './db.js';
import { searchKnowledge } from './knowledge.js';
import { matchJobs, searchJobs } from './matching.js';
import { PortalError, readJob } from './portal.js';
import { startOfToday } from './time.js';

export const canMatchToday = async (userId) =>
  (await Message.countDocuments({ userId, matched: true, createdAt: { $gte: startOfToday() } })) < config.matchesPerDay;

const CARDS_NOTE = 'The app shows these jobs as cards with links right below your reply. Write one or two short lines to introduce them. Do not list the jobs, and do not give any link, not even alumnx.com/jobs.';
const forModel = (jobs) => jobs.map(({ title, company, place, experience }) => ({ title, company, place, experience }));

/**
 * Tools the model can call. `when` goes into the system prompt, so a tool and
 * the instruction for using it are always added or removed together.
 *
 * run() returns { result } for the model, plus optional `headings` (sections read)
 * and `jobs` (cards for the chat).
 */
export const tools = [
  {
    name: 'search_knowledge_base',
    when: 'when the passages do not cover the question. Write the query as a full sentence that makes sense without the chat.',
    parameters: { query: { type: 'string', description: 'A full question to search the Alumnx Knowledge Base for' } },
    required: ['query'],
    async run({ query }, { meta }) {
      const passages = await searchKnowledge(meta, query);
      return { result: { passages: passages.map((p) => p.text) }, headings: passages.map((p) => p.heading) };
    },
  },
  {
    name: 'search_jobs',
    when: 'when the user asks for jobs by role, skill or company. Add the city or years of experience only if the user says them. If they ask for jobs "for me" and USER PROFILE is present, use its years.',
    parameters: {
      words: { type: 'string', description: 'One or two words as they appear in a job title, such as "React", "Data Analyst" or "AI Engineer", or a company name' },
      city: { type: 'string', description: 'A city, or "remote"' },
      years: { type: 'number', description: 'Years of experience the user has. 0 for freshers.' },
    },
    required: ['words'],
    async run(args) {
      const { found, jobs } = await searchJobs(args);
      if (!jobs.length) return { result: { found: 0, note: 'Nothing matched. Say so and suggest another role, skill or city, or alumnx.com/jobs.' } };
      return { result: { found, shown: forModel(jobs), note: CARDS_NOTE }, jobs };
    },
  },
  {
    name: 'match_resume_to_jobs',
    when: 'when the user asks which jobs suit them and USER PROFILE is present. If there is no profile, do not call it: ask them to upload a PDF or Word resume with the + button.',
    parameters: {},
    required: [],
    async run(args, { userId, meta }) {
      const profile = await Profile.findOne({ userId }).lean();
      if (!profile) return { result: { error: 'No profile. Ask the user to upload a PDF or Word resume with the + button.' } };
      if (!(await canMatchToday(userId))) return { result: { error: "Today's limit for resume matching is reached. Offer to search jobs by role or skill instead." } };
      const { jobs, read } = await matchJobs(meta, profile.data);
      if (!jobs.length) return { result: { read, shown: [], note: 'No good match today. Say so and suggest alumnx.com/jobs.' }, matched: true };
      return { result: { read, shown: forModel(jobs), note: CARDS_NOTE }, jobs, matched: true };
    },
  },
  {
    name: 'read_job',
    when: 'when the user asks what a job in JOBS SHOWN involves or needs, or wants to compare or prepare for jobs there. Call it once for each job, at most 3.',
    parameters: { link: { type: 'string', description: 'The link of the job, copied from JOBS SHOWN' } },
    required: ['link'],
    async run({ link }) {
      const page = await readJob(link);
      if (!page?.description) return { result: { error: 'The job page could not be read. Say so and give its link.' } };
      return { result: { link, company: page.company, listing: page.description.slice(0, 4000) } };
    },
  },
  {
    name: 'log_unanswered',
    when: 'only for Alumnx or career questions that the Knowledge Base cannot answer, after searching it.',
    parameters: { question: { type: 'string', description: 'The question that could not be answered, without personal details' } },
    required: ['question'],
    async run({ question }, { meta }) {
      await Unanswered.create({ chatId: meta.chatId, question: question.slice(0, 500) });
      return { result: { saved: true } };
    },
  },
];

export const toolDeclarations = tools.map(({ name, when, parameters, required }) => ({
  name,
  description: `Use ${when}`,
  parametersJsonSchema: { type: 'object', properties: parameters, required },
}));

export async function runTool(call, context) {
  const tool = tools.find((t) => t.name === call.name);
  if (!tool) return { result: { error: 'Unknown tool' } };

  const args = {};
  for (const [name, { type }] of Object.entries(tool.parameters)) {
    const value = call.args?.[name];
    if (type === 'string' && typeof value === 'string' && value.trim()) args[name] = value.trim().slice(0, 500);
    if (type === 'number' && Number.isFinite(value)) args[name] = value;
  }
  const missing = tool.required.find((name) => !(name in args));
  if (missing) return { result: { error: `Missing ${missing}` } };

  try {
    return await tool.run(args, context);
  } catch (error) {
    if (!(error instanceof PortalError)) throw error;
    return { result: { error: 'The jobs portal is not responding. Ask the user to try again in a few minutes.' } };
  }
}
