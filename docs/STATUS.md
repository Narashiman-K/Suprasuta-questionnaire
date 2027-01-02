# Status

Last updated: 2 January 2027. Version 20270102.13.0 (yyyymmdd.main.minor), The web version is at https://questionnaire.suprasuta.in

## Done
| Area | What works |
|---|---|
| Profiles | Several profiles with passwords; Google and Microsoft sign-in reuse the Job Search app's registration |
| Input | PDF, Word, EPUB, Markdown, text, pasted text. Any size (tested with 5,418 pages, 316 MB) |
| Processing | Structure of the whole book without AI; first 5 pages at once; then pages, chapters, whole book (with warning) or as you learn. Runs in the background; pause, resume, cancel; survives restarts |
| Concepts | Every passage mapped or listed with a reason. Exhaustive or prioritised study |
| Questions | 8 levels; Beginner, Intermediate, Advanced, Adaptive, Comprehensive examination; hints; edit, replace, challenge, skip, bookmark |
| Answers | Own words or multiple choice; confidence asked first; reference hidden until answered |
| Marking | By idea, with evidence; misconceptions; second examiner; doubtful or outdated book content flagged and never penalised |
| Saved library | One folder per book in `QnA-Built-by-apps`; practise saved questions again by material and set; the same file added again is recognised; a book can be taken out and reopened without AI |
| Voice answers | Whisper on this computer (two sizes, downloaded only when you ask) or Groq; you check the words before submitting; recordings are never kept; private documents never go to Groq |
| Focus Mode | Timer (10, 15, 25, 45 or your own minutes), one question at a time, parked thoughts, pause, breathing, gentle reminder after 3 quiet minutes, reflection, session history |
| Focus training | Four-week programme by days practised, three exercises (breath counting, steady watch, read and hold), if-then plans, nine attention tricks and answers to them, session length that adapts, progress |
| Your own location | Choose where books are kept and move them there |
| Browser memory | IndexedDB holds settings, file locations and your place in a session, never content |
| Phones | Every screen checked at 360 pixels wide |
| Teach it back | A beginner asks about the learner's own explanation, by text or voice; up to six turns; questions that give the answer away are refused by code; report, proof, revision date; works without AI at recall level |
| Tutoring | Simpler explanation, analogy, easier question, return to the original |
| Memory | FSRS revision queue, adjustable dates, knowledge gaps, coverage map |
| AI | 18 providers, several keys each, encrypted, failover, daily limit, paid use off by default; Ollama and a built-in engine need no key |

- Trataka Yoga for LG TVs, a separate app for the Magic Remote, with a phone page for own sentences (10.0), films in 4K, own music and a volume for each sound (11.0), two films, one voice, an own list that can be changed on the TV, and sentences hidden in the music (11.1), filmed opening and closing, Ember Ring and the Suprasuta logo as icon (12.0), an even sound of its own, a hidden voice that stays hidden, and a package for LG's store (13.0). His TV: LG 75QNED85BXA. First run on his TV on 2 January. Before that: not yet tried on a real TV: smoothness, the screen saver, the keyboard's microphone and the sound
- Suprasuta Lite, a separate free browser extension that needs no app: gaze break, calm exercises, focus timer that closes sites, to-do list, habits, 132 puzzles (9.0)
- Mock exams from pasted official objectives: ideas and gaps for each objective, a timed exam, a result with next steps, and readiness over weeks (6.0)
- First start with six purposes and a lesson of our own; no part of the app stands in the way of selling it (5.0)
- Scenarios from the learner's own book in three styles, and admin control with 24 switches, seven audiences, three roles and a history (4.0)

## Tested
| Check | Result |
|---|---|
| Automated tests (Windows and Linux) | 192 of 192 |
| Full journey in Edge on the Surface, with accessibility checks | Passed |
| Live marking, Groq gpt-oss-120b | 7 of 7 sample answers as expected, in three runs |
| Live marking, Ollama qwen3:8b on the Surface | First 6 of 7 as expected, about 30 seconds each; the run was cut off before the seventh |
| Real speech through a real browser microphone and Whisper (in the build workspace) | Word for word on a 15-second computer-spoken clip; three long passages with nothing lost |
| Live question writing, Groq and Gemini, 5-page sample | All AI-written after fixes |

Seven sample answers are a sanity check, not proof of marking accuracy. Real answers need reviewing.

## Not tested
- Speech recognition with a person's own voice and accent, and its speed on the Surface.
- Voice through Groq with a real key.
- Opening the app from a phone: it answers only on this computer, so phone screens were checked at phone size here.
- A completed Google or Microsoft sign-in (their pages open correctly; finishing needs a person).
- Any provider other than Groq, Gemini and Ollama.
- A real Word file or a published EPUB.
- Processing hundreds of pages with AI.

## Pending
| Phase | Items |
|---|---|
| Deeper learning | Blank-page recall, prerequisites, guess before reading, spot the change, then and now |
| Books | Text recognition for scans, tables and figures, links between books, other languages |
| Release | Microsoft Store packages and listing, legal reading of the terms, Android app |
| Needs the owner | Google Drive on the web: a Google client ID in Vercel (docs/WEB-SETUP.md) |

## Known limits
- Focus training builds habits that research supports on average. It does not measure or promise general brain power.
- Read and hold compares words, so a good paraphrase can be missed.
- Microsoft Copilot cannot be connected: no key is offered for ordinary accounts.
- Groq's free tier allows few tokens a minute, so marking can take up to a minute while questions are being written.
- Some AI key ideas may still go slightly beyond the book, although most are filtered. Use Edit or Challenge.
- Pictures, equations and complex tables are not assessed.
- Google and Microsoft show the app name "Suprasuta Job Search & Tracker" until this app has its own registration.
- Files in `data/` and `QnA-Built-by-apps/` are not encrypted, so a profile password protects the app, not the folders.

## 20261228.1.4: Brain
Built and checked: everything listed under this version in `CHANGELOG.md`. Not checked: whether the exercises help a real person, spoken guidance with a Windows voice, how smoothly the pattern turns on older devices.

## 20261228.1.5: To do
Built and checked: everything listed under this version in `CHANGELOG.md`. Reminders need the app's window to be open; if it is closed they appear at the next start. Not built: starting with Windows, sharing a list, attachments, calendar sync.

## 20261228.1.6: Puzzles, habits, progress, files
Built and checked: everything listed under this version in `CHANGELOG.md`. Every puzzle was opened in a browser at 360 pixels; every board is solved by playing its own solution, and the grids are proved to have one solution. Not checked: long-term use, very large folders, printing on paper. Not built: charts of single concepts over time, sharing reports.

## 20261229.1.8: Windows app and gaze pictures
Checked on the Surface (ARM) with `windows/scripts/check.mjs`: first start, reading a PDF, puzzles, local speech, running in the background, one copy at a time, quitting, opening again. Not checked: an Intel computer, a computer without Microsoft's Visual C++ runtime (local speech needs it; everything else does not), a finished Google or Microsoft sign-in in the app, printing on paper.
The installer is not signed, so it is meant for this computer. Anywhere else it would show a SmartScreen warning, because it would arrive from the internet. The Microsoft Store version is signed by Microsoft and shows none.
