const router = require('express').Router();
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Exam = require('../models/Exam');
const Attempt = require('../models/Attempt');
const ProctorEvent = require('../models/ProctorEvent');
const { authenticate, authorize } = require('../middleware/auth');
const { fail, wrap, isId } = require('../middleware/errors');

router.use(authenticate, authorize('admin'));
const ROLES = ['admin', 'examiner', 'student'];
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

router.get('/stats', wrap(async (req, res) => {
  const [students, examiners, exams, active, completed] = await Promise.all([
    User.countDocuments({ role: 'student' }), User.countDocuments({ role: 'examiner' }), Exam.countDocuments(),
    Attempt.countDocuments({ status: 'in_progress' }), Attempt.countDocuments({ status: { $ne: 'in_progress' } }),
  ]);
  res.json({ students, examiners, exams, activeAttempts: active, completedAttempts: completed });
}));

router.get('/users', wrap(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = 25;
  const f = {};
  if (ROLES.includes(req.query.role)) f.role = req.query.role;
  if (req.query.q) { const r = new RegExp(esc(String(req.query.q).slice(0, 80)), 'i'); f.$or = [{ name: r }, { email: r }]; }
  const [items, total] = await Promise.all([User.find(f).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit), User.countDocuments(f)]);
  res.json({ items: items.map((u) => u.toSafe()), total, page, limit });
}));

router.post('/users', wrap(async (req, res) => {
  const { name, email, password, role } = req.body || {};
  if (typeof name !== 'string' || name.trim().length < 2) throw fail(400, 'Name required');
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail(400, 'Valid email required');
  if (typeof password !== 'string' || password.length < 8) throw fail(400, 'Password must be at least 8 characters');
  if (!ROLES.includes(role)) throw fail(400, 'Invalid role');
  if (await User.exists({ email: email.toLowerCase() })) throw fail(409, 'Email already registered');
  const u = await User.create({ name: name.trim(), email: email.toLowerCase().trim(), role, passwordHash: await bcrypt.hash(password, 12) });
  res.status(201).json({ user: u.toSafe() });
}));

router.patch('/users/:id', wrap(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, 'Invalid id');
  if (String(req.user._id) === req.params.id) throw fail(400, 'You cannot change your own role or status');
  const set = {};
  if (req.body.role !== undefined) { if (!ROLES.includes(req.body.role)) throw fail(400, 'Invalid role'); set.role = req.body.role; }
  if (req.body.isActive !== undefined) set.isActive = req.body.isActive === true;
  if (req.body.password !== undefined) {
    if (typeof req.body.password !== 'string' || req.body.password.length < 8) throw fail(400, 'Password must be at least 8 characters');
    set.passwordHash = await bcrypt.hash(req.body.password, 12);
  }
  const u = await User.findByIdAndUpdate(req.params.id, { $set: set }, { new: true });
  if (!u) throw fail(404, 'User not found');
  res.json({ user: u.toSafe() });
}));

router.delete('/users/:id', wrap(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, 'Invalid id');
  if (String(req.user._id) === req.params.id) throw fail(400, 'You cannot delete your own account');
  const u = await User.findById(req.params.id);
  if (!u) throw fail(404, 'User not found');
  if (u.role === 'admin' && (await User.countDocuments({ role: 'admin', _id: { $ne: u._id } })) === 0) throw fail(400, 'Cannot delete the last admin');
  if (await Exam.exists({ createdBy: u._id })) throw fail(409, 'This user has created exams. Deactivate the account instead, or delete their exams first');
  await Promise.all([ProctorEvent.deleteMany({ student: u._id }), Attempt.deleteMany({ student: u._id })]);
  await u.deleteOne();
  res.json({ ok: true });
}));

module.exports = router;
