import { Link, useNavigate } from 'react-router-dom';
import { clearSession, getUser, homeFor } from '../services/api.js';

export default function Navbar() {
  const user = getUser();
  const nav = useNavigate();
  const logout = () => { clearSession(); nav('/login'); };
  return (
    <header className="navbar">
      <Link to={user ? homeFor(user.role) : '/login'} className="brand">AI Online Exam</Link>
      {user && (
        <div className="nav-right">
          <span className="muted">{user.name} · <span className="badge">{user.role}</span></span>
          <button className="btn small ghost" onClick={logout}>Logout</button>
        </div>
      )}
    </header>
  );
}
