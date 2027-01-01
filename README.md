# Suprasuta Questionnaire

Turns books and documents into evidence of how deeply you understand something, and whether it lasts.
Everything runs on this computer. Nothing is published.

## Start it
Double-click **Start Suprasuta Questionnaire.bat**. The first start installs what it needs (a minute or two, with internet).
Your browser opens at http://localhost:4780. Keep the black window open while you study; close it to stop.

Needs Node.js 22.18 or newer. To start by hand: `npm install --include=dev`, `npm run build`, `npm start`.

## First steps
1. Create a profile, or continue with Google or Microsoft.
2. Open **AI** and add a free Groq key, then a free Gemini key. Optional: with no key the app uses Ollama if it is running, or its built-in engine.
3. Open **Library** and add a book. The whole structure is read on your computer; the first 5 pages become questions.
4. Press **Study**. Use **Process more** for pages, chapters, the whole book, or "as I learn".

## Practise again without using AI
Open **Revise**, choose the material and which questions, and press Practise. Saved questions are never written twice, and adding the same file again reuses them.
Marking an answer in your own words still uses a little AI, unless you tick "Use no AI at all". Choosing an answer, and repeating exactly the same answer, use none.

## The three measures
| Measure | Question it answers |
|---|---|
| Coverage | What have I been asked about? |
| Performance | How did my answers go? |
| Mastery | What have I proved I understand, and did it last? |

They are never combined. The rules are in `docs/MASTERY.md`.

## Speak, focus, and choose where books are kept
- **Speak** is beside "In my own words" on every question. The first time, choose a speech model to download, or Groq.
- **Focus** has a four-week attention programme, short exercises, a plan for your distractions, and timed sessions with one question at a time.
- **Settings, Where your books are kept** changes the folder and can move your books.

## Suprasuta Gaze for LG TVs
A separate app in `tv/`. `npm run build:tv` makes `dist-tv`, `npm run pack:tv` makes the folder `release/LG TV` with the package, an installer for Windows and a short guide (`HOW TO.txt`).

## The browser extension
Suprasuta Lite is a separate, free extension for Edge, Chrome and Brave: gaze breaks, calm exercises, a focus timer, a to-do list, habits and puzzles. It needs no app, no website and no account, and it is not connected to this app. Open `edge://extensions` (or `chrome://extensions`), switch on Developer mode, press Load unpacked and choose `release/Browser extension`.

## Your data
**`QnA-Built-by-apps/`** has one folder per book or pasted topic: the original file, `Questions and answers.md`, `My answers.md`, and two files (`qna.json`, `progress.json`) that let the app bring the book back without AI.
Let the app change these files; edits made by hand are overwritten.

**`data/`** has the database (profiles, progress, encrypted keys) and daily backups (last 7). To move to a new computer copy both folders, but add your API keys again:
they are locked to your Windows account. Files are not encrypted. A forgotten password cannot be recovered, so link Google or Microsoft as well.

## Commands
| Command | What it does |
|---|---|
| `npm run check` | Type check and all automated tests. No key, no cost |
| `npm run test:e2e` | The full journey in a real browser, with accessibility checks. No key, no cost |
| `node tests/live.ts` | Optional check with a real AI on the 5-page sample (needs `SQ_LIVE_KEY`) |

More: `docs/ARCHITECTURE.md`, `docs/MASTERY.md`, `docs/STATUS.md` (done, pending, known limits).
