# Your agent

A chat assistant for Alumnx that looks and works like WhatsApp. It does three jobs.

1. Answers questions about Alumnx programs, fees, dates and careers, using only the Knowledge Base. If the answer isn't there, it says so, gives the support contact, and saves the question so Alumnx can see what people ask that the document doesn't cover.

2. Reads a resume (PDF or Word) and suggests up to 5 jobs from the Alumnx portal, each with a reason, what the person is missing, and the portal link.

3. Records tokens, cost and user mood for every conversation, and shows them on a dashboard.

Old chats can be reopened and continued. The resume profile carries over to new chats, so people don't upload it twice.

What I looked at before designing this:
- The Knowledge Base is about 29,000 characters, roughly 7,300 tokens. That fits in one prompt.
- Of the 20 newest jobs on the portal on 30 December, 11 don't state years of experience, 7 are outside India and 6 are product or growth roles. So matching on skill tags alone would give poor results.
- The Knowledge Base says the hunt started on 28 December. The participant guide says 29 December. The date for announcing interns differs too (6 and 7 January). Please confirm which is right. Until then the bot will use the Knowledge Base and ask the user to check the hunt page.

# Architecture

Flowcharts are attached: chart 1 is a normal message, chart 2 is a resume upload.

MESSAGE
User message -> API (login, daily limit) -> load last 20 messages and saved profile -> Gemini with the whole Knowledge Base in the prompt -> runs a tool if needed, at most 3 rounds -> code checks that prices, links and contacts in the reply exist in the source -> save reply, tokens and cost -> show in chat -> in the background, a cheaper model labels question type and likely mood -> dashboard

RESUME
Upload -> read text, remove email, phone and links, don't keep the file -> Gemini turns it into skills, years, roles and city -> user sees this and can correct it -> Alumnx Jobs MCP: 1 resume search and 2 job title searches -> merge, keep up to 25 -> Gemini reads each listing for years, place, type of role and skills -> rules in code filter and sort -> up to 5 job cards

WHY THIS DESIGN
- No vector database yet. The whole document fits in the prompt, so nothing can be missed by a bad search. It costs more input tokens, but still under half a cent per question. If the Knowledge Base grows past about 50,000 tokens I would add search. It sits behind one function, so the rest doesn't change.
- One agent, not several. One person has to build, test and explain this in 4 days.
- Gemini reads the job listings, but code decides the filtering. If a listing doesn't state years, the card says so instead of guessing.
- Replies appear all at once after a typing indicator. This lets the check run before the user sees anything.
- Human ratings and AI guesses are stored separately. An AI guess never replaces a rating the user gave.

WHEN THINGS FAIL
- Gemini rate limit: wait and retry, then ask the user to try again in a minute.
- Jobs portal down: retry once, tell the user, keep the profile for later.
- Scanned resume with no text: ask for a Word file or a text PDF.
- Fewer than 3 good jobs: show what fits and say the list is short.
- The link is public, so there is a limit per user and a daily spend limit on the key.

NOT BUILDING NOW
Voice, real WhatsApp, reading scanned resumes, other languages.

STILL TO CHECK
I haven't tested the MCP server yet, so I don't know which fields it returns. I'll test it first. All portal code stays in one file so changes are small.

ORDER OF WORK
30 Dec: empty app live, test the MCP server. 31 Dec: Knowledge Base chat, history, cost tracking. 1 Jan: resume and jobs. 2 Jan: dashboard and feedback, then 30 test questions and 3 made-up resumes. 3 Jan: fixes, README, video.

# Your tools

TOOLS THE AGENT CAN CALL
- search_jobs(words): keyword search on the Alumnx portal
- match_resume_to_jobs(): the resume flow in chart 2
- log_unanswered(question): saves a question the Knowledge Base can't answer

MODELS
- Gemini 3.5 Flash-Lite: chat, reading resumes, reading job listings
- Gemini 3.1 Flash-Lite: question type and mood

SERVICES
- Alumnx Jobs MCP server, using only search_jobs_by_keyword and search_jobs_by_resume. post_job is blocked in code.
- Python and FastAPI for the backend, with the Google Gen AI SDK and the official MCP Python SDK
- pypdf and python-docx to read resumes
- Postgres for chats, profiles, ratings and token records
- React for the chat and dashboard
- One always-on container, so the link opens without a long wait

COST ESTIMATE
At list prices on 30 December, about $0.004 per question and $0.016 per resume. $5 of credit covers roughly 1,000 questions and 80 resumes. The app will record the real numbers.

KEYS AND RESUMES
The Gemini key and MCP link stay in server environment variables. I'll test only with my own or made-up resumes, and users can delete their profile and chats.
