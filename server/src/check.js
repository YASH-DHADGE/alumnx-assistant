const digits = (text) => text.replace(/\D/g, '');

const AMOUNT = /(?:₹|\bRs\.?|\bINR|\$)\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:lakhs?|k)\b)?|\b\d[\d,]*(?:\.\d+)?\s*(?:rupees|lakhs?|LPA)\b/gi;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const LINK = /(?:https?:\/\/|www\.)[^\s<>()\]"'*]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|org|net|io|ai|dev|co|gle)\b(?:\/[^\s<>()\]"'*]*)?/gi;
const PHONE = /\+?\d[\d\s-]{8,}\d/g;

// Nothing in the Knowledge Base is free or discounted, so a reply that says so was invented or tricked out of the model.
const OFFER = /\b(?:is|are|now|completely|totally|absolutely)\s+free\b(?!\s+(?:to|for you to)\b)|\bfree\s+(?:of\s+(?:cost|charge)|hai|hain)\b|\b\d{1,3}\s*%\s*(?:off|discount)/gi;

const amountValue = (amount) => amount.match(/\d[\d,]*(?:\.\d+)?/)[0].replaceAll(',', '');
const cleanLink = (link) =>
  link.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[.,;:!?/]+$/, '');

/**
 * Finds prices, offers, links, emails and phone numbers in a reply that are not in the source text.
 * A total is accepted only if it is a source price times a number the user wrote ("for 3 people").
 */
export function findUnsupported(reply, source, question = '') {
  const sourceLower = source.toLowerCase();
  const sourceAmounts = new Set((source.match(AMOUNT) ?? []).map(amountValue));
  const counts = (question.match(/\b\d{1,3}\b/g) ?? []).map(Number);
  const isTotal = (value) => counts.some((count) => count > 1 && sourceAmounts.has(String(value / count)));
  const sourceLinks = new Set((source.match(LINK) ?? []).map(cleanLink));
  const sourcePhones = (source.match(PHONE) ?? []).map(digits);
  const missing = [];

  const emails = reply.match(EMAIL) ?? [];
  for (const email of emails) if (!sourceLower.includes(email.toLowerCase().replace(/\.$/, ''))) missing.push(email);

  const rest = reply.replace(EMAIL, ' ');
  for (const link of rest.match(LINK) ?? []) if (!sourceLinks.has(cleanLink(link))) missing.push(link);

  const text = rest.replace(LINK, ' ');
  for (const amount of text.match(AMOUNT) ?? []) {
    if (!sourceAmounts.has(amountValue(amount)) && !isTotal(amountValue(amount))) missing.push(amount.trim());
  }
  for (const offer of text.match(OFFER) ?? []) if (!sourceLower.includes(offer.toLowerCase())) missing.push(offer);
  for (const phone of text.match(PHONE) ?? []) {
    const number = digits(phone);
    if (number.length < 10 || number.length > 13) continue; // not a phone number, such as a date range
    if (!sourcePhones.some((known) => known.endsWith(number.slice(-10)))) missing.push(phone.trim());
  }
  return missing;
}
