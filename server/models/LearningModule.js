import mongoose from 'mongoose';

const sectionSchema = new mongoose.Schema(
  {
    heading: {
      type: String,
      required: true,
      trim: true,
    },
    content: {
      type: String,
      required: true,
    },
    codeSnippet: {
      type: String,
      default: '',
    },
  },
  { _id: false }
);

const quizQuestionSchema = new mongoose.Schema(
  {
    question: {
      type: String,
      required: true,
      trim: true,
    },
    options: {
      type: [String],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 2,
        message: 'Each quiz question must have at least 2 options.',
      },
    },
    // Zero-based index into `options`; NEVER returned before quiz submission
    correctAnswer: {
      type: Number,
      required: true,
      min: 0,
    },
    // Shown only after server-side grading
    explanation: {
      type: String,
      default: '',
    },
  },
  { _id: false }
);

const learningModuleSchema = new mongoose.Schema(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      enum: ['Documentation', 'Testing', 'Git', 'Collaboration', 'Reproducibility'],
      required: true,
      index: true,
    },
    difficulty: {
      type: String,
      enum: ['Beginner', 'Intermediate', 'Advanced'],
      default: 'Beginner',
    },
    estimatedMinutes: {
      type: Number,
      default: 15,
      min: 1,
    },
    order: {
      type: Number,
      default: 0,
    },
    summary: {
      type: String,
      required: true,
    },
    keywords: {
      type: [String],
      default: [],
    },
    sections: {
      type: [sectionSchema],
      default: [],
    },
    quiz: {
      type: [quizQuestionSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model('LearningModule', learningModuleSchema);
