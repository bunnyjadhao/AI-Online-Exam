import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar.jsx';
import api, { errMsg, fmt } from '../services/api.js';

export default function StudentDashboard() {
  const [exams, setExams] = useState(null);
  const [attempts, setAttempts] = useState([]);
  const [err, setErr] = useState('');

  useEffect(() => {
    Promise.all([api.get('/exams/available'), api.get('/attempts/mine')])
      .then(([e, a]) => { setExams(e.data.items); setAttempts(a.data.items); })
      .catch((e) => setErr(errMsg(e)));
  }, []);

  const now = Date.now();
  const stateOf = (ex) => {
    const mine = attempts.filter((a) => a.exam?._id === ex._id);
    if (mine.some((a) => a.status === 'in_progress' && new Date(a.deadlineAt) > now)) return 'resume';
    if (mine.length >= ex.attemptsAllowed) return 'done';
    if (now < new Date(ex.startAt)) return 'upcoming';
    return 'active';
  };
  const done = attempts.filter((a) => a.status !== 'in_progress');

  return (
    <>
      <Navbar />
      <main className="container">
        <h1>My exams</h1>
        {err && <div className="alert error">{err}</div>}
        {!exams ? <p className="muted">Loading…</p> : exams.length === 0 ? <div className="card empty">No exams are available right now.</div> : (
          <div className="grid">
            {exams.map((ex) => {
              const st = stateOf(ex);
              return (
                <div className="card" key={ex._id}>
                  <div className="row between"><h3>{ex.title}</h3><span className={`badge ${st}`}>{st}</span></div>
                  <p className="muted">{ex.description}</p>
                  <ul className="meta">
                    <li>{ex.durationMinutes} min · {ex.questionCount} questions · {ex.totalMarks} marks</li>
                    <li>Opens: {fmt(ex.startAt)}</li><li>Closes: {fmt(ex.endAt)}</li>
                    {ex.proctoring && <li>Camera monitoring with your consent</li>}
                  </ul>
                  {(st === 'active' || st === 'resume') && <Link className="btn" to={`/take/${ex._id}`}>{st === 'resume' ? 'Resume exam' : 'Start exam'}</Link>}
                  {st === 'upcoming' && <button className="btn" disabled>Not open yet</button>}
                </div>
              );
            })}
          </div>
        )}
        <h2>Completed attempts</h2>
        {done.length === 0 ? <p className="muted">Nothing submitted yet.</p> : (
          <div className="card table-wrap"><table><thead><tr><th>Exam</th><th>Submitted</th><th></th></tr></thead><tbody>
            {done.map((a) => (
              <tr key={a._id}><td>{a.exam?.title}</td><td>{fmt(a.submittedAt)}</td><td><Link to={`/result/${a._id}`}>View result</Link></td></tr>
            ))}
          </tbody></table></div>
        )}
      </main>
    </>
  );
}
