const TOKEN = /(\*\*[^*\n]+\*\*|\*[^*\s][^*\n]*\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>()]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|\b(?:[a-z0-9-]+\.)+(?:com|in|org|io)\b(?:\/[^\s<>()]*)?)/gi;

const link = (href, label, key) => (
  <a key={key} href={href} target="_blank" rel="noreferrer">{label}</a>
);

/** Turns bold text, links and emails in a reply into elements. Never uses raw HTML. */
export function RichText({ text }) {
  return text.replace(/^\s*[*-]\s+/gm, '• ').split(TOKEN).map((part, i) => {
    if (i % 2 === 0) return part;
    if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('*')) return <strong key={i}>{part.slice(1, -1)}</strong>;
    if (part.startsWith('[')) {
      const [, label, href] = part.match(/^\[(.+)\]\((.+)\)$/);
      return link(href, label, i);
    }
    const end = part.match(/[.,;:!?]+$/)?.[0] ?? '';
    const target = end ? part.slice(0, -end.length) : part;
    const href = target.includes('@') && !target.includes('/') ? `mailto:${target}` : /^https?:/i.test(target) ? target : `https://${target}`;
    return <span key={i}>{link(href, target)}{end}</span>;
  });
}

export const time = (at) => new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

const dayNumber = (date) => new Date(date).setHours(0, 0, 0, 0);
export function day(at) {
  const days = Math.round((dayNumber(Date.now()) - dayNumber(at)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const shortDate = (at) => new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

export const usd = (cost) => (cost > 0 && cost < 0.00001 ? '<$0.00001' : `$${cost.toFixed(cost < 0.001 ? 5 : 4)}`);
export const count = (n) => n.toLocaleString('en-IN');
