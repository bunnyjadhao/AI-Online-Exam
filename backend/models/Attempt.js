const mongoose = require('mongoose');
const { Schema } = mongoose;

const attemptSchema = new Schema(
  {
    exam: { type: Schema.Types.ObjectId, ref: 'Exam', required: true },
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    attemptNumber: { type: Number, required: true },
    status: { type: String, enum: ['in_progress', 'submitted', 'auto_submitted'], default: 'in_progress' },
    startedAt: { type: Date, default: Date.now },
    deadlineAt: { type: Date, required: true }, // authoritative, server-side
    submittedAt: Date,
    answers: [{ _id: false, questionId: Schema.Types.ObjectId, selected: [Number], review: { type: Boolean, default: false } }],
    consent: { given: Boolean, at: Date },
    eventCount: { type: Number, default: 0 },
    appeal: { message: { type: String, maxlength: 2000 }, at: Date },
    // academic result: never influenced by proctoring events
    score: { type: Number, default: 0 },
    totalMarks: { type: Number, default: 0 },
    percentage: { type: Number, default: 0 },
    passed: { type: Boolean, default: false },
  },
  { timestamps: true }
);

attemptSchema.index({ exam: 1, student: 1, attemptNumber: 1 }, { unique: true });
attemptSchema.index({ exam: 1, student: 1 }, { unique: true, partialFilterExpression: { status: 'in_progress' }, name: 'one_running_attempt' });
attemptSchema.index({ status: 1, deadlineAt: 1 });

module.exports = mongoose.model('Attempt', attemptSchema);
