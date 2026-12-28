// The heart of the app: turning answers into evidence. Three separate measures, never mixed:
//   coverage    = what has been asked about
//   performance = how the answers went
//   mastery     = DEPTH (what kind of understanding was shown) and RETENTION (whether it lasted)
// A count of correct answers never produces mastery on its own.
export type Attempt = { at: string; level: number; mode: string; category: string; score: number | null; certainty: string; marker: string; hints: number; revealed: number; felt: number | null; disputed?: number };
export const DEPTH = ['Not attempted', 'Recognises', 'Recalls', 'Understands', 'Applies'] as const;
export const GOOD = new Set(['full', 'mostly']);
const DAY = 86_400_000;
const localDay = (t: number) => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY; };

// What one answer proves. 0 means it is practice, not proof.
export function proves(a: Attempt): number {
  if (!GOOD.has(a.category) || a.revealed || a.hints > 1) return 0;
  if (a.mode === 'mcq') return a.felt === 1 ? 0 : 1; // choosing from a list shows recognition at most, and an admitted guess shows nothing
  if (a.marker === 'builtin') return a.certainty === 'low' ? 0 : 2; // word matching cannot judge understanding
  if (a.certainty === 'low') return 0; // uncertain marking is flagged for review and does not count either way
  if (a.level === 4 || a.level >= 5) return a.level === 7 ? 3 : 4;
  return a.level === 3 ? 3 : 2;
}
export type Mastery = {
  depth: number; retentionDays: number; state: 'unattempted' | 'learning' | 'understood' | 'mastered' | 'revise'; label: string; why: string;
  attempts: number; good: number; partial: number; wrong: number; lastAt: string | null; overconfident: boolean;
};
export function mastery(list: Attempt[], due: string | null, nowMs = Date.now()): Mastery {
  const a = list.filter((x) => x.category !== 'insufficient' || x.revealed).sort((x, y) => x.at.localeCompare(y.at));
  const m: Mastery = { depth: 0, retentionDays: 0, state: 'unattempted', label: 'Not attempted', why: 'No answer yet.', attempts: list.length, good: 0, partial: 0, wrong: 0, lastAt: list.at(-1)?.at ?? null, overconfident: false };
  if (!list.length) return m;
  let since: number | null = null, slipped = false;
  for (const x of a) {
    if (GOOD.has(x.category)) m.good++; else if (x.category === 'partial') m.partial++; else m.wrong++;
    const p = proves(x), t = localDay(Date.parse(x.at));
    if (p) {
      m.depth = slipped ? Math.max(p, 1) : Math.max(m.depth, p);
      slipped = false; m.overconfident = false;
      // Retention = days between the first proof of understanding and the latest one, with no failure in between.
      if (p >= 3) { since ??= t; m.retentionDays = t - since; }
    } else if (x.category === 'wrong' && x.certainty !== 'low' && !x.disputed) {
      slipped = true; since = null; m.retentionDays = 0;
      m.overconfident = (x.felt ?? 0) >= 3;
    }
  }
  const overdue = !!due && Date.parse(due) <= nowMs;
  if (slipped) { m.state = 'revise'; m.label = 'Needs revision'; m.why = m.overconfident ? 'You felt sure, but the last answer had a misunderstanding.' : 'The last answer showed a misunderstanding.'; }
  else if (m.depth >= 3 && m.retentionDays >= 7) { m.state = overdue ? 'revise' : 'mastered'; m.label = overdue ? 'Due for a check' : 'Retained'; m.why = `Explained or applied again ${m.retentionDays} days after first showing it.`; }
  else if (m.depth >= 3) { m.state = overdue ? 'revise' : 'understood'; m.label = overdue ? 'Due for a check' : DEPTH[m.depth]; m.why = m.retentionDays ? `Held for ${m.retentionDays} day${m.retentionDays > 1 ? 's' : ''} so far. Seven are needed to call it retained.` : 'Shown once. Whether it lasts is not known yet.'; }
  else { m.state = 'learning'; m.label = m.depth ? DEPTH[m.depth] : 'Practising'; m.why = m.depth ? 'You can recognise or recall it. Explain it in your own words to show understanding.' : 'Answers so far do not prove understanding yet.'; }
  return m;
}
