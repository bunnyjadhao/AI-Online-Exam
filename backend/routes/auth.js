const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const User = require('../models/User');
const { authenticate } = require('../middleware/auth');
const { fail, wrap } = require('../middleware/errors');

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { message: 'Too many attempts, try again later' } });
const sign = (u) => jwt.sign({ sub: String(u._id), role: u.role }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '3h' });
const emailOk = (e) => typeof e === 'string' && e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

// Public registration ALWAYS creates a student. Examiners/admins are created by an admin.
router.post('/register', limiter, wrap(async (req, res) => {
  const { name, email, password } = req.body || {};
  if (typeof name !== 'string' || name.trim().length < 2 || name.length > 100) throw fail(400, 'Name must be 2-100 characters');
  if (!emailOk(email)) throw fail(400, 'Enter a valid email');
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) throw fail(400, 'Password must be 8-128 characters');
  const lower = email.trim().toLowerCase();
  if (await User.exists({ email: lower })) throw fail(409, 'Email already registered');
  const user = await User.create({ name: name.trim(), email: lower, role: 'student', passwordHash: await bcrypt.hash(password, 12) });
  res.status(201).json({ token: sign(user), user: user.toSafe() });
}));

router.post('/login', limiter, wrap(async (req, res) => {
  const { email, password } = req.body || {};
  if (!emailOk(email) || typeof password !== 'string') throw fail(401, 'Invalid email or password');
  const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+passwordHash');
  const ok = user && user.isActive && (await bcrypt.compare(password, user.passwordHash));
  if (!ok) throw fail(401, 'Invalid email or password');
  res.json({ token: sign(user), user: user.toSafe() });
}));

router.get('/me', authenticate, (req, res) => res.json({ user: req.user.toSafe() }));

module.exports = router;
