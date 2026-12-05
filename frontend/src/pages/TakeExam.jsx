import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api, { errMsg, fmt } from '../services/api.js';
import Navbar from '../components/Navbar.jsx';
import WebcamMonitor from '../components/WebcamMonitor.jsx';
import VoiceMonitor from '../components/VoiceMonitor.jsx';

// Minimum gap between two events of the same type (limits alert spam)
const COOLDOWN = { no_face: 15000, multiple_faces: 15000, looking_away: 20000, camera_lost: 30000, audio_activity: 30000, fullscreen_exit: 5000, technical_issue: 2000 };
const mmss = (ms) => { const s = Math.ceil(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

export default function TakeExam() {
  const { examId } = useParams();
  const nav = useNavigate();
  const [stage, setStage] = useState('loading'); // loading | intro | exam
  const [info, setInfo] = useState(null);
  const [consent, setConsent] = useState(false);
  const [stream, setStream] = useState(null);
  const [deviceMsg, setDeviceMsg] = useState('');
  const [err, setErr] = useState('');
  const [data, setData] = useState(null);
  const [answers, setAnswers] = useState({});
  const [idx, setIdx] = useState(0);
  const [saveState, setSaveState] = useState('saved');
  const [remaining, setRemaining] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [camStatus, setCamStatus] = useState('off');
  const [micStatus, setMicStatus] = useState('off');
  const [notFs, setNotFs] = useState(false);

  const attemptId = useRef(null);
  const offset = useRef(0);
  const pending = useRef({});
  const flushing = useRef(false);
  const lastSent = useRef({});
  const submitting = useRef(false);
  const streamRef = useRef(null);
  streamRef.current = stream;

  useEffect(() => {
    api.get(`/exams/info/${examId}`).then((r) => { setInfo(r.data.exam); setStage('intro'); }).catch((e) => { setErr(errMsg(e)); setStage('intro'); });
    return () => streamRef.current?.getTracks().forEach((t) => t.stop());
  }, [examId]);

  // ---------- proctoring signals (flagged for human review, never automatic decisions) ----------
  const send = useCallback((type, extra = {}) => {
    if (!attemptId.current) return;
    api.post('/proctor/events', { attemptId: attemptId.current, type, ...extra }).catch(() => {});
  }, []);
  const report = useCallback((type, extra = {}) => {
    const now = Date.now();
    if (now - (lastSent.current[type] || 0) < (COOLDOWN[type] ?? 10000)) return;
    lastSent.current[type] = now;
    send(type, extra);
  }, [send]);

  useEffect(() => {
    if (stage !== 'exam' || !info?.proctoring) return undefined;
    let hiddenAt = null;
    const vis = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt) { send('tab_hidden', { durationMs: Date.now() - hiddenAt, confidence: 1 }); hiddenAt = null; }
    };
    const fs = () => { const out = !document.fullscreenElement; setNotFs(out); if (out) report('fullscreen_exit', { confidence: 1 }); };
    document.addEventListener('visibilitychange', vis);
    document.addEventListener('fullscreenchange', fs);
    return () => { document.removeEventListener('visibilitychange', vis); document.removeEventListener('fullscreenchange', fs); };
  }, [stage, info, send, report]);

  // ---------- device check ----------
  const checkDevices = async () => {
    setDeviceMsg('');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: !!info.requireMic });
      streamRef.current?.getTracks().forEach((t) => t.stop());
      setStream(s);
      setDeviceMsg(`Camera ready${info.requireMic ? ' and microphone ready' : ''}. Connection: ${navigator.onLine ? 'online' : 'OFFLINE'}.`);
    } catch {
      setStream(null);
      setDeviceMsg('Access was blocked. Allow camera' + (info.requireMic ? '/microphone' : '') + ' in your browser, or ask your examiner for a manual-proctored alternative.');
    }
  };

  // ---------- start ----------
  const start = async () => {
    setErr('');
    try {
      if (info.proctoring && (!consent || !stream)) return setErr('Accept the notice and complete the device check first.');
      const r = await api.post(`/attempts/start/${examId}`, { consent: info.proctoring ? true : undefined });
      attemptId.current = r.data.attemptId;
      const a = await api.get(`/attempts/${r.data.attemptId}`);
      if (a.data.attempt.status !== 'in_progress') return nav(`/result/${r.data.attemptId}`);
      offset.current = new Date(a.data.serverTime).getTime() - Date.now();
      const m = {};
      a.data.answers.forEach((x) => { m[x.questionId] = { selected: x.selected, review: x.review }; });
      setAnswers(m); setData(a.data); setStage('exam');
      try { await document.documentElement.requestFullscreen?.(); } catch { /* browser may refuse */ }
    } catch (e) { setErr(errMsg(e)); }
  };

  // ---------- timer (server deadline is authoritative) ----------
  useEffect(() => {
    if (stage !== 'exam') return undefined;
    const t = setInterval(() => {
      const left = new Date(data.attempt.deadlineAt).getTime() - (Date.now() + offset.current);
      setRemaining(Math.max(0, left));
      if (left <= 0) finish();
    }, 500);
    return () => clearInterval(t);
  }, [stage, data]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- autosave with retry ----------
  const flush = useCallback(async () => {
    if (flushing.current || !attemptId.current) return;
    flushing.current = true;
    let failed = false;
    setSaveState('saving');
    try {
      for (const qid of Object.keys(pending.current)) {
        const body = pending.current[qid];
        delete pending.current[qid];
        try { await api.put(`/attempts/${attemptId.current}/answer`, { questionId: qid, ...body }); }
        catch (e) {
          if (e.response?.status === 409) { nav(`/result/${attemptId.current}`); return; }
          pending.current[qid] = { ...body, ...(pending.current[qid] || {}) };
          failed = true; break;
        }
      }
    } finally {
      flushing.current = false;
      setSaveState(failed ? 'error' : 'saved');
      if (!failed && Object.keys(pending.current).length) flush();
    }
  }, [nav]);

  useEffect(() => {
    if (stage !== 'exam') return undefined;
    const t = setInterval(() => { if (Object.keys(pending.current).length) flush(); }, 4000);
    return () => clearInterval(t);
  }, [stage, flush]);

  const update = (qid, patch) => {
    setAnswers((p) => ({ ...p, [qid]: { selected: [], review: false, ...p[qid], ...patch } }));
    pending.current[qid] = { ...(pending.current[qid] || {}), ...patch };
    flush();
  };

  const choose = (q, i) => {
    const cur = answers[q.id]?.selected || [];
    const selected = q.type === 'multiple' ? (cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]) : [i];
    update(q.id, { selected });
  };

  const finish = async () => {
    if (submitting.current) return;
    submitting.current = true;
    try { await flush(); } catch { /* ignore */ }
    try { await api.post(`/attempts/${attemptId.current}/submit`); } catch (e) { setErr(errMsg(e)); }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    nav(`/result/${attemptId.current}`);
  };

  const reportIssue = () => {
    const note = window.prompt('Describe the technical problem (sent to your examiner):');
    if (note && note.trim()) { send('technical_issue', { meta: { note: note.trim().slice(0, 300) } }); setDeviceMsg('Issue reported.'); }
  };

  // ================= render =================
  if (stage === 'loading') return (<><Navbar /><main className="container"><p className="muted">Loading…</p></main></>);

  if (stage === 'intro') {
    return (
      <>
        <Navbar />
        <main className="container narrow">
          {err && <div className="alert error">{err}</div>}
          {info && (
            <div className="card">
              <h1>{info.title}</h1>
              <p className="muted">{info.description}</p>
              <ul className="meta">
                <li>Duration: {info.durationMinutes} minutes · {info.questionCount} questions · {info.totalMarks} marks</li>
                <li>Window: {fmt(info.startAt)} → {fmt(info.endAt)}</li>
                {info.negativeMarking && <li>Negative marking applies to wrong answers.</li>}
              </ul>
              {info.instructions && <><h3>Instructions</h3><p className="pre">{info.instructions}</p></>}
              {info.proctoring && (
                <div className="notice">
                  <h3>Monitoring &amp; privacy notice</h3>
                  <ul>
                    <li><b>What is monitored:</b> your camera (face present, number of faces, approximate head direction){info.requireMic ? ', microphone noise level' : ''}, tab switching and full-screen exit.</li>
                    <li><b>Not stored:</b> no video or audio is recorded or uploaded. Only short event records (type, time, confidence) are saved. No face recognition or voice identification is used.</li>
                    <li><b>Why:</b> to help examiners spot possible problems. Events are only <i>flagged for review</i>. They are not proof of misconduct and never change your marks automatically. A person reviews them and you can add comments or appeal after the exam.</li>
                    <li><b>Limits:</b> browsers cannot fully prevent or detect all behaviour; false flags can happen (lighting, glasses, noise).</li>
                    <li><b>Alternative:</b> if you cannot or prefer not to use a camera, ask your examiner for a manual-proctored or accommodated option before starting.</li>
                  </ul>
                  <label className="check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> I have read this notice and consent to the monitoring described.</label>
                  <div className="row">
                    <button className="btn ghost" onClick={checkDevices}>Check camera{info.requireMic ? ' + microphone' : ''}</button>
                    <span className="muted">{deviceMsg}</span>
                  </div>
                  {stream && <WebcamMonitor stream={stream} onEvent={() => {}} onStatus={() => {}} />}
                </div>
              )}
              <button className="btn" onClick={start} disabled={info.proctoring && (!consent || !stream)}>Start exam</button>
              <p className="muted">The timer is controlled by the server. Your answers are saved automatically.</p>
            </div>
          )}
        </main>
      </>
    );
  }

  const q = data.questions[idx];
  const status = (qq) => (answers[qq.id]?.review ? 'review' : answers[qq.id]?.selected?.length ? 'answered' : 'empty');
  const answeredCount = data.questions.filter((qq) => answers[qq.id]?.selected?.length).length;

  return (
    <div className="exam-shell">
      <header className="exam-bar">
        <strong>{data.exam.title}</strong>
        <div className="row">
          <span className={`save ${saveState}`}>{saveState === 'saved' ? '✓ All answers saved' : saveState === 'saving' ? 'Saving…' : '⚠ Not saved, retrying…'}</span>
          {data.exam.proctoring && <span className="muted small">Camera: {camStatus}{data.exam.requireMic ? ` · Mic: ${micStatus}` : ''}</span>}
          <span className={`timer ${remaining < 60000 ? 'danger' : ''}`}>{mmss(remaining)}</span>
        </div>
      </header>

      {data.exam.proctoring && (
        <div className="monitor-note">
          Monitoring is active. Signals are flagged for human review only and do not affect your marks automatically.
          <button className="link" onClick={reportIssue}>Report a technical issue</button>
          {notFs && <button className="link" onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}>Return to full screen</button>}
        </div>
      )}
      {err && <div className="alert error">{err}</div>}

      <div className="exam-body">
        <section className="card q-card">
          <div className="row between"><span className="muted">Question {idx + 1} of {data.questions.length}</span><span className="badge">{q.marks} mark{q.marks !== 1 ? 's' : ''}{q.negativeMarks ? ` · −${q.negativeMarks}` : ''}</span></div>
          <h2 className="q-text">{q.text}</h2>
          {q.type === 'multiple' && <p className="muted small">Select all that apply.</p>}
          <div className="options">
            {q.options.map((o, i) => {
              const on = answers[q.id]?.selected?.includes(i);
              return (
                <label key={i} className={`option ${on ? 'on' : ''}`}>
                  <input type={q.type === 'multiple' ? 'checkbox' : 'radio'} name={`q-${q.id}`} checked={!!on} onChange={() => choose(q, i)} />
                  <span>{o}</span>
                </label>
              );
            })}
          </div>
          <div className="row between">
            <button className="btn ghost" disabled={idx === 0} onClick={() => setIdx(idx - 1)}>Previous</button>
            <div className="row">
              <button className="btn ghost" onClick={() => update(q.id, { selected: [] })}>Clear</button>
              <button className="btn ghost" onClick={() => update(q.id, { review: !answers[q.id]?.review })}>{answers[q.id]?.review ? 'Unmark review' : 'Mark for review'}</button>
            </div>
            {idx < data.questions.length - 1
              ? <button className="btn" onClick={() => setIdx(idx + 1)}>Next</button>
              : <button className="btn" onClick={() => setConfirmOpen(true)}>Finish</button>}
          </div>
        </section>

        <aside className="card palette">
          {data.exam.proctoring && stream && <WebcamMonitor stream={stream} onEvent={report} onStatus={setCamStatus} />}
          {data.exam.proctoring && data.exam.requireMic && stream && <VoiceMonitor stream={stream} onEvent={report} onStatus={setMicStatus} />}
          <h4>Questions</h4>
          <div className="pal-grid">
            {data.questions.map((qq, i) => (
              <button key={qq.id} className={`pal ${status(qq)} ${i === idx ? 'cur' : ''}`} onClick={() => setIdx(i)}>{i + 1}</button>
            ))}
          </div>
          <p className="legend small"><i className="pal answered" /> answered <i className="pal review" /> review <i className="pal empty" /> unanswered</p>
          <button className="btn full" onClick={() => setConfirmOpen(true)}>Submit exam</button>
        </aside>
      </div>

      {confirmOpen && (
        <div className="modal-back">
          <div className="card modal">
            <h3>Submit exam?</h3>
            <p>You answered {answeredCount} of {data.questions.length} questions. You cannot change answers after submitting.</p>
            <div className="row"><button className="btn ghost" onClick={() => setConfirmOpen(false)}>Keep working</button><button className="btn" onClick={finish}>Yes, submit</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
