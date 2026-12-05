import { Navigate } from 'react-router-dom';
import { getUser, homeFor } from '../services/api.js';

export default function ProtectedRoute({ roles, children }) {
  const user = getUser();
  if (!user || !localStorage.getItem('token')) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return children;
}
