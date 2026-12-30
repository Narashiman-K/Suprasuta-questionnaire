// SQLite storage. Migrations run in order, once each; add new ones at the end and never edit an old one.
// To move to PostgreSQL later, replace this file: everything else uses only `one`, `all`, `run` and `tx`.
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { randomUUID } from 'node:crypto';

const MIGRATIONS: string[] = [
  `
  CREATE TABLE profiles(id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, pass_hash TEXT, created_at TEXT NOT NULL);
  CREATE TABLE identities(provider TEXT, subject TEXT, profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, email TEXT, PRIMARY KEY(provider, subject));
  CREATE TABLE logins(token_hash TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
  CREATE TABLE settings(profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, key TEXT, value TEXT, PRIMARY KEY(profile_id, key));
  CREATE TABLE api_keys(id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, provider TEXT NOT NULL, label TEXT NOT NULL,
    blob TEXT NOT NULL, last4 TEXT NOT NULL, model TEXT NOT NULL, extra TEXT, allow_paid INTEGER NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 1,
    priority INTEGER NOT NULL DEFAULT 100, state TEXT NOT NULL DEFAULT 'ok', note TEXT, cooldown_until INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
  CREATE TABLE usage(id INTEGER PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, provider TEXT, model TEXT, purpose TEXT, input INTEGER, output INTEGER, at TEXT NOT NULL);
  CREATE TABLE documents(id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, title TEXT NOT NULL, kind TEXT NOT NULL, file TEXT,
    bytes INTEGER, pages INTEGER NOT NULL, paged INTEGER NOT NULL, ai_mode TEXT NOT NULL, auto_continue INTEGER NOT NULL DEFAULT 0, coverage_mode TEXT NOT NULL DEFAULT 'exhaustive',
    edition_choice TEXT, status TEXT NOT NULL DEFAULT 'reading', error TEXT, created_at TEXT NOT NULL);
  CREATE TABLE sections(id TEXT PRIMARY KEY, document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, idx INTEGER, level INTEGER, title TEXT, page_from INTEGER, page_to INTEGER);
  CREATE TABLE units(id TEXT PRIMARY KEY, document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, section_id TEXT, page INTEGER, idx INTEGER, heading TEXT,
    text TEXT NOT NULL, state TEXT NOT NULL, reason TEXT);
  CREATE INDEX units_doc ON units(document_id, page, idx);
  CREATE TABLE pages_done(document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, page INTEGER, words INTEGER, note TEXT, PRIMARY KEY(document_id, page));
  CREATE TABLE concepts(id TEXT PRIMARY KEY, document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, idx INTEGER, name TEXT NOT NULL, statement TEXT NOT NULL, kind TEXT,
    importance INTEGER NOT NULL, page INTEGER, origin TEXT NOT NULL, flag TEXT, flag_note TEXT);
  CREATE INDEX concepts_doc ON concepts(document_id, idx);
  CREATE TABLE concept_units(concept_id TEXT NOT NULL REFERENCES concepts(id) ON DELETE CASCADE, unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE, PRIMARY KEY(concept_id, unit_id));
  CREATE TABLE questions(id TEXT PRIMARY KEY, document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, concept_id TEXT NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
    level INTEGER NOT NULL, prompt TEXT NOT NULL, reference TEXT NOT NULL, points TEXT NOT NULL, hints TEXT NOT NULL, options TEXT, recommended TEXT NOT NULL,
    origin TEXT NOT NULL, parent_id TEXT, status TEXT NOT NULL DEFAULT 'active', edited INTEGER NOT NULL DEFAULT 0, bookmarked INTEGER NOT NULL DEFAULT 0, note TEXT, created_at TEXT NOT NULL);
  CREATE INDEX questions_concept ON questions(concept_id, level);
  CREATE TABLE attempts(id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    concept_id TEXT NOT NULL, document_id TEXT NOT NULL, level INTEGER NOT NULL, mode TEXT NOT NULL, answer TEXT NOT NULL, felt INTEGER, hints INTEGER NOT NULL DEFAULT 0, revealed INTEGER NOT NULL DEFAULT 0,
    score INTEGER, category TEXT NOT NULL, certainty TEXT NOT NULL, marker TEXT NOT NULL, result TEXT NOT NULL, disputed INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL);
  CREATE INDEX attempts_concept ON attempts(concept_id, at);
  CREATE TABLE schedule(concept_id TEXT PRIMARY KEY REFERENCES concepts(id) ON DELETE CASCADE, card TEXT NOT NULL, due TEXT NOT NULL);
  CREATE TABLE misconceptions(id TEXT PRIMARY KEY, concept_id TEXT NOT NULL REFERENCES concepts(id) ON DELETE CASCADE, belief TEXT NOT NULL, times INTEGER NOT NULL DEFAULT 1, resolved INTEGER NOT NULL DEFAULT 0, last_at TEXT NOT NULL);
  CREATE TABLE skips(profile_id TEXT NOT NULL, question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE, at TEXT NOT NULL, PRIMARY KEY(profile_id, question_id));
  CREATE TABLE jobs(id TEXT PRIMARY KEY, document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, type TEXT NOT NULL, payload TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'queued',
    done INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0, message TEXT, tries INTEGER NOT NULL DEFAULT 0, retry_at INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, seq INTEGER);
  `,
  // 2: every book lives in its own visible folder; the hash recognises a file that was added before
  `ALTER TABLE documents ADD COLUMN folder TEXT; ALTER TABLE documents ADD COLUMN hash TEXT;`,
  // 3: books may be kept in a place the learner chose (empty means the usual one); focus sessions
  `ALTER TABLE documents ADD COLUMN root TEXT;
  CREATE TABLE focus(id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, document_id TEXT REFERENCES documents(id) ON DELETE SET NULL, planned INTEGER NOT NULL, started_at TEXT NOT NULL, ended_at TEXT,
    active INTEGER NOT NULL DEFAULT 0, paused INTEGER NOT NULL DEFAULT 0, pauses INTEGER NOT NULL DEFAULT 0, answered INTEGER NOT NULL DEFAULT 0, skipped INTEGER NOT NULL DEFAULT 0, concentration INTEGER, reflection TEXT NOT NULL DEFAULT '{}', distractions TEXT NOT NULL DEFAULT '[]');`,
  // 4: focus training
  `ALTER TABLE focus ADD COLUMN goal TEXT; ALTER TABLE focus ADD COLUMN goal_met INTEGER; ALTER TABLE focus ADD COLUMN urges INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE drills(id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, kind TEXT NOT NULL, score INTEGER NOT NULL, detail TEXT NOT NULL, at TEXT NOT NULL);`,
  // 5: brain training: memory pictures, routes, habits, wishes, notes. `data` is JSON whose shape depends on `kind`; card and due belong to spaced review
  `CREATE TABLE brain(id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, kind TEXT NOT NULL, data TEXT NOT NULL, card TEXT, due TEXT, at TEXT NOT NULL);
  CREATE INDEX brain_profile ON brain(profile_id, kind);`,
  // 6: to-do list. ringing: 0 waiting, 1 showing now, 2 seen; told: whether Windows has shown it; next_id: the copy made when a repeating task was finished;
  // kind: epic > story > task (subtasks live in steps); state and rank: column and place on the board
  `CREATE TABLE task_lists(id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, name TEXT NOT NULL, at TEXT NOT NULL);
  CREATE TABLE tasks(id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, list_id TEXT REFERENCES task_lists(id) ON DELETE SET NULL, title TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', important INTEGER NOT NULL DEFAULT 0, my_day TEXT, due TEXT, anchor INTEGER,
    remind_at TEXT, remind_on TEXT, ringing INTEGER NOT NULL DEFAULT 0, told INTEGER NOT NULL DEFAULT 0, repeat TEXT, steps TEXT NOT NULL DEFAULT '[]', done_at TEXT, next_id TEXT, at TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'task', parent_id TEXT REFERENCES tasks(id) ON DELETE SET NULL, state TEXT NOT NULL DEFAULT 'todo', rank REAL NOT NULL DEFAULT 0);
  CREATE INDEX tasks_parent ON tasks(parent_id); CREATE INDEX tasks_open ON tasks(profile_id, done_at); CREATE INDEX tasks_ring ON tasks(ringing, remind_at);`,
  // 7: habits with their own history, life changes, and stored daily totals. Habits kept in the brain table before are moved here
  `CREATE TABLE habits(id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, kind TEXT NOT NULL, name TEXT NOT NULL, who TEXT NOT NULL DEFAULT '', cue TEXT NOT NULL DEFAULT '', place TEXT NOT NULL DEFAULT '', tiny TEXT NOT NULL DEFAULT '', pair TEXT NOT NULL DEFAULT '', ease TEXT NOT NULL DEFAULT '', reward TEXT NOT NULL DEFAULT '',
    days TEXT NOT NULL DEFAULT '1111111', remind TEXT, told TEXT, seen TEXT, start TEXT NOT NULL, ended TEXT, at TEXT NOT NULL);
  CREATE TABLE habit_log(habit_id TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE, day TEXT NOT NULL, PRIMARY KEY(habit_id, day));
  CREATE TABLE habit_edits(id TEXT PRIMARY KEY, habit_id TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE, field TEXT NOT NULL, old TEXT NOT NULL, new TEXT NOT NULL, at TEXT NOT NULL);
  CREATE TABLE changes(id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, day TEXT NOT NULL, area TEXT NOT NULL, title TEXT NOT NULL, before TEXT NOT NULL DEFAULT '', after TEXT NOT NULL DEFAULT '', at TEXT NOT NULL);
  CREATE TABLE days(profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, day TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(profile_id, day));
  INSERT INTO habits(id, profile_id, kind, name, who, cue, place, tiny, start, at) SELECT id, profile_id, 'build', json_extract(data,'$.tiny'), coalesce(json_extract(data,'$.who'),''), 'After I ' || coalesce(json_extract(data,'$.after'),''), coalesce(json_extract(data,'$.place'),''), json_extract(data,'$.tiny'), min(substr(at,1,10), coalesce((SELECT min(value) FROM json_each(data,'$.done')), substr(at,1,10))), at FROM brain WHERE kind='habit';
  INSERT OR IGNORE INTO habit_log SELECT b.id, j.value FROM brain b, json_each(b.data,'$.done') j WHERE b.kind='habit';
  DELETE FROM brain WHERE kind='habit';`,
  // 8: which saved versions of the shared file this copy already includes (see sync.ts)
  `CREATE TABLE IF NOT EXISTS seen(id TEXT PRIMARY KEY, at INTEGER NOT NULL);`,
  // 9: AI keys on more devices: locked for the shared file, and this device's own copy of the code (see key-share.ts)
  `CREATE TABLE IF NOT EXISTS key_box(id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, blob TEXT NOT NULL, at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS key_here(profile_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE, code TEXT NOT NULL, known TEXT NOT NULL DEFAULT '{}');`,
  // 10: the Admin Control Centre (see admin.ts), and scenarios with their questions (see cases.ts)
  `CREATE TABLE IF NOT EXISTS admins(id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, pass_hash TEXT NOT NULL, code_hash TEXT NOT NULL, at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS policy(key TEXT PRIMARY KEY, value TEXT NOT NULL, at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS policy_person(profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, key TEXT NOT NULL, value TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY(profile_id, key));
  CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY, at TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL DEFAULT '', who TEXT, key TEXT, before TEXT, after TEXT, reason TEXT NOT NULL DEFAULT '', undone INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS cases(id TEXT PRIMARY KEY, document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, style TEXT NOT NULL, title TEXT NOT NULL, role TEXT NOT NULL DEFAULT '', situation TEXT NOT NULL, facts TEXT NOT NULL DEFAULT '[]', by TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS case_questions(case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE, question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE, idx INTEGER NOT NULL, PRIMARY KEY(case_id, question_id));
  CREATE INDEX IF NOT EXISTS cases_doc ON cases(document_id);`,
  // 11: mock exams: the objectives a person pasted, the ideas that belong to them, and every exam taken (see exams.ts)
  `CREATE TABLE IF NOT EXISTS exams(id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, name TEXT NOT NULL, day TEXT, minutes INTEGER NOT NULL DEFAULT 60, questions INTEGER NOT NULL DEFAULT 30, matched INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS exam_books(exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE, document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, PRIMARY KEY(exam_id, document_id));
  CREATE TABLE IF NOT EXISTS objectives(id TEXT PRIMARY KEY, exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE, idx INTEGER NOT NULL, section TEXT NOT NULL DEFAULT '', weight REAL, text TEXT NOT NULL, details TEXT NOT NULL DEFAULT '[]', fixed INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS objective_ideas(objective_id TEXT NOT NULL REFERENCES objectives(id) ON DELETE CASCADE, concept_id TEXT NOT NULL REFERENCES concepts(id) ON DELETE CASCADE, by TEXT NOT NULL, PRIMARY KEY(objective_id, concept_id));
  CREATE TABLE IF NOT EXISTS papers(id TEXT PRIMARY KEY, exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE, minutes INTEGER NOT NULL, used REAL NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'open', started_at TEXT NOT NULL, ended_at TEXT);
  CREATE TABLE IF NOT EXISTS paper_questions(paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE, question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE, idx INTEGER NOT NULL, objective TEXT NOT NULL, section TEXT NOT NULL DEFAULT '', answer TEXT NOT NULL DEFAULT '', choices TEXT, felt INTEGER, flagged INTEGER NOT NULL DEFAULT 0, attempt_id TEXT, PRIMARY KEY(paper_id, question_id));
  CREATE INDEX IF NOT EXISTS objectives_exam ON objectives(exam_id); CREATE INDEX IF NOT EXISTS papers_exam ON papers(exam_id);`,
];

export const SCHEMA = MIGRATIONS.length;
export type Row = Record<string, any>;
export class Db {
  raw: DatabaseSync;
  #depth = 0;
  constructor(file: string) {
    this.raw = new DatabaseSync(file);
    this.raw.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON;');
    const v = (this.one('PRAGMA user_version')!.user_version as number) ?? 0;
    if (v > MIGRATIONS.length) { this.raw.close(); throw new Error('Your learning was last opened with a newer version of this app. Please update this one. Nothing was changed.'); }
    for (let i = v; i < MIGRATIONS.length; i++) this.tx(() => { this.raw.exec(MIGRATIONS[i]); this.raw.exec(`PRAGMA user_version=${i + 1}`); });
  }
  one(sql: string, ...p: SQLInputValue[]): Row | undefined { return this.raw.prepare(sql).get(...p) as Row | undefined; }
  all(sql: string, ...p: SQLInputValue[]): Row[] { return this.raw.prepare(sql).all(...p) as Row[]; }
  run(sql: string, ...p: SQLInputValue[]) { return this.raw.prepare(sql).run(...p); }
  insert(table: string, row: Record<string, SQLInputValue>) {
    const k = Object.keys(row);
    this.run(`INSERT INTO ${table}(${k.join(',')}) VALUES(${k.map(() => '?').join(',')})`, ...Object.values(row));
  }
  tx<T>(f: () => T): T {
    if (this.#depth++) { try { return f(); } finally { this.#depth--; } }
    this.raw.exec('BEGIN');
    try { const r = f(); this.raw.exec('COMMIT'); return r; } catch (e) { this.raw.exec('ROLLBACK'); throw e; } finally { this.#depth--; }
  }
  close() { this.raw.close(); }
}
export const newId = () => randomUUID();
export const now = () => new Date().toISOString();
