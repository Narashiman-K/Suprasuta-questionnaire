# Architecture

One program (a modular monolith) in TypeScript: a small server on this computer and a React page in the browser.

```
web/src        screens (React, Vite), look taken from Suprasuta Astrology
server/app.ts  web addresses, sign-in checks, input validation
server/study.ts  learning data: coverage, next question, evidence, schedule
server/jobs.ts   background work, saved after every step
server/library.ts  one visible folder per book; restores a book from it without AI
server/voice.ts  speech to text, replaceable (this computer or Groq)
server/docs      reading PDF, Word, EPUB, Markdown, text
server/learn     mapping, questions, marking, mastery, scheduling, built-in engine
server/ai        providers, one-request client, router (order, limits, failover)
server/db.ts     SQLite and migrations
```

## Decisions
| Decision | Why | Alternative |
|---|---|---|
| Node.js, one language | Reuses Manana's tested engine; easy desktop app later | Python has better PDF tools but adds a second language |
| SQLite built into Node | Nothing to install or compile on ARM Windows | PostgreSQL, for the hosted version: replace `server/db.ts` |
| Plain CSS with Astrology's tokens | Same look with no translation layer | Tailwind |
| Jobs in the database | Survive restarts; nothing extra to run | Redis queue |
| PDF read in pieces from disk | A 316 MB book does not fill memory | Loading it whole |

## Which AI is used
Mapping and marking go to the strongest free model first (Groq in our tests); a small Gemini model drafts questions. At a limit: another provider, then a second key.
Marking waits up to 65 seconds for its turn rather than giving a weaker mark. Background work pauses and resumes. Paid models are used only after you allow each key.
To add a provider, add one entry to `server/ai/providers.ts`.

## Security
Listens on 127.0.0.1 only; checks address, origin and a custom header. Passwords use scrypt. API keys use AES-256-GCM, tied to profile and provider, with the master key protected by Windows (DPAPI).
Sign-in uses PKCE, state and nonce, asks only for name and email, and stores no Google or Microsoft token. Book and learner text is passed to AI as data, and replies must fit a schema.
Limits: files in `data/` and `QnA-Built-by-apps/` are not encrypted, and a program running under your own Windows account could read them.

## Database changes
Add a new entry to `MIGRATIONS` in `server/db.ts`; it runs once at the next start, after the daily backup. Never edit an old entry.

## Browser memory
`web/src/remember.ts` keeps settings, file locations and the current session (question IDs, never wording) in IndexedDB. The database remains the real record.

## Versions
`yyyymmdd.main.minor` in `package.json`; see `CHANGELOG.md`.

## Brain training
- `web/src/puzzles.ts` makes every puzzle. Pure functions with a replaceable random source; `tests/brain.test.ts` checks them in bulk (one solution per sudoku, reasoning forms proved by brute force).
- `web/src/puzzles.tsx` plays them, `settle.tsx` holds the guided practices and the gaze pattern, `brain.tsx` the section itself, `brain-content.ts` all wording and sources. `train.tsx` lists every exercise.
- One table, `brain`, holds pictures, routes, habits, wishes, notes and balance as typed JSON (`server/learn/brain.ts`). Pictures and routes use the same spaced review as questions. Nothing here uses AI or affects mastery.
- `web/src/scenes.ts` holds the gaze pictures made of light (one small WebGL program each) and `drawings.ts` those made of lines. To add one: a line in `SCENES` and its body. The Sri Yantra numbers were solved, not traced; `tests/yantra.test.ts` checks all 24 crossings.
- `server/sounds.ts` keeps the learner's own sounds in `data/sounds`. They are never packed or published.

## Teach it back
- `server/teach.ts`. A conversation is one row in `brain` (kind `teach`), so no database change was needed. The result is an ordinary answer to a level 7 question with origin `teach`; those questions stay out of normal study.
- `givesAway` compares the beginner's words with the hidden checklist. Two or more ideas the learner has not mentioned, and the question is replaced by `plainQuestion`. The AI's own claim of behaving is never trusted.
- `howShown` reads the evidence of the marking to say what was clear in the first explanation.

## Scenarios
- `server/learn/cases.ts` writes and checks, `server/cases.ts` chooses the ideas and keeps the result. A scenario is a row in `cases`; its questions are ordinary questions at level 8 with origin `case`, joined by `case_questions`. So marks, mastery, dates, export and the second examiner need nothing new. They never appear in ordinary study, because they make no sense without their situation.
- The examiner always gets the situation with the question (`study.asked`).
- The AI may invent people and places, never what is right: each expected point is compared with the book and with the situation. A right choice that is much longer than the wrong ones is refused, because length gives it away.
- Writing goes on in the background. After 20 seconds the server answers "still writing" and the page asks again, because a private AI can need longer than a browser waits.

## Mock exams
- `server/learn/exam.ts` holds the rules without a database: reading a pasted outline (`readOutline`), time and number of questions (`readTerms`), weights, joining ideas (`byWords`, `matchIdeas`), putting an exam together (`divide`, `compose`), the result (`verdict`) and readiness (`standing`, `readiness`). `server/exams.ts` keeps everything in `exams`, `exam_books`, `objectives`, `objective_ideas`, `papers` and `paper_questions`.
- The AI only suggests which ideas belong to an objective. Without an AI, shared rare words decide. What the person chose (`by` = `me`) is never changed by the app.
- An objective without an idea is a gap. The app never writes a question for it, because nothing in the book could prove the answer.
- Exam questions have the origin `exam` and never appear in ordinary study. They pass the same checks as scenario questions.
- `server/learn/proof.ts` is the second look, also used by scenarios: the AI judges every choice without the key, private models one question at a time. A question is kept only when the verdicts equal the key. `bare` cuts explanations out of the choices first.
- The clock counts only while the window reports at least every 45 seconds, so a crash or a closed laptop does not eat the time. Marking goes on in the background and is taken up again after a restart.
- Unanswered questions count as wrong in the result, but they are no evidence about mastery.

## Admin control
- `shared/features.ts` is the one list of features, audiences, and the addresses that belong to them. A test fails when an address of the server has no feature and is not on the short list that always works.
- `server/admin.ts`: `Access` answers "may this person use this?" for each request, for reminders, and inside the AI router for cloud AI. The screens only hide what the server refuses.
- Order: a switch for the person, a switch for everybody, the audience. That gives what a person `may` have. From it the person hides what they do not want: their own ticks (setting `parts`), or else the purposes chosen at the first start. A person can never switch on what is not allowed. A part whose basis is off is off.
- Parts marked `menu` (Library, Revise, Gaps, AI page) only show or hide a place; the server refuses nothing for them.
- Administrators live in the learning folder (`admins`, `policy`, `policy_person`, `audit`), so they are shared between devices. Sessions live in memory only and end after 30 quiet minutes. The token is a header, not a cookie, so no other page can use it.
- Limit: on a private computer the person who owns the files can open the database with other tools. Switches guide and organise there; they are not a lock against the owner of the computer. A company edition with a server of its own is needed for that (see the backlog, E27).

## First start
- `server/welcome.ts`, `web/src/welcome.tsx`, `shared/sample.ts`. A new person is somebody without the setting `purposes` who has no book, task, habit or exercise. The lesson is stored like any book, with origin `sample`.
- Purposes are audiences chosen by the person. `resolve` uses them only when no administrator has chosen an audience. Parts about own data, AI keys and rights (`KEEP`) are never hidden this way.

## The narrator
- `server/pronounce.ts` turns text into sound signs: numbers and signs become words, then the dictionary (`server/words`), then endings, joined words, and last a guess from the spelling. `server/kokoro.ts` gives them to the model. Both run in the Windows app and in the browser.
- eSpeak NG and `kokoro-js` are not part of the app. `kokoro-js` is only needed on the developer's computer, for the voice files.
- Checked by letting Whisper write down 26 sentences: 9 differences in 247 words, the same as with eSpeak NG.

## To do
- Files on a task are `brain` rows (kind `attach`) that point into `Profiles/<name>/My files/To do`. A shared list is one row in the guest's `settings` (`list:<id>`), first `asked`, then `in`; tasks stay the owner's. `shared/calendar.ts` writes calendar entries in wall-clock time.
- `server/tasks.ts`: routes, repeats (`nextDue`), and `Reminders`, which checks the clock every 10 seconds. `windowsNotice` passes the words as environment variables, never as part of a command.
- Epics, stories and tasks share one table (`kind`, `parent_id`); subtasks are the `steps` of a task. `state` and `rank` are the column and place on the board. Finished means `done_at`, on the board and everywhere else.
- `web/src/todo.tsx` has the lists, one task row, the question after an exercise and the reminder card; `web/src/board.tsx` has the board, epics and guide. A `tasks` browser event keeps every view in step.

## Puzzles, habits, progress and files
- `shared/catalogue.ts` lists every puzzle, one line each. To add one: a line there, and a maker of the same name in `web/src/quizzes.ts` (questions, quick rounds) or `web/src/games.ts` (boards). `tests/catalogue.test.ts` fails if either half is missing. `web/src/playground.tsx` plays them all.
- `shared/habits.ts` works out how a habit is going. `shared/measure.ts` defines every measure and how two stretches of time are compared. Both are used by server, screens and reports.
- `server/progress.ts` turns all records into one row per day. Learning totals are also stored in `days`, so removing a book keeps them. `server/report.ts` makes the report.
- `server/files.ts` owns `Profiles/<name>/`. `Records` and `Summary.md` are written by the app; `My files` belongs to the learner. Every path is checked as written and after following links. Images and text can be shown; everything else is only downloaded.

## The Windows app
`windows/src/main.mjs` opens the window and starts the same server as a helper process. They talk through `server/desktop.ts`. The window sends a secret with every request, made fresh at each start, so no browser or other program can use the server. A Google or Microsoft sign-in opens in the real browser and is handed back to the window. The app stores only its own small settings in AppData; learning stays in the folder the learner chose, in the same layout as the browser version, so both can use it, one at a time (`data/one-at-a-time.lock`).

## Moving pictures
`web/src/movie.ts` draws every frame on purpose, so the result does not depend on the speed of the computer. GIF: our own writer, 125 frames for one breath, the last 1.5 seconds melt into the beginning. Video: WebCodecs and `mp4-muxer` (MIT), H.264 with AAC where the device has them, else VP9 or AV1 and Opus. The sound is mixed in one go by an `OfflineAudioContext`.

## Deleting a folder that is in use
`Library.remove` tries at once, then after 1, 2, 4 ... seconds, and again after the next start (`still-to-remove.json` in the folder of this computer). It never touches a folder that a book uses or that got new files since.

## Trataka Yoga for LG TVs
- `tv/` stands alone. It shares the pictures (`web/src/scenes.ts`) at build time only. Plain TypeScript without React, built for Chrome 53 (webOS 4, 2018): no grid, no gap, no newer calls. `tests/tv.test.ts` refuses them.
- The Suprasuta pattern is drawn once per ring and then turned by CSS, so the TV's graphics chip does the work (`tv/src/rings.ts`). Other pictures draw fewer points on a slow TV.
- Films: `tv/src/loops.ts` gives every picture speeds that return to the start; `tests/e2e/tv-loops.ts` proves it. `node scripts/film-tv.ts all` renders them on the graphics chip (Electron, ffmpeg, x265 10 bit, 3840 x 2160, 30 per second) into `tv-films/` (not in Git). `tv/src/film.ts` feeds them to the video chip with MediaSource, two seconds at a time. Opening and closing are films of ten seconds as well (`--ends`, `gather()` in `loops.ts`), joined to the round at second 10 and at a full round, because a TV stutters when it has to draw. Stopped by hand, the film goes dark instead.
- LG's store: `npm run pack:tv -- --store` builds into `release/LG store`, checks LG's rules for `appinfo.json` and for words LG does not want in the program, and takes the list `tv-private/affirmations-store.txt` as the group Abundance. `node scripts/film-tv.ts <pictures> --small` makes the Full HD films for it; `scripts/store-tv.ts` takes the pictures for the store.
- Affirmations: `tv/src/bank.ts` has the ready ones, recorded by `scripts/record-tv.ts` into `tv/assets/voice-af_nicole.js`; with `--mine` it records `tv-private/affirmations.txt` into `tv-private/voice-mine.js`. Only new sentences are recorded. `build-tv.mjs` puts the own list into the package for this computer only, and refuses a sentence without a recording. On the TV `keep.ts` copies it once into "My own", where it can be changed.
- Hidden sentences: `hide()` in `tv/src/sound.ts` lets the loudness of the music open the hidden voice, so it stays a set distance below it. `tests/e2e/tv-hidden.ts` measures that on the sound itself. `tests/e2e/tv-mine.ts` walks through a package with an own list.
- `npm run pack:tv` makes one package with two films; `-- --pictures=a,b,c` or `--pictures=all` chooses others. Files travel as scripts read with the character set x-user-defined, byte for byte.
- LG rules: a TV app cannot be a server, the microphone of the remote gives text only, and the screen saver stays away only while a video fills the screen. Hence the relay, the recorded voices and `still.mp4`. Back is key 461.
- A packaged app is a local file and may not read its own files as data, so the recordings are scripts (`scripts/record-tv.ts`), in Ogg Opus.
- Phone to TV: `web/tv.html` and `online/tv.ts`. The TV makes a code of 12 signs (about 59 bits). Room name and key come from it by PBKDF2; parcels are sealed with XChaCha20-Poly1305, with direction and number sealed in. The relay keeps them in Vercel's Runtime Cache for ten minutes at most and deletes each after one reading.
- Tests: `tests/e2e/tv.ts` (TV and phone together), `tests/e2e/tv-old.ts <old chrome>` (engines 68, 79 and 87 passed).

## The browser extension
- `extension/` is a separate product that stands alone. It shares code with the app at build time only (the gaze in `web/src/settle.tsx`, the puzzles in `web/src/train.tsx`), never data. `extension/src/road.ts` answers the few requests that the app's server would answer, from `chrome.storage.local` and IndexedDB. Tasks and habits are in `extension/src/day.ts`.
- `npm run build:extension` makes `dist-extension`; `npm run pack:extension` also makes the folder to load by hand and the zip for the stores. The code is not minified, because the stores want to read it.
- Rights: storage, alarms, notifications, and closing sites (`declarativeNetRequestWithHostAccess`), which works only for the sites the person allowed one by one. It reads no page and makes no request. `tests/extension.test.ts` fails if that changes.
- Browsers accept no version part above 65535, so the technical version is `9.0`, and `version_name` shows `yyyymmdd.main.minor`.
