const mongoose = require('mongoose');
const { Schema } = mongoose;

const TYPES = ['no_face', 'multiple_faces', 'looking_away', 'camera_lost', 'audio_activity', 'tab_hidden', 'fullscreen_exit', 'technical_issue'];

const eventSchema = new Schema(
  {
    attempt: { type: Schema.Types.ObjectId, ref: 'Attempt', required: true, index: true },
    exam: { type: Schema.Types.ObjectId, ref: 'Exam', required: true, index: true },
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: TYPES, required: true },
    severity: { type: String, enum: ['info', 'low', 'medium', 'high'], required: true }, // set by server, not client
    confidence: { type: Number, min: 0, max: 1 },
    durationMs: { type: Number, min: 0 },
    at: { type: Date, default: Date.now },
    meta: { type: Schema.Types.Mixed }, // small metadata only; no video/audio stored
    review: {
      status: { type: String, enum: ['pending', 'no_concern', 'concern_noted', 'needs_followup'], default: 'pending' },
      by: { type: Schema.Types.ObjectId, ref: 'User' },
      rationale: { type: String, maxlength: 2000 },
      at: Date,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ProctorEvent', eventSchema);
module.exports.TYPES = TYPES;
