import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar.jsx';
import api, { errMsg, fmt } from '../services/api.js';

const LABEL = {
  no_face: 'No face visible', multiple_faces: 'More than one face', looking_away: 'Head turned away (approx.)', camera_lost: 'Camera unavailable',
  audio_activity: 'Sustained audio activity', tab_hidden: 'Tab/window hidden', fullscreen_exit: 'Left full screen', technical_issue: 'Student-reported technical issue',
};

function Details({ exam }) {
  const [res, setRes] = useState(null);
  const [events, setEvents] = useState([]);
  const [form, setForm] = useState({});
  const [msg, setMsg] = useState('');

  const load = async () => {
    try {
      const [r, e] = await Promise.all([api.get(`/exams/${exam._id}/results`), api.get(`/proctor/exam/${exam._id}`)]);
      setRes(r.data); setEvents(e.data.items);
    } catch (er) { setMsg(errMsg(er)); }
  };
  useEffect(() => { load(); }, [exam._id]); // eslint-disable-line react-hooks/exhaustive-deps

  const review = async (id) => {
    const f = form[id] || {};
    try { await api.put(`/proctor/events/${id}/review`, { decision: f.decision || 'no_concern', rationale: f.rationale || '' }); setMsg(''); load(); }
    catch (e) { setMsg(errMsg(e)); }
  };
  const release = async () => {
    try { await api.post(`/exams/${exam._id}/release-results`, { released: !res.exam.resultsReleased }); load(); } catch (e) { setMsg(errMsg(e)); }
  };

  if (!res) return <p className="muted">{msg || 'Loading…'}</p>;
  return (
    <div className="details">
      {msg && <div className="alert error">{msg}</div>}
      <div className="row between">
        <h4>Results ({res.items.length})</h4>
        <button className="btn small" onClick={release}>{res.exam.resultsReleased ? 'Hide results from students' : 'Release results to students'}</button>
      </div>
      {res.items.length === 0 ? <p className="muted">No attempts yet.</p> : (
        <div className="table-wrap"><table><thead><tr><th>Student</th><th>Status</th><th>Score</th><th>%</th><th>Result</th><th>Flags (pending)</th><th>Appeal</th></tr></thead><tbody>
          {res.items.map((a) => (
            <tr key={a._id}>
              <td>{a.student?.name}<br /><span className="muted small">{a.student?.email}</span></td>
              <td>{a.status}</td><td>{a.status === 'in_progress' ? '-' : `${a.score}/${a.totalMarks}`}</td><td>{a.status === 'in_progress' ? '-' : a.percentage}</td>
              <td>{a.status === 'in_progress' ? '-' : a.passed ? 'Pass' : 'Fail'}</td><td>{a.events} ({a.pendingEvents})</td><td className="small">{a.appeal?.message || ''}</td>
            </tr>
          ))}
        </tbody></table></div>
      )}

      <h4>Events flagged for review ({events.length})</h4>
      <p className="muted small">These are automated signals, not proof of misconduct. They do not affect marks. Record a reasoned decision for each.</p>
      {events.length === 0 ? <p className="muted">No events.</p> : (
        <div className="table-wrap"><table><thead><tr><th>Time</th><th>Student</th><th>Event</th><th>Severity</th><th>Conf.</th><th>Dur.</th><th>Review</th></tr></thead><tbody>
          {events.map((ev) => (
            <tr key={ev._id}>
              <td>{fmt(ev.at)}</td><td>{ev.student?.name}</td>
              <td>{LABEL[ev.type] || ev.type}{ev.meta?.note ? <div className="small muted">“{ev.meta.note}”</div> : null}</td>
              <td><span className={`sev ${ev.severity}`}>{ev.severity}</span></td>
              <td>{ev.confidence != null ? ev.confidence : '-'}</td><td>{ev.durationMs ? `${Math.round(ev.durationMs / 1000)}s` : '-'}</td>
              <td>
                {ev.review.status !== 'pending' ? (
                  <div className="small"><b>{ev.review.status.replace('_', ' ')}</b><br />{ev.review.rationale}</div>
                ) : (
                  <div className="review-form">
                    <select value={form[ev._id]?.decision || 'no_concern'} onChange={(e) => setForm({ ...form, [ev._id]: { ...form[ev._id], decision: e.target.value } })}>
                      <option value="no_concern">No concern</option><option value="concern_noted">Concern noted</option><option value="needs_followup">Needs follow-up</option>
                    </select>
                    <input placeholder="Rationale (required)" value={form[ev._id]?.rationale || ''} onChange={(e) => setForm({ ...form, [ev._id]: { ...form[ev._id], rationale: e.target.value } })} />
                    <button className="btn small" onClick={() => review(ev._id)}>Save</button>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody></table></div>
      )}
    </div>
  );
}

export default function ExaminerDashboard() {
  const [exams, setExams] = useState(null);
  const [open, setOpen] = useState(null);
  const [err, setErr] = useState('');

  const load = () => api.get('/exams').then((r) => setExams(r.data.items)).catch((e) => setErr(errMsg(e)));
  useEffect(() => { load(); }, []);

  const toggle = async (ex) => {
    setErr('');
    try { await api.put(`/exams/${ex._id}/publish`, { published: !ex.published }); load(); } catch (e) { setErr(errMsg(e)); }
  };
  const del = async (ex) => {
    if (!window.confirm(`Delete "${ex.title}"?`)) return;
    try { await api.delete(`/exams/${ex._id}`); load(); } catch (e) { setErr(errMsg(e)); }
  };

  return (
    <>
      <Navbar />
      <main className="container">
        <div className="row between"><h1>My exams</h1><Link className="btn" to="/examiner/create">+ Create exam</Link></div>
        {err && <div className="alert error">{err}</div>}
        {!exams ? <p className="muted">Loading…</p> : exams.length === 0 ? <div className="card empty">You have not created any exams yet.</div> : (
          <div className="card table-wrap"><table><thead><tr><th>Title</th><th>Window</th><th>Questions</th><th>Status</th><th></th></tr></thead><tbody>
            {exams.map((ex) => (
              <Fragment key={ex._id}>
                <tr>
                  <td><b>{ex.title}</b></td><td className="small">{fmt(ex.startAt)}<br />{fmt(ex.endAt)}</td><td>{ex.questionCount} ({ex.totalMarks} marks)</td>
                  <td><span className={`badge ${ex.published ? 'active' : ''}`}>{ex.published ? 'published' : 'draft'}</span></td>
                  <td className="row">
                    <button className="btn small ghost" onClick={() => toggle(ex)}>{ex.published ? 'Unpublish' : 'Publish'}</button>
                    <button className="btn small ghost" onClick={() => setOpen(open === ex._id ? null : ex._id)}>{open === ex._id ? 'Hide' : 'Results & reviews'}</button>
                    <button className="btn small ghost" onClick={() => del(ex)}>Delete</button>
                  </td>
                </tr>
                {open === ex._id && <tr><td colSpan={5}><Details exam={ex} /></td></tr>}
              </Fragment>
            ))}
          </tbody></table></div>
        )}
      </main>
    </>
  );
}
