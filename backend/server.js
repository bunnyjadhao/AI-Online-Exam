require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const connectDB = require('./config/db');
const { notFound, errorHandler } = require('./middleware/errors');
const attemptsRouter = require('./routes/attempts');

for (const k of ['MONGO_URI', 'JWT_SECRET']) if (!process.env[k]) { console.error(`Missing ${k} in .env`); process.exit(1); }
if (process.env.JWT_SECRET.length < 32) { console.error('JWT_SECRET must be at least 32 characters'); process.exit(1); }

const app = express();
app.set('trust proxy', 1);
app.use(helmet());
const origins = (process.env.CLIENT_URL || 'http://localhost:5173').split(',').map((s) => s.trim());
app.use(cors({ origin: (o, cb) => (!o || origins.includes(o) ? cb(null, true) : cb(new Error('Origin not allowed'))), credentials: true }));
app.use(express.json({ limit: '100kb' }));
app.use('/api', rateLimit({ windowMs: 60 * 1000, max: 600, standardHeaders: true, legacyHeaders: false }));

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/exams', require('./routes/exams'));
app.use('/api/attempts', attemptsRouter);
app.use('/api/proctor', require('./routes/proctor'));
app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;
connectDB()
  .then(async () => {
    // First-run admin bootstrap (for hosts without shell access, e.g. Render free tier)
    const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME } = process.env;
    if (ADMIN_EMAIL && ADMIN_PASSWORD && ADMIN_PASSWORD.length >= 8) {
      const User = require('./models/User');
      if (!(await User.exists({ email: ADMIN_EMAIL.toLowerCase() }))) {
        await User.create({ name: ADMIN_NAME || 'Admin', email: ADMIN_EMAIL.toLowerCase(), role: 'admin', passwordHash: await require('bcryptjs').hash(ADMIN_PASSWORD, 12) });
        console.log('Admin account created:', ADMIN_EMAIL);
      }
    }
    app.listen(PORT, () => console.log(`API running on http://localhost:${PORT}`));
    // auto-submit expired attempts even if the browser was closed
    setInterval(() => attemptsRouter.sweep().catch((e) => console.error('sweep failed', e.message)), 30000);
  })
  .catch((e) => { console.error('DB connection failed:', e.message); process.exit(1); });
