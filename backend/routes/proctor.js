const router = require('express').Router();
const Exam = require('../models/Exam');
const Attempt = require('../models/Attempt');
const ProctorEvent = require('../models/ProctorEvent');
const { authenticate, authorize } = require('../middleware/auth');
const { fail, wrap, isId } = require('../middleware/errors');

router.use(authenticate);

// Severity is decided by the server. Events are SIGNALS FOR HUMAN REVIEW, never proof, and never change the score.
const SEVERITY = { no_face: 'medium', multiple_faces: 'high', looking_away: 'low', camera_lost: 'medium', audio_activity: 'low', tab_hidden: 'low', fullscreen_exit: 'low', technical_issue: 'info' };
const MAX_EVENTS_PER_ATTEMPT = 1000;

router.post('/events', authorize('student'), wrap(async (req, res) => {
  const { attemptId, type, confidence, durationMs, meta } = req.body || {};
  if (!isId(attemptId)) throw fail(400, 'Invalid attempt');
  if (!SEVERITY[type]) throw fail(400, 'Unknown event type');
  // attempt must be the student's own and still running; the counter caps abuse/spam atomically
  const a = await Attempt.findOneAndUpdate(
    { _id: attemptId, student: req.user._id, status: 'in_progress', eventCount: { $lt: MAX_EVENTS_PER_ATTEMPT } },
    { $inc: { eventCount: 1 } }, { new: true }
  );
  if (!a) throw fail(409, 'Attempt not accepting events');
  let safeMeta;
  if (meta && typeof meta === 'object' && JSON.stringify(meta).length <= 500) safeMeta = meta;
  await ProctorEvent.create({
    attempt: a._id, exam: a.exam, student: req.user._id, type, severity: SEVERITY[type],
    confidence: Number.isFinite(+confidence) ? Math.min(1, Math.max(0, +confidence)) : undefined,
    durationMs: Number.isFinite(+durationMs) ? Math.max(0, +durationMs) : undefined, meta: safeMeta,
  });
  res.status(201).json({ ok: true });
}));

// Student appeal / comment about proctoring flags on their attempt
router.post('/attempts/:id/appeal', authorize('student'), wrap(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, 'Invalid id');
  const msg = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 2000) : '';
  if (msg.length < 10) throw fail(400, 'Please write at least 10 characters');
  const a = await Attempt.findOneAndUpdate({ _id: req.params.id, student: req.user._id, status: { $ne: 'in_progress' } }, { $set: { appeal: { message: msg, at: new Date() } } }, { new: true });
  if (!a) throw fail(404, 'Attempt not found');
  res.json({ ok: true });
}));

async function ownedExam(req) {
  if (!isId(req.params.examId)) throw fail(400, 'Invalid id');
  const exam = await Exam.findById(req.params.examId).select('-questions');
  if (!exam || (req.user.role !== 'admin' && String(exam.createdBy) !== String(req.user._id))) throw fail(404, 'Exam not found');
  return exam;
}

router.get('/exam/:examId', authorize('examiner', 'admin'), wrap(async (req, res) => {
  const exam = await ownedExam(req);
  const f = { exam: exam._id };
  if (['pending', 'no_concern', 'concern_noted', 'needs_followup'].includes(req.query.status)) f['review.status'] = req.query.status;
  if (isId(req.query.attemptId)) f.attempt = req.query.attemptId;
  const items = await ProctorEvent.find(f).populate('student', 'name email').sort({ at: -1 }).limit(500).lean();
  res.json({ items });
}));

router.put('/events/:eventId/review', authorize('examiner', 'admin'), wrap(async (req, res) => {
  if (!isId(req.params.eventId)) throw fail(400, 'Invalid id');
  const ev = await ProctorEvent.findById(req.params.eventId);
  if (!ev) throw fail(404, 'Event not found');
  req.params.examId = String(ev.exam);
  await ownedExam(req);
  const { decision, rationale } = req.body || {};
  if (!['no_concern', 'concern_noted', 'needs_followup'].includes(decision)) throw fail(400, 'Invalid decision');
  if (typeof rationale !== 'string' || rationale.trim().length < 5) throw fail(400, 'A rationale (min 5 characters) is required');
  ev.review = { status: decision, by: req.user._id, rationale: rationale.trim().slice(0, 2000), at: new Date() };
  await ev.save();
  res.json({ review: ev.review });
}));

module.exports = router;
