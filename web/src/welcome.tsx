// The first two minutes. Two short questions, then straight to something useful. No AI key is needed for any of it.
import { useState } from 'react';
import { Act, api, can, go } from './lib.tsx';
import { NewExam } from './exams.tsx';
import { PURPOSES } from '../../shared/features.ts';
import { SAMPLE_LESSON } from '../../shared/sample.ts';

export function Purposes({ value, set }: { value: string[]; set: (v: string[]) => void }) {
  return <fieldset className="choices"><legend className="sr">What are you here for? You can choose several.</legend>{PURPOSES.map((x) => <label key={x.id}><input type="checkbox" checked={value.includes(x.id)} onChange={(e) => set(e.target.checked ? [...value, x.id] : value.filter((y) => y !== x.id))} /><span><span className="name">{x.name}</span><br /><span className="faint">{x.about}</span></span></label>)}</fieldset>;
}
export function Welcome({ name, ask, books, done }: { name: string; ask: boolean; books: boolean; done: () => Promise<unknown> }) {
  const [mine, setMine] = useState<string[]>([]), [step, setStep] = useState(ask ? 1 : 2), study = ask ? mine.some((x) => x !== 'mind') || !mine.length : books;
  const [exam, setExam] = useState(false), asks = mine.includes('certificate') && can('exams'), to = (n: number) => { setStep(n); window.scrollTo(0, 0); };
  const end = async (to: string, all = false) => { await api('/settings', { purposes: all ? [] : mine }, 'PUT'); await done(); go(to); };
  return <div className="stack" style={{ maxWidth: '44rem', margin: '3vh auto' }}><header style={{ textAlign: 'center' }} className="stack"><div className="mark" style={{ margin: '0 auto' }}>स</div><h1>{step === 1 ? `Welcome, ${name}` : step === 4 ? 'Which exam do you want to pass?' : step === 2 ? (exam ? 'Saved. How do you want to begin?' : 'How do you want to begin?') : SAMPLE_LESSON.title}</h1>{step === 3 && <p className="soft" style={{ margin: '0 auto' }}>Two minutes to read. The questions come after it.</p>}{step === 4 && <p className="soft" style={{ margin: '0 auto' }}>With the official objectives, the app can show you what you already know, what is weak, and what your book does not explain.</p>}</header>
    {step === 1 ? <section className="card violet stack"><h2>What are you here for?</h2><p className="soft">Choose one or more. You then see only what helps with that. You can change it at any time in Settings, and nothing is ever deleted.</p><Purposes value={mine} set={setMine} />
      <div className="row"><button className="btn main" disabled={!mine.length} onClick={() => to(asks && !exam ? 4 : 2)}>Next</button><Act run={() => end('home', true)}>Skip, show me everything</Act></div></section>
      : step === 4 ? <NewExam books={[]} title="Your exam" cancel={() => to(2)} leave="Do this later" done={() => { setExam(true); to(2); }} />
      : step === 3 ? <><section className="card gold stack" style={{ fontSize: '1.05rem', lineHeight: 1.7 }}>{SAMPLE_LESSON.ideas.map((i) => <div key={i.name}><h3>{i.name}</h3><p>{i.text}</p></div>)}</section><div className="row"><Act className="main" run={async () => { const x = await api('/documents/sample', {}); await end(x.id ? `study/${x.id}/new` : 'library'); }}>I have read it. Ask me</Act><button className="btn" onClick={() => setStep(2)}>Back</button></div></>
      : <>{study && <section className="card gold stack"><h2>Try it now, in five minutes</h2><p>A short text about how to remember what you learn, with questions. You see at once how the app works, and the text itself is useful for everything you study later.</p><div><button className={`btn ${exam ? '' : 'main'}`} onClick={() => { setStep(3); window.scrollTo(0, 0); }}>Start with the short text</button></div></section>}
        {study && <section className="card blue stack"><h2>{exam ? 'Add what you learn from' : 'Use my own material'}</h2><p>{exam ? 'Then the app finds which objective of your exam each part explains. ' : ''}A book, a guide or your notes: PDF, Word, EPUB, or text that you paste.</p><div><Act className={exam ? 'main' : ''} run={() => end('library')}>Add my material</Act></div></section>}
        {(!study || mine.includes('mind')) && <section className="card teal stack"><h2>{study ? 'Or take three calm minutes' : 'Take three calm minutes'}</h2><p>Check in with yourself, come back to the breath, and begin with a quiet mind.</p><div><Act className={study ? '' : 'main'} run={() => end('brain')}>Go to Brain</Act></div></section>}
        <div className="row">{ask && <button className="btn" onClick={() => setStep(1)}>Back</button>}<Act run={() => end('home')}>Just look around</Act></div></>}</div>;
}
export function PurposeCard({ value, save }: { value: string[]; save: (v: string[]) => Promise<unknown> }) {
  const [v, set] = useState(value), same = [...v].sort().join() === [...value].sort().join();
  return <section className="card violet stack"><h2>What you are here for</h2><p className="soft">{value.length ? 'You see only what helps with this.' : 'Nothing is chosen, so you see every part of the app.'} Parts you leave out are hidden. Nothing is deleted, and reminders of hidden parts stay quiet.</p><Purposes value={v} set={set} /><div className="row"><Act className="small" disabled={same} run={() => save(v)}>Save</Act>{value.length > 0 && <Act className="small" run={() => { set([]); return save([]); }}>Show me everything</Act>}</div></section>;
}
