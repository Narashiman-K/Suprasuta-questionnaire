# Suprasuta Focus and Learn: store listing

For the Chrome Web Store and Edge Add-ons. The file to upload is `release/suprasuta-focus-and-learn-<version>.zip`, made by `npm run pack:extension`.

## Name
Suprasuta Focus and Learn

## Short description (Chrome, up to 132 characters)
Focus timer, calm breaks, distracting sites closed, and what you read saved to learn from. For Suprasuta Questionnaire.

## Description
One button for a focused day of learning. It works by itself, and it does more together with Suprasuta Questionnaire, the free app that turns your own books into questions and shows what you really understand.

FOCUS
- A timer of 10, 15, 25 or 45 minutes. The minutes left stand on the button.
- The sites that pull you away stay closed meanwhile. You choose them, one by one. If you really need one, it opens for five minutes.

REST
- Gaze break: one of thirteen moving pictures fills the screen, a calm voice guides you, and your own affirmations are spoken softly.
- A three-minute pause, a body scan and 5-4-3-2-1.
- Sixteen quick puzzles that grow with you.
- Reminders to take a break or to look far away for 20 seconds, only at the hours you choose.

LEARN (with Suprasuta Questionnaire)
- Save the page you are reading, or the part you selected, to your library.
- See how many ideas are due, and revise five of them on the spot.
- Tick today's tasks and habits, and add a new task, without leaving the page.

PRIVATE
No account and no tracking. We receive nothing. A page is read only at the moment you save it. The browser asks you before the extension may close a site or talk to the app.

PLEASE NOTE
Do not use the gaze break if you have epilepsy or patterns make you unwell, if you have had psychosis or often feel cut off from reality, or while driving or looking after someone. It does not flash. The calm exercises are ways to rest, not a treatment.

Free for personal use.

## Category
Chrome: Education. Edge: Productivity.

## Search terms (Edge, up to 7)
focus timer, study, revision, site blocker, break reminder, eye rest, save to learn

## Single purpose (Chrome)
It helps the user learn with full attention: focused study time with calm breaks, and keeping and revising what they read, as the companion of Suprasuta Questionnaire.

## Why each permission is needed
- storage: keeps the user's settings, affirmations, timer and saved items that wait for the app on this computer.
- alarms: ends the focus timer and times the reminders that the user switched on.
- notifications: says that the timer is over, that a page was saved, and shows those reminders.
- contextMenus: "Save this page to my library" and "Save the selected text to my library".
- activeTab and scripting: read the text of the page the user is looking at, only when the user presses Save. Scripting also hands a request to the user's own Suprasuta Questionnaire page, after the user connected it.
- declarativeNetRequestWithHostAccess: shows a quiet page instead of the sites the user listed, only while the timer runs.
- Optional host permissions (`*://*/*`): nothing is granted at installation. The extension asks for one site at a time: each site the user wants closed, `http://127.0.0.1:4780` for the Windows app on the same computer, and `https://questionnaire.suprasuta.in` for the web version.
- externally_connectable (https://questionnaire.suprasuta.in only): the user can press a button on that website to send their own affirmations to the extension. No other site can reach it.

## Data use (Chrome form)
Website content is read when the user saves a page, and goes only to the user's own app. Nothing is sent to the developer, sold, or used for anything else. Remote code: none.

## Privacy page
https://questionnaire.suprasuta.in/focus-and-learn-privacy.html

## Support
support@suprasuta.in
