import mongoose from 'mongoose';

const commitSchema = new mongoose.Schema({
  sha: String,
  message: String,
  author: String,
  date: Date,
});

const contributorSchema = new mongoose.Schema({
  name: String,
  avatarUrl: String,
  contributions: Number,
});

const weeklyContributionSchema = new mongoose.Schema({
  week: String, // e.g. "Week 1", "2026-W34"
  commits: Number,
});

const issueSchema = new mongoose.Schema({
  id: Number,
  number: Number,
  title: String,
  state: String,
  author: String,
  severity: String,
  url: String,
  createdAt: Date,
  labels: {
    type: [String],
    default: [],
  },
});

const pullRequestSchema = new mongoose.Schema({
  id: Number,
  number: Number,
  title: String,
  state: String,
  author: String,
  url: String,
  date: Date,
  createdAt: Date,
  mergedAt: Date,
});

const repositorySchema = new mongoose.Schema(
  {
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
    },
    repoName: {
      type: String,
      required: true,
    },
    repoUrl: {
      type: String,
      required: true,
    },
    owner: {
      type: String,
      default: '',
    },
    repo: {
      type: String,
      default: '',
    },
    description: {
      type: String,
      default: '',
    },
    stars: {
      type: Number,
      default: 0,
    },
    forks: {
      type: Number,
      default: 0,
    },
    openIssuesCount: {
      type: Number,
      default: 0,
    },
    defaultBranch: {
      type: String,
      default: '',
    },
    branches: {
      type: [String],
      default: [],
    },
    license: {
      type: String,
      default: '',
    },
    pushedAt: {
      type: Date,
      default: null,
    },
    emptyRepository: {
      type: Boolean,
      default: false,
    },
    commits: [commitSchema],
    contributors: [contributorSchema],
    weeklyContributions: [weeklyContributionSchema],
    issues: {
      type: [issueSchema],
      default: [],
    },
    pullRequests: {
      type: [pullRequestSchema],
      default: [],
    },
    readmePresent: {
      type: Boolean,
      default: false,
    },
    fileTreeCount: {
      type: Number,
      default: 0,
    },
    fileTreeTruncated: {
      type: Boolean,
      default: false,
    },
    documentationFiles: {
      type: [String],
      default: [],
    },
    testFiles: {
      type: [String],
      default: [],
    },
    lastSyncedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model('Repository', repositorySchema);

