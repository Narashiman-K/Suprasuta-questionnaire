# Changes

Versions are `yyyymmdd.main.minor`: the release date, the main version, then the minor version.

## 20270102.13.0
- New sound for the TV app, "Seven chakras": the seven notes 396 to 963 Hz, each melting into the next, so the loudness stays even. Recordings that fade to silence and come back loud made TVs turn the volume up and down. Own recordings are now made louder or softer by one fixed step only.
- The hidden voice lies much deeper: about 50 dB below the music at the middle setting instead of 39, and without its higher sounds. Before, it was to be heard in a quiet room, as if Mute for the whisper did not work. `tests/e2e/tv-heard.ts` records what leaves each channel and proves that Mute silences the whisper.
- A package for LG's store (`npm run pack:tv -- --store`) with its own name for the TV (`in.suprasuta.app.trataka`), so it can stand beside the private one. It has no private recordings. It brings the same films in Full HD for TVs that cannot play 4K.
- By LG's checklist: a plain colour behind the logo, a start picture that is not black, "Not now" on the first page, the Stop key ends a gaze.
- Affirmations: "Tick all" for every group, and "Copy to My own", so that ready sentences can be changed too.
- Privacy page for the TV app: `/trataka-privacy.html`.

## 20270102.12.0
Found on his TV, a 75QNED85BXA, on the first day.
- Opening and closing are films too, in 4K. Before, the TV had to draw the picture itself for these seconds while it also played the music and the voice, and everything stuttered. Nothing is drawn any more while a film is there.
- Several rounds run as one gaze without a break. The picture no longer closes and opens in between.
- The whisper's room echo is a much lighter one, and the sound has a larger reserve, so the voice does not break up.
- A film of up to 50 MB is read only once and then stays in memory.
- Ember Ring is in the package too, at a data rate a TV takes easily.
- The app icon is the Suprasuta logo.

## 20270102.11.2
- The TV app declares LG's new access list (`requiredACG`), empty, because it calls none of the functions concerned. LG asks for it from webOS TV 27 (March 2027).

## 20270102.11.1
- The TV app is now called Trataka Yoga (before: Suprasuta Gaze).
- The TV package has two films (Sri Yantra and Shri Ram) instead of thirteen, in the same 4K quality, and is about a tenth of the size. Nicole is the first voice, on the phone page too. Others can be chosen when packing. Own music is packed at 320 kbit/s.
- No spoken guide any more, and one voice, Nicole.
- A person's own list of affirmations comes with the package (`tv-private`, never in Git or on the website), recorded in Nicole's voice. On the TV each sentence can be changed, switched off, heard or removed; all can be ticked at once. A new group for children of 8 and above, 24 sentences. All ready sentences say what is, not what could be.
- Three ways for the sentences to come, each on its own: a whisper, hidden in the music, faint in the picture for an instant. The music itself opens the hidden voice, so it always stays below it; it has its own volume and Mute. The screen says that tests found no effect of hidden sentences beyond what people expected.
- A long list: the next gaze goes on where the last ended, and Left on the remote leaves the list.

## 20270102.11.0
- Suprasuta Gaze for LG TVs: every picture plays as a film in true 4K with 10-bit colour, 30 or 60 seconds long, round and round without a seam. TV apps themselves are drawn in Full HD only; a film uses every point of the screen. A TV that cannot play them draws the picture as before.
- The small pictures in the picture list move too.
- Own recordings as music, kept in the package on this computer only (folder `tv-private/sounds`), never on the website or in Git.
- Volume and mute for music, affirmations and guide, each by itself, on every screen. During a gaze the panel appears with any key or a move of the pointer and leaves by itself.
- The screen saver stays away on the menus too. In the TV's browser the app asks for the whole screen.

## 20270101.10.0
- Suprasuta Gaze for LG TVs, a separate small app: one picture over the whole screen, 1 to 60 minutes (1, 2, 3, 5, 10, 15, 20, 25, 30, 40, 50, 60), once, several times or until you stop. Made for the Magic Remote, with the pointer or the arrows.
- All 13 pictures, the seven soft notes, a spoken guide, and 36 ready affirmations in three voices, recorded inside the app.
- Own sentences: spoken into the Magic Remote, which writes them down, or sent from a phone. On the phone they can be recorded in your own voice or spoken by Heart. They travel locked through the website, which forgets them within ten minutes.
- A silent film behind the picture keeps LG's screen saver away. The picture wanders by a few points, too slowly to see, to protect OLED screens.
- The website has two new pages, `/tv.html` for the phone and `/gaze-tv/index.html`, the same app for the TV's own browser. The learning app itself is unchanged.

## 20270101.9.0
- Suprasuta Lite, a small and free browser extension for Edge, Chrome and Brave. It works entirely by itself: no app, no website, no account and no internet.
- In it: the gaze break with the guide's voice, sounds and affirmations; a short pause, a body scan and 5-4-3-2-1; reminders, also of looking far away for 20 seconds; a focus timer that closes the sites you list; a to-do list; habits; and all 132 puzzles.
- Versions 7.0 and 8.0 of the extension could be connected to the apps. That connection is gone again, from the extension and from both apps. Apart from the gaze length being remembered, the Windows and web apps are as they were in 6.1.

## 20261231.6.1
- What I want to see: in Settings, every person has a tick for each of 24 parts, the same parts as in admin control. A tick works at once, stays after a restart, and concerns only this person. Library, Revise, Gaps and the AI page now have a tick of their own. The six purposes were added together before, so three of them showed nearly everything; they are now ready-made starting points.
- What an administrator has switched off stays off and says so. What is allowed can always be hidden by the person.
- Focus and Habits moved into Brain. Old links and reminders still open the right page.
- Deleting a book no longer ends in "Something went wrong" when OneDrive holds its folder for a moment. The book is gone at once, and the folder is removed as soon as it is free, also after the next start.
- The Windows app starts about eight seconds faster for people whose learning folder still held two old folders of version 2.1.
- Gaze: save a picture as a moving GIF that repeats without a jump, or as an MP4 video from 10 seconds to 5 minutes, up to 4K, silent or with a sound of your choice and your affirmations.
- Affirmations and your sentence are saved while you type, and the page says so. Several named lists can be kept. They belong to the profile, so every device that shares the learning has them.

## 20261230.6.0
- Mock exams. Paste the official objectives of your exam. The app reads the parts, their percentages, the exam time and the number of questions, and asks only for what the text does not say. You can correct everything.
- Somebody who chooses "Pass a certificate exam" at the first start is asked for the exam at once, and can also do it later.
- Every objective shows the ideas of your books that explain it, or says "Not in your material". You can choose the ideas yourself. When more pages are read, the app looks again.
- A timed exam: choose the number of questions, the minutes and the kind. Every answer is saved at once, so a closed window loses nothing. Mark questions for later, take a break, and see everything before you hand in. When the time is up it hands itself in.
- The result shows each objective, where you felt sure and were wrong, where you only guessed, and what to do next. Weak objectives can be practised directly or put into the to-do list.
- A second look at every new exam question and scenario question with choices: the AI answers it without knowing the key. If another choice could be defended as well, the question is thrown away and written again.
- Readiness over weeks keeps "right so far" apart from "still known after a week". It never promises that you will pass.
- An administrator can switch mock exams off like any other part (21 parts now).
- The database has a new version (11). Update every device that shares a learning folder at the same time.

## 20261230.5.0
- First start: the app asks what you are here for. You can choose several of six purposes and then see only what helps. It can be changed in Settings, and nothing is deleted. An administrator's choice always comes first.
- A short lesson of our own, "How to remember what you learn", with questions and a scenario. A new person can try everything within minutes, without a book, an AI key or a download.
- The narrator has a new way to find the right sounds, written for this app with a free dictionary (Apache 2.0). It replaces eSpeak NG, whose licence would not allow the app to be sold. The voices are the same.
- The unofficial connection to the online voices of Microsoft Edge is gone. Affirmations in other languages use the voices of Windows, Android or the browser, so no words leave the device.
- A licence file, new terms (everybody is asked to agree once more), and a list of where every picture, sound and voice comes from. The Windows build stops if a part with a licence that forbids selling gets in.
- No change to the database since 4.0.

## 20261230.4.0
- Scenarios: a realistic situation with two to five questions that need the ideas of your own book. Three kinds: certificate exam (one best answer, or choose two or three), job interview (own words or voice), and a decision at work (both). Results at the end or after each question, with the reason for every choice. The AI writes the situation; the app refuses questions that are unfair, that repeat each other, or whose answer is not in the book. A scenario needs an AI, cloud or private.
- Scenarios are kept in the book's folder with everything else and come back without using AI. Choosing an answer still proves recognition at most; an answer in your own words can prove that you can apply an idea.
- Admin control: a separate administrator, with own name, password and recovery code, switches 20 parts of the app on or off, for everybody or for one person. Seven ready-made audiences: everything, certificate exams, interviews and new skills, students, teachers and speakers, company staff, focus and brain training.
- What is switched off is refused by the app itself, not only hidden, also for reminders and for cloud AI. Nothing a person made is deleted.
- Three administrator roles (owner, manager, viewer), a history of every change with a reason, and taking a change back. Administrators never see what somebody reads, answers or scores.
- Without an administrator nothing changes: everybody has everything, as before.
- The database has a new version (10). Update every device that shares a learning folder at the same time.

## 20261229.3.0
- Teach it back: explain an idea, in writing or by voice, to a complete beginner who asks what is still unclear. The beginner never gives the answer away: a question that would is thrown out by the app, whatever the AI wrote. The report shows what was clear at once, what needed a question, what is missing, and what the beginner took away. It counts as proof of understanding, like any explanation in your own words, and sets the next revision. It works without AI too, with simpler questions, and then confirms recall at most.
- An unfinished conversation is kept and can be carried on, also on another device.
- To do: files on a task (kept in My files, To do); a task or all dated tasks and timed habits as calendar entries, so a phone can ring when the app is closed; a list shared with another profile in the same learning folder, once they agree; a list sent as a message.
- Each concept shows its answers over time, and which of them were proof.
- Progress reports can be shared as a file.
- Fixed: renaming a to-do list did nothing in the Windows app.
- No change to the database, so devices can be updated one at a time.

## 20261229.2.3
- Gaze: affirmations are spoken in the normal voice, quietly and a little deeper, instead of being whispered.
- A test stops the release if an AI key, a database, a key lock or a book is ever among the published files or in the built web pages.

## 20261229.2.2
- The guide now speaks with the narrator of Suprasuta Audiobook Studio (Kokoro), on your own device. Heart, the warm studio voice, is the usual one, with 27 others. The fixed guidance is recorded in studio quality and needs no download; your own sentence and affirmations need the voice once (92 MB, or 325 MB in the Windows app for full quality). Microsoft's online voices remain only for affirmations in other languages, and only if you choose one.
- AI keys on your other devices: locked with a random code before they enter the shared folder, and opened on the other device by typing that code once. Neither the keys nor the code can be read in OneDrive.
- AI keys belong to the computer, not to one learning folder. Choosing another folder brings them along.
- Old database backups in the shared folder lose the locked keys they held, and the lock that belonged to them is removed.
- Web version: keys go straight to the AI services. Requests pass through the website only if you allow it, which only Cloudflare and NVIDIA need.
- Speech models and spoken sentences moved out of the learning folder, so they no longer fill the cloud drive.
- Fixed: the welcome screen warned against OneDrive, although this is now how devices share.
- Database version 9 adds two small tables. Every device needs this version once one of them has it.

## 20261229.2.1
- Web version: when choosing a folder in OneDrive or Google Drive, it says which account is signed in and lets you use another. If no learning is found, it says what to check instead of urging you to make a new folder.

## 20261229.2.0
- Web version: the same app in a browser, on a computer or a phone, with no server of ours holding anything. On the first visit it asks for agreement, where the learning is or should be kept, and for reminders. It can be put on a phone's home screen and opens without internet.
- One learning on every device. It can live in a folder on the device, in OneDrive or in Google Drive. Existing profiles, books and answers appear as they are. Each device has its own working copy and exchanges changes; nothing is overwritten.
- Windows app: works on its own copy too, so the learning folder can safely be in OneDrive or Google Drive and open elsewhere at the same time. The first start takes the folder over and keeps a copy named before-sharing in data/backups.
- "Save a copy as one file" and "Copy it in from files" carry learning between devices by hand.
- Gaze: natural voices only (Microsoft's), your own affirmations whispered under the sound, and a slow close: the picture shrinks into black and your eyes rest before the page returns.
- A disclaimer before first use, readable again in Settings. Copyright and version at the bottom right of each page. Version in the Windows title bar.
- Database version 8 adds one small table.

## 20261229.1.8
- Windows app: its own window, an icon near the clock, start with Windows, Windows notifications, and a one-click installer that needs no administrator permission. An update asks the open app to save and close by itself. Folder `windows`.
- Only one copy of the app can have a learning folder open. A learning folder from a newer version is refused with a clear reason instead of being changed.
- Gaze and suggest: thirteen pictures worked out for the screen's own resolution, edge to edge with nothing else on it. Sri Yantra with exact geometry, golden mandala, Shri Ram, orbits, ember ring, neon tunnel, star gate, seven-colour lotus, galaxy, stained glass, aurora, moonlit water. Save any as a 4K picture. The earlier added picture is gone.
- Sound for the gaze: your own files, or seven soft notes made by the app. Short sounds repeat without a gap.
- "Read the words aloud" is now "Speak the guidance to me": it says what it does, plays a sample at once and lets you choose the voice.
- Questions such as "Delete this?" appear inside the page.

## 20261228.1.6
- Brain: 132 puzzles in six kinds, made fresh each time and harder as you improve. Five for today, search, and "surprise me".
- Habits: five questions build a habit or help stop one, after the four laws in Atomic Habits. Twelve-week calendar, how often you kept it and came back, its own history, reminders. What has changed in your life, beside what the app notices.
- Progress: overview, closer looks, comparing any two stretches of time, printable reports, and every record with search, removal and download.
- A profile folder with a summary, a table for each area, reports, and your own files. See, upload, edit, rename, download and remove files from the app.
- An export can be brought back.
- Daily totals and the answers table keep their history when a book is taken out.
- Database version 7 adds five tables and moves earlier habits into them.

## 20261228.1.5
- To do: My day, starred, planned, own lists, subtasks, repeats, notes. Finished tasks are struck out and can be taken back.
- A board with To do, Doing and Done. Cards move by mouse, touch, arrow keys or buttons; dropping one on Done strikes it out.
- Epics hold stories, stories hold tasks, tasks hold subtasks, each with its progress. A five-step guide and an example to play with.
- After a brain exercise the app asks what you will do now and puts it on the list. Parked thoughts can go there too.
- Reminders at a time, or by event: after a brain exercise, after a focus session, or on opening the app. Also shown by Windows. During a focus session only starred ones come through.
- On a phone, Gaps, AI and Settings are behind More.
- Database version 6 adds two tables.

## 20261228.1.4
- Brain: settling (5-4-3-2-1, a turning pattern with your own sentence, three-minute pause, body scan), a memory studio (seven principles, pictures checked at growing intervals, memory routes, spelling), five memory exercises, nine puzzles, daily practice, progress, and what came from each book.
- Settle with 5-4-3-2-1 before any focus session. Turn any concept into a memory picture.
- Fixed: after "Carry on", the count of answered questions could fall back to zero on screen. No answers were lost.
- Database version 5 adds one table. A copy of the database is kept before the update.

## 20261228.1.3
- Focus training: a four-week programme, three exercises, if-then plans, how attention is taken, session length that adapts, progress.
- Starting the app now replaces an older copy that is still running, and the screens say so if the two do not match.

## 20261228.1.2
- Speak your answers, with speech recognition on this computer or through Groq.
- Focus sessions: timer, parked thoughts, pause, breathing, reflection, session history.
- Choose the folder where books are kept, and move existing books there.
- The browser remembers settings, file locations and your place in a session (IndexedDB). Never any content.
- Every screen checked at 360 pixels wide.

## 20261228.1.1 (was shown as 0.2.0)
- One visible folder per book; practise saved questions again without AI; the same file is recognised.

## 20261228.1.0 (was shown as 0.1.0)
- First working version.
