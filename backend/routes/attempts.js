const router = require('express').Router();
const Exam = require('../models/Exam');
const Attempt = require('../models/Attempt');
const { authenticate, authorize } = require('../middleware/auth');
const { fail, wrap, isId } = require('../middleware/errors');

router.use(authenticate, authorize('student'));
const KEYS = '+questions.correct';

/** Server-side scoring from the protected answer key. */
function scoreAttempt(exam, answers) {
  const by = new Map(answers.map((a) => [String(a.questionId), a]));
  let s = 0;
  for (const q of exam.questions) {
    const sel = [...new Set(by.get(String(q._id))?.selected || [])];
    if (!sel.length) continue; // unanswered: 0, never negative
    const ok = sel.length === q.correct.length && sel.every((i) => q.correct.includes(i));
    s += ok ? q.marks : exam.negativeMarking ? -q.negativeMarks : 0;
  }
  const total = exam.questions.reduce((t, q) => t + q.marks, 0);
  const score = Math.max(0, Math.round(s * 100) / 100);
  return { score, totalMarks: total, percentage: total ? Math.round((score / total) * 10000) / 100 : 0, passed: score >= exam.passMarks };
}

/** Atomic + idempotent: only the first caller flips in_progress -> submitted and scores. */
async function finalize(attemptId, status = 'submitted') {
  const a = await Attempt.findOneAndUpdate({ _id: attemptId, status: 'in_progress' }, { $set: { status, submittedAt: new Date() } }, { new: true });
  if (!a) return Attempt.findById(attemptId);
  const exam = await Exam.findById(a.exam).select(KEYS);
  return Attempt.findByIdAndUpdate(a._id, { $set: scoreAttempt(exam, a.answers) }, { new: true });
}

async function sweep() {
  const due = await Attempt.find({ status: 'in_progress', deadlineAt: { $lte: new Date() } }).select('_id').limit(200);
  for (const a of due) await finalize(a._id, 'auto_submitted');
}

async function ownAttempt(req) {
  if (!isId(req.params.id)) throw fail(400, 'Invalid id');
  let a = await Attempt.findOne({ _id: req.params.id, student: req.user._id });
  if (!a) throw fail(404, 'Attempt not found'); // also hides other students' attempts
  if (a.status === 'in_progress' && a.deadlineAt <= new Date()) a = await finalize(a._id, 'auto_submitted');
  return a;
}

router.get('/mine', wrap(async (req, res) => {
  const items = await Attempt.find({ student: req.user._id }).select('exam status attemptNumber deadlineAt submittedAt')
    .populate('exam', 'title resultsReleased').sort({ createdAt: -1 }).limit(200).lean();
  res.json({ items });
}));

router.post('/start/:examId', wrap(async (req, res) => {
  if (!isId(req.params.examId)) throw fail(400, 'Invalid id');
  const exam = await Exam.findOne({ _id: req.params.examId, published: true }).select('-questions');
  if (!exam) throw fail(404, 'Exam not found');
  const now = new Date();
  if (now < exam.startAt) throw fail(403, 'This exam has not started yet', 'NOT_STARTED');
  if (now >= exam.endAt) throw fail(403, 'The exam window has closed', 'WINDOW_CLOSED');

  let a = await Attempt.findOne({ exam: exam._id, student: req.user._id, status: 'in_progress' });
  if (a && a.deadlineAt <= now) { await finalize(a._id, 'auto_submitted'); a = null; }
  if (a) return res.json({ attemptId: a._id, resumed: true });

  if (exam.proctoring && req.body?.consent !== true) throw fail(400, 'You must accept the monitoring notice to start', 'CONSENT_REQUIRED');
  const count = await Attempt.countDocuments({ exam: exam._id, student: req.user._id });
  if (count >= exam.attemptsAllowed) throw fail(403, 'No attempts remaining', 'NO_ATTEMPTS');

  const deadlineAt = new Date(Math.min(now.getTime() + exam.durationMinutes * 60000, exam.endAt.getTime()));
  try {
    a = await Attempt.create({
      exam: exam._id, student: req.user._id, attemptNumber: count + 1, deadlineAt,
      consent: exam.proctoring ? { given: true, at: now } : undefined,
    });
  } catch (e) {
    if (e.code === 11000) { // concurrent double-start
      a = await Attempt.findOne({ exam: exam._id, student: req.user._id, status: 'in_progress' });
      if (a) return res.json({ attemptId: a._id, resumed: true });
    }
    throw e;
  }
  res.status(201).json({ attemptId: a._id, resumed: false });
}));

router.get('/:id', wrap(async (req, res) => {
  const a = await ownAttempt(req);
  const serverTime = new Date();
  if (a.status !== 'in_progress') return res.json({ attempt: { id: a._id, status: a.status }, serverTime });
  const exam = await Exam.findById(a.exam); // keys NOT selected
  res.json({
    attempt: { id: a._id, status: a.status, deadlineAt: a.deadlineAt },
    exam: { id: exam._id, title: exam.title, instructions: exam.instructions, proctoring: exam.proctoring, requireMic: exam.requireMic, negativeMarking: exam.negativeMarking, totalMarks: exam.totalMarks },
    // whitelist: never spread the question document
    questions: exam.questions.map((q) => ({ id: q._id, type: q.type, text: q.text, options: q.options, marks: q.marks, negativeMarks: exam.negativeMarking ? q.negativeMarks : 0 })),
    answers: a.answers.map((x) => ({ questionId: x.questionId, selected: x.selected, review: x.review })),
    serverTime,
  });
}));

router.put('/:id/answer', wrap(async (req, res) => {
  const a = await ownAttempt(req);
  if (a.status !== 'in_progress') throw fail(409, 'This attempt is closed', 'ATTEMPT_CLOSED');
  const { questionId, selected, review } = req.body || {};
  if (!isId(questionId)) throw fail(400, 'Invalid question');
  const exam = await Exam.findById(a.exam);
  const q = exam.questions.id(questionId);
  if (!q) throw fail(404, 'Question not found');

  const set = {};
  if (selected !== undefined) {
    if (!Array.isArray(selected)) throw fail(400, 'selected must be an array');
    const sel = [...new Set(selected.map(Number))];
    if (sel.some((i) => !Number.isInteger(i) || i < 0 || i >= q.options.length)) throw fail(400, 'Unknown option');
    if (q.type === 'single' && sel.length > 1) throw fail(400, 'Only one option allowed');
    set.selected = sel;
  }
  if (review !== undefined) set.review = review === true;

  const upd = {};
  for (const [k, v] of Object.entries(set)) upd[`answers.$.${k}`] = v;
  const r = await Attempt.updateOne({ _id: a._id, status: 'in_progress', 'answers.questionId': q._id }, { $set: upd });
  if (!r.matchedCount) {
    await Attempt.updateOne(
      { _id: a._id, status: 'in_progress', 'answers.questionId': { $ne: q._id } },
      { $push: { answers: { questionId: q._id, selected: set.selected || [], review: set.review || false } } }
    );
  }
  res.json({ saved: true, savedAt: new Date() });
}));

// Idempotent: repeated submits return the same outcome
router.post('/:id/submit', wrap(async (req, res) => {
  const a = await ownAttempt(req);
  const done = a.status === 'in_progress' ? await finalize(a._id, 'submitted') : a;
  res.json({ status: done.status, submittedAt: done.submittedAt });
}));

router.get('/:id/result', wrap(async (req, res) => {
  const a = await ownAttempt(req);
  if (a.status === 'in_progress') throw fail(409, 'Attempt not submitted yet');
  const exam = await Exam.findById(a.exam).select(KEYS);
  if (!exam.resultsReleased) throw fail(403, 'Result has not been released yet', 'NOT_RELEASED');
  const out = { title: exam.title, score: a.score, totalMarks: a.totalMarks, percentage: a.percentage, passed: a.passed, appeal: a.appeal?.message ? a.appeal : null };
  if (exam.showAnswerReview) {
    const by = new Map(a.answers.map((x) => [String(x.questionId), x]));
    out.review = exam.questions.map((q) => ({ text: q.text, options: q.options, correct: q.correct, selected: by.get(String(q._id))?.selected || [], marks: q.marks }));
  }
  res.json({ result: out });
}));

module.exports = router;
module.exports.sweep = sweep;
