import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { config } from './config.js';
import { JobPage } from './db.js';

/** Everything that talks to the Alumnx Jobs portal is in this file. */

// The portal also offers post_job, which creates a real listing. Only these two can be called.
const ALLOWED = new Set(['search_jobs_by_keyword', 'search_jobs_by_resume']);
const JOB_LINK = /^https:\/\/alumnx\.com\/jobs\/([a-z0-9-]+)$/i;
const PAGE_MAX_AGE = 12 * 60 * 60 * 1000;

let connecting;
function connect() {
  connecting ??= (async () => {
    const client = new Client({ name: 'alumnx-assistant', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(config.mcpUrl)));
    return client;
  })();
  return connecting;
}

async function callPortal(name, args) {
  if (!ALLOWED.has(name)) throw new Error(`Portal tool not allowed: ${name}`);
  for (let attempt = 1; ; attempt++) {
    try {
      const client = await connect();
      const result = await client.callTool({ name, arguments: args }, undefined, { timeout: 20_000 });
      if (result.isError) throw new Error('The portal returned an error');
      return result.content.filter((part) => part.type === 'text').map((part) => part.text).join('\n');
    } catch {
      connecting = undefined;
      // The original error can contain the personal link, so it is not passed on.
      if (attempt === 2) throw new PortalError();
    }
  }
}

export class PortalError extends Error {
  constructor() {
    super('The Alumnx jobs portal is not responding');
  }
}

/** "0-3 yrs" -> { min: 0, max: 3 }. The portal writes "Fresher" when no years were entered, so that means unknown. */
export function parseYears(text = '') {
  const match = text.match(/(\d+)\s*(?:-\s*(\d+)|\+)?\s*yrs?/i);
  if (!match) return { min: null, max: null };
  return { min: Number(match[1]), max: match[2] ? Number(match[2]) : null };
}

/** Reads the numbered list that both search tools return. */
export function parseJobs(text) {
  return text
    .split(/^\s*\d+\.\s+(?=\*\*)/m)
    .slice(1)
    .map((block) => {
      const [heading] = block.split('\n');
      const [, title, company = ''] = heading.match(/^\*\*(.+?)\*\*(?:\s+at\s+(.+))?/) ?? [];
      const link = block.match(/Apply:\s*(\S+)/)?.[1];
      const field = (name) => block.match(new RegExp(`(?:^|\\|)\\s*${name}:\\s*(.*?)\\s*(?=\\|\\s*(?:Mode|Location|Experience|Skills):|$)`, 'm'))?.[1] ?? '';
      const locations = field('Location').split('|').map((place) => place.trim()).filter((place) => place && place !== 'Not specified');
      return {
        title: title?.trim(),
        company: company.trim(),
        link,
        mode: field('Mode'),
        locations: [...new Set(locations)],
        years: parseYears(field('Experience')),
        skills: field('Skills').split(',').map((skill) => skill.trim()).filter(Boolean),
      };
    })
    .filter((job) => job.title && JOB_LINK.test(job.link ?? ''));
}

export const searchByResume = async (resumeText, topN) => parseJobs(await callPortal('search_jobs_by_resume', { resumeText, topN }));

/** The portal looks for the exact phrase, so "React developer" can find nothing while "React" finds many. */
export async function searchByKeyword(words, topN) {
  const exact = await search(words, topN);
  return exact.length ? exact : searchByWords(words, topN);
}

const search = async (keyword, topN) => parseJobs(await callPortal('search_jobs_by_keyword', { keyword, topN }));

/** Searches each useful word on its own. */
export async function searchByWords(words, topN) {
  const common = new Set(['job', 'jobs', 'role', 'roles', 'developer', 'engineer', 'and', 'for', 'the', 'with', 'in']);
  const parts = words.split(/[\s,/]+/).filter((word) => word.length > 1 && !common.has(word.toLowerCase())).slice(0, 3);
  return mergeByLink(await Promise.all(parts.map((part) => search(part, topN))));
}

export function mergeByLink(lists) {
  const jobs = new Map();
  for (const job of lists.flat()) {
    const known = jobs.get(job.link);
    if (!known) jobs.set(job.link, job);
    else jobs.set(job.link, { ...known, company: known.company || job.company, mode: known.mode || job.mode, skills: known.skills.length ? known.skills : job.skills });
  }
  return [...jobs.values()];
}

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };
const decode = (text) => text.replace(/<[^>]+>/g, ' ').replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name) => entities[name]).replace(/\s+/g, ' ').trim();

/** Search results have no description, so read it from the public job page. Pages are kept for 12 hours. */
async function readPage(link) {
  const id = link.match(JOB_LINK)[1];
  const saved = await JobPage.findOne({ jobId: id }).lean();
  if (saved && Date.now() - saved.updatedAt < PAGE_MAX_AGE) return saved;
  try {
    const response = await fetch(`https://alumnx.com/jobs/${id}`, { signal: AbortSignal.timeout(10_000), redirect: 'error' });
    if (!response.ok) throw new Error();
    const html = await response.text();
    const blocks = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((match) => JSON.parse(match[1]));
    const posting = blocks.find((block) => block['@type'] === 'JobPosting');
    if (!posting) throw new Error();
    const page = {
      description: decode(posting.description ?? '').slice(0, 6000),
      company: posting.hiringOrganization?.name ?? '',
      posted: posting.datePosted ? new Date(posting.datePosted) : null,
    };
    await JobPage.updateOne({ jobId: id }, page, { upsert: true });
    return page;
  } catch {
    return saved ?? { description: '', company: '', posted: null };
  }
}

/** The full text of one job, for questions about it. Only portal links are opened. */
export const readJob = async (link) => (JOB_LINK.test(link) ? readPage(link) : null);

export const addPages = (jobs) =>
  Promise.all(
    jobs.map(async (job) => {
      const page = await readPage(job.link);
      return { ...job, company: job.company || page.company, description: page.description, posted: page.posted };
    }),
  );
