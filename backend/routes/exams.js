const router = require('express').Router();
const Exam = require('../models/Exam');
const Attempt = require('../models/Attempt');
const ProctorEvent = require('../models/ProctorEvent');
const { authenticate, authorize } = require('../middleware/auth');
const { fail, wrap, isId } = require('../middleware/errors');

router.use(authenticate);
const staff = authorize('examiner', 'admin');
const KEYS = '+questions.correct';

function clean(b) {
  const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const title = str(b.title, 200);
  if (title.length < 3) throw fail(400, 'Title must be at least 3 characters');
  const durationMinutes = Number(b.durationMinutes);
  if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 600) throw fail(400, 'Duration must be 1-600 minutes');
  const startAt = new Date(b.startAt), endAt = new Date(b.endAt);
  if (isNaN(startAt) || isNaN(endAt) || endAt <= startAt) throw fail(400, 'End time must be after start time');
  if (!Array.isArray(b.questions) || b.questions.length < 1 || b.questions.length > 500) throw fail(400, 'Add 1-500 questions');
  const questions = b.questions.map((q, i) => {
    const n = i + 1;
    const text = str(q.text, 3000);
    if (!text) throw fail(400, `Question ${n}: text required`);
    const options = Array.isArray(q.options) ? q.options.map((o) => str(o, 500)) : [];
    if (options.length < 2 || options.length > 6 || options.some((o) => !o)) throw fail(400, `Question ${n}: 2-6 non-empty options required`);
    const type = q.type === 'multiple' ? 'multiple' : 'single';
    const correct = [...new Set(Array.isArray(q.correct) ? q.correct.map(Number) : [])];
    if (!correct.length || correct.some((c) => !Number.isInteger(c) || c < 0 || c >= options.length)) throw fail(400, `Question ${n}: choose the correct answer(s)`);
    if (type === 'single' && correct.length !== 1) throw fail(400, `Question ${n}: single-answer question needs exactly one correct option`);
    const marks = Number(q.marks ?? 1), negativeMarks = Number(q.negativeMarks ?? 0);
    if (!(marks > 0 && marks <= 1000) || !(negativeMarks >= 0 && negativeMarks <= 1000)) throw fail(400, `Question ${n}: invalid marks`);
    return { text, type, options, correct, marks, negativeMarks };
  });
  const totalMarks = questions.reduce((s, q) => s + q.marks, 0);
  const passMarks = Number(b.passMarks || 0);
  if (!(passMarks >= 0 && passMarks <= totalMarks)) throw fail(400, 'Pass marks must be between 0 and total marks');
  return {
    title, description: str(b.description, 3000), instructions: str(b.instructions, 8000), durationMinutes, startAt, endAt, passMarks,
    negativeMarking: b.negativeMarking === true, attemptsAllowed: Math.min(10, Math.max(1, parseInt(b.attemptsAllowed, 10) || 1)),
    proctoring: b.proctoring !== false, requireMic: b.requireMic === true, showAnswerReview: b.showAnswerReview === true,
    resultsReleased: b.resultsReleased === true, questions, totalMarks, questionCount: questions.length,
  };
}

async function owned(req, withKeys = false) {
  if (!isId(req.params.id)) throw fail(400, 'Invalid id');
  const exam = await (withKeys ? Exam.findById(req.params.id).select(KEYS) : Exam.findById(req.params.id));
  // 404 for someone else's exam: no enumeration
  if (!exam || (req.user.role !== 'admin' && String(exam.createdBy) !== String(req.user._id))) throw fail(404, 'Exam not found');
  return exam;
}

// ---- student-facing (no questions, no keys) ----
router.get('/available', authorize('student'), wrap(async (req, res) => {
  const items = await Exam.find({ published: true, endAt: { $gt: new Date() } }).select('-questions').sort({ startAt: 1 }).lean();
  res.json({ items });
}));

router.get('/info/:id', authorize('student'), wrap(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, 'Invalid id');
  const exam = await Exam.findOne({ _id: req.params.id, published: true }).select('-questions').lean();
  if (!exam) throw fail(404, 'Exam not found');
  res.json({ exam });
}));

// ---- examiner / admin ----
router.post('/', staff, wrap(async (req, res) => {
  const exam = await Exam.create({ ...clean(req.body || {}), createdBy: req.user._id });
  res.status(201).json({ exam: { _id: exam._id, title: exam.title } });
}));

router.get('/', staff, wrap(async (req, res) => {
  const f = req.user.role === 'admin' ? {} : { createdBy: req.user._id };
  res.json({ items: await Exam.find(f).select('-questions').sort({ createdAt: -1 }).limit(200).lean() });
}));

router.get('/:id', staff, wrap(async (req, res) => res.json({ exam: await owned(req, true) })));

router.delete('/:id', staff, wrap(async (req, res) => {
  const exam = await owned(req);
  if (await Attempt.exists({ exam: exam._id })) throw fail(409, 'This exam has attempts. Unpublish it instead.');
  await exam.deleteOne();
  res.json({ message: 'Exam deleted' });
}));

router.put('/:id/publish', staff, wrap(async (req, res) => {
  const exam = await owned(req);
  const published = req.body.published === true;
  if (!published && (await Attempt.exists({ exam: exam._id }))) throw fail(409, 'Cannot unpublish after students have started');
  if (published && exam.endAt <= new Date()) throw fail(400, 'The exam window has already ended');
  exam.published = published;
  await exam.save();
  res.json({ published: exam.published });
}));

router.post('/:id/release-results', staff, wrap(async (req, res) => {
  const exam = await owned(req);
  exam.resultsReleased = req.body.released !== false;
  await exam.save();
  res.json({ resultsReleased: exam.resultsReleased });
}));

router.get('/:id/results', staff, wrap(async (req, res) => {
  const exam = await owned(req);
  const attempts = await Attempt.find({ exam: exam._id }).populate('student', 'name email').select('-answers').sort({ score: -1 }).limit(1000).lean();
  const counts = await ProctorEvent.aggregate([
    { $match: { exam: exam._id } },
    { $group: { _id: '$attempt', events: { $sum: 1 }, pending: { $sum: { $cond: [{ $eq: ['$review.status', 'pending'] }, 1, 0] } } } },
  ]);
  const byAttempt = new Map(counts.map((c) => [String(c._id), c]));
  res.json({
    exam: { _id: exam._id, title: exam.title, totalMarks: exam.totalMarks, resultsReleased: exam.resultsReleased },
    items: attempts.map((a) => ({ ...a, events: byAttempt.get(String(a._id))?.events || 0, pendingEvents: byAttempt.get(String(a._id))?.pending || 0 })),
  });
}));

module.exports = router;
