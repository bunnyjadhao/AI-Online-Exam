import { Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import { getUser, homeFor } from './services/api.js';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';
import ExaminerDashboard from './pages/ExaminerDashboard.jsx';
import CreateExam from './pages/CreateExam.jsx';
import StudentDashboard from './pages/StudentDashboard.jsx';
import TakeExam from './pages/TakeExam.jsx';
import Result from './pages/Result.jsx';

export default function App() {
  const user = getUser();
  return (
    <Routes>
      <Route path="/" element={<Navigate to={user ? homeFor(user.role) : '/login'} replace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/admin" element={<ProtectedRoute roles={['admin']}><AdminDashboard /></ProtectedRoute>} />
      <Route path="/examiner" element={<ProtectedRoute roles={['examiner', 'admin']}><ExaminerDashboard /></ProtectedRoute>} />
      <Route path="/examiner/create" element={<ProtectedRoute roles={['examiner', 'admin']}><CreateExam /></ProtectedRoute>} />
      <Route path="/student" element={<ProtectedRoute roles={['student']}><StudentDashboard /></ProtectedRoute>} />
      <Route path="/take/:examId" element={<ProtectedRoute roles={['student']}><TakeExam /></ProtectedRoute>} />
      <Route path="/result/:attemptId" element={<ProtectedRoute roles={['student']}><Result /></ProtectedRoute>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
