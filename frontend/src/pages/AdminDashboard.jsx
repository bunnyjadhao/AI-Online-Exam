import { useEffect, useState } from 'react';
import Navbar from '../components/Navbar.jsx';
import api, { errMsg, fmt } from '../services/api.js';

export default function AdminDashboard() {
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState({ items: [], total: 0 });
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [nu, setNu] = useState({ name: '', email: '', password: '', role: 'examiner' });
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  const loadUsers = () => api.get('/admin/users', { params: { q, role } }).then((r) => setUsers(r.data)).catch((e) => setErr(errMsg(e)));
  useEffect(() => { api.get('/admin/stats').then((r) => setStats(r.data)).catch((e) => setErr(errMsg(e))); }, []);
  useEffect(() => { loadUsers(); }, [role]); // eslint-disable-line react-hooks/exhaustive-deps

  const patch = async (id, body) => {
    setErr(''); setOk('');
    try { await api.patch(`/admin/users/${id}`, body); loadUsers(); } catch (e) { setErr(errMsg(e)); }
  };
  const create = async (e) => {
    e.preventDefault(); setErr(''); setOk('');
    try { await api.post('/admin/users', nu); setOk('User created'); setNu({ name: '', email: '', password: '', role: 'examiner' }); loadUsers(); } catch (e2) { setErr(errMsg(e2)); }
  };
  const resetPw = (u) => {
    const password = window.prompt(`New password for ${u.email} (min 8 characters):`);
    if (password) patch(u.id, { password });
  };

  const remove = async (u) => {
    if (!window.confirm(`Delete ${u.name} (${u.email})? Their exam attempts will also be removed. This cannot be undone.`)) return;
    setErr(''); setOk('');
    try { await api.delete(`/admin/users/${u.id}`); setOk('User deleted'); loadUsers(); } catch (e) { setErr(errMsg(e)); }
  };

  const cards = stats && [['Students', stats.students], ['Examiners', stats.examiners], ['Exams', stats.exams], ['Active attempts', stats.activeAttempts], ['Completed attempts', stats.completedAttempts]];

  return (
    <>
      <Navbar />
      <main className="container">
        <h1>Admin dashboard</h1>
        {err && <div className="alert error">{err}</div>}
        {ok && <div className="alert info">{ok}</div>}
        <div className="stats">{cards ? cards.map(([l, v]) => <div className="card stat" key={l}><b>{v}</b><span>{l}</span></div>) : <p className="muted">Loading…</p>}</div>

        <h2>Create user</h2>
        <form className="card row wrap" onSubmit={create}>
          <input required placeholder="Name" value={nu.name} onChange={(e) => setNu({ ...nu, name: e.target.value })} />
          <input required type="email" placeholder="Email" value={nu.email} onChange={(e) => setNu({ ...nu, email: e.target.value })} />
          <input required type="password" minLength={8} placeholder="Temporary password" value={nu.password} onChange={(e) => setNu({ ...nu, password: e.target.value })} />
          <select value={nu.role} onChange={(e) => setNu({ ...nu, role: e.target.value })}><option value="examiner">Examiner</option><option value="student">Student</option><option value="admin">Admin</option></select>
          <button className="btn">Create</button>
        </form>

        <h2>Users ({users.total})</h2>
        <div className="row wrap">
          <input placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && loadUsers()} />
          <select value={role} onChange={(e) => setRole(e.target.value)}><option value="">All roles</option><option value="student">Student</option><option value="examiner">Examiner</option><option value="admin">Admin</option></select>
          <button className="btn ghost" onClick={loadUsers}>Search</button>
        </div>
        <div className="card table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Joined</th><th>Active</th><th></th></tr></thead><tbody>
          {users.items.map((u) => (
            <tr key={u.id}>
              <td>{u.name}</td><td>{u.email}</td>
              <td><select value={u.role} onChange={(e) => patch(u.id, { role: e.target.value })}><option value="student">student</option><option value="examiner">examiner</option><option value="admin">admin</option></select></td>
              <td className="small">{fmt(u.createdAt)}</td>
              <td><input type="checkbox" checked={u.isActive} onChange={(e) => patch(u.id, { isActive: e.target.checked })} /></td>
              <td><button className="btn small ghost" onClick={() => resetPw(u)}>Reset password</button> <button className="btn small danger" onClick={() => remove(u)}>Delete</button></td>
            </tr>
          ))}
        </tbody></table></div>
      </main>
    </>
  );
}
