import mongoose from 'mongoose';
import LearningModule from '../models/LearningModule.js';
import UserProgress from '../models/UserProgress.js';
import Project from '../models/Project.js';
import Report from '../models/Report.js';

const QUIZ_PASS_THRESHOLD = 70;

const sanitizeQuizQuestion = (q, index) => ({
  index,
  question: q.question,
  options: Array.isArray(q.options) ? q.options : [],
});

const formatProgress = (progressDoc) => {
  if (!progressDoc) {
    return {
      completed: false,
      completedAt: null,
      quizScore: null, // percentage (0-100)
      quizPassed: false,
      attempts: 0,
      lastAttemptAt: null,
    };
  }
  return {
    completed: Boolean(progressDoc.completed),
    completedAt: progressDoc.completedAt || null,
    quizScore: typeof progressDoc.quizScore === 'number' ? progressDoc.quizScore : null,
    quizPassed: Boolean(progressDoc.quizPassed),
    attempts: progressDoc.attempts || 0,
    lastAttemptAt: progressDoc.lastAttemptAt || null,
  };
};

// Match the latest Assessment report per user project against module categories and keywords
const buildRecommendations = async (userId, modules, progressByModuleId) => {
  const userProjects = await Project.find({
    $or: [{ owner: userId }, { teamMembers: userId }],
  })
    .select('_id name')
    .lean();

  if (userProjects.length === 0 || modules.length === 0) {
    return [];
  }

  const latestReports = await Promise.all(
    userProjects.map(async (proj) => {
      const report = await Report.findOne({
        project: proj._id,
        type: 'Assessment',
      })
        .sort({ createdAt: -1 })
        .lean();
      return report ? { project: proj, report } : null;
    })
  );

  const validPairs = latestReports.filter(Boolean);
  if (validPairs.length === 0) {
    return [];
  }

  const recMap = new Map();

  for (const { project, report } of validPairs) {
    const weaknesses = Array.isArray(report.details?.weaknesses)
      ? report.details.weaknesses.filter((w) => typeof w === 'string')
      : [];
    const recommendations = Array.isArray(report.details?.recommendations)
      ? report.details.recommendations.filter((r) => typeof r === 'string')
      : [];
    const findings = [...weaknesses, ...recommendations];

    const categoryLowScores = [
      { category: 'Documentation', score: report.documentationScore },
      { category: 'Testing', score: report.testingScore },
      { category: 'Git', score: report.gitScore },
      { category: 'Collaboration', score: report.collaborationScore },
    ].filter((c) => typeof c.score === 'number' && c.score < 70);

    for (const mod of modules) {
      const modIdStr = String(mod._id);
      const keywords = Array.isArray(mod.keywords)
        ? mod.keywords.map((k) => String(k).toLowerCase()).filter(Boolean)
        : [];
      const categoryLower = String(mod.category || '').toLowerCase();

      const matchedReasons = new Set();

      // Match text in weaknesses / recommendations
      for (const text of findings) {
        const lower = text.toLowerCase();
        const matchesKeyword = keywords.some((kw) => lower.includes(kw));
        const matchesCategory = categoryLower && lower.includes(categoryLower);
        if (matchesKeyword || matchesCategory) {
          matchedReasons.add(text);
        }
      }

      // Also match low category scores (< 70)
      const lowCat = categoryLowScores.find((c) => c.category === mod.category);
      if (lowCat) {
        matchedReasons.add(`${lowCat.category} score is ${lowCat.score}% on latest assessment`);
      }

      if (matchedReasons.size > 0) {
        const existing = recMap.get(modIdStr) || {
          moduleId: mod._id,
          slug: mod.slug,
          title: mod.title,
          category: mod.category,
          difficulty: mod.difficulty,
          estimatedMinutes: mod.estimatedMinutes,
          completed: Boolean(progressByModuleId.get(modIdStr)?.completed),
          projects: new Set(),
          reasons: new Set(),
          matchCount: 0,
        };
        existing.projects.add(project.name);
        for (const reason of matchedReasons) {
          if (existing.reasons.size < 4) {
            existing.reasons.add(reason);
          }
        }
        existing.matchCount += matchedReasons.size;
        recMap.set(modIdStr, existing);
      }
    }
  }

  return Array.from(recMap.values())
    .sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      return b.matchCount - a.matchCount;
    })
    .map((entry) => ({
      moduleId: entry.moduleId,
      slug: entry.slug,
      title: entry.title,
      category: entry.category,
      difficulty: entry.difficulty,
      estimatedMinutes: entry.estimatedMinutes,
      completed: entry.completed,
      projects: Array.from(entry.projects),
      reasons: Array.from(entry.reasons),
    }));
};

// @desc    List all learning modules with user progress and personalized recommendations
// @route   GET /api/learning/modules
// @access  Private
const getModules = async (req, res) => {
  try {
    const modules = await LearningModule.find()
      .sort({ order: 1, title: 1 })
      .lean();

    const progressDocs = await UserProgress.find({ user: req.user._id }).lean();
    const progressByModuleId = new Map();
    progressDocs.forEach((doc) => {
      progressByModuleId.set(String(doc.module), doc);
    });

    const formattedModules = modules.map((mod) => {
      const progress = formatProgress(progressByModuleId.get(String(mod._id)));
      return {
        _id: mod._id,
        slug: mod.slug,
        title: mod.title,
        category: mod.category,
        difficulty: mod.difficulty,
        estimatedMinutes: mod.estimatedMinutes,
        order: mod.order,
        summary: mod.summary,
        keywords: mod.keywords || [],
        sectionCount: Array.isArray(mod.sections) ? mod.sections.length : 0,
        quizCount: Array.isArray(mod.quiz) ? mod.quiz.length : 0,
        progress,
      };
    });

    const recommendations = await buildRecommendations(
      req.user._id,
      modules,
      progressByModuleId
    );

    const totalModules = formattedModules.length;
    const completedCount = formattedModules.filter((m) => m.progress.completed).length;
    const completionPercent =
      totalModules > 0 ? Math.round((completedCount / totalModules) * 100) : 0;

    return res.json({
      success: true,
      data: {
        modules: formattedModules,
        recommendations,
        summary: {
          totalModules,
          completedCount,
          completionPercent,
        },
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get single learning module (never reveals correctAnswer or explanation)
// @route   GET /api/learning/modules/:id
// @access  Private
const getModuleById = async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ success: false, message: 'Invalid module ID' });
  }

  try {
    const mod = await LearningModule.findById(id).lean();
    if (!mod) {
      return res.status(404).json({ success: false, message: 'Learning module not found' });
    }

    const progressDoc = await UserProgress.findOne({
      user: req.user._id,
      module: mod._id,
    }).lean();

    return res.json({
      success: true,
      data: {
        _id: mod._id,
        slug: mod.slug,
        title: mod.title,
        category: mod.category,
        difficulty: mod.difficulty,
        estimatedMinutes: mod.estimatedMinutes,
        order: mod.order,
        summary: mod.summary,
        keywords: mod.keywords || [],
        sections: Array.isArray(mod.sections) ? mod.sections : [],
        // Explicitly strip correctAnswer and explanation before submission
        quiz: Array.isArray(mod.quiz) ? mod.quiz.map(sanitizeQuizQuestion) : [],
        progress: formatProgress(progressDoc),
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Submit quiz answers (strictly server-side grading, ignores client scores)
// @route   POST /api/learning/modules/:id/quiz
// @access  Private
const submitQuiz = async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ success: false, message: 'Invalid module ID' });
  }

  const submittedAnswers = req.body?.answers;
  if (!Array.isArray(submittedAnswers)) {
    return res.status(400).json({
      success: false,
      message: 'Please provide an answers array.',
    });
  }

  try {
    const mod = await LearningModule.findById(id).lean();
    if (!mod) {
      return res.status(404).json({ success: false, message: 'Learning module not found' });
    }

    const questions = Array.isArray(mod.quiz) ? mod.quiz : [];
    if (questions.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'This module does not have a quiz.',
      });
    }

    if (submittedAnswers.length !== questions.length) {
      return res.status(400).json({
        success: false,
        message: `Expected ${questions.length} answer(s), received ${submittedAnswers.length}.`,
      });
    }

    // Strictly grade server-side; ignore any client-supplied score/passed/completed fields
    let correctCount = 0;
    const results = questions.map((q, index) => {
      const rawAnswer = submittedAnswers[index];
      const selectedAnswer =
        Number.isInteger(rawAnswer) && rawAnswer >= 0 && rawAnswer < q.options.length
          ? rawAnswer
          : null;
      const isCorrect = selectedAnswer === q.correctAnswer;
      if (isCorrect) {
        correctCount += 1;
      }
      return {
        index,
        question: q.question,
        selectedAnswer,
        correctAnswer: q.correctAnswer,
        isCorrect,
        explanation: q.explanation || '',
      };
    });

    const totalQuestions = questions.length;
    const scorePercent = Math.round((correctCount / totalQuestions) * 100);
    const passed = scorePercent >= QUIZ_PASS_THRESHOLD;

    const existing = await UserProgress.findOne({
      user: req.user._id,
      module: mod._id,
    });

    const bestScore =
      existing && typeof existing.quizScore === 'number'
        ? Math.max(existing.quizScore, scorePercent)
        : scorePercent;

    const now = new Date();
    const updatedProgress = await UserProgress.findOneAndUpdate(
      { user: req.user._id, module: mod._id },
      {
        $set: {
          quizScore: bestScore, // percentage (0-100)
          quizPassed: Boolean(existing?.quizPassed || passed),
          lastAttemptAt: now,
        },
        $inc: { attempts: 1 },
        $setOnInsert: {
          completed: false,
          completedAt: null,
        },
      },
      { upsert: true, new: true }
    );

    return res.json({
      success: true,
      message: passed
        ? `Quiz passed with ${scorePercent}%!`
        : `Quiz submitted: ${scorePercent}%. Score ${QUIZ_PASS_THRESHOLD}% or higher to pass.`,
      data: {
        score: scorePercent, // percentage (0-100)
        bestScore, // percentage (0-100)
        passThreshold: QUIZ_PASS_THRESHOLD,
        passed,
        correctCount,
        totalQuestions,
        results,
        progress: formatProgress(updatedProgress),
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Mark a learning module complete (ignores request body, keys by req.user._id + module)
// @route   POST /api/learning/modules/:id/complete
// @access  Private
const markComplete = async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ success: false, message: 'Invalid module ID' });
  }

  try {
    const mod = await LearningModule.findById(id).select('_id title').lean();
    if (!mod) {
      return res.status(404).json({ success: false, message: 'Learning module not found' });
    }

    // Intentionally ignore req.body; key strictly by authenticated user + module
    const existing = await UserProgress.findOne({
      user: req.user._id,
      module: mod._id,
    });

    const completedAt = existing?.completedAt || new Date();
    const updatedProgress = await UserProgress.findOneAndUpdate(
      { user: req.user._id, module: mod._id },
      {
        $set: {
          completed: true,
          completedAt,
        },
      },
      { upsert: true, new: true }
    );

    return res.json({
      success: true,
      message: `"${mod.title}" marked as completed.`,
      data: {
        moduleId: mod._id,
        progress: formatProgress(updatedProgress),
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

export {
  getModules,
  getModuleById,
  submitQuiz,
  markComplete,
};
