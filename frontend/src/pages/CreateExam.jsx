import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar.jsx';
import api, { errMsg } from '../services/api.js';

const blankQ = () => ({ text: '', type: 'single', options: ['', '', '', ''], correct: [], marks: 1, negativeMarks: 0 });
const localInput = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export default function CreateExam() {
  const nav = useNavigate();
  const [f, setF] = useState({
    title: '', description: '', instructions: '', durationMinutes: 30,
    startAt: localInput(new Date()), endAt: localInput(new Date(Date.now() + 7 * 86400000)),
    passMarks: 0, negativeMarking: false, attemptsAllowed: 1, proctoring: true, requireMic: false, showAnswerReview: false, resultsReleased: false,
  });
  const [qs, setQs] = useState([blankQ()]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const setQ = (i, patch) => setQs(qs.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const setOpt = (i, k, v) => setQ(i, { options: qs[i].options.map((o, j) => (j === k ? v : o)) });
  const toggleCorrect = (i, k) => {
    const q = qs[i];
    if (q.type === 'single') return setQ(i, { correct: [k] });
    setQ(i, { correct: q.correct.includes(k) ? q.correct.filter((x) => x !== k) : [...q.correct, k] });
  };
  const removeOpt = (i, k) => {
    const q = qs[i];
    if (q.options.length <= 2) return;
    setQ(i, { options: q.options.filter((_, j) => j !== k), correct: q.correct.filter((c) => c !== k).map((c) => (c > k ? c - 1 : c)) });
  };
  const changeType = (i, type) => setQ(i, { type, correct: type === 'single' ? qs[i].correct.slice(0, 1) : qs[i].correct });
  const total = qs.reduce((s, q) => s + Number(q.marks || 0), 0);

  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      await api.post('/exams', {
        ...f, durationMinutes: Number(f.durationMinutes), passMarks: Number(f.passMarks), attemptsAllowed: Number(f.attemptsAllowed),
        startAt: new Date(f.startAt).toISOString(), endAt: new Date(f.endAt).toISOString(),
        questions: qs.map((q) => ({ ...q, marks: Number(q.marks), negativeMarks: Number(q.negativeMarks) })),
      });
      nav('/examiner');
    } catch (e2) { setErr(errMsg(e2)); } finally { setBusy(false); }
  };

  const chk = (k, label) => <label className="check"><input type="checkbox" checked={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} /> {label}</label>;

  return (
    <>
      <Navbar />
      <main className="container narrow">
        <h1>Create exam</h1>
        {err && <div className="alert error">{err}</div>}
        <form onSubmit={submit}>
          <div className="card">
            <label>Title<input required minLength={3} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
            <label>Description<textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
            <label>Instructions shown to students<textarea rows={3} value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} /></label>
            <div className="grid2">
              <label>Duration (minutes)<input type="number" min={1} max={600} required value={f.durationMinutes} onChange={(e) => setF({ ...f, durationMinutes: e.target.value })} /></label>
              <label>Attempts allowed<input type="number" min={1} max={10} value={f.attemptsAllowed} onChange={(e) => setF({ ...f, attemptsAllowed: e.target.value })} /></label>
              <label>Opens<input type="datetime-local" required value={f.startAt} onChange={(e) => setF({ ...f, startAt: e.target.value })} /></label>
              <label>Closes<input type="datetime-local" required value={f.endAt} onChange={(e) => setF({ ...f, endAt: e.target.value })} /></label>
              <label>Pass marks (total {total})<input type="number" min={0} step="0.25" value={f.passMarks} onChange={(e) => setF({ ...f, passMarks: e.target.value })} /></label>
            </div>
            {chk('negativeMarking', 'Apply negative marking to wrong answers')}
            {chk('proctoring', 'Enable consent-based camera monitoring (events flagged for human review)')}
            {f.proctoring && chk('requireMic', 'Also monitor microphone noise level (nothing is recorded)')}
            {chk('showAnswerReview', 'Show answer review to students after results are released')}
            {chk('resultsReleased', 'Release results to students immediately after submission')}
          </div>

          {qs.map((q, i) => (
            <div className="card" key={i}>
              <div className="row between"><h3>Question {i + 1}</h3>{qs.length > 1 && <button type="button" className="btn small ghost" onClick={() => setQs(qs.filter((_, j) => j !== i))}>Remove</button>}</div>
              <label>Question text<textarea required rows={2} value={q.text} onChange={(e) => setQ(i, { text: e.target.value })} /></label>
              <div className="grid2">
                <label>Type<select value={q.type} onChange={(e) => changeType(i, e.target.value)}><option value="single">Single correct answer</option><option value="multiple">Multiple correct answers</option></select></label>
                <label>Marks<input type="number" min={0.25} step="0.25" value={q.marks} onChange={(e) => setQ(i, { marks: e.target.value })} /></label>
                <label>Negative marks<input type="number" min={0} step="0.25" value={q.negativeMarks} onChange={(e) => setQ(i, { negativeMarks: e.target.value })} /></label>
              </div>
              <p className="muted small">Tick the correct option{q.type === 'multiple' ? 's' : ''}:</p>
              {q.options.map((o, k) => (
                <div className="row opt-row" key={k}>
                  <input type={q.type === 'single' ? 'radio' : 'checkbox'} name={`c-${i}`} checked={q.correct.includes(k)} onChange={() => toggleCorrect(i, k)} />
                  <input required placeholder={`Option ${k + 1}`} value={o} onChange={(e) => setOpt(i, k, e.target.value)} />
                  <button type="button" className="btn small ghost" onClick={() => removeOpt(i, k)}>✕</button>
                </div>
              ))}
              {q.options.length < 6 && <button type="button" className="btn small ghost" onClick={() => setQ(i, { options: [...q.options, ''] })}>+ Add option</button>}
            </div>
          ))}
          <div className="row">
            <button type="button" className="btn ghost" onClick={() => setQs([...qs, blankQ()])}>+ Add question</button>
            <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Create exam (as draft)'}</button>
          </div>
          <p className="muted">After creating, publish the exam from your dashboard so students can see it.</p>
        </form>
      </main>
    </>
  );
}
