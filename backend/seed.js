// DEVELOPMENT ONLY: creates demo accounts and one sample exam.
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('./models/User');
const Exam = require('./models/Exam');

(async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to seed in production');
  await mongoose.connect(process.env.MONGO_URI);
  const passwordHash = await bcrypt.hash('Password@123', 12);
  const up = (name, email, role) => User.findOneAndUpdate({ email }, { name, email, role, passwordHash, isActive: true }, { upsert: true, new: true, setDefaultsOnInsert: true });
  await up('Demo Admin', 'admin@demo.local', 'admin');
  const examiner = await up('Demo Examiner', 'examiner@demo.local', 'examiner');
  await up('Demo Student', 'student@demo.local', 'student');

  await Exam.deleteMany({ title: 'Sample General Knowledge Test', createdBy: examiner._id });
  const questions = [
    { text: 'Which planet is known as the Red Planet?', type: 'single', options: ['Venus', 'Mars', 'Jupiter', 'Saturn'], correct: [1], marks: 2, negativeMarks: 0.5 },
    { text: 'What is the capital of India?', type: 'single', options: ['Mumbai', 'Kolkata', 'New Delhi', 'Chennai'], correct: [2], marks: 2, negativeMarks: 0.5 },
    { text: 'Select all prime numbers.', type: 'multiple', options: ['2', '4', '7', '9'], correct: [0, 2], marks: 3, negativeMarks: 1 },
    { text: 'Water boils at 100°C at sea level.', type: 'single', options: ['True', 'False'], correct: [0], marks: 1, negativeMarks: 0.25 },
  ];
  await Exam.create({
    title: 'Sample General Knowledge Test', description: 'Demo exam for development.', instructions: 'Answer all questions. Wrong answers carry negative marking.',
    durationMinutes: 15, startAt: new Date(Date.now() - 3600e3), endAt: new Date(Date.now() + 30 * 86400e3), passMarks: 4, negativeMarking: true,
    proctoring: true, requireMic: false, showAnswerReview: true, resultsReleased: true, published: true, createdBy: examiner._id,
    questions, totalMarks: questions.reduce((s, q) => s + q.marks, 0), questionCount: questions.length,
  });
  console.log('Seeded. DEV-ONLY logins (password Password@123): admin@demo.local, examiner@demo.local, student@demo.local');
  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
