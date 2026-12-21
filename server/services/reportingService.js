import Report from '../models/Report.js';

const getMaturityLevel = (score) => {
  const numericScore = Number(score);
  if (Number.isNaN(numericScore) || numericScore <= 40) return 'Bronze';
  if (numericScore <= 70) return 'Silver';
  if (numericScore <= 90) return 'Gold';
  return 'Platinum';
};

const getProjectAssessmentReports = async (
  projectId,
  { limit, sort = { createdAt: -1 } } = {}
) => {
  let query = Report.find({ project: projectId, type: 'Assessment' }).sort(sort);
  if (typeof limit === 'number' && limit > 0) {
    query = query.limit(limit);
  }
  return await query;
};

const formatScoreHistory = (reports = []) => {
  return reports.map((r) => ({
    date: new Date(r.createdAt).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    }),
    documentation: r.documentationScore ?? 0,
    testing: r.testingScore ?? 0,
    git: r.gitScore ?? 0,
    collaboration: r.collaborationScore ?? 0,
    overall: r.overallScore ?? 0,
  }));
};

const calculateHealthScore = ({
  testingScore,
  documentationScore,
  gitScore,
} = {}) => {
  const components = [
    { value: testingScore, weight: 0.4 },
    { value: documentationScore, weight: 0.3 },
    { value: gitScore, weight: 0.3 },
  ].filter((c) => typeof c.value === 'number' && !Number.isNaN(c.value));

  if (components.length === 0) return 0;

  const totalWeight = components.reduce((sum, c) => sum + c.weight, 0);
  const weightedSum = components.reduce((sum, c) => sum + c.value * c.weight, 0);
  return Math.round(weightedSum / totalWeight);
};

export {
  getMaturityLevel,
  getProjectAssessmentReports,
  formatScoreHistory,
  calculateHealthScore,
};
