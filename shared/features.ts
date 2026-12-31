// Every part of the app that an administrator can switch on or off, and the ready-made sets for different people.
// One line here is enough: the server refuses the addresses, the screens hide the buttons, and the tests check that no address was forgotten.
export type Feature = { id: string; group: Group; name: string; about: string; /** Parts this one cannot work without. */ needs?: string[]; /** It only shows or hides a place in the menu; nothing is refused, because other parts use the same information. */ menu?: boolean; /** Only makes sense for everybody together. */ all?: boolean };
export type Group = 'learn' | 'mind' | 'day' | 'data' | 'ai';
export const GROUPS: Record<Group, string> = { learn: 'Learning', mind: 'Brain, focus and habits', day: 'Planning the day', data: 'Files and people', ai: 'AI' };

export const FEATURES: Feature[] = [
  { id: 'learn', group: 'learn', name: 'Books, questions and revision', about: 'Everything that has to do with books. Without it, the parts below have nothing to work with.' },
  { id: 'library', group: 'learn', name: 'Library', about: 'Your books and notes, and studying them.', needs: ['learn'], menu: true },
  { id: 'revise', group: 'learn', name: 'Revise', about: 'What is due again, bookmarks and earlier questions.', needs: ['learn'], menu: true },
  { id: 'upload', group: 'learn', name: 'Adding books and notes', about: 'Add files or paste text. Without it, people study only what is already in their library.', needs: ['learn'] },
  { id: 'cases', group: 'learn', name: 'Scenarios', about: 'A realistic situation with several questions, for exams, interviews and work.', needs: ['learn'] },
  { id: 'exams', group: 'learn', name: 'Mock exams', about: 'The objectives of an exam, a timed mock exam, and how ready somebody is.', needs: ['learn'] },
  { id: 'gaps', group: 'learn', name: 'Gaps', about: 'Ideas that are weak, or that were understood wrongly.', needs: ['learn'], menu: true },
  { id: 'teach', group: 'learn', name: 'Teach it back', about: 'Explain an idea to a beginner who asks back.', needs: ['learn'] },
  { id: 'voice', group: 'learn', name: 'Answering by voice', about: 'Speak an answer instead of writing it.', needs: ['learn'] },
  { id: 'edit', group: 'learn', name: 'Changing questions', about: 'Edit, replace or switch off a question. Bookmarks always work.', needs: ['learn'] },
  { id: 'dispute', group: 'learn', name: 'Second examiner', about: 'Ask another AI to look at a mark again.', needs: ['learn'] },
  { id: 'brain', group: 'mind', name: 'Brain exercises', about: 'Settling, gaze, memory methods and daily practice.' },
  { id: 'focus', group: 'mind', name: 'Focus', about: 'Focus sessions, the four-week training and attention exercises.' },
  { id: 'puzzles', group: 'mind', name: 'Puzzles', about: 'The 132 puzzles inside Brain.', needs: ['brain'] },
  { id: 'habits', group: 'mind', name: 'Habits', about: 'Habits, their reminders and life changes.' },
  { id: 'todo', group: 'day', name: 'To do and board', about: 'Tasks, reminders, calendar entries and the board.' },
  { id: 'sharing', group: 'day', name: 'Shared lists', about: 'Share a to-do list with another person here.', needs: ['todo'] },
  { id: 'progress', group: 'day', name: 'Progress and reports', about: 'Charts, comparisons and reports.' },
  { id: 'files', group: 'data', name: 'My files and records', about: 'The personal folder, and seeing or removing single records.' },
  { id: 'export', group: 'data', name: 'Taking data out', about: 'Export everything, download tables, and bring an export back.' },
  { id: 'join', group: 'data', name: 'New people may sign up', about: 'Anyone at this device can create a profile. Without it, only an administrator adds people.', all: true },
  { id: 'ai', group: 'ai', name: 'AI page', about: 'Which AI is connected, and how much it was used.', menu: true },
  { id: 'cloud', group: 'ai', name: 'Cloud AI', about: 'Without it, only private AI on this computer and the built-in engine are used, whatever a book was set to.' },
  { id: 'keys', group: 'ai', name: 'Adding own AI keys', about: 'Add, change and remove keys.' },
  { id: 'keyshare', group: 'ai', name: 'AI keys on other devices', about: 'Bring keys to another device with a code.', needs: ['keys'] },
];
const ids = FEATURES.map((f) => f.id), byId = new Map(FEATURES.map((f) => [f.id, f]));

/** Ready-made sets. A starting point that can be changed feature by feature, never a judgement about a person. */
export type Audience = { id: string; name: string; about: string; on: string[] };
const STUDY = ['learn', 'library', 'revise', 'gaps', 'ai', 'upload', 'cases', 'exams', 'teach', 'voice', 'edit', 'dispute', 'cloud', 'keys', 'keyshare', 'join', 'export'];
export const AUDIENCES: Audience[] = [
  { id: 'everything', name: 'Everything', about: 'All parts of the app.', on: ids },
  { id: 'certificate', name: 'Certificate exams', about: 'For people preparing for a professional certificate.', on: [...STUDY, 'focus', 'todo', 'progress', 'files'] },
  { id: 'interview', name: 'Interviews and new skills', about: 'For people between jobs or changing direction.', on: [...STUDY, 'focus', 'todo', 'habits', 'progress'] },
  { id: 'student', name: 'Students', about: 'For college and university students with exams and seminars.', on: ids.filter((i) => i !== 'sharing') },
  { id: 'teacher', name: 'Teachers and speakers', about: 'For preparing a class or a talk and the questions that will follow.', on: [...STUDY, 'todo', 'sharing', 'progress', 'files'] },
  { id: 'company', name: 'Company staff', about: 'Learning only. People still add their own material until company books arrive.', on: ['learn', 'library', 'revise', 'gaps', 'ai', 'upload', 'cases', 'exams', 'teach', 'voice', 'dispute', 'cloud', 'keys', 'progress'] },
  { id: 'mind', name: 'Focus and brain training', about: 'No books at all: focus, exercises, puzzles, habits and tasks.', on: ['focus', 'brain', 'puzzles', 'todo', 'habits', 'progress', 'join', 'export'] },
];
export const USUAL = 'everything';

/** What an administrator has set: the audience, and single features that differ from it. */
export type Policy = Record<string, string>;
export type Effect = { audience: string; on: Record<string, boolean>; why: Record<string, string>; /** What the person may have: what an administrator allows. Anything here can be shown or hidden by the person. */ may: Record<string, boolean>; /** Something is hidden by the person's own choice. */ own: boolean };
/** Never hidden by somebody's own choice, because it is about their data, their AI or their rights. */
const KEEP = ['upload', 'edit', 'dispute', 'files', 'export', 'join', 'cloud', 'keys', 'keyshare'];
/** What a person can say they are here for. Several at once are joined. */
export const PURPOSES: { id: string; name: string; about: string }[] = [
  { id: 'certificate', name: 'Pass a certificate exam', about: 'Learn from your own material and practise with situations like those in the exam.' },
  { id: 'interview', name: 'Prepare for interviews, or learn something new for work', about: 'Practise answers in your own words, and close your gaps.' },
  { id: 'student', name: 'Study at college or university', about: 'Books, exams, seminars, habits and a plan for the day.' },
  { id: 'teacher', name: 'Teach a class or give a talk', about: 'Understand it fully, and be ready for the questions.' },
  { id: 'company', name: 'Learn my company’s documents', about: 'Only learning, without extras.' },
  { id: 'mind', name: 'Train focus and memory', about: 'Calm, attention, puzzles and habits. No books needed.' },
];
export const HIDDEN = 'Hidden by their own choice';
/** First what an administrator allows, from strongest to weakest: a switch for this person, a switch for everybody, the chosen audience.
 *  Then what the person wants to see of it: their own switch for a part, or what they said they are here for. Nobody can switch on what is not allowed. A part whose basis is off is off too. */
export function resolve(everybody: Policy, person: Policy = {}, mine: string[] = [], parts: Policy = {}): Effect {
  const known = (a?: string) => AUDIENCES.find((x) => x.id === a), chosen = known(person.audience) ?? known(everybody.audience), set = chosen ?? known(USUAL)!, base = new Set(set.on), wants = chosen ? [] : AUDIENCES.filter((a) => mine.includes(a.id) && a.id !== USUAL), like = wants.length ? new Set([...KEEP, ...wants.flatMap((a) => a.on)]) : null, may: Effect['on'] = {}, on: Effect['on'] = {}, why: Effect['why'] = {};
  for (const f of FEATURES) {
    const p = f.all ? undefined : person[f.id], a = everybody[f.id], own = f.all ? undefined : parts[f.id];
    [may[f.id], why[f.id]] = p === 'on' || p === 'off' ? [p === 'on', `Switched ${p} for this person`] : a === 'on' || a === 'off' ? [a === 'on', `Switched ${a} for everybody`] : [base.has(f.id), `From “${set.name}”`];
    on[f.id] = may[f.id] && (own ? own === 'on' : p === 'on' || a === 'on' || !like || like.has(f.id)); if (may[f.id] && !on[f.id]) why[f.id] = HIDDEN;
  }
  for (const x of [may, on]) for (const f of FEATURES) for (const n of f.needs ?? []) if (!x[n] && x[f.id]) { x[f.id] = false; if (x === on) why[f.id] = `Needs “${byId.get(n)!.name}”`; }
  return { audience: set.id, on, may, why, own: FEATURES.some((f) => may[f.id] && !on[f.id]) };
}

/** Which addresses belong to which feature. `any` means one of them is enough; otherwise every matching rule must allow it. */
const RULES: { at: RegExp; any: string[] }[] = [
  { at: /^\w+ \/api\/(documents|saved|practise|study|questions|concepts|attempts|place|cases|exams|teach)\b/, any: ['learn'] },
  { at: /^POST \/api\/(documents(\/text)?|saved\/open)$/, any: ['upload'] },
  { at: /^\w+ \/api\/cases\b/, any: ['cases'] },
  { at: /^\w+ \/api\/exams\b/, any: ['exams'] },
  { at: /^\w+ \/api\/teach\b/, any: ['teach'] },
  { at: /^POST \/api\/questions\/[^/]+\/hear$|^\w+ \/api\/voice\/models\b/, any: ['voice'] },
  { at: /^POST \/api\/questions\/[^/]+\/replace$/, any: ['edit'] },
  { at: /^POST \/api\/attempts\/[^/]+\/dispute$/, any: ['dispute'] },
  { at: /^\w+ \/api\/focus\b/, any: ['focus'] },
  { at: /^\w+ \/api\/(brain|sounds|speech)\b/, any: ['brain'] },
  { at: /^\w+ \/api\/drills\b/, any: ['focus', 'brain'] },
  { at: /^GET \/api\/tasks\/ringing$|^POST \/api\/tasks\/event$/, any: ['todo', 'habits'] }, // reminders of both arrive the same way; the server sends only what is on
  { at: /^\w+ \/api\/(tasks(?!\/(ringing|event)$)|task-lists|calendar)\b/, any: ['todo'] },
  { at: /^POST \/api\/task-lists\/[^/]+\/(share|join)$/, any: ['sharing'] },
  { at: /^\w+ \/api\/(habits|changes)\b/, any: ['habits'] },
  { at: /^\w+ \/api\/(progress|report)\b/, any: ['progress'] },
  { at: /^\w+ \/api\/(files|records)\b|^\w+ \/api\/tasks\/[^/]+\/files\b/, any: ['files'] },
  { at: /^GET \/api\/me\/export$|^POST \/api\/me\/import$|^GET \/api\/records\/[^/]+\/csv$/, any: ['export'] },
  { at: /^POST \/api\/companion\/(next|page)$/, any: ['learn'] },
  { at: /^POST \/api\/companion\/page$/, any: ['upload'] },
  { at: /^POST \/api\/profiles$/, any: ['join'] },
  { at: /^\w+ \/api\/ai\/(keys|check)\b/, any: ['keys'] },
  { at: /^\w+ \/api\/ai\/share\b/, any: ['keyshare'] },
];
/** Addresses that always work, because the app cannot run without them. Everything else must have a rule. */
export const ALWAYS = [/^\w+ \/api\/admin\b/, /^GET \/api\/(session|settings|overview|ai|levels|sync|voice)$/, /^PUT \/api\/settings$/, /^POST \/api\/(login|session\/end|sync|me\/password|me\/delete)$/, /^POST \/api\/signin\//, /^\w+ \/api\/companion(\/(links|code|end|pair))?$/, /^POST \/api\/jobs\//];
/** The features an address belongs to, one list for each rule. */
export const rulesFor = (method: string, path: string) => RULES.filter((r) => r.at.test(`${method} ${path}`)).map((r) => r.any);
/** The first feature that stands in the way, or null when the address may be used. */
export const blocked = (on: Record<string, boolean>, method: string, path: string): string | null => { for (const any of rulesFor(method, path)) if (!any.some((f) => on[f])) return any[0]; return null; };
export const nameOf = (id: string) => byId.get(id)?.name ?? id;
export const isFeature = (id: string) => byId.has(id);
