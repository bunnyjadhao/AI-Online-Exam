import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Navbar from '../components/Navbar.jsx';
import api, { errMsg } from '../services/api.js';

export default function Result() {
  const { attemptId } = useParams();
  const [res, setRes] = useState(null);
  const [msg, setMsg] = useState('');
  const [appeal, setAppeal] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    api.get(`/attempts/${attemptId}/result`).then((r) => setRes(r.data.result)).catch((e) => setMsg(errMsg(e)));
  }, [attemptId]);

  const sendAppeal = async () => {
    try { await api.post(`/proctor/attempts/${attemptId}/appeal`, { message: appeal }); setNote('Your message was sent to the examiner for human review.'); setAppeal(''); }
    catch (e) { setNote(errMsg(e)); }
  };

  return (
    <>
      <Navbar />
      <main className="container narrow">
        <Link to="/student">← Back to dashboard</Link>
        {msg && <div className="alert info">{msg}</div>}
        {res && (
          <div className="card">
            <h1>{res.title}</h1>
            <div className="score-row">
              <div className="score"><b>{res.score}</b><span>/ {res.totalMarks}</span></div>
              <div className="score"><b>{res.percentage}%</b></div>
              <span className={`badge ${res.passed ? 'done' : 'upcoming'}`}>{res.passed ? 'Passed' : 'Not passed'}</span>
            </div>
            <p className="muted">Your score is based only on your answers. Proctoring flags are reviewed by a person and never change marks automatically.</p>
            {res.review && (
              <>
                <h2>Answer review</h2>
                {res.review.map((q, i) => (
                  <div key={i} className="review-q">
                    <b>{i + 1}. {q.text}</b>
                    <ul>{q.options.map((o, j) => (
                      <li key={j} className={`${q.correct.includes(j) ? 'right' : ''} ${q.selected.includes(j) && !q.correct.includes(j) ? 'wrong' : ''}`}>
                        {o}{q.selected.includes(j) ? ' (your answer)' : ''}{q.correct.includes(j) ? ' ✓' : ''}
                      </li>
                    ))}</ul>
                  </div>
                ))}
              </>
            )}
          </div>
        )}
        <div className="card">
          <h3>Concern about monitoring or a flagged event?</h3>
          <p className="muted">You can add context (for example a technical problem, shared household noise, or an accessibility need). The examiner reviews it.</p>
          <textarea rows={3} maxLength={2000} value={appeal} onChange={(e) => setAppeal(e.target.value)} placeholder="Write your message (min 10 characters)" />
          <button className="btn" onClick={sendAppeal} disabled={appeal.trim().length < 10}>Send to examiner</button>
          {note && <div className="alert info">{note}</div>}
        </div>
      </main>
    </>
  );
}
