import { useEffect, useRef, useState } from 'react';
import { Act, api, ApiError, say, useData, sure, send } from './lib.tsx';

const RATE = 16000, MAX = 300;
function wav(a: Float32Array) {
  const b = new DataView(new ArrayBuffer(44 + a.length * 2)), t = (o: number, s: string) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  t(0, 'RIFF'); b.setUint32(4, 36 + a.length * 2, true); t(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, RATE, true); b.setUint32(28, RATE * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); t(36, 'data'); b.setUint32(40, a.length * 2, true);
  a.forEach((x, i) => b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true)); return new Blob([b], { type: 'audio/wav' });
}
export const micProblem = (e: any) => ({ NotAllowedError: 'The microphone is blocked for this page. Allow it from the icon beside the web address, or type your answer.', NotFoundError: 'No microphone was found. Connect one, or type your answer.', NotReadableError: 'Another program is using the microphone. Close it and try again, or type your answer.' } as Record<string, string>)[e?.name] ?? 'The microphone could not be started. You can type your answer.';

// Record, stop, turn into words, then the learner checks the words. Nothing is marked until they submit.
export function Speak({ questionId, onText }: { questionId: string; onText: (t: string) => void }) {
  const v = useData('/voice', 2000), [state, set] = useState<'idle' | 'on' | 'busy'>('idle'), [sec, setSec] = useState(0), [err, setErr] = useState(''), rec = useRef<MediaRecorder | null>(null), stream = useRef<MediaStream | null>(null), gone = useRef(false);
  const release = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };
  useEffect(() => { gone.current = false; return () => { gone.current = true; if (rec.current?.state === 'recording') rec.current.stop(); release(); }; }, []);
  useEffect(() => { if (state !== 'on') return; const t = setInterval(() => setSec((s) => { if (s + 1 >= MAX) rec.current?.stop(); return s + 1; }), 1000); return () => clearInterval(t); }, [state]);
  if (!v.data) return null;
  const ready = v.data.choice === 'cloud' ? v.data.cloud : v.data.models.find((m: any) => m.id === v.data.choice)?.state === 'ready';
  if (!ready) return <div className="note"><p><strong>Set up speech once.</strong> Your voice becomes text that you can check before submitting.</p><VoiceSetup v={v} /></div>;
  const start = async () => {
    setErr(''); setSec(0);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw { name: 'NotFoundError' };
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      const parts: Blob[] = [], r = (rec.current = new MediaRecorder(stream.current));
      r.ondataavailable = (e) => parts.push(e.data);
      r.onstop = async () => {
        release(); if (gone.current) return; set('busy');
        try {
          const ctx = new AudioContext({ sampleRate: RATE }), buf = await ctx.decodeAudioData(await new Blob(parts, { type: r.mimeType }).arrayBuffer()); void ctx.close();
          const mono = new Float32Array(buf.length); for (let c = 0; c < buf.numberOfChannels; c++) buf.getChannelData(c).forEach((x, i) => { mono[i] += x / buf.numberOfChannels; });
          const res = await send(`/api/questions/${questionId}/hear`, { method: 'POST', headers: { 'x-suprasuta': '1', 'content-type': 'audio/wav' }, body: wav(mono) }), j = await res.json(); if (!res.ok) throw new ApiError(j.error, res.status);
          if (!gone.current) onText(j.text);
        } catch (e) { setErr(e instanceof ApiError ? e.message : 'The recording could not be used. Please try again.'); } finally { if (!gone.current) set('idle'); }
      };
      r.start(); set('on');
    } catch (e) { release(); setErr(micProblem(e)); set('idle'); }
  };
  return <div className="note" aria-live="polite"><div className="row">{state === 'on' ? <><button type="button" className="btn main" onClick={() => rec.current?.stop()}>Stop recording</button><span className="row"><span className="dot" aria-hidden="true" />{Math.floor(sec / 60)}:{String(sec % 60).padStart(2, '0')}</span></> : state === 'busy' ? <span className="row"><span className="spin" /> Turning your voice into words…</span> : <button type="button" className="btn main" onClick={start}>Start recording</button>}<span className="faint">{v.data.choice === 'cloud' ? 'Your voice is sent to Groq.' : 'Your voice stays on this device.'} The recording is not kept.</span></div>{err && <p role="alert" style={{ color: 'var(--bad)', marginTop: '.5rem' }}>{err}</p>}</div>;
}
export function VoiceSetup({ v }: { v: { data: any; load: () => Promise<void> } }) {
  const d = v.data, pick = async (choice: string) => { try { await api('/settings', { voice: choice }, 'PUT'); await v.load(); } catch (e) { say(e); } };
  return <fieldset className="choices"><legend className="sr">Speech recognition</legend>{d.models.map((m: any) => <div key={m.id} className="opt"><label><input type="radio" name="voice" checked={d.choice === m.id} onChange={() => pick(m.id)} /><span><span className="name">{m.label}, on this device</span><br /><span className="faint">{m.about} {m.state === 'ready' ? 'Ready.' : `A one-time ${m.mb} MB download from Hugging Face.`}</span></span></label>{m.state === 'ready' ? <Act className="small" run={async () => { if (await sure('Remove this speech model from the computer?')) { await api(`/voice/models/${m.id}`, undefined, 'DELETE'); await v.load(); } }}>Remove</Act> : m.state === 'downloading' ? <span className="soft" role="status">Downloading {m.percent}%</span> : <Act className="small main" run={async () => { await api('/settings', { voice: m.id }, 'PUT'); await api(`/voice/models/${m.id}`, {}); await v.load(); }}>Download</Act>}{m.error && <p role="alert" style={{ color: 'var(--bad)' }}>{m.error}</p>}</div>)}
    <div className="opt"><label><input type="radio" name="voice" checked={d.choice === 'cloud'} disabled={!d.cloud} onChange={() => pick('cloud')} /><span><span className="name">Groq, over the internet</span><br /><span className="faint">{d.cloud ? 'Nothing to download. Your voice is sent to Groq, and only for documents where you allowed cloud AI.' : 'Needs a Groq key, which you can add under AI.'}</span></span></label></div></fieldset>;
}
