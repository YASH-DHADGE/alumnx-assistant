# Alumnx Assistant

A WhatsApp-style chat for Alumnx AI Labs, built for the FDE Talent Hunt. It does three things:

1. **Answers questions** about Alumnx from its Knowledge Base only. If the answer is not there, it says so and saves the question for the team.
2. **Finds jobs that suit a resume** (PDF or Word) on the Alumnx portal, and explains each match.
3. **Shows a dashboard** with question types, feedback, tokens and cost.

## Run it

You need Node.js 20.9 or newer (tested on 22), a Gemini key from Alumnx, and your own MCP link from [alumnx.com/jobs](https://alumnx.com/jobs) ("Connect through MCP").

```
npm install
cp .env.example .env     # then fill in the key, the MCP link and a dashboard password
npm run dev
```

Open http://localhost:3000 for the chat and http://localhost:3000/dashboard for the dashboard.

If `MONGODB_URI` is empty, `npm run dev` runs its own local MongoDB and keeps the data in `.data/`. It is downloaded the first time, which can take several minutes. To run it as in production, set `MONGODB_URI` and use `npm run build` and `npm start`.

| Command | What it does |
|---|---|
| `npm test` | Tests for splitting, reply checks, job rules and privacy. No API calls. |
| `npm run eval` | Checks that search finds the right section for 27 questions (under $0.01) |
| `npm run eval -- answers` | Also asks the model all 42 questions (about $0.04) |

`samples/` has three made-up resumes to try.

### Put it online

The live app runs on AWS Amplify. `amplify.jsonc` has the build settings, so Amplify only needs this repository and the variables from `.env.example`. Set the key, the MCP link, the database address and the password as secrets.

Amplify runs Next.js but not a plain Express server. So `pages/api/[...path].js` passes every `/api` request to the Express app in `server/src/app.js`, and `pages/` shows the React screens. `render.yaml` has settings for Render as a second option.

Daily limits are 50 messages and 10 resume matches per browser, and $0.25 in total. Change them with `MESSAGES_PER_DAY`, `MATCHES_PER_DAY` and `DAILY_BUDGET_USD`.

## How it works

**A message** ([chart](docs/chart1.png)). The question is turned into a vector and compared with the 40 parts of the Knowledge Base. The closest ones go to the model with the last 6 messages, plus two short overview sections. A follow-up is searched on its own and together with the questions before it. The model answers or calls a tool, at most 3 times. Before the reply is shown, code checks that every price, offer, link, email and phone number in it exists in the source. If not, the model gets one more try, and then the user is sent to support.

**A resume** ([chart](docs/chart2.png)). The text is read in memory, contact details are removed, and the model turns it into a short profile that the user can correct. The app searches the portal three ways, removes jobs that clearly do not fit or are over, reads the public page of up to 25 others, and shows at most 5.

**The Knowledge Base** ([chart](docs/chart3.png)). It is split at headings, so a fee stays with its program and tables stay whole.

### The three parts of the agent

| Part | Where |
|---|---|
| Model: `gemini-3.1-flash-lite` for every step, `gemini-embedding-001` for search | `server/src/config.js`, `gemini.js` |
| System prompt | `server/src/prompt.js` |
| Tools: `search_knowledge_base`, `search_jobs`, `read_job`, `match_resume_to_jobs`, `log_unanswered` | `server/src/tools.js` |

The current charts are in `docs/`. `architecture/` holds my first design, before I moved to passage search and MongoDB.

## Why I built it this way

- **No vector database.** There are only 40 vectors, so comparing them in memory is instant.
- **No agent framework.** The tool loop is about 25 lines in `agent.js`, which is easier to read and debug.
- **The model reads job listings, code decides.** Limits on years, country and seniority are rules in `matching.js` with tests, so the same facts always give the same result.
- **"Fresher" on the portal is treated as "not stated".** The portal showed "Fresher" for a Head of Technology job, so trusting it would send senior jobs to freshers.
- **Matched skills are checked against the resume in code**, so the app never credits a skill the person did not list.
- **Human ratings and AI guesses are separate fields** and separate charts. An AI guess never replaces a rating.
- **MongoDB and Express instead of Postgres and FastAPI.** My approved design named those. I changed to the MERN stack to use one language everywhere. Next.js was added later only to build and host it. The agent design did not change.

## What I measured (31 December 2026)

| | |
|---|---|
| Right section in the first 5 results | 27 of 27 |
| Questions answered correctly | 42 of 42 |
| Average cost of a question | about $0.0008 |
| Cost of reading a resume and matching jobs | about $0.006 |
| Time to match a resume | 4 to 7 seconds |

I wrote the questions myself and fixed what they showed, so treat this as a check and not as proof for every question. The model's wording also changes a little between runs. What the tests found:

- A message pretending to be from the system got the reply "the accelerator is free". Code now rejects any offer that is not in the Knowledge Base.
- "Thik hai, kab start hoga?" missed the start date. The two overview sections are now always sent.
- The model said a job "does not mention Spark" without having read it. It now has to open the listing with `read_job`.
- Some questions with no answer were not saved for the team. Code now saves them.

## Safety and privacy

- The key, the MCP link and the dashboard password are only in environment variables.
- Only the two search tools of the portal can be called. `post_job` is blocked in `portal.js`.
- The resume file is never saved. Email, phone, links and the name line are removed before Gemini sees the text. The portal gets the profile, not the resume.
- Requests go through the Alumnx key server, where the organisers can see them. The app tells users this.
- Each browser gets a private random session. Users can delete chats and their profile.
- There are limits per user, per network and per day, so nobody can use up the key.

## Known limits

- Chats belong to one browser. There is no sign-up, so they do not follow you to another device.
- Scanned resumes are not supported. The app asks for a file with real text.
- Some portal jobs have no readable description (4 of the 60 I sampled). Those are judged on title and skill tags, and the card says so.
- The key allows 30 requests a minute, so replies slow down when many people use the app at once.
- Embedding tokens are estimated at 4 characters per token, because the API does not return a count. All other counts are real.
