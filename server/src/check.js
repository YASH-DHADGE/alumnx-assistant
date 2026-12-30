/** Finds prices, links, emails and phone numbers in a reply that are not in the source text. */
const digits = (text) => text.replace(/\D/g, '');

const AMOUNT = /(?:₹|\bRs\.?|\bINR|\$)\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:lakhs?|k)\b)?|\b\d[\d,]*(?:\.\d+)?\s*(?:rupees|lakhs?|LPA)\b/gi;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const LINK = /(?:https?:\/\/|www\.)[^\s<>()\]"'*]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|org|net|io|ai|dev|co|gle)\b(?:\/[^\s<>()\]"'*]*)?/gi;
const PHONE = /\+?\d[\d\s-]{8,}\d/g;

const amountValue = (amount) => amount.match(/\d[\d,]*(?:\.\d+)?/)[0].replaceAll(',', '');
const cleanLink = (link) =>
  link.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[.,;:!?/]+$/, '');

export function findUnsupported(reply, source) {
  const sourceLower = source.toLowerCase();
  const sourceAmounts = new Set((source.match(AMOUNT) ?? []).map(amountValue));
  const sourceLinks = new Set((source.match(LINK) ?? []).map(cleanLink));
  const sourcePhones = (source.match(PHONE) ?? []).map(digits);
  const missing = [];

  const emails = reply.match(EMAIL) ?? [];
  for (const email of emails) if (!sourceLower.includes(email.toLowerCase().replace(/\.$/, ''))) missing.push(email);

  const rest = reply.replace(EMAIL, ' ');
  for (const link of rest.match(LINK) ?? []) if (!sourceLinks.has(cleanLink(link))) missing.push(link);

  const text = rest.replace(LINK, ' ');
  for (const amount of text.match(AMOUNT) ?? []) {
    if (!sourceAmounts.has(amountValue(amount))) missing.push(amount.trim());
  }
  for (const phone of text.match(PHONE) ?? []) {
    const number = digits(phone);
    if (number.length < 10 || number.length > 13) continue; // not a phone number, such as a date range
    if (!sourcePhones.some((known) => known.endsWith(number.slice(-10)))) missing.push(phone.trim());
  }
  return missing;
}
