import { useEffect, useRef, useState } from 'react';
import { deleteChat, deleteProfile, listChats, openChat, rate, sendMessage, sendProfile, sendResume } from './api.js';
import { count, day, RichText, time, usd } from './format.jsx';
import { JobCards } from './JobCards.jsx';
import { ProfileCard } from './ProfileCard.jsx';

const STARTERS = [
  'What does the AI FDE Accelerator cost?',
  'When does the next cohort start?',
  'Show me AI Engineer jobs in Hyderabad',
  'What do FDE Talent Hunt winners get?',
];

const Icon = ({ d }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
const icons = {
  add: 'M12 5v14M5 12h14',
  back: 'M15 5l-7 7 7 7',
  send: 'M4 12l16-8-6 16-3-7z',
  bin: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
};

function Usage({ usage, sources }) {
  return (
    <div className="usage">
      <table>
        <thead>
          <tr><th>Stage</th><th>In</th><th>Out</th><th>Cost</th></tr>
        </thead>
        <tbody>
          {usage.stages.map((stage) => (
            <tr key={stage.stage}>
              <td>{stage.stage}{stage.calls > 1 && ` ×${stage.calls}`}<small>{stage.model}</small></td>
              <td>{count(stage.inputTokens)}</td>
              <td>{count(stage.outputTokens)}</td>
              <td>{usd(stage.costUsd)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><td>Total</td><td>{count(usage.inputTokens)}</td><td>{count(usage.outputTokens)}</td><td>{usd(usage.costUsd)}</td></tr>
        </tfoot>
      </table>
      {sources?.length > 0 && (
        <>
          <p>Sections searched</p>
          <ul>{sources.map((source) => <li key={source}>{source}</li>)}</ul>
        </>
      )}
    </div>
  );
}

const RATINGS = [
  ['happy', '🙂', 'Happy'],
  ['neutral', '😐', 'Neutral'],
  ['unhappy', '🙁', 'Not happy'],
];

function Rating({ value, onRate }) {
  return (
    <div className="rating" role="group" aria-label="How was this reply?">
      {RATINGS.map(([name, face, title]) => (
        <button type="button" key={name} aria-pressed={value === name} title={title} aria-label={title} onClick={() => onRate(value === name ? null : name)}>
          <span aria-hidden="true">{face}</span>{value === name && title}
        </button>
      ))}
    </div>
  );
}

function Message({ message, onRate, profileProps }) {
  const [open, setOpen] = useState(false);
  const mine = message.role === 'user';
  return (
    <article className={`bubble ${mine ? 'mine' : 'theirs'}`}>
      <div className="text">{mine ? message.text : <RichText text={message.text} />}</div>
      {message.jobs?.length > 0 && <JobCards jobs={message.jobs} />}
      {message.profile && <ProfileCard profile={message.profile} {...profileProps} />}
      <footer>
        {onRate && <Rating value={message.rating} onRate={onRate} />}
        {message.usage && (
          <button type="button" className="cost" aria-expanded={open} onClick={() => setOpen(!open)}>
            {count(message.usage.inputTokens + message.usage.outputTokens)} tokens · {usd(message.usage.costUsd)}
          </button>
        )}
        <time dateTime={message.at}>{time(message.at)}</time>
      </footer>
      {open && <Usage usage={message.usage} sources={message.sources} />}
    </article>
  );
}

export default function App() {
  const [chats, setChats] = useState([]);
  const [chat, setChat] = useState(null); // null is a new, unsaved chat
  const [draft, setDraft] = useState('');
  const [waiting, setWaiting] = useState(null); // the message being answered
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showList, setShowList] = useState(false); // small screens show one panel at a time
  const [showUsage, setShowUsage] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [confirming, setConfirming] = useState(false); // delete needs a second click
  const wanted = useRef(null); // the chat the user last picked
  const end = useRef(null);
  const input = useRef(null);

  useEffect(() => {
    listChats().then(setChats, (e) => setError(e.message));
  }, []);

  const messages = chat?.messages ?? [];
  useEffect(() => {
    const bottom = end.current;
    if (!bottom) return;
    bottom.scrollIntoView({ block: 'end' });
    // Start a long reply from its question, not from its last line.
    const box = bottom.parentElement;
    const [question, reply] = [...box.querySelectorAll('.row')].slice(-2);
    if (!waiting && reply && reply.offsetHeight + question.offsetHeight > box.clientHeight) question.scrollIntoView({ block: 'start' });
  }, [messages.length, waiting]);

  function startNew() {
    wanted.current = null;
    setChat(null);
    setError('');
    setLoading(false);
    setShowList(false);
    setShowUsage(false);
    setConfirming(false);
    input.current?.focus();
  }

  async function pick(id) {
    wanted.current = id;
    setError('');
    setShowList(false);
    setShowUsage(false);
    setConfirming(false);
    setLoading(true);
    try {
      const opened = await openChat(id);
      if (wanted.current === id) setChat(opened);
    } catch (e) {
      if (wanted.current === id) setError(e.message);
    } finally {
      if (wanted.current === id) setLoading(false);
    }
  }

  async function remove() {
    try {
      await deleteChat(chat.id);
      setChats((list) => list.filter((item) => item.id !== chat.id));
      startNew();
    } catch (e) {
      setError(e.message);
    }
  }

  function send(text) {
    const message = text.trim();
    if (!message || waiting || loading) return;
    setDraft('');
    ask(message, 'typing…', (id) => sendMessage(id, message), () => setDraft((current) => current || message));
  }

  /** Shows the user's message at once, then adds the reply when `request` is done. */
  async function ask(text, status, request, onFail) {
    if (waiting || loading) return;
    const id = chat?.id ?? null;
    setError('');
    setWaiting({ role: 'user', kind: status === 'typing…' ? 'text' : 'resume', text, status, at: Date.now(), chatId: id });
    try {
      const result = await request(id);
      setChats((list) => [result.chat, ...list.filter((item) => item.id !== result.chat.id)]);
      if (wanted.current === id) {
        wanted.current = result.chat.id;
        setChat((open) => ({
          ...result.chat,
          usage: result.usage,
          messages: [...(open?.messages ?? []), result.question, result.reply],
        }));
      }
    } catch (e) {
      if (wanted.current === id) {
        setError(e.message);
        onFail?.();
      }
    } finally {
      setWaiting(null);
      input.current?.focus();
    }
  }

  const upload = (file) => {
    setAttaching(false);
    if (file?.size > 4 * 1024 * 1024) return setError('This file is over 4 MB. Please upload a smaller one.');
    if (file) ask('I uploaded my resume.', 'Reading your resume and checking jobs', (id) => sendResume(id, file));
  };
  const correct = (fields) => ask('I corrected my profile. Please match jobs again.', 'Checking jobs again', (id) => sendProfile(id, fields));

  async function removeProfile() {
    try {
      await deleteProfile();
      setChat((open) => open && { ...open, messages: open.messages.map((message) => ({ ...message, profile: undefined })) });
    } catch (e) {
      setError(e.message);
    }
  }

  async function rateMessage(message, rating) {
    const id = chat.id;
    const show = (value) =>
      setChat((open) => (open?.id === id ? { ...open, messages: open.messages.map((item) => (item.id === message.id ? { ...item, rating: value } : item)) } : open));
    show(rating);
    try {
      await rate(id, message.id, rating);
    } catch (e) {
      show(message.rating);
      setError(e.message);
    }
  }

  const newestProfile = messages.findLast((message) => message.profile)?.id;
  const pending = waiting && waiting.chatId === (chat?.id ?? null) ? waiting : null;
  const empty = !loading && !messages.length && !pending;

  return (
    <div className={`app ${showList ? 'show-list' : ''}`}>
      <aside>
        <header>
          <h1>Chats</h1>
          <button type="button" className="icon" onClick={startNew} aria-label="New chat" title="New chat"><Icon d={icons.add} /></button>
        </header>
        <nav aria-label="Your chats">
          {chats.length === 0 && <p className="hint">Your chats will be saved here, so you can come back to them.</p>}
          {chats.map((item) => (
            <button type="button" key={item.id} aria-current={item.id === chat?.id} onClick={() => pick(item.id)}>
              <span>{item.title}</span>
              <time dateTime={item.updatedAt}>{day(item.updatedAt) === 'Today' ? time(item.updatedAt) : day(item.updatedAt)}</time>
            </button>
          ))}
        </nav>
        <p className="notice">Messages are processed by Google Gemini and can be seen by the organisers. Please don't share private details.</p>
      </aside>

      <main>
        <header>
          <button type="button" className="icon back" onClick={() => setShowList(true)} aria-label="Show chats"><Icon d={icons.back} /></button>
          <div className="avatar" aria-hidden="true">A</div>
          <div className="who">
            <h2>Alumnx Assistant</h2>
            <p aria-live="polite">{pending ? pending.status : 'Programs and jobs'}</p>
          </div>
          {chat?.usage && (
            <>
              <button type="button" className="total" aria-expanded={showUsage} onClick={() => setShowUsage(!showUsage)}>
                <small>This chat</small>{usd(chat.usage.costUsd)}
              </button>
              {confirming ? (
                <button type="button" className="confirm" autoFocus onClick={remove} onBlur={() => setConfirming(false)}>Delete chat?</button>
              ) : (
                <button type="button" className="icon" onClick={() => setConfirming(true)} disabled={Boolean(waiting)} aria-label="Delete this chat" title="Delete this chat"><Icon d={icons.bin} /></button>
              )}
            </>
          )}
        </header>
        {showUsage && chat?.usage && <div className="panel"><Usage usage={chat.usage} /></div>}

        <section className="messages" aria-label="Messages">
          {loading && <p className="hint">Opening chat…</p>}
          {empty && (
            <div className="welcome">
              <h3>Ask about Alumnx AI Labs</h3>
              <p>Fees, dates, careers or the FDE Talent Hunt. Or add your resume with + to find jobs that suit you.</p>
              <div>
                {STARTERS.map((text) => <button type="button" key={text} onClick={() => send(text)} disabled={Boolean(waiting)}>{text}</button>)}
              </div>
            </div>
          )}
          {!loading && messages.map((message, i) => (
            <div key={message.id} className="row">
              {(i === 0 || day(messages[i - 1].at) !== day(message.at)) && <span className="day">{day(message.at)}</span>}
              <Message
                message={message}
                onRate={message.role === 'assistant' ? (rating) => rateMessage(message, rating) : undefined}
                profileProps={{ editable: message.id === newestProfile, disabled: Boolean(waiting), onSave: correct, onDelete: removeProfile }}
              />
            </div>
          ))}
          {pending && (
            <>
              <div className="row"><Message message={pending} /></div>
              <div className="row"><div className="bubble theirs typing" aria-hidden="true">{pending.kind !== 'text' && <span>{pending.status}</span>}<i /><i /><i /></div></div>
            </>
          )}
          <div ref={end} />
        </section>

        {error && <p className="error" role="alert">{error}</p>}
        {attaching && (
          <div className="attach">
            <p>
              <b>Find jobs that suit your resume</b>
              PDF or Word (.docx), up to 4 MB. The file is not kept. Your email, phone and links are removed before Google Gemini reads it, but the organisers can see the rest.
            </p>
            <label className="primary">
              Choose file
              <input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => upload(e.target.files[0])} />
            </label>
          </div>
        )}
        <form className="composer" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
          <button type="button" className="icon plus" aria-expanded={attaching} aria-label="Add your resume" title="Add your resume" disabled={Boolean(waiting) || loading} onClick={() => setAttaching(!attaching)}><Icon d={icons.add} /></button>
          <textarea
            ref={input}
            rows={1}
            maxLength={1500}
            value={draft}
            placeholder="Type a message"
            aria-label="Type a message"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(draft);
              }
            }}
          />
          <button type="submit" className="send" disabled={!draft.trim() || Boolean(waiting) || loading} aria-label="Send"><Icon d={icons.send} /></button>
        </form>
      </main>
    </div>
  );
}
