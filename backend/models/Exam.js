const mongoose = require('mongoose');

const questionSchema = new mongoose.Schema({
  text: { type: String, required: true, maxlength: 3000 },
  type: { type: String, enum: ['single', 'multiple'], default: 'single' },
  options: { type: [String], validate: (v) => v.length >= 2 && v.length <= 6 },
  // PROTECTED answer key: only loaded with select('+questions.correct')
  correct: { type: [Number], select: false, default: [] },
  marks: { type: Number, default: 1, min: 0 },
  negativeMarks: { type: Number, default: 0, min: 0 },
});

const examSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, maxlength: 3000 },
    instructions: { type: String, maxlength: 8000 },
    durationMinutes: { type: Number, required: true, min: 1, max: 600 },
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    passMarks: { type: Number, default: 0, min: 0 },
    negativeMarking: { type: Boolean, default: false },
    attemptsAllowed: { type: Number, default: 1, min: 1, max: 10 },
    proctoring: { type: Boolean, default: true }, // consent-based camera monitoring
    requireMic: { type: Boolean, default: false }, // audio-level monitoring only
    showAnswerReview: { type: Boolean, default: false },
    resultsReleased: { type: Boolean, default: false },
    published: { type: Boolean, default: false },
    totalMarks: { type: Number, default: 0 },
    questionCount: { type: Number, default: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    questions: { type: [questionSchema], default: [] },
  },
  { timestamps: true }
);

examSchema.index({ published: 1, endAt: 1 });

module.exports = mongoose.model('Exam', examSchema);
