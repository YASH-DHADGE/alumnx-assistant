import { Fragment, useEffect, useState } from 'react';
import { getConversation, getDashboard, logIn } from './api.js';
import { count, day, shortDate, time, usd } from './format.jsx';
import './dashboard.css';

const RANGES = [[1, 'Today'], [7, 'Last 7 days'], [30, 'Last 30 days']];
const MOODS = [['happy', 'Happy', '🙂'], ['neutral', 'Neutral', '😐'], ['unhappy', 'Not happy', '🙁']];
const moodName = Object.fromEntries(MOODS.map(([key, name, face]) => [key, `${face} ${name}`]));

const sum = (list) => list.reduce((total, n) => total + n, 0);
const percent = (part, whole) => (whole ? `${Math.round((part / whole) * 100)}%` : '–');

const plural = (n, word) => `${count(n)} ${word}${n === 1 ? '' : 's'}`;

function Tile({ label, value, note }) {
  return <div className="tile"><p>{label}</p><strong>{value}</strong><small>{note}</small></div>;
}

/** Horizontal bars with the value at the end. */
function Bars({ rows, format = count }) {
  const max = Math.max(...rows.map((row) => row.value));
  return (
    <ul className="bars">
      {rows.map((row) => (
        <li key={row.name} title={row.hint ?? `${row.name}: ${format(row.value)}`}>
          <span>{row.name}</span>
          <div><i style={{ width: `${max ? (row.value / max) * 100 : 0}%` }} /><b>{format(row.value)}</b></div>
        </li>
      ))}
    </ul>
  );
}

/** One source of feedback as a split bar. Human and AI results always get their own bar. */
function Feedback({ title, source, note, counts }) {
  const total = sum(Object.values(counts));
  return (
    <div className="feedback">
      <h3><span className={`source ${source}`}>{source === 'human' ? 'Human' : 'AI'}</span>{title}</h3>
      <p>{note}</p>
      {total === 0 ? <p className="none">None in this period.</p> : (
        <>
          <div className="split" role="img" aria-label={MOODS.map(([key, name]) => `${name} ${counts[key]}`).join(', ')}>
            {MOODS.filter(([key]) => counts[key]).map(([key, name]) => (
              <i key={key} className={key} style={{ flexGrow: counts[key] }} title={`${name}: ${counts[key]} (${percent(counts[key], total)})`} />
            ))}
          </div>
          <ul className="legend">
            {MOODS.map(([key, name]) => <li key={key}><i className={key} />{name} <b>{counts[key]}</b> <span>{percent(counts[key], total)}</span></li>)}
          </ul>
        </>
      )}
    </div>
  );
}

function Columns({ daily, field, format }) {
  const max = Math.max(...daily.map((item) => item[field]));
  const labels = daily.length > 10 ? 5 : 1;
  return (
    <div className="columns">
      <p className="top">{format(max)}</p>
      <ol>
        {daily.map((item, i) => (
          <li key={item.day} title={`${shortDate(item.day)}: ${format(item[field])}`}>
            <div><i style={{ height: `${max ? (item[field] / max) * 100 : 0}%` }} /></div>
            <span>{(daily.length - 1 - i) % labels === 0 && shortDate(item.day)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Mood({ human, ai }) {
  if (human) return <><span className="source human">Human</span>{moodName[human]}</>;
  if (ai) return <><span className="source ai">AI</span>{moodName[ai]}</>;
  return '–';
}

function Conversation({ id }) {
  const [chat, setChat] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    getConversation(id).then(setChat, (e) => setError(e.message));
  }, [id]);
  if (error) return <p className="none">{error}</p>;
  if (!chat) return <p className="none">Opening…</p>;
  return (
    <div className="conversation">
      <ol>
        {chat.messages.map((message) => (
          <li key={message.id} className={message.role}>
            <b>{message.role === 'user' ? 'User' : 'Assistant'} <time>{time(message.at)}</time></b>
            <p>{message.text}</p>
            {message.role === 'assistant' && (
              <small>
                {message.questionType && <span>{message.questionType}</span>}
                {message.rating && <span><Mood human={message.rating} /></span>}
                {message.aiMood && <span><Mood ai={message.aiMood} /></span>}
                <span>{count(message.inputTokens)} in, {count(message.outputTokens)} out, {usd(message.costUsd)}</span>
              </small>
            )}
          </li>
        ))}
      </ol>
      <p className="stages">{chat.usage.stages.map((stage) => `${stage.stage} ${usd(stage.costUsd)}`).join(' · ')}</p>
    </div>
  );
}

function Login({ onDone }) {
  const [error, setError] = useState('');
  return (
    <form
      className="login"
      onSubmit={(event) => {
        event.preventDefault();
        setError('');
        logIn(new FormData(event.currentTarget).get('password')).then(onDone, (e) => setError(e.message));
      }}
    >
      <h1>Dashboard</h1>
      <label>Password<input name="password" type="password" autoComplete="current-password" required autoFocus /></label>
      {error && <p role="alert">{error}</p>}
      <button type="submit">Log in</button>
    </form>
  );
}

export default function Dashboard() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [version, setVersion] = useState(0);
  const [open, setOpen] = useState(null);

  useEffect(() => {
    document.title = 'Dashboard · Alumnx Assistant';
    let current = true;
    getDashboard(days).then(
      (result) => { if (current) { setData(result); setError(null); } },
      (e) => { if (current) setError(e); },
    );
    return () => { current = false; };
  }, [days, version]);

  const reload = () => setVersion((n) => n + 1);
  if (error?.status === 401) return <Login onDone={reload} />;

  const totals = data?.totals;
  const rated = data ? sum(Object.values(data.human)) : 0;
  const replies = data ? sum(Object.values(data.ai)) : 0;

  return (
    <div className="dashboard">
      <header>
        <h1>Alumnx Assistant dashboard</h1>
        <div role="group" aria-label="Period">
          {RANGES.map(([value, name]) => <button type="button" key={value} aria-pressed={days === value} onClick={() => setDays(value)}>{name}</button>)}
        </div>
        <button type="button" onClick={reload}>Refresh</button>
        <a href="/">Open chat</a>
      </header>
      {error && <p className="problem" role="alert">{error.message}</p>}
      {data && (
        <main>
          <section className="tiles" aria-label="Totals">
            <Tile label="Questions" value={count(totals.questions)} note={`${plural(totals.chats, 'chat')}, ${plural(totals.visitors, 'visitor')}`} />
            <Tile label="Rated happy by users" value={percent(data.human.happy, rated)} note={`${rated} human ${rated === 1 ? 'rating' : 'ratings'}`} />
            <Tile label="Total cost" value={usd(totals.costUsd)} note={totals.questions ? `${usd(totals.costUsd / totals.questions)} per question` : 'No questions yet'} />
            <Tile label="Tokens" value={count(totals.inputTokens + totals.outputTokens)} note={`${count(totals.inputTokens)} in, ${count(totals.outputTokens)} out`} />
            <Tile label="Resume matches" value={count(totals.matches)} note="Resume read or matched again" />
          </section>

          <section className="wide">
            <h2>How users feel</h2>
            <div className="two">
              <Feedback source="human" title="Ratings chosen by users" note="From the buttons under each reply." counts={data.human} />
              <Feedback source="ai" title="Mood estimated by AI" note={`Judged from the conversation for ${replies} ${replies === 1 ? 'reply' : 'replies'}. Never replaces a human rating.`} counts={data.ai} />
            </div>
          </section>

          <section>
            <h2>What users ask about</h2>
            {data.types.length ? <Bars rows={data.types.map((type) => ({ name: type.name, value: type.count }))} /> : <p className="none">No questions in this period.</p>}
          </section>

          <section>
            <h2>Cost by stage</h2>
            {data.stages.length ? (
              <Bars format={usd} rows={data.stages.map((stage) => ({ name: stage.stage, value: stage.costUsd, hint: `${stage.model}: ${count(stage.calls)} calls, ${count(stage.inputTokens)} tokens in, ${count(stage.outputTokens)} out` }))} />
            ) : <p className="none">No cost in this period.</p>}
          </section>

          {days > 1 && (
            <>
              <section><h2>Questions per day</h2><Columns daily={data.daily} field="questions" format={count} /></section>
              <section><h2>Cost per day</h2><Columns daily={data.daily} field="costUsd" format={usd} /></section>
            </>
          )}

          <section className="wide">
            <h2>Questions the Knowledge Base could not answer</h2>
            {data.unanswered.length ? (
              <ul className="unanswered">{data.unanswered.map((item) => <li key={item.id}><span>{item.question}{item.times > 1 && <small> asked {item.times} times</small>}</span><time>{day(item.at)}</time></li>)}</ul>
            ) : <p className="none">None in this period.</p>}
          </section>

          <section className="wide">
            <h2>Conversations</h2>
            {data.conversations.length ? (
              <div className="scroll">
                <table>
                  <thead><tr><th>First message</th><th>About</th><th>Feeling</th><th>Questions</th><th>Tokens</th><th>Cost</th><th>Last active</th></tr></thead>
                  <tbody>
                    {data.conversations.map((chat) => (
                      <Fragment key={chat.id}>
                        <tr>
                          <td><button type="button" aria-expanded={open === chat.id} onClick={() => setOpen(open === chat.id ? null : chat.id)}>{chat.title}</button></td>
                          <td>{chat.types.join(', ') || '–'}</td>
                          <td className="keep">{chat.human && <div><Mood human={chat.human} /></div>}{(chat.ai || !chat.human) && <div><Mood ai={chat.ai} /></div>}</td>
                          <td className="number">{chat.questions}</td>
                          <td className="number">{count(chat.inputTokens + chat.outputTokens)}</td>
                          <td className="number">{usd(chat.costUsd)}</td>
                          <td className="keep">{day(chat.at)}, {time(chat.at)}</td>
                        </tr>
                        {open === chat.id && <tr><td colSpan={7}><Conversation id={chat.id} /></td></tr>}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="none">No conversations in this period.</p>}
          </section>
        </main>
      )}
    </div>
  );
}
