import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config, ROOT } from './config.js';
import { VectorSet } from './db.js';
import { embed } from './gemini.js';

const SMALL_CHUNK_TOKENS = 60;
const tokens = (text) => Math.round(text.length / 4);
const plain = (text) => text.replaceAll('*', '').replace(/\s+/g, ' ').trim();

/**
 * Splits the Knowledge Base at every heading. Tables stay whole, very small intros
 * join the next chunk, and each chunk starts with its heading path.
 */
export function splitIntoChunks(markdown) {
  const sections = [];
  let headings = [];
  let lines = [];

  const closeSection = () => {
    const body = lines.join('\n').trim();
    if (body.length > 40) sections.push({ heading: headings.map((h) => h.title).join(' > ') || 'Overview', body });
    lines = [];
  };

  for (const line of markdown.replaceAll('\\', '').split('\n')) {
    const match = line.match(/^(#{1,6})\s+(.*)/);
    if (!match) {
      lines.push(line);
      continue;
    }
    closeSection();
    const level = match[1].length;
    headings = [...headings.filter((h) => h.level < level), { level, title: plain(match[2]) }];
  }
  closeSection();

  const chunks = [];
  let carried = '';
  for (const { heading, body } of sections) {
    if (tokens(`${heading}\n${body}`) < SMALL_CHUNK_TOKENS) {
      carried += `${body}\n`;
      continue;
    }
    chunks.push({ heading, text: `${heading}\n${carried}${body}` });
    carried = '';
  }
  if (carried && chunks.length) chunks.at(-1).text += `\n${carried.trim()}`;
  return chunks;
}

/** Short sections with the dates people ask for most. Always sent, because a follow-up like "when does it start?" can miss them. */
const OVERVIEWS = ['3. Our programs and curriculum > 3.1 AI FDE Accelerator', '6. FDE Talent Hunt'];

export function cosine(a, b) {
  let dot = 0;
  let sizeA = 0;
  let sizeB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    sizeA += a[i] ** 2;
    sizeB += b[i] ** 2;
  }
  return dot / Math.sqrt(sizeA * sizeB);
}

export const knowledgeText = fs
  .readFileSync(path.join(ROOT, 'server/data/knowledge-base.md'), 'utf8')
  .replaceAll('\\', '');
export const chunks = splitIntoChunks(knowledgeText);
export const overviews = chunks.filter((chunk) => OVERVIEWS.includes(chunk.heading)).map(({ heading, text }) => ({ heading, text }));

/** Embeds the chunks once. They are embedded again only if the document or model changes. */
export async function loadKnowledge() {
  const texts = chunks.map((chunk) => chunk.text);
  const key = crypto.createHash('sha256').update(JSON.stringify([config.embedModel, texts])).digest('hex');
  let saved = await VectorSet.findOne({ key }).lean();
  if (!saved) {
    const vectors = await embed({ stage: 'Prepare Knowledge Base' }, texts, 'RETRIEVAL_DOCUMENT');
    if (vectors.length !== texts.length) throw new Error('Did not get one vector per chunk');
    saved = { vectors };
    await VectorSet.create({ key, vectors });
  }
  chunks.forEach((chunk, i) => (chunk.vector = saved.vectors[i]));
}

/** Finds the closest passages. With two ways of asking, takes the best of each in turn. */
export async function searchKnowledge(meta, ...questions) {
  const asked = [...new Set(questions)];
  const vectors = await embed({ ...meta, stage: 'Find passages' }, asked, 'RETRIEVAL_QUERY');
  const lists = vectors.map((vector) => chunks.map((chunk) => ({ chunk, score: cosine(vector, chunk.vector) })).sort((a, b) => b.score - a.score));
  const best = new Set();
  const limit = asked.length > 1 ? config.passagesInChat : config.passages;
  for (let i = 0; best.size < limit; i++) for (const list of lists) if (best.size < limit) best.add(list[i].chunk);
  return [...best].map(({ heading, text }) => ({ heading, text }));
}
