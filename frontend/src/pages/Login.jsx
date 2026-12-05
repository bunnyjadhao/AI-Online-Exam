import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api, { errMsg, homeFor, saveSession } from '../services/api.js';

const ROLES = [
  { key: 'student', label: 'Student' },
  { key: 'examiner', label: 'Examiner' },
  { key: 'admin', label: 'Admin' },
];

export default function Login() {
  const nav = useNavigate();
  const [role, setRole] = useState('student');
  const [f, setF] = useState({ email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const { data } = await api.post('/auth/login', f);
      // The tab is a convenience only: the server-assigned role decides access.
      if (data.user.role !== role) {
        setErr(`This is a ${data.user.role} account. Select the "${data.user.role}" tab to sign in.`);
        return;
      }
      saveSession(data.token, data.user);
      nav(homeFor(data.user.role));
    } catch (e2) { setErr(errMsg(e2)); } finally { setBusy(false); }
  };

  return (
    <div className="auth-wrap">
      <form className="card auth-card" onSubmit={submit}>
        <h1>Sign in</h1>
        <p className="muted">AI-Based Online Examination System</p>
        <div className="role-tabs" role="tablist" aria-label="Sign in as">
          {ROLES.map((r) => (
            <button key={r.key} type="button" role="tab" aria-selected={role === r.key}
              className={`role-tab ${role === r.key ? 'on' : ''}`} onClick={() => { setRole(r.key); setErr(''); }}>
              {r.label}
            </button>
          ))}
        </div>
        {err && <div className="alert error">{err}</div>}
        <label>Email<input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        <label>Password<input type="password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
        <button className="btn" disabled={busy}>{busy ? 'Signing in…' : `Sign in as ${ROLES.find((r) => r.key === role).label}`}</button>
        {role === 'student'
          ? <p className="muted center">New student? <Link to="/register">Create an account</Link></p>
          : <p className="muted center small">{role === 'admin' ? 'Admin' : 'Examiner'} accounts are created by an administrator.</p>}
      </form>
    </div>
  );
}
