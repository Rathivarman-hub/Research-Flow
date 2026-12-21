import mongoose from 'mongoose';

const userProgressSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    module: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LearningModule',
      required: true,
    },
    completed: {
      type: Boolean,
      default: false,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    // Percentage score (0-100) computed strictly server-side from quiz submissions
    quizScore: {
      type: Number,
      default: null,
      min: 0,
      max: 100,
    },
    quizPassed: {
      type: Boolean,
      default: false,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastAttemptAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Ensure at most one progress document per user + learning module
userProgressSchema.index({ user: 1, module: 1 }, { unique: true });

export default mongoose.model('UserProgress', userProgressSchema);
